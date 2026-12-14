"""DRF serializers for Admin FAQs Management and Public Storefront FAQ voting."""

from __future__ import annotations

from rest_framework import serializers

from apps.faqs.models import FAQ_PLACEMENT_CHOICES, FaqStatus


class FaqCategoryUpsertSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=1, max_length=80)
    slug = serializers.CharField(required=False, allow_blank=True, max_length=80, default="")
    description = serializers.CharField(
        required=False, allow_blank=True, max_length=500, default=""
    )
    order = serializers.IntegerField(required=False, min_value=1, max_value=999)
    status = serializers.ChoiceField(
        choices=FaqStatus.choices,
        required=False,
        default=FaqStatus.PUBLISHED,
    )


class FaqUpsertSerializer(serializers.Serializer):
    categoryId = serializers.CharField(min_length=1, max_length=80)
    question = serializers.CharField(min_length=8, max_length=240)
    answer = serializers.CharField(min_length=15, max_length=3000)
    placements = serializers.ListField(
        child=serializers.ChoiceField(choices=FAQ_PLACEMENT_CHOICES),
        min_length=1,
        max_length=10,
    )
    order = serializers.IntegerField(required=False, min_value=1, max_value=999)
    featured = serializers.BooleanField(required=False, default=False)
    includeInSchema = serializers.BooleanField(required=False, default=True)
    status = serializers.ChoiceField(
        choices=FaqStatus.choices,
        required=False,
        default=FaqStatus.PUBLISHED,
    )


class FaqReorderSerializer(serializers.Serializer):
    direction = serializers.ChoiceField(choices=["up", "down"])


class FaqBulkStatusSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        min_length=1,
        max_length=200,
    )
    status = serializers.ChoiceField(choices=FaqStatus.choices)


class FaqBulkDeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        min_length=1,
        max_length=200,
    )


class PublicFaqVoteSerializer(serializers.Serializer):
    helpful = serializers.BooleanField(required=False, default=True)
