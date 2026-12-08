"""Ecommerce Section: Incomplete Orders (abandoned checkout carts & cleanup)."""

from __future__ import annotations

import uuid

from django.db import models, transaction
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
)

MAX_INCOMPLETE_BULK = 200


class IncompleteOrder(UUIDTimeStampedModel):
    """Started checkout that has not been paid or converted into an Order."""

    customer_name = models.CharField(max_length=120, blank=True, default="")
    customer_email = models.EmailField(max_length=140, blank=True, default="", db_index=True)
    items = models.JSONField(default=list, blank=True)
    amount = models.PositiveIntegerField(default=0)

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_incomplete_orders"
        ordering = ["-created_at"]


def serialize_incomplete_order(record: IncompleteOrder) -> dict:
    items = record.items if isinstance(record.items, list) else []
    return {
        "id": str(record.id),
        "customer": {
            "name": record.customer_name,
            "email": record.customer_email,
        },
        "items": items,
        "amount": record.amount,
        "createdAt": record.created_at.isoformat() if record.created_at else None,
    }


class IncompleteOrderBulkDeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(),
        min_length=1,
        max_length=MAX_INCOMPLETE_BULK,
    )


class IncompleteOrderListView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/incomplete-orders"""

    def get(self, request):
        qp = request.query_params
        search = (qp.get("search") or "").strip().lower()
        date_from = (qp.get("dateFrom") or "").strip()
        date_to = (qp.get("dateTo") or "").strip()
        amount_min = qp.get("amountMin", "")
        amount_max = qp.get("amountMax", "")
        sort_field = (qp.get("sort") or "createdAt").strip()
        sort_order = (qp.get("order") or "desc").strip().lower()
        page, page_size = parse_pagination(qp, default_page_size=10)

        def _build():
            min_val = int(amount_min) if str(amount_min).isdigit() else None
            max_val = int(amount_max) if str(amount_max).isdigit() else None
            matched = []
            for rec in IncompleteOrder.objects.all():
                day = rec.created_at.strftime("%Y-%m-%d") if rec.created_at else ""
                if search:
                    hay = f"{rec.id} {rec.customer_name} {rec.customer_email}".lower()
                    if search not in hay:
                        continue
                if date_from and day < date_from:
                    continue
                if date_to and day > date_to:
                    continue
                if min_val is not None and rec.amount < min_val:
                    continue
                if max_val is not None and rec.amount > max_val:
                    continue
                matched.append(serialize_incomplete_order(rec))

            reverse = sort_order != "asc"
            if sort_field == "amount":
                matched.sort(key=lambda r: r["amount"], reverse=reverse)
            elif sort_field == "customer":
                matched.sort(key=lambda r: r["customer"]["name"].lower(), reverse=reverse)
            elif sort_field == "id":
                matched.sort(key=lambda r: r["id"], reverse=reverse)
            else:
                matched.sort(key=lambda r: r["createdAt"] or "", reverse=reverse)

            return paginate_items(matched, page=page, page_size=page_size)

        params = {
            "search": search,
            "dateFrom": date_from,
            "dateTo": date_to,
            "amountMin": amount_min,
            "amountMax": amount_max,
            "sort": sort_field,
            "order": sort_order,
            "page": page,
            "pageSize": page_size,
        }
        return Response(
            cache_get_or_set("incomplete_orders:list", params, _build),
            status=status.HTTP_200_OK,
        )


class IncompleteOrderDetailView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/incomplete-orders/<id>"""

    def get(self, _request, record_id):
        record = IncompleteOrder.objects.filter(id=record_id).first()
        if record is None:
            return Response(
                {"error": "Incomplete order not found."}, status=status.HTTP_404_NOT_FOUND
            )
        return Response(serialize_incomplete_order(record), status=status.HTTP_200_OK)


class IncompleteOrderBulkDeleteView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/incomplete-orders/bulk-delete"""

    def post(self, request):
        serializer = IncompleteOrderBulkDeleteSerializer(data=request.data)
        if not serializer.is_valid():
            return error_response(
                EcommerceServiceError(
                    "Invalid selection.", status_code=422, code="invalid_selection"
                )
            )
        deleted: list[str] = []
        failed: list[dict] = []
        with transaction.atomic():
            for raw_id in dict.fromkeys(serializer.validated_data["ids"]):
                try:
                    parsed = uuid.UUID(raw_id)
                except ValueError:
                    failed.append({"id": raw_id, "code": "not_found"})
                    continue
                rec = IncompleteOrder.objects.filter(id=parsed).first()
                if rec is None:
                    failed.append({"id": raw_id, "code": "not_found"})
                else:
                    rec.delete()
                    deleted.append(raw_id)
        if deleted:
            invalidate_ecommerce_cache(include_dashboard=False)
            log_ecommerce_activity(
                admin=request.user,
                action_text=f"deleted {len(deleted)} incomplete order(s)",
                category="orders",
            )
        return Response({"deleted": deleted, "failed": failed}, status=status.HTTP_200_OK)
