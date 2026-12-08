"""Ecommerce Section: Product Inventory (stock locking, movements ledger, thresholds)."""

from __future__ import annotations

from django.db import models, transaction
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response

from apps.admin_auth.models import AdminUser
from apps.common.models import UUIDTimeStampedModel
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    EcommerceServiceError,
    ProtectedEcommerceAPIView,
    error_response,
    log_ecommerce_activity,
    validation_error_response,
)
from apps.ecommerce.sections.products import Product, ProductVariant

OPEN_RESERVATION_ORDER_STATUSES = (
    "pending",
    "confirmed",
    "packed",
    "shipped",
    "out_for_delivery",
)


class InventorySetting(UUIDTimeStampedModel):
    """Global store inventory policy (singleton keyed by 'default')."""

    key = models.CharField(max_length=32, unique=True, default="default")
    low_stock_threshold = models.PositiveIntegerField(default=10)
    allow_backorders = models.BooleanField(default=False)

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_inventory_settings"

    def __str__(self) -> str:
        return f"InventorySetting(threshold={self.low_stock_threshold})"


class StockMovement(UUIDTimeStampedModel):
    """Immutable ledger of every stock change on a ProductVariant."""

    variant = models.ForeignKey(
        ProductVariant,
        on_delete=models.CASCADE,
        related_name="stock_movements",
    )
    reason = models.CharField(max_length=32, db_index=True)
    change = models.IntegerField()
    balance_after = models.PositiveIntegerField()
    note = models.CharField(max_length=255, blank=True, default="")
    actor_admin = models.ForeignKey(
        AdminUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="stock_movements",
    )
    actor_name = models.CharField(max_length=80, default="System")

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_stock_movements"
        ordering = ["-created_at"]


def get_or_create_inventory_settings() -> InventorySetting:
    setting, _ = InventorySetting.objects.get_or_create(
        key="default",
        defaults={"low_stock_threshold": 10, "allow_backorders": False},
    )
    return setting


def _reserved_quantities_by_sku() -> dict[str, int]:
    from apps.ecommerce.sections.orders import OrderItem

    rows = (
        OrderItem.objects.filter(order__status__in=OPEN_RESERVATION_ORDER_STATUSES)
        .values("sku")
        .annotate(reserved=models.Sum("qty"))
    )
    return {row["sku"]: int(row["reserved"] or 0) for row in rows if row["sku"]}


def _compute_inventory_status(available: int, threshold: int, allow_backorders: bool) -> str:
    if available <= 0:
        return "backorder" if allow_backorders else "out_of_stock"
    if available <= threshold:
        return "low"
    return "in_stock"


def _build_inventory_rows() -> list[dict]:
    setting = get_or_create_inventory_settings()
    reserved_map = _reserved_quantities_by_sku()
    variants = list(
        ProductVariant.objects.select_related("product").order_by("product__name", "sku")
    )
    rows: list[dict] = []
    for var in variants:
        reserved = reserved_map.get(var.sku, 0)
        available = max(0, var.stock - reserved)
        threshold = (
            var.low_stock_threshold
            if var.low_stock_threshold is not None
            else setting.low_stock_threshold
        )
        options = var.options if isinstance(var.options, dict) else {}
        option_parts = [str(v) for v in options.values() if v]
        rows.append(
            {
                "id": str(var.id),
                "productId": str(var.product_id),
                "productName": var.product.name,
                "category": var.product.category_name,
                "variant": " / ".join(option_parts) if option_parts else "Default",
                "sku": var.sku,
                "image": var.image,
                "onHand": var.stock,
                "reserved": reserved,
                "available": available,
                "threshold": threshold,
                "status": _compute_inventory_status(available, threshold, setting.allow_backorders),
                "cost": var.cost,
                "updatedAt": var.product.updated_at.isoformat() if var.product.updated_at else None,
            }
        )
    return rows


def serialize_movement(movement: StockMovement) -> dict:
    return {
        "id": str(movement.id),
        "variantId": str(movement.variant_id),
        "type": movement.reason,
        "change": movement.change,
        "balanceAfter": movement.balance_after,
        "note": movement.note,
        "user": movement.actor_name,
        "date": movement.created_at.isoformat() if movement.created_at else None,
    }


def list_inventory(*, search: str = "", category: str = "", status_filter: str = "") -> dict:
    params = {"search": search, "category": category, "status": status_filter}

    def _build():
        rows = _build_inventory_rows()
        query = search.strip().lower()
        filtered = [
            row
            for row in rows
            if (not query or query in f"{row['productName']} {row['variant']} {row['sku']}".lower())
            and (not category or row["category"] == category)
            and (not status_filter or row["status"] == status_filter)
        ]
        return {"data": filtered, "meta": {"total": len(filtered)}}

    return cache_get_or_set("inventory:list", params, _build)


def get_inventory_summary() -> dict:
    def _build():
        rows = _build_inventory_rows()
        return {
            "totalSkus": len(rows),
            "lowStockCount": sum(1 for row in rows if row["status"] == "low"),
            "outOfStockCount": sum(1 for row in rows if row["status"] == "out_of_stock"),
            "inventoryValue": sum(row["cost"] * row["onHand"] for row in rows),
        }

    return cache_get_or_set("inventory:summary", None, _build)


class InventorySettingsSerializer(serializers.Serializer):
    lowStockThreshold = serializers.IntegerField(required=False, min_value=0, max_value=100_000)
    allowBackorders = serializers.BooleanField(required=False)


class StockAdjustSerializer(serializers.Serializer):
    delta = serializers.IntegerField(required=False, min_value=-100_000, max_value=100_000)
    set = serializers.IntegerField(required=False, min_value=0, max_value=1_000_000)
    reason = serializers.CharField(min_length=2, max_length=32, trim_whitespace=True)
    note = serializers.CharField(required=False, allow_blank=True, default="", max_length=255)


class BulkThresholdRowSerializer(serializers.Serializer):
    variantId = serializers.UUIDField()
    threshold = serializers.IntegerField(min_value=0, max_value=100_000)


class BulkThresholdSerializer(serializers.Serializer):
    rows = BulkThresholdRowSerializer(many=True, min_length=1, max_length=250)


def adjust_variant_stock(
    *,
    admin,
    variant_id,
    reason: str,
    delta: int | None = None,
    set_value: int | None = None,
    note: str = "",
) -> dict:
    if set_value is None and delta is None:
        raise EcommerceServiceError("Provide either delta or set stock quantity.", status_code=422)

    with transaction.atomic():
        variant = (
            ProductVariant.objects.select_for_update()
            .select_related("product")
            .filter(id=variant_id)
            .first()
        )
        if variant is None:
            raise EcommerceServiceError("Variant not found.", status_code=404)

        previous = variant.stock
        next_stock = max(0, set_value) if set_value is not None else max(0, previous + int(delta))
        variant.stock = next_stock
        variant.save(update_fields=["stock", "updated_at"])
        Product.objects.filter(id=variant.product_id).update(updated_at=timezone.now())

        movement = StockMovement.objects.create(
            variant=variant,
            reason=reason,
            change=next_stock - previous,
            balance_after=next_stock,
            note=note,
            actor_admin=admin,
            actor_name=admin.name if admin else "System",
        )

    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"adjusted stock for {variant.sku} ({movement.change:+d} -> {next_stock})",
        category="inventory",
        reference_code=variant.sku,
    )
    return {"updated": True, "data": serialize_movement(movement)}


class InventoryListView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/inventory"""

    def get(self, request):
        data = list_inventory(
            search=request.query_params.get("search", ""),
            category=request.query_params.get("category", ""),
            status_filter=request.query_params.get("status", ""),
        )
        return Response(data, status=status.HTTP_200_OK)


class InventorySummaryView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/inventory/summary"""

    def get(self, _request):
        return Response(get_inventory_summary(), status=status.HTTP_200_OK)


class InventorySettingsView(ProtectedEcommerceAPIView):
    """GET/PATCH /api/admin/ecommerce/inventory/settings"""

    def get(self, _request):
        setting = get_or_create_inventory_settings()
        return Response(
            {
                "lowStockThreshold": setting.low_stock_threshold,
                "allowBackorders": setting.allow_backorders,
            },
            status=status.HTTP_200_OK,
        )

    def patch(self, request):
        serializer = InventorySettingsSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        setting = get_or_create_inventory_settings()
        data = serializer.validated_data
        if "lowStockThreshold" in data:
            setting.low_stock_threshold = data["lowStockThreshold"]
        if "allowBackorders" in data:
            setting.allow_backorders = data["allowBackorders"]
        setting.save(update_fields=["low_stock_threshold", "allow_backorders", "updated_at"])
        invalidate_ecommerce_cache()
        log_ecommerce_activity(
            admin=request.user,
            action_text="updated inventory threshold settings",
            category="inventory",
        )
        return Response(
            {
                "lowStockThreshold": setting.low_stock_threshold,
                "allowBackorders": setting.allow_backorders,
            },
            status=status.HTTP_200_OK,
        )


class InventoryBulkUpdateView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/inventory/bulk-update"""

    def post(self, request):
        serializer = BulkThresholdSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)

        rows = serializer.validated_data["rows"]
        updated = 0
        with transaction.atomic():
            for row in rows:
                changed = ProductVariant.objects.filter(id=row["variantId"]).update(
                    low_stock_threshold=row["threshold"]
                )
                updated += changed

        invalidate_ecommerce_cache()
        return Response(
            {"updated": updated, "skipped": len(rows) - updated},
            status=status.HTTP_200_OK,
        )


class InventoryAdjustView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/inventory/<variant_id>/adjust"""

    def post(self, request, variant_id):
        serializer = StockAdjustSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        try:
            result = adjust_variant_stock(
                admin=request.user,
                variant_id=variant_id,
                reason=data["reason"],
                delta=data.get("delta"),
                set_value=data.get("set"),
                note=data.get("note", ""),
            )
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class StockMovementListView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/inventory/<variant_id>/movements"""

    def get(self, _request, variant_id):
        movements = StockMovement.objects.filter(variant_id=variant_id)[:50]
        return Response(
            {"data": [serialize_movement(m) for m in movements]},
            status=status.HTTP_200_OK,
        )
