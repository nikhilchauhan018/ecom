"""DRF input validation serializers for Admin & Public Newsletters APIs."""

from __future__ import annotations

import re
from urllib.parse import urlparse

from django.utils.dateparse import parse_datetime
from rest_framework import serializers

from apps.newsletters.models import (
    PUBLIC_SUBSCRIBER_SOURCES,
    AudienceSegment,
    CampaignStatus,
    SubscriberSource,
    SubscriberStatus,
)

TAG_CLEAN_RE = re.compile(r"[^a-z0-9\-_ ]+")
WS_RE = re.compile(r"\s+")
COUPON_RE = re.compile(r"^[A-Z0-9_-]{0,24}$")


def normalize_tags_value(raw) -> list[str]:
    if raw is None:
        return []
    items = raw if isinstance(raw, list) else str(raw).split(",")
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in items:
        text = TAG_CLEAN_RE.sub("", str(item or "").strip().lower())
        text = WS_RE.sub("-", text)[:32].strip("-")
        if text and text not in seen:
            seen.add(text)
            cleaned.append(text)
    return cleaned[:6]


def validate_safe_cta_url(value: str) -> str:
    trimmed = str(value or "").strip()
    if not trimmed:
        return ""
    if trimmed.startswith("/"):
        if trimmed.startswith("//"):
            raise serializers.ValidationError("Destination URL must be a valid storefront path.")
        return trimmed
    parsed = urlparse(trimmed)
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        return trimmed
    raise serializers.ValidationError("Enter a valid storefront path (/shop) or https:// URL.")


class SubscriberUpsertSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=160)
    name = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    status = serializers.ChoiceField(
        choices=SubscriberStatus.values,
        required=False,
        default=SubscriberStatus.SUBSCRIBED,
    )
    source = serializers.ChoiceField(
        choices=SubscriberSource.values,
        required=False,
        default=SubscriberSource.MANUAL_IMPORT,
    )
    tags = serializers.JSONField(required=False, default=list)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_name(self, value: str) -> str:
        return value.strip()

    def validate_tags(self, value) -> list[str]:
        if not isinstance(value, (list, str)):
            raise serializers.ValidationError("Tags must be a list or comma-separated string.")
        return normalize_tags_value(value)


class SubscriberBulkStatusSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        min_length=1,
        max_length=200,
    )
    status = serializers.ChoiceField(choices=SubscriberStatus.values)


class SubscriberBulkDeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        min_length=1,
        max_length=200,
    )


class CampaignUpsertSerializer(serializers.Serializer):
    subject = serializers.CharField(min_length=4, max_length=140)
    previewText = serializers.CharField(
        max_length=180, required=False, allow_blank=True, default=""
    )
    segment = serializers.ChoiceField(
        choices=AudienceSegment.values,
        required=False,
        default=AudienceSegment.ALL_ACTIVE,
    )
    body = serializers.CharField(min_length=20, max_length=10000)
    ctaLabel = serializers.CharField(max_length=40, required=False, allow_blank=True, default="")
    ctaUrl = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")
    couponCode = serializers.CharField(max_length=24, required=False, allow_blank=True, default="")
    status = serializers.ChoiceField(
        choices=CampaignStatus.values,
        required=False,
        default=CampaignStatus.DRAFT,
    )
    scheduledAt = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")

    def validate_subject(self, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 4:
            raise serializers.ValidationError("Subject line should be at least 4 characters.")
        return trimmed

    def validate_body(self, value: str) -> str:
        trimmed = value.strip()
        if len(trimmed) < 20:
            raise serializers.ValidationError("Write at least 20 characters for the email body.")
        return trimmed

    def validate_ctaUrl(self, value: str) -> str:  # noqa: N802
        return validate_safe_cta_url(value)

    def validate_couponCode(self, value: str) -> str:  # noqa: N802
        cleaned = value.strip().upper()
        if cleaned and not COUPON_RE.match(cleaned):
            raise serializers.ValidationError(
                "Coupon code may only contain letters, numbers, dashes, or underscores."
            )
        return cleaned

    def validate(self, attrs):
        status_val = attrs.get("status", CampaignStatus.DRAFT)
        raw_sched = str(attrs.get("scheduledAt") or "").strip()
        if status_val == CampaignStatus.SCHEDULED:
            if not raw_sched:
                raise serializers.ValidationError(
                    {"scheduledAt": "Select a date and time to schedule this campaign."}
                )
            parsed = parse_datetime(raw_sched)
            if parsed is None:
                raise serializers.ValidationError(
                    {"scheduledAt": "Enter a valid schedule date and time."}
                )
            attrs["scheduledAtParsed"] = parsed
        else:
            attrs["scheduledAtParsed"] = None
        return attrs


class NewsletterSettingsSerializer(serializers.Serializer):
    senderName = serializers.CharField(min_length=1, max_length=80)
    replyToEmail = serializers.EmailField(max_length=160)
    signupHeading = serializers.CharField(min_length=1, max_length=120)
    signupSubtitle = serializers.CharField(
        max_length=280, required=False, allow_blank=True, default=""
    )
    welcomeDiscountCode = serializers.CharField(
        max_length=24, required=False, allow_blank=True, default=""
    )
    doubleOptIn = serializers.BooleanField(required=False, default=False)
    sendWelcomeEmail = serializers.BooleanField(required=False, default=True)
    checkoutOptInDefault = serializers.BooleanField(required=False, default=False)
    footerAddress = serializers.CharField(
        max_length=240, required=False, allow_blank=True, default=""
    )

    def validate_senderName(self, value: str) -> str:  # noqa: N802
        trimmed = value.strip()
        if not trimmed:
            raise serializers.ValidationError("Sender name is required.")
        return trimmed

    def validate_replyToEmail(self, value: str) -> str:  # noqa: N802
        return value.strip().lower()

    def validate_signupHeading(self, value: str) -> str:  # noqa: N802
        trimmed = value.strip()
        if not trimmed:
            raise serializers.ValidationError("Storefront signup heading is required.")
        return trimmed

    def validate_welcomeDiscountCode(self, value: str) -> str:  # noqa: N802
        cleaned = value.strip().upper()
        if cleaned and not COUPON_RE.match(cleaned):
            raise serializers.ValidationError(
                "Discount code may only contain letters, numbers, dashes, or underscores."
            )
        return cleaned


class PublicSubscribeSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=160)
    name = serializers.CharField(max_length=80, required=False, allow_blank=True, default="")
    source = serializers.CharField(
        max_length=24, required=False, allow_blank=True, default=SubscriberSource.FOOTER_FORM
    )
    website = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_name(self, value: str) -> str:
        return value.strip()[:80]

    def validate_source(self, value: str) -> str:
        cleaned = str(value or "").strip().lower()
        if cleaned in PUBLIC_SUBSCRIBER_SOURCES:
            return cleaned
        return SubscriberSource.FOOTER_FORM


class PublicUnsubscribeSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=160)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()
