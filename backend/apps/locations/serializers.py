"""DRF input validation serializers for Admin & Public Locations APIs."""

from __future__ import annotations

import re

from rest_framework import serializers

from apps.locations.models import LocationStatus

CODE_CLEAN_RE = re.compile(r"[^A-Z0-9\-]")
PIN_PATTERN_RE = re.compile(r"^[A-Z0-9][A-Z0-9*\-]{1,23}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
PHONE_DIGITS_RE = re.compile(r"\d")


def normalize_code(value: str, max_len: int = 6) -> str:
    return CODE_CLEAN_RE.sub("", str(value or "").strip().upper())[:max_len]


def parse_pin_patterns(raw) -> list[str]:
    if raw is None:
        return []
    items = raw if isinstance(raw, list) else str(raw).split(",")
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in items:
        pat = re.sub(r"\s+", "", str(item or "").strip().upper())
        if pat and PIN_PATTERN_RE.match(pat) and pat not in seen:
            seen.add(pat)
            cleaned.append(pat)
    return cleaned[:50]


class CountryUpsertSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80)
    code = serializers.CharField(min_length=2, max_length=2)
    phoneCode = serializers.CharField(min_length=1, max_length=12)
    currency = serializers.CharField(max_length=6, required=False, default="INR")
    status = serializers.ChoiceField(
        choices=LocationStatus.values,
        required=False,
        default=LocationStatus.ACTIVE,
    )

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Country name is required.")
        return cleaned

    def validate_code(self, value: str) -> str:
        cleaned = normalize_code(value, 2)
        if not re.match(r"^[A-Z]{2}$", cleaned):
            raise serializers.ValidationError("Enter a 2-letter ISO code (e.g., IN, US, AE).")
        return cleaned

    def validate_phoneCode(self, value: str) -> str:  # noqa: N802
        cleaned = value.strip()
        if not re.match(r"^\+?\d{1,6}(?:-\d{1,4})?$", cleaned):
            raise serializers.ValidationError("Enter a valid dial code (e.g., +91, +1).")
        return cleaned if cleaned.startswith("+") else f"+{cleaned}"

    def validate_currency(self, value: str) -> str:
        cleaned = normalize_code(value or "INR", 4)
        return cleaned or "INR"


class StateUpsertSerializer(serializers.Serializer):
    countryId = serializers.CharField(max_length=64)
    name = serializers.CharField(min_length=2, max_length=80)
    code = serializers.CharField(min_length=1, max_length=8)
    status = serializers.ChoiceField(
        choices=LocationStatus.values,
        required=False,
        default=LocationStatus.ACTIVE,
    )

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("State or region name is required.")
        return cleaned

    def validate_code(self, value: str) -> str:
        cleaned = normalize_code(value, 6)
        if not cleaned:
            raise serializers.ValidationError("State code is required (e.g., MH, DL).")
        return cleaned


class CityUpsertSerializer(serializers.Serializer):
    countryId = serializers.CharField(max_length=64)
    stateId = serializers.CharField(max_length=64)
    name = serializers.CharField(min_length=2, max_length=80)
    pinPatterns = serializers.JSONField(required=False, default=list)
    deliveryDays = serializers.CharField(
        min_length=1, max_length=60, required=False, default="3-5 business days"
    )
    shippingFee = serializers.IntegerField(min_value=0, max_value=100000, required=False, default=0)
    codAvailable = serializers.BooleanField(required=False, default=True)
    status = serializers.ChoiceField(
        choices=LocationStatus.values,
        required=False,
        default=LocationStatus.ACTIVE,
    )

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("City name is required.")
        return cleaned

    def validate_pinPatterns(self, value) -> list[str]:  # noqa: N802
        if not isinstance(value, (list, str)):
            raise serializers.ValidationError(
                "PIN patterns must be a list or comma-separated text."
            )
        return parse_pin_patterns(value)

    def validate_deliveryDays(self, value: str) -> str:  # noqa: N802
        return value.strip() or "3-5 business days"


class CityBulkUpdateSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        min_length=1,
        max_length=200,
    )
    patch = serializers.DictField()

    def validate_patch(self, value: dict) -> dict:
        allowed = {"status", "codAvailable", "shippingFee", "deliveryDays"}
        cleaned: dict = {}
        for key, val in value.items():
            if key not in allowed:
                continue
            if key == "status":
                if val not in LocationStatus.values:
                    raise serializers.ValidationError("Invalid city status.")
                cleaned["status"] = val
            elif key == "codAvailable":
                cleaned["cod_available"] = bool(val)
            elif key == "shippingFee":
                fee = int(val)
                if fee < 0 or fee > 100000:
                    raise serializers.ValidationError("Shipping fee must be between 0 and 100000.")
                cleaned["shipping_fee"] = fee
            elif key == "deliveryDays":
                cleaned["delivery_days"] = str(val or "").strip()[:60] or "3-5 business days"
        if not cleaned:
            raise serializers.ValidationError("Provide at least one valid field to update.")
        return cleaned


class LocationSettingsSerializer(serializers.Serializer):
    enforceServiceability = serializers.BooleanField(required=False, default=True)
    showProductChecker = serializers.BooleanField(required=False, default=True)
    blockCheckoutOutsideArea = serializers.BooleanField(required=False, default=True)
    enforceCityCodRule = serializers.BooleanField(required=False, default=True)
    comingSoonTitle = serializers.CharField(min_length=2, max_length=160)
    comingSoonMessage = serializers.CharField(min_length=4, max_length=600)
    collectWaitlist = serializers.BooleanField(required=False, default=True)
    waitlistCtaLabel = serializers.CharField(
        max_length=60, required=False, allow_blank=True, default="Notify Me When Available"
    )

    def validate_comingSoonTitle(self, value: str) -> str:  # noqa: N802
        trimmed = value.strip()
        if not trimmed:
            raise serializers.ValidationError("Coming Soon headline is required.")
        return trimmed

    def validate_comingSoonMessage(self, value: str) -> str:  # noqa: N802
        trimmed = value.strip()
        if not trimmed:
            raise serializers.ValidationError("Coming Soon customer message is required.")
        return trimmed


class PublicLocationCheckSerializer(serializers.Serializer):
    country = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    state = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    city = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    postalCode = serializers.CharField(max_length=24, required=False, allow_blank=True, default="")


class PublicReverseGeocodeSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90.0, max_value=90.0)
    lng = serializers.FloatField(min_value=-180.0, max_value=180.0)


class PublicWaitlistSerializer(serializers.Serializer):
    contact = serializers.CharField(min_length=5, max_length=160)
    country = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    countryCode = serializers.CharField(max_length=4, required=False, allow_blank=True, default="")
    state = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    city = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    postalCode = serializers.CharField(max_length=24, required=False, allow_blank=True, default="")
    productName = serializers.CharField(
        max_length=160, required=False, allow_blank=True, default=""
    )
    website = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")

    def validate_contact(self, value: str) -> str:
        cleaned = value.strip()
        digits = "".join(PHONE_DIGITS_RE.findall(cleaned))
        if EMAIL_RE.match(cleaned) or (7 <= len(digits) <= 15):
            return cleaned
        raise serializers.ValidationError("Enter a valid email address or phone number.")
