"""Ecommerce Section: Order Returns (RMA requests, approval workflow, refund sync)."""

from __future__ import annotations

from django.db import models, transaction
from rest_framework import serializers, status
from rest_framework.response import Response

from apps.common.models import UUIDTimeStampedModel
from apps.dashboard.models import SalesMetricEntry
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    EcommerceServiceError,
    ProtectedEcommerceAPIView,
    create_ecommerce_notification,
    error_response,
    log_ecommerce_activity,
    validation_error_response,
)
from apps.ecommerce.sections.orders import Order, OrderStatus, PaymentStatus


class ReturnStatus(models.TextChoices):
    REQUESTED = "requested", "Requested"
    APPROVED = "approved", "Approved"
    RECEIVED = "received", "Received"
    REFUNDED = "refunded", "Refunded"
    REJECTED = "rejected", "Rejected"


class OrderReturn(UUIDTimeStampedModel):
    """Customer return / exchange request tied to a store Order."""

    code = models.CharField(max_length=32, unique=True, db_index=True)
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="returns")
    status = models.CharField(
        max_length=16,
        choices=ReturnStatus.choices,
        default=ReturnStatus.REQUESTED,
        db_index=True,
    )
    reason = models.CharField(max_length=200)
    amount = models.PositiveIntegerField(default=0)
    item_count = models.PositiveIntegerField(default=1)
    admin_note = models.CharField(max_length=500, blank=True, default="")

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_order_returns"
        ordering = ["-created_at"]


def serialize_order_return(item: OrderReturn) -> dict:
    order = item.order
    return {
        "id": str(item.id),
        "code": item.code,
        "orderId": str(order.id),
        "orderNumber": order.number,
        "requestedAt": item.created_at.isoformat() if item.created_at else None,
        "status": item.status,
        "reason": item.reason,
        "customer": {
            "id": str(order.customer_id) if order.customer_id else "",
            "name": order.customer_name,
            "email": order.customer_email,
            "phone": order.customer_phone,
        },
        "amount": item.amount,
        "itemCount": item.item_count,
        "adminNote": item.admin_note,
    }


class ReturnCreateSerializer(serializers.Serializer):
    orderId = serializers.UUIDField()
    reason = serializers.CharField(min_length=3, max_length=200, trim_whitespace=True)
    amount = serializers.IntegerField(required=False, min_value=0, max_value=100_000_000)
    itemCount = serializers.IntegerField(required=False, min_value=1, max_value=1000)


class ReturnUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ReturnStatus.values)
    adminNote = serializers.CharField(required=False, allow_blank=True, default="", max_length=500)


class OrderReturnListCreateView(ProtectedEcommerceAPIView):
    """GET/POST /api/admin/ecommerce/returns"""

    def get(self, request):
        search = (request.query_params.get("search") or "").strip().lower()
        status_f = (request.query_params.get("status") or "").strip()

        def _build():
            qs = OrderReturn.objects.select_related("order").all()
            if status_f:
                qs = qs.filter(status=status_f)
            rows = []
            for item in qs:
                hay = (
                    f"{item.id} {item.code} {item.order.number} "
                    f"{item.order.customer_name} {item.order.customer_email} {item.reason}"
                ).lower()
                if search and search not in hay:
                    continue
                rows.append(serialize_order_return(item))
            return {"data": rows, "meta": {"total": len(rows)}}

        return Response(
            cache_get_or_set("returns:list", {"search": search, "status": status_f}, _build),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = ReturnCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        order = Order.objects.prefetch_related("items").filter(id=data["orderId"]).first()
        if order is None:
            return error_response(EcommerceServiceError("Order not found.", status_code=404))

        default_items = sum(i.qty for i in order.items.all()) or 1
        code = f"RET-{order.order_seq}-{OrderReturn.objects.filter(order=order).count() + 1}"
        with transaction.atomic():
            ret = OrderReturn.objects.create(
                code=code,
                order=order,
                reason=data["reason"],
                amount=data.get("amount", order.total),
                item_count=data.get("itemCount", default_items),
            )
            SalesMetricEntry.objects.filter(order_number=order.order_seq).update(
                return_requested=True
            )

        create_ecommerce_notification(
            text=f"Return requested · {order.number}",
            category="return",
            severity="warning",
            reference_code=ret.code,
            amount_inr=ret.amount,
        )
        invalidate_ecommerce_cache()
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"logged return request {ret.code}",
            category="orders",
            reference_code=ret.code,
            amount_inr=ret.amount,
        )
        return Response(serialize_order_return(ret), status=status.HTTP_201_CREATED)


class OrderReturnDetailView(ProtectedEcommerceAPIView):
    """GET/PATCH /api/admin/ecommerce/returns/<id>"""

    def get(self, _request, return_id):
        item = OrderReturn.objects.select_related("order").filter(id=return_id).first()
        if item is None:
            return Response({"error": "Return record not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_order_return(item), status=status.HTTP_200_OK)

    def patch(self, request, return_id):
        item = OrderReturn.objects.select_related("order").filter(id=return_id).first()
        if item is None:
            return Response({"error": "Return record not found."}, status=status.HTTP_404_NOT_FOUND)
        serializer = ReturnUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        with transaction.atomic():
            item.status = data["status"]
            item.admin_note = data.get("adminNote", item.admin_note)
            item.save(update_fields=["status", "admin_note", "updated_at"])
            if item.status == ReturnStatus.REFUNDED:
                from apps.ecommerce.sections.invoices import sync_invoice_for_order

                item.order.status = OrderStatus.RETURNED
                item.order.payment_status = PaymentStatus.REFUNDED
                item.order.save(update_fields=["status", "payment_status", "updated_at"])
                sync_invoice_for_order(item.order)
                SalesMetricEntry.objects.filter(order_number=item.order.order_seq).update(
                    status=OrderStatus.RETURNED,
                    return_requested=False,
                )
            elif item.status == ReturnStatus.REJECTED:
                SalesMetricEntry.objects.filter(order_number=item.order.order_seq).update(
                    return_requested=False
                )
        invalidate_ecommerce_cache()
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"updated return {item.code} to {item.status}",
            category="orders",
            reference_code=item.code,
        )
        return Response(serialize_order_return(item), status=status.HTTP_200_OK)
