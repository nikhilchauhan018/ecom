"""DRF request serializers for Ads & Banners endpoints."""

from __future__ import annotations

from rest_framework import serializers

from apps.ads.models import AdPlacement, AdStatus

MAX_BULK_ADS = 200


class AdCreateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=1, max_length=140, trim_whitespace=True)
    key = serializers.CharField(required=False, allow_blank=True, max_length=64, default="")
    placement = serializers.ChoiceField(choices=AdPlacement.choices)
    eyebrow = serializers.CharField(required=False, allow_blank=True, max_length=80, default="")
    title = serializers.CharField(min_length=1, max_length=240, trim_whitespace=True)
    subtitle = serializers.CharField(required=False, allow_blank=True, max_length=320, default="")
    ctaLabel = serializers.CharField(required=False, allow_blank=True, max_length=60, default="")
    ctaUrl = serializers.CharField(
        required=False, allow_blank=True, max_length=500, default="/shop"
    )
    openInNewTab = serializers.BooleanField(required=False, default=False)
    imageUrl = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")
    mobileImageUrl = serializers.CharField(
        required=False, allow_blank=True, max_length=1000, default=""
    )
    imageAlt = serializers.CharField(required=False, allow_blank=True, max_length=180, default="")
    backdropColor = serializers.CharField(
        required=False, allow_blank=True, max_length=16, default="#cbd5cf"
    )
    status = serializers.ChoiceField(
        choices=AdStatus.choices, required=False, default=AdStatus.DRAFT
    )
    priority = serializers.IntegerField(min_value=1, max_value=9999, required=False, default=1)
    startsAt = serializers.CharField(required=False, allow_blank=True, allow_null=True, default="")
    endsAt = serializers.CharField(required=False, allow_blank=True, allow_null=True, default="")


class AdUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=1, max_length=140, trim_whitespace=True, required=False)
    key = serializers.CharField(required=False, allow_blank=True, max_length=64)
    placement = serializers.ChoiceField(choices=AdPlacement.choices, required=False)
    eyebrow = serializers.CharField(required=False, allow_blank=True, max_length=80)
    title = serializers.CharField(
        min_length=1, max_length=240, trim_whitespace=True, required=False
    )
    subtitle = serializers.CharField(required=False, allow_blank=True, max_length=320)
    ctaLabel = serializers.CharField(required=False, allow_blank=True, max_length=60)
    ctaUrl = serializers.CharField(required=False, allow_blank=True, max_length=500)
    openInNewTab = serializers.BooleanField(required=False)
    imageUrl = serializers.CharField(required=False, allow_blank=True, max_length=1000)
    mobileImageUrl = serializers.CharField(required=False, allow_blank=True, max_length=1000)
    imageAlt = serializers.CharField(required=False, allow_blank=True, max_length=180)
    backdropColor = serializers.CharField(required=False, allow_blank=True, max_length=16)
    status = serializers.ChoiceField(choices=AdStatus.choices, required=False)
    priority = serializers.IntegerField(min_value=1, max_value=9999, required=False)
    startsAt = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    endsAt = serializers.CharField(required=False, allow_blank=True, allow_null=True)


class AdBulkStatusSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(min_length=1, max_length=64),
        min_length=1,
        max_length=MAX_BULK_ADS,
    )
    status = serializers.ChoiceField(choices=AdStatus.choices)


class AdBulkDeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(min_length=1, max_length=64),
        min_length=1,
        max_length=MAX_BULK_ADS,
    )
