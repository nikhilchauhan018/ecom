"""Ecommerce Section: Products & Variants (catalog CRUD, duplicate, CSV bulk import)."""

from __future__ import annotations

import secrets

from django.db import IntegrityError, models, transaction
from rest_framework import serializers, status
from rest_framework.response import Response

from apps.common.models import UUIDTimeStampedModel
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    EcommerceServiceError,
    ProtectedEcommerceAPIView,
    error_response,
    log_ecommerce_activity,
    paginate_items,
    parse_pagination,
    slugify_clean,
    validation_error_response,
)


class ProductStatus(models.TextChoices):
    PUBLISHED = "published", "Published"
    DRAFT = "draft", "Draft"
    SCHEDULED = "scheduled", "Scheduled"
    ARCHIVED = "archived", "Archived"


class Product(UUIDTimeStampedModel):
    """Storefront catalog product with one or more priced/stocked variants."""

    name = models.CharField(max_length=140)
    slug = models.SlugField(max_length=160, unique=True, db_index=True)
    description = models.TextField(blank=True, default="")
    category_name = models.CharField(
        max_length=80, blank=True, default="Uncategorized", db_index=True
    )
    status = models.CharField(
        max_length=20,
        choices=ProductStatus.choices,
        default=ProductStatus.DRAFT,
        db_index=True,
    )
    images = models.JSONField(default=list, blank=True)
    seo_title = models.CharField(max_length=160, blank=True, default="")
    seo_description = models.CharField(max_length=320, blank=True, default="")

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_products"
        ordering = ["-updated_at"]

    def __str__(self) -> str:
        return self.name


class ProductVariant(UUIDTimeStampedModel):
    """SKU-level variant carrying price, sale price, cost, stock, and options."""

    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name="variants",
    )
    sku = models.CharField(max_length=80, unique=True, db_index=True)
    barcode = models.CharField(max_length=80, blank=True, default="")
    options = models.JSONField(default=dict, blank=True)
    price = models.PositiveIntegerField(default=0)
    sale_price = models.PositiveIntegerField(null=True, blank=True)
    cost = models.PositiveIntegerField(default=0)
    stock = models.PositiveIntegerField(default=0)
    low_stock_threshold = models.PositiveIntegerField(null=True, blank=True)
    image = models.CharField(max_length=500, blank=True, default="")

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_product_variants"
        ordering = ["created_at"]

    def __str__(self) -> str:
        return f"{self.product.name} ({self.sku})"


def compute_product_stock_state(variants: list[ProductVariant]) -> str:
    if not variants:
        return "out_of_stock"
    total_stock = sum(v.stock for v in variants)
    if total_stock <= 0:
        return "out_of_stock"
    if any(
        v.stock <= (v.low_stock_threshold if v.low_stock_threshold is not None else 5)
        for v in variants
    ):
        return "low"
    return "in_stock"


def serialize_variant(variant: ProductVariant) -> dict:
    return {
        "id": str(variant.id),
        "sku": variant.sku,
        "barcode": variant.barcode,
        "options": variant.options if isinstance(variant.options, dict) else {},
        "price": variant.price,
        "salePrice": variant.sale_price,
        "cost": variant.cost,
        "stock": variant.stock,
        "lowStockThreshold": variant.low_stock_threshold,
        "image": variant.image,
    }


def serialize_product(product: Product) -> dict:
    variants = list(product.variants.all())
    return {
        "id": str(product.id),
        "name": product.name,
        "slug": product.slug,
        "description": product.description,
        "category": product.category_name,
        "status": product.status,
        "images": product.images if isinstance(product.images, list) else [],
        "seoTitle": product.seo_title,
        "seoDescription": product.seo_description,
        "seo": {
            "title": product.seo_title,
            "description": product.seo_description,
        },
        "updatedAt": product.updated_at.isoformat() if product.updated_at else None,
        "createdAt": product.created_at.isoformat() if product.created_at else None,
        "variants": [serialize_variant(v) for v in variants],
    }


def _is_safe_image_ref(value: str) -> bool:
    cleaned = str(value or "").strip()
    if not cleaned:
        return False
    lower = cleaned.lower()
    if lower.startswith(("https://", "http://")):
        return True
    if lower.startswith("/") and not lower.startswith("//"):
        return True
    return lower.startswith(
        (
            "data:image/png;",
            "data:image/jpeg;",
            "data:image/jpg;",
            "data:image/webp;",
            "data:image/gif;",
        )
    )


class VariantInputSerializer(serializers.Serializer):
    id = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    sku = serializers.CharField(min_length=1, max_length=80, trim_whitespace=True)
    barcode = serializers.CharField(required=False, allow_blank=True, default="", max_length=80)
    options = serializers.DictField(required=False, default=dict)
    price = serializers.IntegerField(min_value=0, max_value=10_000_000)
    salePrice = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=0,
        max_value=10_000_000,
    )
    cost = serializers.IntegerField(
        required=False, allow_null=True, min_value=0, max_value=10_000_000
    )
    stock = serializers.IntegerField(required=False, min_value=0, max_value=1_000_000, default=0)
    lowStockThreshold = serializers.IntegerField(
        required=False,
        allow_null=True,
        min_value=0,
        max_value=100_000,
    )
    image = serializers.CharField(required=False, allow_blank=True, default="", max_length=500)

    def validate_image(self, value: str) -> str:
        cleaned = str(value or "").strip()
        if cleaned and not _is_safe_image_ref(cleaned):
            raise serializers.ValidationError("Image URL must use a safe https, http, or / path.")
        return cleaned

    def validate(self, attrs: dict) -> dict:
        sale_price = attrs.get("salePrice")
        if sale_price is not None and sale_price >= attrs["price"]:
            raise serializers.ValidationError(
                {"salePrice": "Sale price must be less than regular price."}
            )
        return attrs


class ProductInputSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=140, trim_whitespace=True)
    slug = serializers.CharField(required=False, allow_blank=True, max_length=160)
    description = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=5000
    )
    category = serializers.CharField(
        required=False, allow_blank=True, default="Uncategorized", max_length=80
    )
    status = serializers.ChoiceField(
        choices=ProductStatus.values,
        required=False,
        default=ProductStatus.DRAFT,
    )
    images = serializers.ListField(
        child=serializers.CharField(max_length=2000, allow_blank=True),
        required=False,
        default=list,
        max_length=10,
    )
    seo = serializers.DictField(required=False)
    pricing = serializers.DictField(required=False)
    seoTitle = serializers.CharField(required=False, allow_blank=True, default="", max_length=160)
    seoDescription = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=320
    )
    variants = VariantInputSerializer(many=True, min_length=1)

    def validate_images(self, value: list[str]) -> list[str]:
        cleaned_list: list[str] = []
        for img in value:
            cleaned = str(img or "").strip()
            if not cleaned:
                continue
            if not _is_safe_image_ref(cleaned):
                raise serializers.ValidationError(
                    "Image URLs must use https://, http://, a relative / path, or a raster image."
                )
            cleaned_list.append(cleaned)
        return cleaned_list

    def validate(self, attrs: dict) -> dict:
        seo = attrs.get("seo")
        if isinstance(seo, dict):
            if not attrs.get("seoTitle") and seo.get("title"):
                attrs["seoTitle"] = str(seo["title"]).strip()[:160]
            if not attrs.get("seoDescription") and seo.get("description"):
                attrs["seoDescription"] = str(seo["description"]).strip()[:320]
        return attrs


def _unique_slug(base: str, *, exclude_id=None) -> str:
    slug = slugify_clean(base, fallback="product")
    qs = Product.objects.all()
    if exclude_id is not None:
        qs = qs.exclude(id=exclude_id)
    if not qs.filter(slug=slug).exists():
        return slug
    return f"{slug[:145]}-{secrets.token_hex(3)}"


def list_products_query(query_params) -> dict:
    search = (query_params.get("search") or "").strip().lower()
    category = (query_params.get("category") or "").strip()
    status_filter = (query_params.get("status") or "").strip()
    stock_state = (query_params.get("stockState") or "").strip()
    price_min_raw = query_params.get("priceMin", "")
    price_max_raw = query_params.get("priceMax", "")
    sort_field = (query_params.get("sort") or "updatedAt").strip()
    sort_order = (query_params.get("order") or "desc").strip().lower()
    page, page_size = parse_pagination(query_params, default_page_size=20)

    params = {
        "search": search,
        "category": category,
        "status": status_filter,
        "stockState": stock_state,
        "priceMin": price_min_raw,
        "priceMax": price_max_raw,
        "sort": sort_field,
        "order": sort_order,
        "page": page,
        "pageSize": page_size,
    }

    def _build():
        qs = Product.objects.prefetch_related("variants").all()
        if category:
            qs = qs.filter(category_name=category)
        if status_filter:
            qs = qs.filter(status=status_filter)

        price_min = int(price_min_raw) if str(price_min_raw).isdigit() else None
        price_max = int(price_max_raw) if str(price_max_raw).isdigit() else None

        matched: list[dict] = []
        for product in qs:
            variants = list(product.variants.all())
            if search:
                haystack = (
                    f"{product.name} {product.slug} {' '.join(v.sku for v in variants)}".lower()
                )
                if search not in haystack:
                    continue
            if stock_state and compute_product_stock_state(variants) != stock_state:
                continue
            if price_min is not None and not any(v.price >= price_min for v in variants):
                continue
            if price_max is not None and not any(v.price <= price_max for v in variants):
                continue
            matched.append(serialize_product(product))

        reverse = sort_order != "asc"
        if sort_field == "name":
            matched.sort(key=lambda item: item["name"].lower(), reverse=reverse)
        elif sort_field == "status":
            matched.sort(key=lambda item: item["status"], reverse=reverse)
        elif sort_field == "category":
            matched.sort(key=lambda item: item["category"].lower(), reverse=reverse)
        else:
            matched.sort(key=lambda item: item["updatedAt"] or "", reverse=reverse)

        return paginate_items(matched, page=page, page_size=page_size)

    return cache_get_or_set("products:list", params, _build)


def create_product(*, admin, payload: dict) -> dict:
    slug = _unique_slug(payload.get("slug") or payload["name"])
    skus = [v["sku"].strip() for v in payload["variants"]]
    if len(set(skus)) != len(skus):
        raise EcommerceServiceError(
            "Duplicate SKU detected in submitted variants.", status_code=422
        )
    if ProductVariant.objects.filter(sku__in=skus).exists():
        raise EcommerceServiceError("One or more variant SKUs already exist.", status_code=409)

    try:
        with transaction.atomic():
            product = Product.objects.create(
                name=payload["name"],
                slug=slug,
                description=payload.get("description", ""),
                category_name=payload.get("category") or "Uncategorized",
                status=payload.get("status", ProductStatus.DRAFT),
                images=payload.get("images", []),
                seo_title=payload.get("seoTitle", ""),
                seo_description=payload.get("seoDescription", ""),
            )
            pricing = payload.get("pricing") if isinstance(payload.get("pricing"), dict) else {}
            default_cost = 0
            try:
                if pricing.get("cost") not in (None, ""):
                    default_cost = max(0, int(float(pricing["cost"])))
            except (TypeError, ValueError):
                default_cost = 0

            for v in payload["variants"]:
                ProductVariant.objects.create(
                    product=product,
                    sku=v["sku"].strip(),
                    barcode=v.get("barcode", ""),
                    options=v.get("options") or {},
                    price=v["price"],
                    sale_price=v.get("salePrice"),
                    cost=v["cost"] if v.get("cost") is not None else default_cost,
                    stock=v.get("stock", 0),
                    low_stock_threshold=v.get("lowStockThreshold"),
                    image=v.get("image", ""),
                )
    except IntegrityError as exc:
        raise EcommerceServiceError("Product slug or SKU must be unique.", status_code=409) from exc

    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"created product {product.name}",
        category="catalog",
        reference_code=product.slug,
    )
    return serialize_product(Product.objects.prefetch_related("variants").get(id=product.id))


def update_product(*, admin, product_id, payload: dict) -> dict:
    product = Product.objects.prefetch_related("variants").filter(id=product_id).first()
    if product is None:
        raise EcommerceServiceError("Product not found.", status_code=404)

    slug = slugify_clean(payload.get("slug") or payload["name"], fallback="product")
    if Product.objects.exclude(id=product.id).filter(slug=slug).exists():
        raise EcommerceServiceError("Another product already uses this slug.", status_code=409)

    skus = [v["sku"].strip() for v in payload["variants"]]
    if len(set(skus)) != len(skus):
        raise EcommerceServiceError(
            "Duplicate SKU detected in submitted variants.", status_code=422
        )
    if ProductVariant.objects.exclude(product=product).filter(sku__in=skus).exists():
        raise EcommerceServiceError("One or more SKUs belong to another product.", status_code=409)

    with transaction.atomic():
        product.name = payload["name"]
        product.slug = slug
        product.description = payload.get("description", "")
        product.category_name = payload.get("category") or "Uncategorized"
        product.status = payload.get("status", product.status)
        product.images = payload.get("images", [])
        product.seo_title = payload.get("seoTitle", "")
        product.seo_description = payload.get("seoDescription", "")
        product.save()

        pricing = payload.get("pricing") if isinstance(payload.get("pricing"), dict) else {}
        fallback_cost = None
        try:
            if pricing.get("cost") not in (None, ""):
                fallback_cost = max(0, int(float(pricing["cost"])))
        except (TypeError, ValueError):
            fallback_cost = None

        existing_by_id = {str(v.id): v for v in product.variants.all()}
        kept_ids: set[str] = set()
        for v in payload["variants"]:
            vid = str(v.get("id") or "")
            if vid in existing_by_id:
                var = existing_by_id[vid]
                var.sku = v["sku"].strip()
                var.barcode = v.get("barcode", "")
                var.options = v.get("options") or {}
                var.price = v["price"]
                var.sale_price = v.get("salePrice")
                if v.get("cost") is not None:
                    var.cost = v["cost"]
                elif fallback_cost is not None:
                    var.cost = fallback_cost
                var.stock = v.get("stock", 0)
                if "lowStockThreshold" in v:
                    var.low_stock_threshold = v.get("lowStockThreshold")
                var.image = v.get("image", "")
                var.save()
                kept_ids.add(vid)
            else:
                created_var = ProductVariant.objects.create(
                    product=product,
                    sku=v["sku"].strip(),
                    barcode=v.get("barcode", ""),
                    options=v.get("options") or {},
                    price=v["price"],
                    sale_price=v.get("salePrice"),
                    cost=(
                        v["cost"]
                        if v.get("cost") is not None
                        else (fallback_cost if fallback_cost is not None else 0)
                    ),
                    stock=v.get("stock", 0),
                    low_stock_threshold=v.get("lowStockThreshold"),
                    image=v.get("image", ""),
                )
                kept_ids.add(str(created_var.id))

        product.variants.exclude(id__in=kept_ids).delete()

    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"updated product {product.name}",
        category="catalog",
        reference_code=product.slug,
    )
    return serialize_product(Product.objects.prefetch_related("variants").get(id=product.id))


def duplicate_product(*, admin, product_id) -> dict:
    source = Product.objects.prefetch_related("variants").filter(id=product_id).first()
    if source is None:
        raise EcommerceServiceError("Product not found.", status_code=404)

    suffix = secrets.token_hex(3).upper()
    with transaction.atomic():
        copy = Product.objects.create(
            name=f"Copy of {source.name}"[:140],
            slug=_unique_slug(f"{source.slug}-copy"),
            description=source.description,
            category_name=source.category_name,
            status=ProductStatus.DRAFT,
            images=list(source.images or []),
            seo_title=source.seo_title,
            seo_description=source.seo_description,
        )
        for idx, var in enumerate(source.variants.all(), start=1):
            ProductVariant.objects.create(
                product=copy,
                sku=f"{var.sku[:58]}-COPY-{suffix}-{idx}",
                barcode="",
                options=dict(var.options or {}),
                price=var.price,
                sale_price=var.sale_price,
                cost=var.cost,
                stock=var.stock,
                low_stock_threshold=var.low_stock_threshold,
                image=var.image,
            )

    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"duplicated product {source.name}",
        category="catalog",
        reference_code=copy.slug,
    )
    return serialize_product(Product.objects.prefetch_related("variants").get(id=copy.id))


def delete_product(*, admin, product_id) -> dict:
    product = Product.objects.filter(id=product_id).first()
    if product is None:
        return {"deleted": False}
    name = product.name
    slug = product.slug
    product.delete()
    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"deleted product {name}",
        category="catalog",
        reference_code=slug,
    )
    return {"deleted": True}


def import_products_bulk(*, admin, rows: list[dict]) -> dict:
    if not isinstance(rows, list) or not rows:
        raise EcommerceServiceError("Provide at least one product row to import.", status_code=422)
    if len(rows) > 250:
        raise EcommerceServiceError("Import is capped at 250 rows per request.", status_code=422)

    created_products: list[dict] = []
    with transaction.atomic():
        for row in rows:
            if not isinstance(row, dict):
                continue
            name = str(row.get("name") or "").strip()
            sku = str(row.get("sku") or "").strip()
            if len(name) < 2 or not sku:
                continue
            if ProductVariant.objects.filter(sku=sku).exists():
                sku = f"{sku[:64]}-{secrets.token_hex(2).upper()}"
            try:
                price = max(0, int(float(row.get("price") or 0)))
                cost = max(0, int(float(row.get("cost") or 0)))
                stock = max(0, int(float(row.get("stock") or 0)))
                raw_sale = row.get("salePrice")
                parsed_sale = int(float(raw_sale)) if raw_sale not in ("", None) else None
            except (TypeError, ValueError) as exc:
                raise EcommerceServiceError(
                    f"Invalid numeric value for product SKU '{sku}'.",
                    status_code=422,
                ) from exc
            sale_price = (
                parsed_sale if parsed_sale is not None and 0 <= parsed_sale < price else None
            )
            product = Product.objects.create(
                name=name[:140],
                slug=_unique_slug(str(row.get("slug") or name)),
                description=str(row.get("description") or "")[:5000],
                category_name=str(row.get("category") or "Uncategorized")[:80],
                status=(
                    str(row.get("status") or ProductStatus.DRAFT)
                    if str(row.get("status") or "") in ProductStatus.values
                    else ProductStatus.DRAFT
                ),
                images=[],
            )
            ProductVariant.objects.create(
                product=product,
                sku=sku[:80],
                barcode=str(row.get("barcode") or "")[:80],
                options={
                    "size": str(row.get("size") or "One size")[:40],
                    "color": str(row.get("color") or "Default")[:40],
                },
                price=price,
                sale_price=sale_price,
                cost=cost,
                stock=stock,
                image="",
            )
            created_products.append(
                serialize_product(Product.objects.prefetch_related("variants").get(id=product.id))
            )

    invalidate_ecommerce_cache()
    if created_products:
        log_ecommerce_activity(
            admin=admin,
            action_text=f"imported {len(created_products)} products",
            category="catalog",
        )
    return {"imported": len(created_products), "data": created_products}


class ProductCategoryNamesView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/products/categories"""

    def get(self, _request):
        from apps.ecommerce.sections.categories import Category

        def _build():
            cat_names = set(Category.objects.values_list("name", flat=True))
            prod_cats = set(Product.objects.values_list("category_name", flat=True))
            merged = sorted({c for c in (cat_names | prod_cats) if c})
            return {"categories": merged}

        return Response(
            cache_get_or_set("products:categories", None, _build), status=status.HTTP_200_OK
        )


class ProductListCreateView(ProtectedEcommerceAPIView):
    """GET/POST /api/admin/ecommerce/products"""

    def get(self, request):
        return Response(list_products_query(request.query_params), status=status.HTTP_200_OK)

    def post(self, request):
        serializer = ProductInputSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        try:
            created = create_product(admin=request.user, payload=serializer.validated_data)
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class ProductDetailView(ProtectedEcommerceAPIView):
    """GET/PATCH/DELETE /api/admin/ecommerce/products/<id>"""

    def get(self, _request, product_id):
        product = Product.objects.prefetch_related("variants").filter(id=product_id).first()
        if product is None:
            return Response({"error": "Product not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_product(product), status=status.HTTP_200_OK)

    def patch(self, request, product_id):
        serializer = ProductInputSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        try:
            updated = update_product(
                admin=request.user,
                product_id=product_id,
                payload=serializer.validated_data,
            )
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, product_id):
        return Response(
            delete_product(admin=request.user, product_id=product_id), status=status.HTTP_200_OK
        )


class ProductDuplicateView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/products/<id>/duplicate"""

    def post(self, request, product_id):
        try:
            copy = duplicate_product(admin=request.user, product_id=product_id)
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(copy, status=status.HTTP_201_CREATED)


class ProductImportView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/products/import"""

    def post(self, request):
        rows = request.data.get("rows") if isinstance(request.data, dict) else None
        try:
            result = import_products_bulk(admin=request.user, rows=rows)
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(result, status=status.HTTP_201_CREATED)
