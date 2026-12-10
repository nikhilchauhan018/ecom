"""PostgreSQL models for Storefront Ads & Banners and Media storage."""

from __future__ import annotations

import uuid

from django.db import models

from apps.common.models import UUIDTimeStampedModel


class AdPlacement(models.TextChoices):
    HOME_AFTER_CATEGORIES = "home_after_categories", "Home — Below Category Circles"
    HOME_SEASON_PROMO = "home_season_promo", "Home — Season Spotlight"
    HOME_AFTER_NEW_ARRIVALS = "home_after_new_arrivals", "Home — Below New Arrivals"
    SHOP_TOP_BANNER = "shop_top_banner", "Shop — Listing Top Banner"


class AdStatus(models.TextChoices):
    PUBLISHED = "published", "Published"
    SCHEDULED = "scheduled", "Scheduled"
    DRAFT = "draft", "Draft"
    EXPIRED = "expired", "Expired"


class AdCampaign(UUIDTimeStampedModel):
    """Promotional ad banner mapped to a storefront placement slot."""

    key = models.CharField(max_length=64, unique=True, db_index=True)
    name = models.CharField(max_length=140)
    placement = models.CharField(
        max_length=40,
        choices=AdPlacement.choices,
        default=AdPlacement.HOME_AFTER_CATEGORIES,
        db_index=True,
    )
    eyebrow = models.CharField(max_length=80, blank=True, default="")
    title = models.CharField(max_length=240)
    subtitle = models.CharField(max_length=320, blank=True, default="")
    cta_label = models.CharField(max_length=60, blank=True, default="")
    cta_url = models.CharField(max_length=500, blank=True, default="/shop")
    open_in_new_tab = models.BooleanField(default=False)
    image_url = models.CharField(max_length=1000, blank=True, default="")
    mobile_image_url = models.CharField(max_length=1000, blank=True, default="")
    image_alt = models.CharField(max_length=180, blank=True, default="")
    backdrop_color = models.CharField(max_length=16, blank=True, default="#cbd5cf")
    status = models.CharField(
        max_length=20,
        choices=AdStatus.choices,
        default=AdStatus.DRAFT,
        db_index=True,
    )
    priority = models.PositiveIntegerField(default=1, db_index=True)
    starts_at = models.DateField(null=True, blank=True)
    ends_at = models.DateField(null=True, blank=True)
    impressions = models.PositiveBigIntegerField(default=0)
    clicks = models.PositiveBigIntegerField(default=0)

    class Meta:
        db_table = "ads_campaigns"
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["placement", "status", "priority"]),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.key})"


class AdMedia(models.Model):
    """Bounded DB fallback for uploaded ad banners when Cloudinary is not configured."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    mime_type = models.CharField(max_length=32)
    data = models.BinaryField()
    size_bytes = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "ads_media"
        ordering = ["-created_at"]
