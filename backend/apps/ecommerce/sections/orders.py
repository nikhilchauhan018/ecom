"""Ecommerce Section: Orders (workflow engine, bulk ops, refunds, notes, Dashboard sync)."""

from __future__ import annotations

import uuid

from django.db import models, transaction
from django.utils import timezone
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
    paginate_items,
    parse_pagination,
    validation_error_response,
)
from apps.ecommerce.sections.customers import Customer, upsert_customer_from_order
from apps.ecommerce.sections.products import Product, ProductVariant

PAYMENT_METHODS = [
    {"code": "cod", "label": "Cash on delivery (COD)"},
    {"code": "upi", "label": "UPI"},
    {"code": "bank_transfer", "label": "Bank transfer"},
    {"code": "razorpay", "label": "Razorpay"},
    {"code": "stripe", "label": "Stripe"},
]
PAYMENT_METHOD_LABELS = {m["code"]: m["label"] for m in PAYMENT_METHODS}

ORDER_FLOW = ["pending", "confirmed", "packed", "shipped", "out_for_delivery", "delivered"]
CANCELLABLE_STATUSES = {"pending", "confirmed", "packed"}
DELETABLE_STATUSES = {"pending", "cancelled"}
ALL_ORDER_STATUSES = set(ORDER_FLOW) | {"cancelled", "returned"}
PAYMENT_STATUSES = {"pending", "completed", "failed", "refunded", "partially_refunded"}
MAX_BULK = 200


class OrderStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    CONFIRMED = "confirmed", "Confirmed"
    PACKED = "packed", "Packed"
    SHIPPED = "shipped", "Shipped"
    OUT_FOR_DELIVERY = "out_for_delivery", "Out for delivery"
    DELIVERED = "delivered", "Delivered"
    CANCELLED = "cancelled", "Cancelled"
    RETURNED = "returned", "Returned"


class PaymentStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    COMPLETED = "completed", "Completed"
    FAILED = "failed", "Failed"
    REFUNDED = "refunded", "Refunded"
    PARTIALLY_REFUNDED = "partially_refunded", "Partially refunded"


class Order(UUIDTimeStampedModel):
    """Transactional store order driving Invoices, Shipments, Inventory, and Dashboard KPIs."""

    order_seq = models.PositiveIntegerField(unique=True, db_index=True)
    number = models.CharField(max_length=32, unique=True, db_index=True)
    customer = models.ForeignKey(
        Customer,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="orders",
    )
    customer_name = models.CharField(max_length=120)
    customer_email = models.EmailField(max_length=140, db_index=True)
    customer_phone = models.CharField(max_length=32, blank=True, default="")
    status = models.CharField(
        max_length=24,
        choices=OrderStatus.choices,
        default=OrderStatus.PENDING,
        db_index=True,
    )
    payment_status = models.CharField(
        max_length=24,
        choices=PaymentStatus.choices,
        default=PaymentStatus.PENDING,
        db_index=True,
    )
    payment_method_code = models.CharField(max_length=32, default="cod", db_index=True)
    payment_method_label = models.CharField(max_length=80, default="Cash on delivery (COD)")
    currency = models.CharField(max_length=8, default="INR")
    subtotal = models.PositiveIntegerField(default=0)
    discount = models.PositiveIntegerField(default=0)
    shipping = models.PositiveIntegerField(default=0)
    tax = models.PositiveIntegerField(default=0)
    total = models.PositiveIntegerField(default=0)
    shipping_address = models.JSONField(default=dict, blank=True)
    billing_address = models.JSONField(default=dict, blank=True)
    delivery = models.JSONField(default=dict, blank=True)
    notes = models.JSONField(default=list, blank=True)
    history = models.JSONField(default=list, blank=True)

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_orders"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.number} ({self.status})"


class OrderItem(UUIDTimeStampedModel):
    """Line item belonging to an Order."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product_id_ref = models.CharField(max_length=80, blank=True, default="")
    name = models.CharField(max_length=140)
    category_name = models.CharField(max_length=80, blank=True, default="General")
    image = models.CharField(max_length=500, blank=True, default="")
    variant = models.CharField(max_length=120, blank=True, default="")
    sku = models.CharField(max_length=80, blank=True, default="", db_index=True)
    qty = models.PositiveIntegerField(default=1)
    unit_price = models.PositiveIntegerField(default=0)
    total = models.PositiveIntegerField(default=0)

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_order_items"
        ordering = ["created_at"]


def allowed_next_statuses(current: str) -> list[str]:
    if current in ORDER_FLOW:
        next_list = ORDER_FLOW[ORDER_FLOW.index(current) + 1 :]
    else:
        next_list = []
    if current in CANCELLABLE_STATUSES:
        next_list.append("cancelled")
    if current == "delivered":
        next_list.append("returned")
    return next_list


def can_transition(current: str, target: str) -> bool:
    return target in allowed_next_statuses(current)


def can_delete_order(order_status: str) -> bool:
    return order_status in DELETABLE_STATUSES


def _next_order_sequence() -> int:
    last = Order.objects.aggregate(max_seq=models.Max("order_seq"))["max_seq"] or 1000
    return int(last) + 1


def serialize_order(order: Order) -> dict:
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
        "id": str(order.id),
        "number": order.number,
        "createdAt": order.created_at.isoformat() if order.created_at else None,
        "status": order.status,
        "paymentStatus": order.payment_status,
        "paymentMethod": {
            "code": order.payment_method_code,
            "label": order.payment_method_label,
        },
        "currency": order.currency,
        "customer": {
            "id": str(order.customer_id) if order.customer_id else "",
            "name": order.customer_name,
            "email": order.customer_email,
            "phone": order.customer_phone,
        },
        "items": items,
        "amounts": {
            "subtotal": order.subtotal,
            "discount": order.discount,
            "shipping": order.shipping,
            "tax": order.tax,
            "total": order.total,
        },
        "shippingAddress": order.shipping_address
        if isinstance(order.shipping_address, dict)
        else {},
        "billingAddress": order.billing_address if isinstance(order.billing_address, dict) else {},
        "delivery": order.delivery if isinstance(order.delivery, dict) else {},
        "notes": order.notes if isinstance(order.notes, list) else [],
        "history": order.history if isinstance(order.history, list) else [],
    }


def _sync_order_downstream(order: Order) -> None:
    """Keep Dashboard SalesMetricEntry, Invoice, and Shipment synchronized with Order."""
    from apps.ecommerce.sections.invoices import sync_invoice_for_order
    from apps.ecommerce.sections.shipments import sync_shipment_for_order

    items = list(order.items.all())
    first_item = items[0] if items else None
    total_qty = sum(i.qty for i in items) or 1

    payment_display = (
        "COD"
        if order.payment_method_code == "cod"
        else ("UPI" if order.payment_method_code == "upi" else order.payment_method_label[:32])
    )

    SalesMetricEntry.objects.update_or_create(
        order_number=order.order_seq,
        defaults={
            "customer_name": order.customer_name[:100],
            "customer_email": order.customer_email,
            "primary_product_name": (first_item.name if first_item else "Store Order")[:140],
            "primary_category": (first_item.category_name if first_item else "General")[:60],
            "items_count": total_qty,
            "subtotal_inr": order.subtotal,
            "discount_inr": order.discount,
            "total_inr": order.total,
            "payment_method": payment_display,
            "status": order.status,
            "return_requested": order.status == OrderStatus.RETURNED,
            "occurred_at": order.created_at or timezone.now(),
        },
    )
    sync_invoice_for_order(order)
    sync_shipment_for_order(order)
    from apps.payments.services import sync_transaction_for_order

    sync_transaction_for_order(order)


def _parse_non_negative_int(value, *, default: int = 0) -> int:
    if value in (None, ""):
        return default
    try:
        return max(0, round(float(value)))
    except (TypeError, ValueError) as exc:
        raise EcommerceServiceError(
            "Numeric order amounts must be valid numbers.",
            status_code=422,
            code="invalid_order",
        ) from exc


def create_order(*, admin, payload: dict) -> dict:
    customer_data = payload.get("customer") or {}
    items_data = payload.get("items") or []
    cust_name = str(customer_data.get("name") or "").strip()
    cust_email = str(customer_data.get("email") or "").strip().lower()
    cust_phone = str(customer_data.get("phone") or "").strip()

    if not cust_name or not cust_email or not isinstance(items_data, list) or len(items_data) == 0:
        raise EcommerceServiceError(
            "An order needs a customer name, an email, and at least one item.",
            status_code=422,
            code="invalid_order",
        )

    pm_raw = payload.get("paymentMethod")
    if isinstance(pm_raw, dict):
        pm_code = str(pm_raw.get("code") or "cod").strip().lower()
        pm_label = str(pm_raw.get("label") or PAYMENT_METHOD_LABELS.get(pm_code, "COD"))
    else:
        pm_code = str(pm_raw or "cod").strip().lower()
        pm_label = PAYMENT_METHOD_LABELS.get(pm_code, "Cash on delivery (COD)")

    amounts = payload.get("amounts") if isinstance(payload.get("amounts"), dict) else {}
    computed_items = []
    subtotal = 0
    for item in items_data:
        if not isinstance(item, dict):
            continue
        qty = max(1, _parse_non_negative_int(item.get("qty"), default=1))
        unit_price = _parse_non_negative_int(item.get("unitPrice"), default=0)
        line_total = _parse_non_negative_int(
            item.get("total") if item.get("total") is not None else qty * unit_price,
            default=qty * unit_price,
        )
        subtotal += line_total
        sku = str(item.get("sku") or "").strip()
        category_name = "General"
        if sku:
            var = ProductVariant.objects.select_related("product").filter(sku=sku).first()
            if var is not None:
                category_name = var.product.category_name or "General"
        computed_items.append(
            {
                "product_id_ref": str(item.get("productId") or "")[:80],
                "name": str(item.get("name") or "Product")[:140],
                "category_name": category_name[:80],
                "image": str(item.get("image") or "")[:500],
                "variant": str(item.get("variant") or "")[:120],
                "sku": sku[:80],
                "qty": qty,
                "unit_price": unit_price,
                "total": line_total,
            }
        )

    discount = _parse_non_negative_int(amounts.get("discount"), default=0)
    shipping = _parse_non_negative_int(amounts.get("shipping"), default=0)
    tax = _parse_non_negative_int(amounts.get("tax"), default=0)
    total = max(0, subtotal - discount + shipping + tax)

    payment_status = str(payload.get("paymentStatus") or PaymentStatus.PENDING)
    if payment_status not in PAYMENT_STATUSES:
        payment_status = PaymentStatus.PENDING

    now_iso = timezone.now().isoformat()
    actor_label = admin.name if admin else "System"

    with transaction.atomic():
        seq = _next_order_sequence()
        customer = upsert_customer_from_order(
            name=cust_name,
            email=cust_email,
            phone=cust_phone,
            amount_inr=total,
        )
        order = Order.objects.create(
            order_seq=seq,
            number=f"ORD-{seq}",
            customer=customer,
            customer_name=cust_name[:120],
            customer_email=cust_email[:140],
            customer_phone=cust_phone[:32],
            status=OrderStatus.PENDING,
            payment_status=payment_status,
            payment_method_code=pm_code[:32],
            payment_method_label=pm_label[:80],
            currency=str(payload.get("currency") or "INR")[:8],
            subtotal=subtotal,
            discount=discount,
            shipping=shipping,
            tax=tax,
            total=total,
            shipping_address=payload.get("shippingAddress")
            if isinstance(payload.get("shippingAddress"), dict)
            else {},
            billing_address=payload.get("billingAddress")
            if isinstance(payload.get("billingAddress"), dict)
            else {},
            delivery=payload.get("delivery") if isinstance(payload.get("delivery"), dict) else {},
            notes=payload.get("notes") if isinstance(payload.get("notes"), list) else [],
            history=[
                {"status": "pending", "note": "Order created", "by": actor_label, "at": now_iso}
            ],
        )
        for line in computed_items:
            OrderItem.objects.create(order=order, **line)

        _sync_order_downstream(order)

    create_ecommerce_notification(
        text=f"New order {order.number}",
        category="order",
        severity="info",
        reference_code=order.number,
        amount_inr=order.total,
    )
    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"created order {order.number}",
        category="orders",
        reference_code=order.number,
        amount_inr=order.total,
    )
    return serialize_order(Order.objects.prefetch_related("items").get(id=order.id))


def update_order_fields(*, admin, order_id, payload: dict) -> dict:
    order = Order.objects.prefetch_related("items").filter(id=order_id).first()
    if order is None:
        raise EcommerceServiceError("Order not found.", status_code=404, code="not_found")

    with transaction.atomic():
        if isinstance(payload.get("customer"), dict):
            cust = payload["customer"]
            if cust.get("name"):
                order.customer_name = str(cust["name"]).strip()[:120]
            if cust.get("email"):
                order.customer_email = str(cust["email"]).strip().lower()[:140]
            if cust.get("phone") is not None:
                order.customer_phone = str(cust["phone"]).strip()[:32]

        if payload.get("paymentStatus") in PAYMENT_STATUSES:
            order.payment_status = payload["paymentStatus"]

        if isinstance(payload.get("paymentMethod"), dict):
            code = str(payload["paymentMethod"].get("code") or order.payment_method_code)
            order.payment_method_code = code[:32]
            order.payment_method_label = str(
                payload["paymentMethod"].get("label") or PAYMENT_METHOD_LABELS.get(code, code)
            )[:80]

        if isinstance(payload.get("shippingAddress"), dict):
            order.shipping_address = payload["shippingAddress"]
        if isinstance(payload.get("billingAddress"), dict):
            order.billing_address = payload["billingAddress"]
        if isinstance(payload.get("delivery"), dict):
            order.delivery = payload["delivery"]
        if isinstance(payload.get("notes"), list):
            order.notes = payload["notes"]

        if isinstance(payload.get("items"), list) and payload["items"]:
            order.items.all().delete()
            subtotal = 0
            for item in payload["items"]:
                if not isinstance(item, dict):
                    continue
                qty = max(1, _parse_non_negative_int(item.get("qty"), default=1))
                unit_price = _parse_non_negative_int(item.get("unitPrice"), default=0)
                line_total = _parse_non_negative_int(
                    item.get("total") if item.get("total") is not None else qty * unit_price,
                    default=qty * unit_price,
                )
                subtotal += line_total
                sku = str(item.get("sku") or "").strip()
                category_name = "General"
                if sku:
                    var = ProductVariant.objects.select_related("product").filter(sku=sku).first()
                    if var is not None:
                        category_name = var.product.category_name or "General"
                OrderItem.objects.create(
                    order=order,
                    product_id_ref=str(item.get("productId") or "")[:80],
                    name=str(item.get("name") or "Product")[:140],
                    category_name=category_name[:80],
                    image=str(item.get("image") or "")[:500],
                    variant=str(item.get("variant") or "")[:120],
                    sku=sku[:80],
                    qty=qty,
                    unit_price=unit_price,
                    total=line_total,
                )
            order.subtotal = subtotal

        if isinstance(payload.get("amounts"), dict):
            amounts = payload["amounts"]
            if amounts.get("discount") is not None:
                order.discount = _parse_non_negative_int(amounts["discount"], default=0)
            if amounts.get("shipping") is not None:
                order.shipping = _parse_non_negative_int(amounts["shipping"], default=0)
            if amounts.get("tax") is not None:
                order.tax = _parse_non_negative_int(amounts["tax"], default=0)
        order.total = max(0, order.subtotal - order.discount + order.shipping + order.tax)
        order.save()
        _sync_order_downstream(order)

    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"updated order {order.number}",
        category="orders",
        reference_code=order.number,
    )
    return serialize_order(Order.objects.prefetch_related("items").get(id=order.id))


def transition_order_status(*, admin, order_id, target_status: str, note: str = "") -> dict:
    if target_status not in ALL_ORDER_STATUSES:
        raise EcommerceServiceError("Unknown status.", status_code=422, code="invalid_status")

    with transaction.atomic():
        order = Order.objects.select_for_update().filter(id=order_id).first()
        if order is None:
            raise EcommerceServiceError("Order not found.", status_code=404, code="not_found")
        if not can_transition(order.status, target_status):
            raise EcommerceServiceError(
                "Status change not allowed from the current status.",
                status_code=422,
                code="invalid_transition",
            )
        history = list(order.history or [])
        history.append(
            {
                "status": target_status,
                "note": str(note or "")[:500],
                "by": admin.name if admin else "System",
                "at": timezone.now().isoformat(),
            }
        )
        order.status = target_status
        order.history = history
        if (
            target_status in (OrderStatus.CANCELLED, OrderStatus.RETURNED)
            and order.payment_status == PaymentStatus.COMPLETED
        ):
            order.payment_status = PaymentStatus.REFUNDED
        order.save(update_fields=["status", "history", "payment_status", "updated_at"])
        _sync_order_downstream(order)

    invalidate_ecommerce_cache()
    log_ecommerce_activity(
        admin=admin,
        action_text=f"changed order {order.number} status to {target_status}",
        category="orders",
        reference_code=order.number,
    )
    return serialize_order(Order.objects.prefetch_related("items").get(id=order.id))


def delete_orders_bulk(*, admin, ids: list[str]) -> dict:
    unique_ids = list(dict.fromkeys(str(i) for i in ids if i))
    if not unique_ids:
        raise EcommerceServiceError("No orders selected.", status_code=422, code="empty_selection")
    if len(unique_ids) > MAX_BULK:
        raise EcommerceServiceError(
            "Too many orders selected at once.", status_code=422, code="too_many"
        )

    deleted: list[str] = []
    failed: list[dict] = []

    with transaction.atomic():
        for raw_id in unique_ids:
            try:
                parsed = uuid.UUID(raw_id)
            except ValueError:
                failed.append({"id": raw_id, "code": "not_found"})
                continue
            order = Order.objects.filter(id=parsed).first()
            if order is None:
                failed.append({"id": raw_id, "code": "not_found"})
            elif not can_delete_order(order.status):
                failed.append({"id": raw_id, "code": "not_deletable"})
            else:
                if order.customer_id:
                    cust = Customer.objects.select_for_update().filter(id=order.customer_id).first()
                    if cust is not None:
                        cust.orders_count = max(0, cust.orders_count - 1)
                        cust.total_spent = max(0, cust.total_spent - order.total)
                        cust.save(update_fields=["orders_count", "total_spent", "updated_at"])
                SalesMetricEntry.objects.filter(order_number=order.order_seq).delete()
                order.delete()
                deleted.append(raw_id)

    if deleted:
        invalidate_ecommerce_cache()
        log_ecommerce_activity(
            admin=admin,
            action_text=f"deleted {len(deleted)} order(s)",
            category="orders",
        )
    return {"deleted": deleted, "failed": failed}


class OrderStatusSerializer(serializers.Serializer):
    status = serializers.CharField(max_length=24)
    note = serializers.CharField(required=False, allow_blank=True, default="", max_length=500)


class OrderBulkStatusSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.CharField(), min_length=1, max_length=MAX_BULK)
    status = serializers.CharField(max_length=24)


class OrderBulkDeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(child=serializers.CharField(), min_length=1, max_length=MAX_BULK)


class OrderRefundSerializer(serializers.Serializer):
    amount = serializers.IntegerField(min_value=1, max_value=100_000_000)
    reason = serializers.CharField(required=False, allow_blank=True, default="", max_length=255)


class OrderNoteSerializer(serializers.Serializer):
    text = serializers.CharField(min_length=1, max_length=500, trim_whitespace=True)


class OrderListCreateView(ProtectedEcommerceAPIView):
    """GET/POST /api/admin/ecommerce/orders"""

    def get(self, request):
        qp = request.query_params
        search = (qp.get("search") or "").strip().lower()
        customer_q = (qp.get("customer") or "").strip().lower()
        status_f = (qp.get("status") or "").strip()
        pay_status = (qp.get("paymentStatus") or "").strip()
        pay_method = (qp.get("paymentMethod") or "").strip()
        date_from = (qp.get("dateFrom") or "").strip()
        date_to = (qp.get("dateTo") or "").strip()
        amount_min = qp.get("amountMin", "")
        amount_max = qp.get("amountMax", "")
        sort_field = (qp.get("sort") or "createdAt").strip()
        sort_order = (qp.get("order") or "desc").strip().lower()
        page, page_size = parse_pagination(qp, default_page_size=10)

        def _build():
            qs = Order.objects.prefetch_related("items").all()
            if status_f:
                qs = qs.filter(status=status_f)
            if pay_status:
                qs = qs.filter(payment_status=pay_status)
            if pay_method:
                qs = qs.filter(payment_method_code=pay_method)

            min_val = int(amount_min) if str(amount_min).isdigit() else None
            max_val = int(amount_max) if str(amount_max).isdigit() else None

            matched = []
            for order in qs:
                created_day = order.created_at.strftime("%Y-%m-%d") if order.created_at else ""
                if search:
                    hay = (
                        f"{order.id} {order.number} {order.customer_name} "
                        f"{order.customer_email} {order.customer_phone}"
                    ).lower()
                    if search not in hay:
                        continue
                if customer_q:
                    chay = (
                        f"{order.customer_name} {order.customer_email} {order.customer_phone}"
                    ).lower()
                    if customer_q not in chay:
                        continue
                if date_from and created_day < date_from:
                    continue
                if date_to and created_day > date_to:
                    continue
                if min_val is not None and order.total < min_val:
                    continue
                if max_val is not None and order.total > max_val:
                    continue
                matched.append(serialize_order(order))

            reverse = sort_order != "asc"
            if sort_field in ("total", "amounts"):
                matched.sort(key=lambda o: o["amounts"]["total"], reverse=reverse)
            elif sort_field in ("number", "id"):
                matched.sort(key=lambda o: o["number"], reverse=reverse)
            elif sort_field == "customer":
                matched.sort(key=lambda o: o["customer"]["name"].lower(), reverse=reverse)
            elif sort_field == "paymentMethod":
                matched.sort(key=lambda o: o["paymentMethod"]["label"].lower(), reverse=reverse)
            elif sort_field == "paymentStatus":
                matched.sort(key=lambda o: o["paymentStatus"], reverse=reverse)
            elif sort_field == "tax":
                matched.sort(key=lambda o: o["amounts"]["tax"], reverse=reverse)
            elif sort_field == "status":
                matched.sort(key=lambda o: o["status"], reverse=reverse)
            else:
                matched.sort(key=lambda o: o["createdAt"] or "", reverse=reverse)

            return paginate_items(matched, page=page, page_size=page_size)

        params = {
            "search": search,
            "customer": customer_q,
            "status": status_f,
            "paymentStatus": pay_status,
            "paymentMethod": pay_method,
            "dateFrom": date_from,
            "dateTo": date_to,
            "amountMin": amount_min,
            "amountMax": amount_max,
            "sort": sort_field,
            "order": sort_order,
            "page": page,
            "pageSize": page_size,
        }
        return Response(cache_get_or_set("orders:list", params, _build), status=status.HTTP_200_OK)

    def post(self, request):
        try:
            created = create_order(
                admin=request.user, payload=request.data if isinstance(request.data, dict) else {}
            )
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class OrderDetailView(ProtectedEcommerceAPIView):
    """GET/PATCH/DELETE /api/admin/ecommerce/orders/<id>"""

    def get(self, _request, order_id):
        order = Order.objects.prefetch_related("items").filter(id=order_id).first()
        if order is None:
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_order(order), status=status.HTTP_200_OK)

    def patch(self, request, order_id):
        try:
            updated = update_order_fields(
                admin=request.user,
                order_id=order_id,
                payload=request.data if isinstance(request.data, dict) else {},
            )
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, order_id):
        result = delete_orders_bulk(admin=request.user, ids=[str(order_id)])
        if result["deleted"]:
            return Response({"deleted": True}, status=status.HTTP_200_OK)
        code = result["failed"][0]["code"] if result["failed"] else "not_found"
        return Response({"deleted": False, "code": code}, status=status.HTTP_200_OK)


class OrderCountsView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/orders/counts"""

    def get(self, _request):
        def _build():
            pending_count = Order.objects.filter(
                status__in=[OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PACKED]
            ).count()
            return {"pendingOrdersCount": pending_count}

        return Response(cache_get_or_set("orders:counts", None, _build), status=status.HTTP_200_OK)


class OrderFormOptionsView(ProtectedEcommerceAPIView):
    """GET /api/admin/ecommerce/orders/form-options"""

    def get(self, _request):
        customers = [
            {"id": str(c.id), "name": c.name, "email": c.email, "phone": c.phone}
            for c in Customer.objects.all()[:100]
        ]
        products = []
        for prod in Product.objects.prefetch_related("variants").all()[:100]:
            for var in prod.variants.all():
                options = var.options if isinstance(var.options, dict) else {}
                variant_label = " / ".join(str(v) for v in options.values() if v) or "Default"
                products.append(
                    {
                        "productId": str(var.id),
                        "catalogProductId": str(prod.id),
                        "name": prod.name,
                        "variant": variant_label,
                        "sku": var.sku,
                        "unitPrice": var.sale_price if var.sale_price is not None else var.price,
                        "image": var.image or (prod.images[0] if prod.images else ""),
                    }
                )
        from apps.payments.models import PaymentMethod

        configured_methods = list(
            PaymentMethod.objects.filter(enabled=True).order_by("display_order", "created_at")
        )
        payment_methods = (
            [{"code": m.code, "label": m.name} for m in configured_methods]
            if configured_methods
            else PAYMENT_METHODS
        )
        return Response(
            {
                "paymentMethods": payment_methods,
                "customers": customers,
                "products": products,
            },
            status=status.HTTP_200_OK,
        )


class OrderStatusUpdateView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/orders/<id>/status"""

    def post(self, request, order_id):
        serializer = OrderStatusSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        try:
            updated = transition_order_status(
                admin=request.user,
                order_id=order_id,
                target_status=data["status"],
                note=data.get("note", ""),
            )
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class OrderBulkStatusView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/orders/bulk-status"""

    def post(self, request):
        serializer = OrderBulkStatusSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        target = serializer.validated_data["status"]
        if target not in ALL_ORDER_STATUSES:
            return error_response(
                EcommerceServiceError("Unknown status.", status_code=422, code="invalid_status")
            )

        updated: list[str] = []
        failed: list[dict] = []
        for raw_id in dict.fromkeys(serializer.validated_data["ids"]):
            try:
                transition_order_status(admin=request.user, order_id=raw_id, target_status=target)
                updated.append(raw_id)
            except (EcommerceServiceError, ValueError) as exc:
                code = (
                    exc.code if isinstance(exc, EcommerceServiceError) and exc.code else "not_found"
                )
                failed.append({"id": raw_id, "code": code})

        return Response({"updated": updated, "failed": failed}, status=status.HTTP_200_OK)


class OrderBulkDeleteView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/orders/bulk-delete"""

    def post(self, request):
        serializer = OrderBulkDeleteSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        try:
            result = delete_orders_bulk(admin=request.user, ids=serializer.validated_data["ids"])
        except EcommerceServiceError as exc:
            return error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class OrderRefundView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/orders/<id>/refund"""

    def post(self, request, order_id):
        serializer = OrderRefundSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        with transaction.atomic():
            order = (
                Order.objects.select_for_update()
                .prefetch_related("items")
                .filter(id=order_id)
                .first()
            )
            if order is None:
                return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
            from apps.payments.models import PaymentTransaction
            from apps.payments.services import sync_order_refund_to_transaction

            amount = serializer.validated_data["amount"]
            linked_txn = PaymentTransaction.objects.select_for_update().filter(order=order).first()
            already_refunded = linked_txn.refunded_amount if linked_txn is not None else 0
            remaining = max(0, order.total - already_refunded)
            if amount > remaining:
                return error_response(
                    EcommerceServiceError(
                        "Refund amount cannot exceed the remaining "
                        f"refundable balance ({remaining}).",
                        status_code=422,
                        code="invalid_refund",
                    )
                )
            total_refunded = already_refunded + amount
            order.payment_status = (
                PaymentStatus.PARTIALLY_REFUNDED
                if total_refunded < order.total
                else PaymentStatus.REFUNDED
            )
            history = list(order.history or [])
            history.append(
                {
                    "status": order.status,
                    "note": (
                        f"Refund issued: INR {amount}. "
                        f"{serializer.validated_data.get('reason', '')}"
                    ).strip(),
                    "by": request.user.name,
                    "at": timezone.now().isoformat(),
                }
            )
            order.history = history
            order.save(update_fields=["payment_status", "history", "updated_at"])
            _sync_order_downstream(order)
            sync_order_refund_to_transaction(
                order,
                amount=amount,
                reason=serializer.validated_data.get("reason", ""),
                actor=request.user.name,
            )
        invalidate_ecommerce_cache()
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"issued refund on {order.number}",
            category="orders",
            reference_code=order.number,
            amount_inr=amount,
        )
        return Response(serialize_order(order), status=status.HTTP_200_OK)


class OrderNoteView(ProtectedEcommerceAPIView):
    """POST /api/admin/ecommerce/orders/<id>/notes"""

    def post(self, request, order_id):
        serializer = OrderNoteSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        order = Order.objects.prefetch_related("items").filter(id=order_id).first()
        if order is None:
            return Response({"error": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        notes = list(order.notes or [])
        notes.append(
            {
                "id": f"note-{uuid.uuid4().hex[:8]}",
                "text": serializer.validated_data["text"],
                "by": request.user.name,
                "at": timezone.now().isoformat(),
            }
        )
        order.notes = notes
        order.save(update_fields=["notes", "updated_at"])
        invalidate_ecommerce_cache(include_dashboard=False)
        return Response(serialize_order(order), status=status.HTTP_200_OK)
