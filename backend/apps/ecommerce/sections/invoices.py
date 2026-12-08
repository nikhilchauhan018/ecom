"""Ecommerce Section: Invoices (GST billing records synced with Orders)."""

from __future__ import annotations

from django.db import models
from rest_framework import status
from rest_framework.response import Response

from apps.common.models import UUIDTimeStampedModel
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import ProtectedEcommerceAPIView, log_ecommerce_activity
from apps.ecommerce.sections.orders import Order, PaymentStatus


class InvoiceStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    PAID = "paid", "Paid"
    REFUNDED = "refunded", "Refunded"


class Invoice(UUIDTimeStampedModel):
    """Billing invoice auto-generated and kept in sync with an Order."""

    code = models.CharField(max_length=32, unique=True, db_index=True)
    order = models.OneToOneField(Order, on_delete=models.CASCADE, related_name="invoice")
    status = models.CharField(
        max_length=16,
        choices=InvoiceStatus.choices,
        default=InvoiceStatus.PENDING,
        db_index=True,
    )

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_invoices"
        ordering = ["-created_at"]


def _derive_invoice_status(payment_status: str) -> str:
    if payment_status in (PaymentStatus.REFUNDED, PaymentStatus.PARTIALLY_REFUNDED):
        return InvoiceStatus.REFUNDED
    if payment_status == PaymentStatus.COMPLETED:
        return InvoiceStatus.PAID
    return InvoiceStatus.PENDING


def sync_invoice_for_order(order: Order) -> Invoice:
    invoice, _ = Invoice.objects.update_or_create(
        order=order,
        defaults={
            "code": f"INV-{order.order_seq}",
            "status": _derive_invoice_status(order.payment_status),
        },
    )
    return invoice


def serialize_invoice(invoice: Invoice) -> dict:
    order = invoice.order
    items = [
        {
            "id": str(item.id),
            "productId": item.product_id_ref,
            "name": item.name,
            "image": item.image,
            "variant": item.variant,
            "sku": item.sku,
            "qty": item.qty,
            "unitPrice": item.unit_price,
            "total": item.total,
        }
        for item in order.items.all()
    ]
    return {
        "id": str(invoice.id),
        "code": invoice.code,
        "orderId": str(order.id),
        "orderNumber": order.number,
        "issueDate": invoice.created_at.isoformat() if invoice.created_at else None,
        "status": invoice.status,
        "customer": {
            "id": str(order.customer_id) if order.customer_id else "",
            "name": order.customer_name,
            "email": order.customer_email,
            "phone": order.customer_phone,
        },
        "billingAddress": order.billing_address if isinstance(order.billing_address, dict) else {},
        "shippingAddress": order.shipping_address
        if isinstance(order.shipping_address, dict)
        else {},
        "paymentMethod": {
            "code": order.payment_method_code,
            "label": order.payment_method_label,
        },
        "items": items,
        "amounts": {
            "subtotal": order.subtotal,
            "discount": order.discount,
            "shipping": order.shipping,
            "tax": order.tax,
            "total": order.total,
        },
        "itemCount": sum(i["qty"] for i in items),
    }


class InvoiceListView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/invoices"""

    def get(self, request):
        search = (request.query_params.get("search") or "").strip().lower()
        status_f = (request.query_params.get("status") or "").strip()

        def _build():
            qs = Invoice.objects.select_related("order").prefetch_related("order__items").all()
            if status_f:
                qs = qs.filter(status=status_f)
            rows = []
            for inv in qs:
                hay = (
                    f"{inv.id} {inv.code} {inv.order.number} "
                    f"{inv.order.customer_name} {inv.order.customer_email}"
                ).lower()
                if search and search not in hay:
                    continue
                rows.append(serialize_invoice(inv))
            return {"data": rows, "meta": {"total": len(rows)}}

        return Response(
            cache_get_or_set("invoices:list", {"search": search, "status": status_f}, _build),
            status=status.HTTP_200_OK,
        )


class InvoiceDetailView(ProtectedEcommerceAPIView):
    """GET/DELETE /api/admin/ecommerce/invoices/<id>"""

    def get(self, _request, invoice_id):
        inv = (
            Invoice.objects.select_related("order")
            .prefetch_related("order__items")
            .filter(id=invoice_id)
            .first()
        )
        if inv is None:
            return Response({"error": "Invoice not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_invoice(inv), status=status.HTTP_200_OK)

    def delete(self, request, invoice_id):
        inv = Invoice.objects.filter(id=invoice_id).first()
        if inv is None:
            return Response({"deleted": False}, status=status.HTTP_200_OK)
        code = inv.code
        inv.delete()
        invalidate_ecommerce_cache(include_dashboard=False)
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"deleted invoice {code}",
            category="orders",
            reference_code=code,
        )
        return Response({"deleted": True}, status=status.HTTP_200_OK)
