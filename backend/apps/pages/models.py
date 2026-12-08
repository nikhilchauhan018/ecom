"""PostgreSQL models for CMS Pages, Revision History, and Media fallback storage."""

from __future__ import annotations

import uuid

from django.db import models


class PageStatus(models.TextChoices):
    PUBLISHED = "published", "Published"
    DRAFT = "draft", "Draft"


class PageTemplate(models.TextChoices):
    DEFAULT = "default", "Default"
    FULL_WIDTH = "full-width", "Full width"
    SIDEBAR = "sidebar", "With sidebar"
    COMING_SOON = "coming-soon", "Coming soon"


class CmsPage(models.Model):
    """Storefront CMS page managed from Admin -> Pages."""

    id = models.BigAutoField(primary_key=True)
    name = models.CharField(max_length=120)
    slug = models.SlugField(max_length=80, unique=True, db_index=True)
    description = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=PageStatus.choices,
        default=PageStatus.DRAFT,
        db_index=True,
    )
    template = models.CharField(
        max_length=24,
        choices=PageTemplate.choices,
        default=PageTemplate.DEFAULT,
        db_index=True,
    )
    image_url = models.CharField(max_length=2048, blank=True, default="")
    blocks = models.JSONField(default=list, blank=True)
    faqs = models.JSONField(default=list, blank=True)
    seo_title = models.CharField(max_length=70, blank=True, default="")
    seo_description = models.CharField(max_length=160, blank=True, default="")
    noindex = models.BooleanField(default=False)
    show_in_header = models.BooleanField(default=False)
    show_in_footer = models.BooleanField(default=False)
    is_system = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "cms_pages"
        ordering = ["-id"]
        indexes = [
            models.Index(fields=["status", "-id"], name="cms_page_status_id_idx"),
            models.Index(fields=["template", "-id"], name="cms_page_tpl_id_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.name} (/{self.slug})"


class CmsPageRevision(models.Model):
    """Immutable snapshot created on every page create, update, bulk status change, or restore."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    page = models.ForeignKey(
        CmsPage,
        on_delete=models.CASCADE,
        related_name="revisions",
    )
    author = models.CharField(max_length=80, default="Admin")
    note = models.CharField(max_length=200, default="Page updated")
    snapshot = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        db_table = "cms_page_revisions"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["page", "-created_at"], name="cms_rev_page_created_idx"),
        ]

    def __str__(self) -> str:
        return f"Revision {self.id} for page #{self.page_id}"


class CmsPageMedia(models.Model):
    """Bounded DB fallback for uploaded page images when Cloudinary is not configured."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    mime_type = models.CharField(max_length=32)
    data = models.BinaryField()
    size_bytes = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "cms_page_media"
        ordering = ["-created_at"]
