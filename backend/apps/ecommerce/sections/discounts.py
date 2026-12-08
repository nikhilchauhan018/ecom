"""Ecommerce Section: Discounts & Coupons (CRUD, atomic validation & redemption)."""

from __future__ import annotations

from django.db import IntegrityError, models, transaction
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.models import UUIDTimeStampedModel
from apps.common.throttling import AdminStatusThrottle
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    EcommerceServiceError,
    ProtectedEcommerceAPIView,
    error_response,
    log_ecommerce_activity,
    validation_error_response,
)


class DiscountType(models.TextChoices):
    PERCENTAGE = "percentage", "Percentage"
    FIXED = "fixed", "Fixed amount"


class DiscountStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    SCHEDULED = "scheduled", "Scheduled"
    EXPIRED = "expired", "Expired"
    DISABLED = "disabled", "Disabled"


class DiscountCoupon(UUIDTimeStampedModel):
    """Storefront discount code with strict atomic redemption limits."""

    code = models.CharField(max_length=40, unique=True, db_index=True)
    name = models.CharField(max_length=120)
    discount_type = models.CharField(
        max_length=16,
        choices=DiscountType.choices,
        default=DiscountType.PERCENTAGE,
        db_index=True,
    )
    value = models.PositiveIntegerField(default=0)
    status = models.CharField(
        max_length=16,
        choices=DiscountStatus.choices,
        default=DiscountStatus.ACTIVE,
        db_index=True,
    )
    usage_count = models.PositiveIntegerField(default=0)
    usage_limit = models.PositiveIntegerField(default=0)
    starts_at = models.DateField(null=True, blank=True)
    ends_at = models.DateField(null=True, blank=True)

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_discounts"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.code} ({self.discount_type}:{self.value})"


def serialize_discount(coupon: DiscountCoupon) -> dict:
    return {
        "id": str(coupon.id),
        "code": coupon.code,
        "name": coupon.name,
        "type": coupon.discount_type,
        "value": coupon.value,
        "status": coupon.status,
        "usageCount": coupon.usage_count,
        "usageLimit": coupon.usage_limit,
        "startsAt": coupon.starts_at.isoformat() if coupon.starts_at else "",
        "endsAt": coupon.ends_at.isoformat() if coupon.ends_at else "",
        "createdAt": coupon.created_at.isoformat() if coupon.created_at else None,
    }


def calculate_coupon_discount(coupon: DiscountCoupon, subtotal: int) -> int:
    base = max(0, int(subtotal or 0))
    if base <= 0:
        return 0
    if coupon.discount_type == DiscountType.FIXED:
        return min(base, coupon.value)
    pct = max(0, min(100, coupon.value))
    return min(base, round((base * pct) / 100))


def evaluate_coupon(code: str, subtotal: int) -> dict:
    normalized = (code or "").strip().upper()
    if not normalized:
        return {"valid": False, "error": "Please enter a coupon code."}

    coupon = DiscountCoupon.objects.filter(code=normalized).first()
    if coupon is None:
        return {"valid": False, "error": f'Coupon "{normalized}" was not found.'}

    today = timezone.localdate()
    if coupon.status != DiscountStatus.ACTIVE:
        return {"valid": False, "error": f'Coupon "{normalized}" is currently {coupon.status}.'}
    if coupon.starts_at and today < coupon.starts_at:
        return {"valid": False, "error": f'Coupon "{normalized}" is not active yet.'}
    if coupon.ends_at and today > coupon.ends_at:
        return {"valid": False, "error": f'Coupon "{normalized}" has expired.'}
    if coupon.usage_limit > 0 and coupon.usage_count >= coupon.usage_limit:
        return {"valid": False, "error": f'Coupon "{normalized}" has reached its redemption limit.'}

    discount_amount = calculate_coupon_discount(coupon, subtotal)
    message = (
        f"Coupon {coupon.code} applied ({coupon.name})."
        if coupon.discount_type == DiscountType.FIXED
        else f"Coupon {coupon.code} applied ({coupon.value}% off)."
    )
    return {
        "valid": True,
        "coupon": {
            "id": str(coupon.id),
            "code": coupon.code,
            "name": coupon.name,
            "type": coupon.discount_type,
            "value": coupon.value,
        },
        "discountAmount": discount_amount,
        "message": message,
    }


class DiscountInputSerializer(serializers.Serializer):
    code = serializers.CharField(min_length=2, max_length=40, trim_whitespace=True)
    name = serializers.CharField(min_length=2, max_length=120, trim_whitespace=True)
    type = serializers.ChoiceField(choices=DiscountType.values, default=DiscountType.PERCENTAGE)
    value = serializers.IntegerField(min_value=1, max_value=1_000_000)
    status = serializers.ChoiceField(choices=DiscountStatus.values, default=DiscountStatus.ACTIVE)
    usageLimit = serializers.IntegerField(
        required=False, min_value=0, max_value=1_000_000, default=0
    )
    startsAt = serializers.DateField(required=False, allow_null=True, default=None)
    endsAt = serializers.DateField(required=False, allow_null=True, default=None)

    def validate_code(self, value: str) -> str:
        return value.strip().upper()

    def validate(self, attrs: dict) -> dict:
        if attrs.get("type") == DiscountType.PERCENTAGE and attrs.get("value", 0) > 100:
            raise serializers.ValidationError({"value": "Percentage discount cannot exceed 100%."})
        return attrs


class DiscountListCreateView(ProtectedEcommerceAPIView):
    """GET/POST /api/admin/ecommerce/discounts"""

    def get(self, request):
        search = (request.query_params.get("search") or "").strip().lower()
        status_f = (request.query_params.get("status") or "").strip()
        type_f = (request.query_params.get("type") or "").strip()

        def _build():
            qs = DiscountCoupon.objects.all()
            if status_f:
                qs = qs.filter(status=status_f)
            if type_f:
                qs = qs.filter(discount_type=type_f)
            rows = [
                serialize_discount(c)
                for c in qs
                if not search or search in f"{c.code} {c.name}".lower()
            ]
            return {"data": rows, "meta": {"total": len(rows)}}

        return Response(
            cache_get_or_set(
                "discounts:list",
                {"search": search, "status": status_f, "type": type_f},
                _build,
            ),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = DiscountInputSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        try:
            coupon = DiscountCoupon.objects.create(
                code=data["code"],
                name=data["name"],
                discount_type=data["type"],
                value=data["value"],
                status=data["status"],
                usage_limit=data.get("usageLimit", 0),
                starts_at=data.get("startsAt"),
                ends_at=data.get("endsAt"),
            )
        except IntegrityError:
            return error_response(
                EcommerceServiceError("A discount with this code already exists.", status_code=409)
            )
        invalidate_ecommerce_cache(include_dashboard=False)
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"created coupon {coupon.code}",
            category="discounts",
            reference_code=coupon.code,
        )
        return Response(serialize_discount(coupon), status=status.HTTP_201_CREATED)


class DiscountDetailView(ProtectedEcommerceAPIView):
    """GET/PATCH/DELETE /api/admin/ecommerce/discounts/<id>"""

    def get(self, _request, discount_id):
        coupon = DiscountCoupon.objects.filter(id=discount_id).first()
        if coupon is None:
            return Response({"error": "Discount not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(serialize_discount(coupon), status=status.HTTP_200_OK)

    def patch(self, request, discount_id):
        coupon = DiscountCoupon.objects.filter(id=discount_id).first()
        if coupon is None:
            return Response({"error": "Discount not found."}, status=status.HTTP_404_NOT_FOUND)
        serializer = DiscountInputSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        if "code" in data:
            if DiscountCoupon.objects.exclude(id=coupon.id).filter(code=data["code"]).exists():
                return error_response(
                    EcommerceServiceError("Coupon code already exists.", status_code=409)
                )
            coupon.code = data["code"]
        if "name" in data:
            coupon.name = data["name"]
        if "type" in data:
            coupon.discount_type = data["type"]
        if "value" in data:
            coupon.value = data["value"]
        if "status" in data:
            coupon.status = data["status"]
        if "usageLimit" in data:
            coupon.usage_limit = data["usageLimit"]
        if "startsAt" in data:
            coupon.starts_at = data["startsAt"]
        if "endsAt" in data:
            coupon.ends_at = data["endsAt"]
        coupon.save()
        invalidate_ecommerce_cache(include_dashboard=False)
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"updated coupon {coupon.code}",
            category="discounts",
            reference_code=coupon.code,
        )
        return Response(serialize_discount(coupon), status=status.HTTP_200_OK)

    def delete(self, request, discount_id):
        coupon = DiscountCoupon.objects.filter(id=discount_id).first()
        if coupon is None:
            return Response({"deleted": False}, status=status.HTTP_200_OK)
        code = coupon.code
        coupon.delete()
        invalidate_ecommerce_cache(include_dashboard=False)
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"deleted coupon {code}",
            category="discounts",
            reference_code=code,
        )
        return Response({"deleted": True}, status=status.HTTP_200_OK)


class PublicDiscountValidateView(APIView):
    """POST /api/ecommerce/discounts/validate — throttled storefront coupon check."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [AdminStatusThrottle]

    def post(self, request):
        code = str(request.data.get("code") or "") if isinstance(request.data, dict) else ""
        subtotal_raw = request.data.get("subtotal", 0) if isinstance(request.data, dict) else 0
        try:
            subtotal = max(0, int(float(subtotal_raw or 0)))
        except (TypeError, ValueError):
            subtotal = 0
        return Response(evaluate_coupon(code, subtotal), status=status.HTTP_200_OK)


class PublicDiscountRedeemView(APIView):
    """POST /api/ecommerce/discounts/redeem — atomic coupon usage increment."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [AdminStatusThrottle]

    def post(self, request):
        code = (
            str(request.data.get("code") or "").strip().upper()
            if isinstance(request.data, dict)
            else ""
        )
        if not code:
            return Response(
                {"error": "Coupon code is required."}, status=status.HTTP_422_UNPROCESSABLE_ENTITY
            )

        with transaction.atomic():
            coupon = DiscountCoupon.objects.select_for_update().filter(code=code).first()
            if coupon is None:
                return Response({"error": "Coupon not found."}, status=status.HTTP_404_NOT_FOUND)
            if coupon.status != DiscountStatus.ACTIVE:
                return Response({"error": "Coupon is not active."}, status=status.HTTP_409_CONFLICT)
            if coupon.usage_limit > 0 and coupon.usage_count >= coupon.usage_limit:
                return Response(
                    {"error": "Coupon redemption limit reached."}, status=status.HTTP_409_CONFLICT
                )
            coupon.usage_count += 1
            coupon.save(update_fields=["usage_count", "updated_at"])

        invalidate_ecommerce_cache(include_dashboard=False)
        return Response(serialize_discount(coupon), status=status.HTTP_200_OK)
