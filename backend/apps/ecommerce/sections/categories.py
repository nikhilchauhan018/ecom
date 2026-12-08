"""Ecommerce Section: Product Categories (hierarchical tree, CRUD, safety checks)."""

from __future__ import annotations

from django.db import IntegrityError, models
from rest_framework import serializers, status
from rest_framework.response import Response

from apps.common.models import UUIDTimeStampedModel
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    EcommerceServiceError,
    ProtectedEcommerceAPIView,
    error_response,
    log_ecommerce_activity,
    slugify_clean,
    validation_error_response,
)


class CategoryStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    DRAFT = "draft", "Draft"


class Category(UUIDTimeStampedModel):
    """Hierarchical storefront category with optional parent category."""

    name = models.CharField(max_length=80)
    slug = models.SlugField(max_length=120, unique=True, db_index=True)
    description = models.TextField(blank=True, default="")
    parent = models.ForeignKey(
        "self",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="children",
    )
    status = models.CharField(
        max_length=16,
        choices=CategoryStatus.choices,
        default=CategoryStatus.ACTIVE,
        db_index=True,
    )

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_categories"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


def serialize_category(category: Category, *, depth: int = 0, product_count: int = 0) -> dict:
    return {
        "id": str(category.id),
        "name": category.name,
        "slug": category.slug,
        "description": category.description,
        "parentId": str(category.parent_id) if category.parent_id else None,
        "status": category.status,
        "productCount": product_count,
        "depth": depth,
        "createdAt": category.created_at.isoformat() if category.created_at else None,
        "updatedAt": category.updated_at.isoformat() if category.updated_at else None,
    }


class CategoryInputSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80, trim_whitespace=True)
    slug = serializers.CharField(required=False, allow_blank=True, max_length=120)
    description = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=500
    )
    parentId = serializers.UUIDField(required=False, allow_null=True, default=None)
    status = serializers.ChoiceField(
        choices=CategoryStatus.values,
        required=False,
        default=CategoryStatus.ACTIVE,
    )

    def to_internal_value(self, data):
        if isinstance(data, dict) and data.get("parentId") == "":
            data = {**data, "parentId": None}
        return super().to_internal_value(data)


def _product_counts_by_category_name() -> dict[str, int]:
    from apps.ecommerce.sections.products import Product

    rows = Product.objects.values("category_name").annotate(cnt=models.Count("id"))
    return {row["category_name"].lower(): row["cnt"] for row in rows if row["category_name"]}


def list_categories_tree(*, search: str = "", status_filter: str = "", parent_id: str = "") -> dict:
    params = {"search": search, "status": status_filter, "parentId": parent_id}

    def _build():
        all_categories = list(Category.objects.all().order_by("name"))
        counts = _product_counts_by_category_name()
        query = search.strip().lower()

        matching_ids: set[str] = set()
        for cat in all_categories:
            if query and query not in f"{cat.name} {cat.slug}".lower():
                continue
            if status_filter and cat.status != status_filter:
                continue
            if parent_id and str(cat.parent_id or "") != parent_id:
                continue
            matching_ids.add(str(cat.id))

        by_parent: dict[str | None, list[Category]] = {}
        for cat in all_categories:
            key = str(cat.parent_id) if cat.parent_id else None
            by_parent.setdefault(key, []).append(cat)

        ordered: list[dict] = []
        visited: set[str] = set()

        def _append(pid: str | None, depth: int):
            for cat in by_parent.get(pid, []):
                cid = str(cat.id)
                if cid in visited:
                    continue
                if cid in matching_ids:
                    visited.add(cid)
                    ordered.append(
                        serialize_category(
                            cat,
                            depth=depth,
                            product_count=counts.get(cat.name.lower(), 0),
                        )
                    )
                _append(cid, depth + 1)

        root_parent = parent_id or None
        _append(root_parent, 0)

        # Include any matching child whose parent did not match the filter
        for cat in all_categories:
            cid = str(cat.id)
            if cid in matching_ids and cid not in visited:
                visited.add(cid)
                ordered.append(
                    serialize_category(
                        cat,
                        depth=0,
                        product_count=counts.get(cat.name.lower(), 0),
                    )
                )

        return {"data": ordered, "meta": {"total": len(ordered)}}

    return cache_get_or_set("categories:list", params, _build)


def _validate_parent(parent_id, *, self_id=None) -> Category | None:
    if not parent_id:
        return None
    if self_id and str(parent_id) == str(self_id):
        raise EcommerceServiceError("A category cannot be its own parent.", status_code=422)
    parent = Category.objects.filter(id=parent_id).first()
    if parent is None:
        raise EcommerceServiceError("Selected parent category does not exist.", status_code=404)
    # Prevent circular ancestor chain
    cursor = parent
    while cursor is not None:
        if self_id and str(cursor.id) == str(self_id):
            raise EcommerceServiceError("Circular parent category relationship.", status_code=422)
        cursor = cursor.parent
    return parent


def create_category(*, admin, payload: dict) -> dict:
    parent = _validate_parent(payload.get("parentId"))
    slug = slugify_clean(payload.get("slug") or payload["name"], fallback="category")
    if Category.objects.filter(slug=slug).exists():
        raise EcommerceServiceError(
            "A category with this slug already exists.",
            status_code=409,
        )
    try:
        cat = Category.objects.create(
            name=payload["name"],
            slug=slug,
            description=payload.get("description", ""),
            parent=parent,
            status=payload.get("status", CategoryStatus.ACTIVE),
        )
    except IntegrityError as exc:
        raise EcommerceServiceError("Category slug must be unique.", status_code=409) from exc

    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"created category {cat.name}",
        category="catalog",
        reference_code=cat.slug,
    )
    return serialize_category(cat, product_count=0)


def update_category(*, admin, category_id, payload: dict) -> dict:
    cat = Category.objects.filter(id=category_id).first()
    if cat is None:
        raise EcommerceServiceError("Category not found.", status_code=404)

    parent = _validate_parent(payload.get("parentId"), self_id=cat.id)
    slug = slugify_clean(payload.get("slug") or payload["name"], fallback="category")
    if Category.objects.exclude(id=cat.id).filter(slug=slug).exists():
        raise EcommerceServiceError("A category with this slug already exists.", status_code=409)

    cat.name = payload["name"]
    cat.slug = slug
    cat.description = payload.get("description", "")
    cat.parent = parent
    cat.status = payload.get("status", cat.status)
    cat.save(update_fields=["name", "slug", "description", "parent", "status", "updated_at"])

    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"updated category {cat.name}",
        category="catalog",
        reference_code=cat.slug,
    )
    counts = _product_counts_by_category_name()
    return serialize_category(cat, product_count=counts.get(cat.name.lower(), 0))


def delete_category(*, admin, category_id) -> dict:
    cat = Category.objects.filter(id=category_id).first()
    if cat is None:
        return {"deleted": False, "reason": "Category not found."}

    counts = _product_counts_by_category_name()
    if counts.get(cat.name.lower(), 0) > 0:
        return {"deleted": False, "reason": "Category contains products."}

    if Category.objects.filter(parent_id=cat.id).exists():
        return {"deleted": False, "reason": "Category contains child categories."}

    name = cat.name
    slug = cat.slug
    cat.delete()
    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"deleted category {name}",
        category="catalog",
        reference_code=slug,
    )
    return {"deleted": True}


class CategoryListCreateView(ProtectedEcommerceAPIView):
    """GET/POST /api/admin/ecommerce/categories"""

    def get(self, request):
        data = list_categories_tree(
            search=request.query_params.get("search", ""),
            status_filter=request.query_params.get("status", ""),
            parent_id=request.query_params.get("parentId", ""),
        )
        return Response(data, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = CategoryInputSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        try:
            created = create_category(admin=request.user, payload=serializer.validated_data)
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class CategoryDetailView(ProtectedEcommerceAPIView):
    """GET/PATCH/DELETE /api/admin/ecommerce/categories/<id>"""

    def get(self, _request, category_id):
        cat = Category.objects.filter(id=category_id).first()
        if cat is None:
            return Response({"error": "Category not found."}, status=status.HTTP_404_NOT_FOUND)
        counts = _product_counts_by_category_name()
        return Response(
            serialize_category(cat, product_count=counts.get(cat.name.lower(), 0)),
            status=status.HTTP_200_OK,
        )

    def patch(self, request, category_id):
        serializer = CategoryInputSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        try:
            updated = update_category(
                admin=request.user,
                category_id=category_id,
                payload=serializer.validated_data,
            )
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, category_id):
        result = delete_category(admin=request.user, category_id=category_id)
        return Response(result, status=status.HTTP_200_OK)
