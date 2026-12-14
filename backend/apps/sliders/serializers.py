"""DRF serializers for Admin Sliders & Slides management."""

from __future__ import annotations

from rest_framework import serializers

from apps.sliders.models import SliderPlacement, SliderStatus


class SliderCreateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=1, max_length=120)
    key = serializers.CharField(required=False, allow_blank=True, max_length=80, default="")
    placement = serializers.ChoiceField(
        choices=SliderPlacement.choices,
        required=False,
        default=SliderPlacement.HOME_HERO_SLIDER,
    )
    description = serializers.CharField(
        required=False, allow_blank=True, max_length=600, default=""
    )
    status = serializers.ChoiceField(
        choices=SliderStatus.choices,
        required=False,
        default=SliderStatus.DRAFT,
    )
    autoplay = serializers.BooleanField(required=False, default=True)
    autoplaySpeed = serializers.IntegerField(
        required=False,
        min_value=1500,
        max_value=60000,
        default=5000,
    )
    showArrows = serializers.BooleanField(required=False, default=True)
    showDots = serializers.BooleanField(required=False, default=True)
    infiniteLoop = serializers.BooleanField(required=False, default=True)


class SliderUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=1, max_length=120, required=False)
    key = serializers.CharField(required=False, allow_blank=True, max_length=80)
    placement = serializers.ChoiceField(choices=SliderPlacement.choices, required=False)
    description = serializers.CharField(required=False, allow_blank=True, max_length=600)
    status = serializers.ChoiceField(choices=SliderStatus.choices, required=False)
    autoplay = serializers.BooleanField(required=False)
    autoplaySpeed = serializers.IntegerField(required=False, min_value=1500, max_value=60000)
    showArrows = serializers.BooleanField(required=False)
    showDots = serializers.BooleanField(required=False)
    infiniteLoop = serializers.BooleanField(required=False)


class SlideUpsertSerializer(serializers.Serializer):
    eyebrow = serializers.CharField(required=False, allow_blank=True, max_length=80, default="")
    title = serializers.CharField(min_length=1, max_length=200)
    subtitle = serializers.CharField(required=False, allow_blank=True, max_length=300, default="")
    ctaLabel = serializers.CharField(required=False, allow_blank=True, max_length=60, default="")
    ctaUrl = serializers.CharField(
        required=False, allow_blank=True, max_length=500, default="/shop"
    )
    openInNewTab = serializers.BooleanField(required=False, default=False)
    imageUrl = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")
    mobileImageUrl = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=1000,
        default="",
    )
    imageAlt = serializers.CharField(required=False, allow_blank=True, max_length=200, default="")
    backdropColor = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=16,
        default="#cbd5cf",
    )
    active = serializers.BooleanField(required=False, default=True)


class SlideReorderSerializer(serializers.Serializer):
    index = serializers.IntegerField(min_value=0)
    direction = serializers.ChoiceField(choices=["up", "down"])
