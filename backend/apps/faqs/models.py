"""PostgreSQL models for FAQ Categories and Customer Help Center FAQs."""

from __future__ import annotations

from django.db import models

from apps.common.models import UUIDTimeStampedModel


class FaqStatus(models.TextChoices):
    PUBLISHED = "published", "Published"
    DRAFT = "draft", "Draft"


FAQ_PLACEMENT_CHOICES = (
    ("help_center", "Help Center (/faqs)"),
    ("product_page", "Product Pages"),
    ("checkout", "Checkout & Cart"),
    ("returns_page", "Returns & Tracking"),
)
ALLOWED_FAQ_PLACEMENTS = {code for code, _label in FAQ_PLACEMENT_CHOICES}


class FaqCategory(UUIDTimeStampedModel):
    """Help Center FAQ grouping section."""

    name = models.CharField(max_length=80)
    slug = models.SlugField(max_length=80, unique=True, db_index=True)
    description = models.TextField(max_length=500, blank=True, default="")
    sort_order = models.PositiveIntegerField(default=1, db_index=True)
    status = models.CharField(
        max_length=16,
        choices=FaqStatus.choices,
        default=FaqStatus.PUBLISHED,
        db_index=True,
    )

    class Meta:
        db_table = "faq_categories"
        ordering = ["sort_order", "created_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.slug})"


class FaqItem(UUIDTimeStampedModel):
    """Customer-facing Q&A item displayed across Help Center, product pages, and checkout."""

    category = models.ForeignKey(
        FaqCategory,
        on_delete=models.PROTECT,
        related_name="faqs",
    )
    question = models.CharField(max_length=240)
    answer = models.TextField(max_length=3000)
    placements = models.JSONField(default=list, blank=True)
    sort_order = models.PositiveIntegerField(default=1, db_index=True)
    featured = models.BooleanField(default=False, db_index=True)
    include_in_schema = models.BooleanField(default=True)
    status = models.CharField(
        max_length=16,
        choices=FaqStatus.choices,
        default=FaqStatus.PUBLISHED,
        db_index=True,
    )
    helpful_yes = models.PositiveIntegerField(default=0)
    helpful_no = models.PositiveIntegerField(default=0)

    class Meta:
        db_table = "faq_items"
        ordering = ["sort_order", "created_at"]
        indexes = [
            models.Index(fields=["status", "sort_order"], name="idx_faq_status_order"),
            models.Index(fields=["category", "sort_order"], name="idx_faq_category_order"),
        ]

    def __str__(self) -> str:
        return self.question[:80]
