"""Ecommerce Section: Shipments (fulfillment tracking, couriers, delivery status sync)."""

from __future__ import annotations

from django.db import models
from rest_framework import serializers, status
from rest_framework.response import Response

from apps.common.models import UUIDTimeStampedModel
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    ProtectedEcommerceAPIView,
    log_ecommerce_activity,
    validation_error_response,
)
from apps.ecommerce.sections.orders import Order, OrderStatus


class ShipmentStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    PACKED = "packed", "Packed"
    SHIPPED = "shipped", "Shipped"
    OUT_FOR_DELIVERY = "out_for_delivery", "Out for delivery"
    DELIVERED = "delivered", "Delivered"


class Shipment(UUIDTimeStampedModel):
    """Fulfillment shipment record synchronized with a store Order."""

    code = models.CharField(max_length=32, unique=True, db_index=True)
    order = models.OneToOneField(Order, on_delete=models.CASCADE, related_name="shipment")
    status = models.CharField(
        max_length=24,
        choices=ShipmentStatus.choices,
        default=ShipmentStatus.PENDING,
        db_index=True,
    )
    courier = models.CharField(max_length=80, blank=True, default="")
    tracking_number = models.CharField(max_length=80, blank=True, default="", db_index=True)
    tracking_url = models.CharField(max_length=300, blank=True, default="")
    estimated_date = models.CharField(max_length=32, blank=True, default="")

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_shipments"
        ordering = ["-created_at"]


def sync_shipment_for_order(order: Order) -> Shipment | None:
    """Create or update the Shipment linked to an active Order."""
    if order.status in (OrderStatus.CANCELLED, OrderStatus.RETURNED):
        return Shipment.objects.filter(order=order).first()
    ship_status = order.status if order.status in ShipmentStatus.values else ShipmentStatus.PENDING
    delivery = order.delivery if isinstance(order.delivery, dict) else {}
    shipment, _ = Shipment.objects.update_or_create(
        order=order,
        defaults={
            "code": f"SHP-{order.order_seq}",
            "status": ship_status,
            "courier": str(delivery.get("courier") or "")[:80],
            "tracking_number": str(delivery.get("trackingNumber") or "")[:80],
            "tracking_url": str(delivery.get("trackingUrl") or "")[:300],
            "estimated_date": str(delivery.get("estimatedDate") or "")[:32],
        },
    )
    return shipment


def serialize_shipment(shipment: Shipment) -> dict:
    order = shipment.order
    item_count = sum(i.qty for i in order.items.all())
    return {
        "id": str(shipment.id),
        "code": shipment.code,
        "orderId": str(order.id),
        "orderNumber": order.number,
        "createdAt": shipment.created_at.isoformat() if shipment.created_at else None,
        "status": shipment.status,
        "courier": shipment.courier,
        "trackingNumber": shipment.tracking_number,
        "trackingUrl": shipment.tracking_url,
        "estimatedDate": shipment.estimated_date,
        "customer": {
            "id": str(order.customer_id) if order.customer_id else "",
            "name": order.customer_name,
            "email": order.customer_email,
            "phone": order.customer_phone,
        },
        "shippingAddress": order.shipping_address
        if isinstance(order.shipping_address, dict)
        else {},
        "itemCount": item_count,
    }


class ShipmentUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ShipmentStatus.values, required=False)
    courier = serializers.CharField(required=False, allow_blank=True, max_length=80)
    trackingNumber = serializers.CharField(required=False, allow_blank=True, max_length=80)
    trackingUrl = serializers.CharField(required=False, allow_blank=True, max_length=300)
    estimatedDate = serializers.CharField(required=False, allow_blank=True, max_length=32)

    def validate_trackingUrl(self, value: str) -> str:
        cleaned = value.strip()
        if cleaned and not (cleaned.startswith("https://") or cleaned.startswith("http://")):
            raise serializers.ValidationError("Tracking URL must start with http:// or https://.")
        return cleaned


class ShipmentListView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/shipments"""

    def get(self, request):
        search = (request.query_params.get("search") or "").strip().lower()
        status_f = (request.query_params.get("status") or "").strip()

        def _build():
            qs = Shipment.objects.select_related("order").prefetch_related("order__items").all()
            if status_f:
                qs = qs.filter(status=status_f)
            rows = []
            for shp in qs:
                hay = (
                    f"{shp.id} {shp.code} {shp.order.number} {shp.tracking_number} "
                    f"{shp.courier} {shp.order.customer_name} {shp.order.customer_email}"
                ).lower()
                if search and search not in hay:
                    continue
                rows.append(serialize_shipment(shp))
            return {"data": rows, "meta": {"total": len(rows)}}

        return Response(
            cache_get_or_set("shipments:list", {"search": search, "status": status_f}, _build),
            status=status.HTTP_200_OK,
        )


class ShipmentDetailView(ProtectedEcommerceAPIView):
    """GET/PATCH /api/admin/ecommerce/shipments/<id>"""

    def get(self, _request, shipment_id):
        shp = (
            Shipment.objects.select_related("order")
            .prefetch_related("order__items")
            .filter(id=shipment_id)
            .first()
        )
        if shp is None:
            return Response({"error": "Shipment not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_shipment(shp), status=status.HTTP_200_OK)

    def patch(self, request, shipment_id):
        shp = (
            Shipment.objects.select_related("order")
            .prefetch_related("order__items")
            .filter(id=shipment_id)
            .first()
        )
        if shp is None:
            return Response({"error": "Shipment not found."}, status=status.HTTP_404_NOT_FOUND)
        serializer = ShipmentUpdateSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        if "status" in data:
            shp.status = data["status"]
        if "courier" in data:
            shp.courier = data["courier"]
        if "trackingNumber" in data:
            shp.tracking_number = data["trackingNumber"]
        if "trackingUrl" in data:
            shp.tracking_url = data["trackingUrl"]
        if "estimatedDate" in data:
            shp.estimated_date = data["estimatedDate"]
        shp.save()

        # Keep Order delivery JSON in sync
        shp.order.delivery = {
            "courier": shp.courier,
            "trackingNumber": shp.tracking_number,
            "trackingUrl": shp.tracking_url,
            "estimatedDate": shp.estimated_date,
        }
        shp.order.save(update_fields=["delivery", "updated_at"])

        invalidate_ecommerce_cache()
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"updated shipment {shp.code} ({shp.status})",
            category="orders",
            reference_code=shp.code,
        )
        return Response(serialize_shipment(shp), status=status.HTTP_200_OK)
