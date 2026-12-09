"""PostgreSQL models for Blog Posts, Categories/Tags (Terms), and Media fallback storage."""

from __future__ import annotations

import uuid

from django.db import models


class TermKind(models.TextChoices):
    CATEGORY = "category", "Category"
    TAG = "tag", "Tag"


class PostStatus(models.TextChoices):
    PUBLISHED = "published", "Published"
    DRAFT = "draft", "Draft"


class BlogTerm(models.Model):
    """Blog Category or Tag stored with a unique (kind, slug) constraint."""

    id = models.BigAutoField(primary_key=True)
    kind = models.CharField(max_length=16, choices=TermKind.choices, db_index=True)
    name = models.CharField(max_length=60)
    slug = models.SlugField(max_length=80)
    description = models.CharField(max_length=200, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "blog_terms"
        ordering = ["name", "id"]
        constraints = [
            models.UniqueConstraint(fields=["kind", "slug"], name="blog_term_kind_slug_uniq"),
        ]
        indexes = [
            models.Index(fields=["kind", "name"], name="blog_term_kind_name_idx"),
        ]

    def __str__(self) -> str:
        return f"[{self.kind}] {self.name}"


class BlogPost(models.Model):
    """Storefront Journal article managed from Admin -> Blog -> Posts."""

    id = models.BigAutoField(primary_key=True)
    title = models.CharField(max_length=150)
    slug = models.SlugField(max_length=80, unique=True, db_index=True)
    excerpt = models.TextField(blank=True, default="")
    status = models.CharField(
        max_length=16,
        choices=PostStatus.choices,
        default=PostStatus.DRAFT,
        db_index=True,
    )
    category = models.ForeignKey(
        BlogTerm,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="category_posts",
    )
    tags = models.ManyToManyField(
        BlogTerm,
        blank=True,
        related_name="tagged_posts",
    )
    image_url = models.CharField(max_length=2048, blank=True, default="")
    blocks = models.JSONField(default=list, blank=True)
    seo_title = models.CharField(max_length=70, blank=True, default="")
    seo_description = models.CharField(max_length=160, blank=True, default="")
    noindex = models.BooleanField(default=False)
    author = models.CharField(max_length=80, default="Admin")
    published_at = models.DateTimeField(null=True, blank=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "blog_posts"
        ordering = ["-id"]
        indexes = [
            models.Index(fields=["status", "-id"], name="blog_post_status_id_idx"),
            models.Index(fields=["category", "-id"], name="blog_post_cat_id_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.title} (/blog/{self.slug})"


class BlogMedia(models.Model):
    """Bounded DB fallback for uploaded blog images when Cloudinary is not configured."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    mime_type = models.CharField(max_length=32)
    data = models.BinaryField()
    size_bytes = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "blog_media"
        ordering = ["-created_at"]
