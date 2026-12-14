"""PostgreSQL models for Storefront Hero/Promo Sliders, Slides, and Slider Media."""

from __future__ import annotations

from django.db import models

from apps.common.models import UUIDTimeStampedModel


class SliderPlacement(models.TextChoices):
    HOME_HERO_SLIDER = "home_hero_slider", "Home — Hero Carousel"
    SHOP_PROMO_SLIDER = "shop_promo_slider", "Shop — Featured Carousel"


class SliderStatus(models.TextChoices):
    PUBLISHED = "published", "Published"
    DRAFT = "draft", "Draft"


class Slider(UUIDTimeStampedModel):
    """Multi-slide storefront carousel container (Home Hero, Shop Promo, etc.)."""

    name = models.CharField(max_length=120)
    key = models.SlugField(max_length=80, unique=True, db_index=True)
    placement = models.CharField(
        max_length=32,
        choices=SliderPlacement.choices,
        default=SliderPlacement.HOME_HERO_SLIDER,
        db_index=True,
    )
    description = models.TextField(max_length=600, blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=SliderStatus.choices,
        default=SliderStatus.DRAFT,
        db_index=True,
    )
    autoplay = models.BooleanField(default=True)
    autoplay_speed = models.PositiveIntegerField(default=5000)
    show_arrows = models.BooleanField(default=True)
    show_dots = models.BooleanField(default=True)
    infinite_loop = models.BooleanField(default=True)

    class Meta:
        db_table = "sliders"
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["placement", "status"], name="idx_slider_placement_status"),
        ]

    def __str__(self) -> str:
        return f"{self.name} ({self.key})"


class Slide(UUIDTimeStampedModel):
    """Individual rotating slide belonging to a Slider."""

    slider = models.ForeignKey(
        Slider,
        on_delete=models.CASCADE,
        related_name="slides",
    )
    sort_order = models.PositiveIntegerField(default=1, db_index=True)
    eyebrow = models.CharField(max_length=80, blank=True, default="")
    title = models.CharField(max_length=200)
    subtitle = models.CharField(max_length=300, blank=True, default="")
    cta_label = models.CharField(max_length=60, blank=True, default="")
    cta_url = models.CharField(max_length=500, blank=True, default="/shop")
    open_in_new_tab = models.BooleanField(default=False)
    image_url = models.CharField(max_length=1000, blank=True, default="")
    mobile_image_url = models.CharField(max_length=1000, blank=True, default="")
    image_alt = models.CharField(max_length=200, blank=True, default="")
    backdrop_color = models.CharField(max_length=16, blank=True, default="#cbd5cf")
    active = models.BooleanField(default=True, db_index=True)

    class Meta:
        db_table = "slider_slides"
        ordering = ["sort_order", "created_at"]
        indexes = [
            models.Index(fields=["slider", "sort_order"], name="idx_slide_slider_order"),
        ]

    def __str__(self) -> str:
        return f"{self.slider.key} #{self.sort_order}: {self.title[:40]}"


class SliderMedia(UUIDTimeStampedModel):
    """Database fallback binary storage for uploaded slide images when Cloudinary is unset."""

    filename = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=64)
    size_bytes = models.PositiveIntegerField()
    data = models.BinaryField()

    class Meta:
        db_table = "slider_media"
        ordering = ["-created_at"]
