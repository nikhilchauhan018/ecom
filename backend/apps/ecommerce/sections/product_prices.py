"""Ecommerce Section: Product Prices (margin metrics, variant pricing, bulk adjustments)."""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response

from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    EcommerceServiceError,
    ProtectedEcommerceAPIView,
    error_response,
    log_ecommerce_activity,
    validation_error_response,
)
from apps.ecommerce.sections.products import Product, ProductVariant


def _discount_percent(price: int, sale_price: int | None) -> int:
    if price <= 0 or sale_price is None or sale_price >= price:
        return 0
    return round(((price - sale_price) / price) * 100)


def _margin_percent(price: int, cost: int, sale_price: int | None) -> int:
    effective = sale_price if (sale_price is not None and sale_price > 0) else price
    if effective <= 0:
        return 0
    return round(((effective - cost) / effective) * 100)


def serialize_price_row(variant: ProductVariant) -> dict:
    product = variant.product
    options = variant.options if isinstance(variant.options, dict) else {}
    option_parts = [str(v) for v in options.values() if v]
    return {
        "id": str(variant.id),
        "productId": str(product.id),
        "productName": product.name,
        "slug": product.slug,
        "category": product.category_name,
        "status": product.status,
        "sku": variant.sku,
        "variantLabel": " / ".join(option_parts) if option_parts else "Default",
        "price": variant.price,
        "salePrice": variant.sale_price,
        "cost": variant.cost,
        "updatedAt": product.updated_at.isoformat() if product.updated_at else None,
    }


def _summarize_prices(rows: list[dict]) -> dict:
    total = len(rows)
    on_sale_rows = [r for r in rows if _discount_percent(r["price"], r["salePrice"]) > 0]
    low_margin_rows = [
        r for r in rows if _margin_percent(r["price"], r["cost"], r["salePrice"]) < 25
    ]
    avg_discount = (
        round(
            sum(_discount_percent(r["price"], r["salePrice"]) for r in on_sale_rows)
            / len(on_sale_rows)
        )
        if on_sale_rows
        else 0
    )
    avg_margin = (
        round(sum(_margin_percent(r["price"], r["cost"], r["salePrice"]) for r in rows) / total)
        if total
        else 0
    )
    avg_price = (
        round(
            sum(
                r["salePrice"]
                if (r["salePrice"] is not None and r["salePrice"] > 0)
                else r["price"]
                for r in rows
            )
            / total
        )
        if total
        else 0
    )
    return {
        "totalVariants": total,
        "onSaleCount": len(on_sale_rows),
        "regularCount": total - len(on_sale_rows),
        "lowMarginCount": len(low_margin_rows),
        "averagePrice": avg_price,
        "averageDiscount": avg_discount,
        "averageMargin": avg_margin,
        "avgMarginPercent": avg_margin,
    }


def list_product_prices(*, search: str = "", category: str = "", discount_filter: str = "") -> dict:
    params = {"search": search, "category": category, "discountFilter": discount_filter}

    def _build():
        variants = list(
            ProductVariant.objects.select_related("product").order_by("-product__updated_at", "sku")
        )
        all_rows = [serialize_price_row(v) for v in variants]
        query = search.strip().lower()
        filtered: list[dict] = []
        for row in all_rows:
            if query:
                searchable = (
                    f"{row['productName']} {row['variantLabel']} {row['sku']} {row['category']}"
                ).lower()
                if query not in searchable:
                    continue
            if category and row["category"] != category:
                continue
            on_sale = _discount_percent(row["price"], row["salePrice"]) > 0
            margin = _margin_percent(row["price"], row["cost"], row["salePrice"])
            if discount_filter == "on_sale" and not on_sale:
                continue
            if discount_filter == "regular" and on_sale:
                continue
            if discount_filter == "low_margin" and margin >= 25:
                continue
            filtered.append(row)

        return {"data": filtered, "summary": _summarize_prices(all_rows)}

    return cache_get_or_set("prices:list", params, _build)


class VariantPriceSerializer(serializers.Serializer):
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

    def validate(self, attrs: dict) -> dict:
        sale_price = attrs.get("salePrice")
        if sale_price is not None and sale_price >= attrs["price"]:
            raise serializers.ValidationError(
                {"salePrice": "Sale price must be less than regular price."}
            )
        return attrs


class BulkPriceAdjustSerializer(serializers.Serializer):
    variantIds = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=250)
    mode = serializers.ChoiceField(
        choices=[
            "increase_price",
            "decrease_price",
            "set_sale_discount",
            "set_sale_percent",
            "clear_sale",
        ]
    )
    percent = serializers.FloatField(required=False, min_value=0, max_value=95, default=0)


def update_variant_price(*, admin, variant_id, payload: dict) -> dict:
    with transaction.atomic():
        variant = (
            ProductVariant.objects.select_for_update()
            .select_related("product")
            .filter(id=variant_id)
            .first()
        )
        if variant is None:
            raise EcommerceServiceError("Variant not found.", status_code=404)

        variant.price = payload["price"]
        variant.sale_price = payload.get("salePrice")
        if payload.get("cost") is not None:
            variant.cost = payload["cost"]
        variant.save(update_fields=["price", "sale_price", "cost", "updated_at"])
        Product.objects.filter(id=variant.product_id).update(updated_at=timezone.now())

    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"updated price for {variant.product.name} ({variant.sku})",
        category="pricing",
        reference_code=variant.sku,
        amount_inr=variant.sale_price or variant.price,
    )
    return serialize_price_row(variant)


def bulk_adjust_prices(*, admin, variant_ids: list, mode: str, percent: float) -> dict:
    factor = max(0.0, min(95.0, float(percent or 0))) / 100.0
    updated_count = 0
    touched_product_ids: set = set()

    with transaction.atomic():
        variants = list(ProductVariant.objects.select_for_update().filter(id__in=variant_ids))
        for var in variants:
            if mode == "increase_price":
                var.price = max(1, round(var.price * (1 + factor)))
                if var.sale_price is not None and var.sale_price >= var.price:
                    var.sale_price = None
            elif mode == "decrease_price":
                var.price = max(1, round(var.price * (1 - factor)))
                if var.sale_price is not None and var.sale_price >= var.price:
                    var.sale_price = None
            elif mode in ("set_sale_discount", "set_sale_percent"):
                discounted = max(1, round(var.price * (1 - factor)))
                var.sale_price = discounted if discounted < var.price else None
            elif mode == "clear_sale":
                var.sale_price = None
            var.save(update_fields=["price", "sale_price", "updated_at"])
            touched_product_ids.add(var.product_id)
            updated_count += 1

        if touched_product_ids:
            Product.objects.filter(id__in=touched_product_ids).update(updated_at=timezone.now())

    invalidate_ecommerce_cache()
    if updated_count:
        log_ecommerce_activity(
            admin=admin,
            action_text=f"bulk adjusted prices for {updated_count} variants ({mode})",
            category="pricing",
        )
    return {"updated": updated_count}


class ProductPriceListView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/prices"""

    def get(self, request):
        data = list_product_prices(
            search=request.query_params.get("search", ""),
            category=request.query_params.get("category", ""),
            discount_filter=request.query_params.get("discountFilter", ""),
        )
        return Response(data, status=status.HTTP_200_OK)


class VariantPriceUpdateView(ProtectedEcommerceAPIView):
    """PATCH /api/admin/ecommerce/prices/<variant_id>"""

    def patch(self, request, variant_id):
        serializer = VariantPriceSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        try:
            updated = update_variant_price(
                admin=request.user,
                variant_id=variant_id,
                payload=serializer.validated_data,
            )
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class BulkPriceAdjustView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/prices/bulk-adjust"""

    def post(self, request):
        serializer = BulkPriceAdjustSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        result = bulk_adjust_prices(
            admin=request.user,
            variant_ids=data["variantIds"],
            mode=data["mode"],
            percent=data.get("percent", 0),
        )
        return Response(result, status=status.HTTP_200_OK)
