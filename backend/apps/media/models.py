"""Database models for Admin Media Library folders, assets, and safe binary fallback."""

from __future__ import annotations

import uuid

from django.db import models

from apps.common.models import UUIDTimeStampedModel


class MediaType(models.TextChoices):
    IMAGE = "image", "Image"
    VIDEO = "video", "Video"
    DOCUMENT = "document", "Document"


class MediaFolder(UUIDTimeStampedModel):
    name = models.CharField(max_length=60)
    parent = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="children",
    )
    trashed_at = models.DateTimeField(null=True, blank=True, db_index=True)

    class Meta:
        db_table = "media_folders"
        ordering = ["name"]
        indexes = [
            models.Index(fields=["parent", "trashed_at"]),
        ]

    def __str__(self) -> str:
        return self.name


class MediaBinary(models.Model):
    """Bounded DB fallback storage when Cloudinary is not configured."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    mime_type = models.CharField(max_length=100)
    file_name = models.CharField(max_length=160)
    is_inline_safe = models.BooleanField(default=False)
    data = models.BinaryField()
    size_bytes = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "media_binaries"
        ordering = ["-created_at"]


class MediaAsset(UUIDTimeStampedModel):
    name = models.CharField(max_length=160)
    folder = models.ForeignKey(
        MediaFolder,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assets",
    )
    media_type = models.CharField(
        max_length=16,
        choices=MediaType.choices,
        default=MediaType.IMAGE,
        db_index=True,
    )
    mime_type = models.CharField(max_length=100, default="application/octet-stream")
    size_bytes = models.BigIntegerField(default=0)
    width = models.PositiveIntegerField(null=True, blank=True)
    height = models.PositiveIntegerField(null=True, blank=True)
    alt = models.CharField(max_length=240, blank=True, default="")
    tags = models.JSONField(default=list, blank=True)
    starred = models.BooleanField(default=False, db_index=True)
    url = models.CharField(max_length=1000, blank=True, default="")
    cloudinary_public_id = models.CharField(max_length=255, blank=True, default="")
    cloudinary_resource_type = models.CharField(max_length=20, blank=True, default="")
    binary = models.OneToOneField(
        MediaBinary,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="asset",
    )
    is_external = models.BooleanField(default=False)
    trashed_at = models.DateTimeField(null=True, blank=True, db_index=True)

    class Meta:
        db_table = "media_assets"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["folder", "trashed_at", "media_type"]),
            models.Index(fields=["starred", "trashed_at"]),
        ]

    def __str__(self) -> str:
        return self.name
