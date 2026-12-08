"""Ecommerce Section: Customers (profiles, order aggregates, status moderation)."""

from __future__ import annotations

from django.db import IntegrityError, models
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response

from apps.common.models import UUIDTimeStampedModel
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    EcommerceServiceError,
    ProtectedEcommerceAPIView,
    error_response,
    log_ecommerce_activity,
    validation_error_response,
)


class CustomerStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    VIP = "vip", "VIP"
    BLOCKED = "blocked", "Blocked"


class Customer(UUIDTimeStampedModel):
    """Storefront buyer profile aggregated from live orders and admin edits."""

    name = models.CharField(max_length=120)
    email = models.EmailField(max_length=140, unique=True, db_index=True)
    phone = models.CharField(max_length=32, blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=CustomerStatus.choices,
        default=CustomerStatus.ACTIVE,
        db_index=True,
    )
    saved_addresses = models.JSONField(default=list, blank=True)
    notes = models.TextField(blank=True, default="")
    orders_count = models.PositiveIntegerField(default=0)
    total_spent = models.PositiveIntegerField(default=0)
    last_order_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_customers"
        ordering = ["name"]

    def __str__(self) -> str:
        return f"{self.name} <{self.email}>"


def serialize_customer(customer: Customer) -> dict:
    return {
        "id": str(customer.id),
        "name": customer.name,
        "email": customer.email,
        "phone": customer.phone,
        "status": customer.status,
        "ordersCount": customer.orders_count,
        "totalSpent": customer.total_spent,
        "lastOrderAt": customer.last_order_at.isoformat() if customer.last_order_at else None,
        "savedAddresses": customer.saved_addresses
        if isinstance(customer.saved_addresses, list)
        else [],
        "notes": customer.notes,
        "createdAt": customer.created_at.isoformat() if customer.created_at else None,
    }


def upsert_customer_from_order(
    *, name: str, email: str, phone: str = "", amount_inr: int = 0
) -> Customer:
    clean_email = email.strip().lower()
    now = timezone.now()
    customer, created = Customer.objects.get_or_create(
        email=clean_email,
        defaults={
            "name": name.strip()[:120] or clean_email,
            "phone": phone.strip()[:32],
            "orders_count": 1,
            "total_spent": max(0, int(amount_inr)),
            "last_order_at": now,
        },
    )
    if not created:
        customer.name = name.strip()[:120] or customer.name
        if phone.strip():
            customer.phone = phone.strip()[:32]
        customer.orders_count = models.F("orders_count") + 1
        customer.total_spent = models.F("total_spent") + max(0, int(amount_inr))
        customer.last_order_at = now
        customer.save(
            update_fields=[
                "name",
                "phone",
                "orders_count",
                "total_spent",
                "last_order_at",
                "updated_at",
            ]
        )
        customer.refresh_from_db()
    return customer


class CustomerInputSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=120, trim_whitespace=True)
    email = serializers.EmailField(max_length=140)
    phone = serializers.CharField(required=False, allow_blank=True, default="", max_length=32)
    status = serializers.ChoiceField(
        choices=CustomerStatus.values,
        required=False,
        default=CustomerStatus.ACTIVE,
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="", max_length=1000)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class CustomerListCreateView(ProtectedEcommerceAPIView):
    """GET/POST /api/admin/ecommerce/customers"""

    def get(self, request):
        search = (request.query_params.get("search") or "").strip().lower()
        status_filter = (request.query_params.get("status") or "").strip()

        def _build():
            qs = Customer.objects.all()
            if status_filter:
                qs = qs.filter(status=status_filter)
            rows = [
                serialize_customer(c)
                for c in qs
                if not search or search in f"{c.name} {c.email} {c.phone}".lower()
            ]
            return {"data": rows, "meta": {"total": len(rows)}}

        payload = cache_get_or_set(
            "customers:list",
            {"search": search, "status": status_filter},
            _build,
        )
        return Response(payload, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = CustomerInputSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        try:
            customer = Customer.objects.create(
                name=data["name"],
                email=data["email"],
                phone=data.get("phone", ""),
                status=data.get("status", CustomerStatus.ACTIVE),
                notes=data.get("notes", ""),
            )
        except IntegrityError:
            return error_response(
                EcommerceServiceError("A customer with this email already exists.", status_code=409)
            )
        invalidate_ecommerce_cache(include_dashboard=False)
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"created customer {customer.name}",
            category="customers",
            reference_code=customer.email,
        )
        return Response(serialize_customer(customer), status=status.HTTP_201_CREATED)


class CustomerDetailView(ProtectedEcommerceAPIView):
    """GET/PATCH /api/admin/ecommerce/customers/<id>"""

    def get(self, _request, customer_id):
        customer = Customer.objects.filter(id=customer_id).first()
        if customer is None:
            return Response({"error": "Customer not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_customer(customer), status=status.HTTP_200_OK)

    def patch(self, request, customer_id):
        customer = Customer.objects.filter(id=customer_id).first()
        if customer is None:
            return Response({"error": "Customer not found."}, status=status.HTTP_404_NOT_FOUND)
        serializer = CustomerInputSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        if (
            "email" in data
            and Customer.objects.exclude(id=customer.id).filter(email=data["email"]).exists()
        ):
            return error_response(
                EcommerceServiceError("Another customer already uses this email.", status_code=409)
            )
        for field in ("name", "email", "phone", "status", "notes"):
            if field in data:
                setattr(customer, field, data[field])
        customer.save()
        invalidate_ecommerce_cache(include_dashboard=False)
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"updated customer {customer.name}",
            category="customers",
            reference_code=customer.email,
        )
        return Response(serialize_customer(customer), status=status.HTTP_200_OK)
