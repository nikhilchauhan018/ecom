"""Strict input serializers for Dashboard preferences, reports, and notifications."""

from __future__ import annotations

from rest_framework import serializers

ALLOWED_REPORT_RANGES = {"7d", "30d", "90d", "all"}
ALLOWED_WIDGET_KEYS = {
    "tiles",
    "salesByDay",
    "todo",
    "recentOrders",
    "activity",
    "notifications",
    "topCategories",
    "modules",
    "security",
}


class ReportQuerySerializer(serializers.Serializer):
    range = serializers.CharField(required=False, default="30d")

    def validate_range(self, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned not in ALLOWED_REPORT_RANGES:
            raise serializers.ValidationError("Range must be one of: 7d, 30d, 90d, all.")
        return cleaned


class DashboardPreferenceUpdateSerializer(serializers.Serializer):
    hiddenWidgets = serializers.ListField(
        child=serializers.CharField(max_length=32),
        required=False,
        max_length=len(ALLOWED_WIDGET_KEYS),
    )
    defaultReportRange = serializers.CharField(required=False, max_length=8)

    def validate_hiddenWidgets(self, values: list[str]) -> list[str]:
        invalid = [item for item in values if item not in ALLOWED_WIDGET_KEYS]
        if invalid:
            raise serializers.ValidationError(f"Unknown widget key: {invalid[0]}")
        # Deduplicate while preserving order
        return list(dict.fromkeys(values))

    def validate_defaultReportRange(self, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned not in ALLOWED_REPORT_RANGES:
            raise serializers.ValidationError("Default report range must be 7d, 30d, 90d, or all.")
        return cleaned


class MarkNotificationsReadSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        max_length=100,
    )
    all = serializers.BooleanField(required=False, default=False)
