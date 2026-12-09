"""Business logic for Blog Posts, Categories, Tags, Storefront Journal, and Image Upload."""

from __future__ import annotations

import io
import logging
import math
from typing import Any

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.utils import timezone

from apps.admin_auth.models import AdminRole
from apps.admin_auth.profile_services import detect_image_mime, is_cloudinary_configured
from apps.dashboard.models import ActivityActorType
from apps.dashboard.services import record_admin_activity

from .cache import blog_cache_get_or_set, invalidate_blog_cache
from .models import BlogMedia, BlogPost, BlogTerm, PostStatus, TermKind
from .serializers import (
    VALID_KINDS,
    serialize_post,
    serialize_term,
    validate_post_payload,
    validate_term_payload,
)

logger = logging.getLogger(__name__)

MAX_SEARCH_LENGTH = 100
MAX_BLOG_IMAGE_BYTES = 5 * 1024 * 1024
SLUG_TAKEN_ERRORS = {"slug": "This permalink is already used"}


class BlogServiceError(Exception):
    """Domain error mapped cleanly to frontend ServiceError shape."""

    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = 400,
        field_errors: dict[str, str] | None = None,
    ):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code
        self.field_errors = field_errors


def _log_blog_activity(admin, action_text: str, reference_code: str = "") -> None:
    actor_type = (
        ActivityActorType.OWNER
        if getattr(admin, "role", "") == AdminRole.OWNER
        else ActivityActorType.STAFF
    )
    record_admin_activity(
        action_text=action_text,
        actor_type=actor_type,
        actor_admin=admin,
        reference_code=reference_code[:40],
        category="blog",
    )


def _author_label(admin) -> str:
    name = getattr(admin, "name", "") or getattr(admin, "username", "") or "Admin"
    return str(name).strip()[:80] or "Admin"


def _validate_kind(kind: str) -> str:
    cleaned = str(kind or "").strip().lower()
    if cleaned not in VALID_KINDS:
        raise BlogServiceError("NOT_FOUND", "Unknown blog term type.", status_code=404)
    return cleaned


def _resolve_post_references(
    category_id: int | None,
    tag_ids: list[int],
) -> tuple[BlogTerm | None, list[BlogTerm]]:
    errors: dict[str, str] = {}
    category_obj: BlogTerm | None = None
    if category_id is not None:
        category_obj = BlogTerm.objects.filter(id=category_id, kind=TermKind.CATEGORY).first()
        if category_obj is None:
            errors["categoryId"] = "Choose an existing category"

    tag_objs: list[BlogTerm] = []
    if tag_ids:
        found = list(BlogTerm.objects.filter(id__in=tag_ids, kind=TermKind.TAG))
        if len(found) != len(tag_ids):
            errors["tagIds"] = "One of the selected tags no longer exists"
        else:
            by_id = {t.id: t for t in found}
            tag_objs = [by_id[tid] for tid in tag_ids]

    if errors:
        raise BlogServiceError(
            "VALIDATION",
            "Fix the highlighted fields.",
            status_code=422,
            field_errors=errors,
        )
    return category_obj, tag_objs


def list_posts_query(query_params, *, published_only: bool = False) -> dict[str, Any]:
    search = str(query_params.get("search") or "").strip()[:MAX_SEARCH_LENGTH]
    status_filter = (
        PostStatus.PUBLISHED if published_only else str(query_params.get("status") or "all").strip()
    )
    raw_cat = str(query_params.get("categoryId") or "all").strip()
    category_id: int | None = None
    if raw_cat and raw_cat != "all":
        try:
            parsed_cat = int(raw_cat)
            if parsed_cat > 0:
                category_id = parsed_cat
        except ValueError:
            category_id = -1  # non-matching sentinel

    try:
        raw_page_size = int(query_params.get("pageSize", 10))
    except (TypeError, ValueError):
        raw_page_size = 10
    page_size = min(50, max(5, raw_page_size))

    try:
        raw_page = int(query_params.get("page", 1))
    except (TypeError, ValueError):
        raw_page = 1
    requested_page = max(1, raw_page)

    params = {
        "publishedOnly": published_only,
        "search": search.lower(),
        "status": status_filter,
        "categoryId": category_id if category_id is not None else "all",
        "page": requested_page,
        "pageSize": page_size,
    }

    def _build():
        qs = BlogPost.objects.prefetch_related("tags").all()
        if published_only:
            qs = qs.filter(status=PostStatus.PUBLISHED)
        elif status_filter in PostStatus.values:
            qs = qs.filter(status=status_filter)

        if category_id is not None:
            qs = qs.filter(category_id=category_id)
        if search:
            qs = qs.filter(
                Q(title__icontains=search)
                | Q(slug__icontains=search)
                | Q(excerpt__icontains=search)
            )

        qs = qs.order_by("-id")
        total = qs.count()
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        clamped_page = min(total_pages, requested_page)
        start = (clamped_page - 1) * page_size
        items = [serialize_post(p) for p in qs[start : start + page_size]]
        return {
            "items": items,
            "total": total,
            "page": clamped_page,
            "pageSize": page_size,
        }

    scope = "public_posts" if published_only else "admin_posts"
    return blog_cache_get_or_set(scope, params, _build)


def get_post_by_id(post_id: int) -> dict[str, Any]:
    post = BlogPost.objects.prefetch_related("tags").filter(id=post_id).first()
    if post is None:
        raise BlogServiceError("NOT_FOUND", "This post no longer exists.", status_code=404)
    return serialize_post(post)


def get_published_post_by_slug(slug: str) -> dict[str, Any]:
    cleaned = str(slug or "").strip().lower()
    if not cleaned:
        raise BlogServiceError("NOT_FOUND", "This article is not available.", status_code=404)

    def _build():
        post = (
            BlogPost.objects.prefetch_related("tags")
            .filter(slug=cleaned, status=PostStatus.PUBLISHED)
            .first()
        )
        return serialize_post(post) if post else None

    result = blog_cache_get_or_set("public_slug", {"slug": cleaned}, _build)
    if result is None:
        raise BlogServiceError("NOT_FOUND", "This article is not available.", status_code=404)
    return result


def create_post(*, admin, payload: Any) -> dict[str, Any]:
    cleaned, field_errors = validate_post_payload(payload)
    if cleaned is None:
        raise BlogServiceError(
            "VALIDATION",
            "Fix the highlighted fields.",
            status_code=422,
            field_errors=field_errors,
        )

    category_obj, tag_objs = _resolve_post_references(cleaned["categoryId"], cleaned["tagIds"])

    if BlogPost.objects.filter(slug__iexact=cleaned["slug"]).exists():
        raise BlogServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors=SLUG_TAKEN_ERRORS,
        )

    now = timezone.now()
    try:
        with transaction.atomic():
            post = BlogPost.objects.create(
                title=cleaned["title"],
                slug=cleaned["slug"],
                excerpt=cleaned["excerpt"],
                status=cleaned["status"],
                category=category_obj,
                image_url=cleaned["imageUrl"],
                blocks=cleaned["blocks"],
                seo_title=cleaned["seoTitle"],
                seo_description=cleaned["seoDescription"],
                noindex=cleaned["noindex"],
                author=_author_label(admin),
                published_at=now if cleaned["status"] == PostStatus.PUBLISHED else None,
            )
            if tag_objs:
                post.tags.set(tag_objs)
    except IntegrityError as exc:
        raise BlogServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors=SLUG_TAKEN_ERRORS,
        ) from exc

    invalidate_blog_cache()
    _log_blog_activity(
        admin, f"created blog post {post.title}", reference_code=f"/blog/{post.slug}"
    )
    return serialize_post(post, tag_ids=[t.id for t in tag_objs])


def update_post(*, admin, post_id: int, payload: Any) -> dict[str, Any]:
    existing = BlogPost.objects.filter(id=post_id).first()
    if existing is None:
        raise BlogServiceError("NOT_FOUND", "This post no longer exists.", status_code=404)

    cleaned, field_errors = validate_post_payload(payload)
    if cleaned is None:
        raise BlogServiceError(
            "VALIDATION",
            "Fix the highlighted fields.",
            status_code=422,
            field_errors=field_errors,
        )

    category_obj, tag_objs = _resolve_post_references(cleaned["categoryId"], cleaned["tagIds"])

    if BlogPost.objects.exclude(id=post_id).filter(slug__iexact=cleaned["slug"]).exists():
        raise BlogServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors=SLUG_TAKEN_ERRORS,
        )

    try:
        with transaction.atomic():
            existing.title = cleaned["title"]
            existing.slug = cleaned["slug"]
            existing.excerpt = cleaned["excerpt"]
            existing.status = cleaned["status"]
            existing.category = category_obj
            existing.image_url = cleaned["imageUrl"]
            existing.blocks = cleaned["blocks"]
            existing.seo_title = cleaned["seoTitle"]
            existing.seo_description = cleaned["seoDescription"]
            existing.noindex = cleaned["noindex"]
            if existing.published_at is None and cleaned["status"] == PostStatus.PUBLISHED:
                existing.published_at = timezone.now()
            existing.save()
            existing.tags.set(tag_objs)
    except IntegrityError as exc:
        raise BlogServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors=SLUG_TAKEN_ERRORS,
        ) from exc

    invalidate_blog_cache()
    _log_blog_activity(
        admin,
        f"updated blog post {existing.title}",
        reference_code=f"/blog/{existing.slug}",
    )
    return serialize_post(existing, tag_ids=[t.id for t in tag_objs])


def delete_post(*, admin, post_id: int) -> dict[str, int]:
    existing = BlogPost.objects.filter(id=post_id).first()
    if existing is None:
        raise BlogServiceError("NOT_FOUND", "This post no longer exists.", status_code=404)

    title = existing.title
    slug = existing.slug
    with transaction.atomic():
        existing.delete()

    invalidate_blog_cache()
    _log_blog_activity(admin, f"deleted blog post {title}", reference_code=f"/blog/{slug}")
    return {"id": post_id}


def list_terms(kind: str, *, published_only: bool = False) -> list[dict[str, Any]]:
    valid_kind = _validate_kind(kind)

    def _build():
        rel = "category_posts" if valid_kind == TermKind.CATEGORY else "tagged_posts"
        count_filter = Q(**{f"{rel}__status": PostStatus.PUBLISHED}) if published_only else None
        qs = (
            BlogTerm.objects.filter(kind=valid_kind)
            .annotate(post_count=Count(rel, filter=count_filter, distinct=True))
            .order_by("name", "id")
        )
        return [serialize_term(term, post_count=term.post_count) for term in qs]

    scope = "public_terms" if published_only else "admin_terms"
    return blog_cache_get_or_set(scope, {"kind": valid_kind}, _build)


def create_term(*, admin, kind: str, payload: Any) -> dict[str, Any]:
    valid_kind = _validate_kind(kind)
    cleaned, field_errors = validate_term_payload(payload)
    if cleaned is None:
        raise BlogServiceError(
            "VALIDATION",
            "Fix the highlighted fields.",
            status_code=422,
            field_errors=field_errors,
        )

    if BlogTerm.objects.filter(kind=valid_kind, slug__iexact=cleaned["slug"]).exists():
        raise BlogServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors=SLUG_TAKEN_ERRORS,
        )

    try:
        term = BlogTerm.objects.create(
            kind=valid_kind,
            name=cleaned["name"],
            slug=cleaned["slug"],
            description=cleaned["description"] if valid_kind == TermKind.CATEGORY else "",
        )
    except IntegrityError as exc:
        raise BlogServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors=SLUG_TAKEN_ERRORS,
        ) from exc

    invalidate_blog_cache()
    _log_blog_activity(admin, f"created blog {valid_kind} {term.name}")
    return serialize_term(term)


def update_term(*, admin, kind: str, term_id: int, payload: Any) -> dict[str, Any]:
    valid_kind = _validate_kind(kind)
    existing = BlogTerm.objects.filter(id=term_id, kind=valid_kind).first()
    if existing is None:
        raise BlogServiceError("NOT_FOUND", "This item no longer exists.", status_code=404)

    cleaned, field_errors = validate_term_payload(payload)
    if cleaned is None:
        raise BlogServiceError(
            "VALIDATION",
            "Fix the highlighted fields.",
            status_code=422,
            field_errors=field_errors,
        )

    if (
        BlogTerm.objects.exclude(id=term_id)
        .filter(kind=valid_kind, slug__iexact=cleaned["slug"])
        .exists()
    ):
        raise BlogServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors=SLUG_TAKEN_ERRORS,
        )

    try:
        existing.name = cleaned["name"]
        existing.slug = cleaned["slug"]
        existing.description = cleaned["description"] if valid_kind == TermKind.CATEGORY else ""
        existing.save()
    except IntegrityError as exc:
        raise BlogServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors=SLUG_TAKEN_ERRORS,
        ) from exc

    invalidate_blog_cache()
    _log_blog_activity(admin, f"updated blog {valid_kind} {existing.name}")
    return serialize_term(existing)


def delete_term(*, admin, kind: str, term_id: int) -> dict[str, int]:
    valid_kind = _validate_kind(kind)
    with transaction.atomic():
        existing = BlogTerm.objects.select_for_update().filter(id=term_id, kind=valid_kind).first()
        if existing is None:
            raise BlogServiceError("NOT_FOUND", "This item no longer exists.", status_code=404)

        used = (
            existing.category_posts.count()
            if valid_kind == TermKind.CATEGORY
            else existing.tagged_posts.count()
        )
        if used > 0:
            raise BlogServiceError(
                "CONFLICT",
                f'"{existing.name}" is used by {used} post(s). Remove it from those posts first.',
                status_code=409,
            )

        name = existing.name
        existing.delete()

    invalidate_blog_cache()
    _log_blog_activity(admin, f"deleted blog {valid_kind} {name}")
    return {"id": term_id}


def upload_blog_image(*, admin, uploaded_file) -> dict[str, str]:
    """Validate binary image header and persist to Cloudinary or bounded DB fallback."""
    if uploaded_file is None:
        raise BlogServiceError("VALIDATION", "Please select an image file.", status_code=422)

    if uploaded_file.size == 0:
        raise BlogServiceError("VALIDATION", "Uploaded image is empty.", status_code=422)
    if uploaded_file.size > MAX_BLOG_IMAGE_BYTES:
        raise BlogServiceError("VALIDATION", "Image must be 5 MB or smaller.", status_code=413)

    raw_bytes = uploaded_file.read(MAX_BLOG_IMAGE_BYTES + 1)
    if not raw_bytes:
        raise BlogServiceError("VALIDATION", "Uploaded image is empty.", status_code=422)
    if len(raw_bytes) > MAX_BLOG_IMAGE_BYTES:
        raise BlogServiceError("VALIDATION", "Image must be 5 MB or smaller.", status_code=413)

    detected_mime = detect_image_mime(raw_bytes)
    if detected_mime is None:
        raise BlogServiceError(
            "VALIDATION",
            "Only valid JPG, PNG, or WebP images are allowed.",
            status_code=422,
        )

    if is_cloudinary_configured():
        try:
            import cloudinary
            import cloudinary.uploader

            cfg = settings.CLOUDINARY_STORAGE
            cloudinary.config(
                cloud_name=cfg["CLOUD_NAME"],
                api_key=cfg["API_KEY"],
                api_secret=cfg["API_SECRET"],
                secure=True,
            )
            upload_result = cloudinary.uploader.upload(
                io.BytesIO(raw_bytes),
                folder="cloth_ceiling/blog",
                resource_type="image",
                allowed_formats=["png", "jpg", "jpeg", "webp"],
            )
            secure_url = str(upload_result.get("secure_url") or "")
            if not secure_url.startswith("https://"):
                raise BlogServiceError(
                    "VALIDATION", "Unable to store blog image right now.", status_code=502
                )
            _log_blog_activity(admin, "uploaded a blog image")
            return {"url": secure_url}
        except BlogServiceError:
            raise
        except Exception as exc:
            logger.exception("Cloudinary blog image upload failed")
            raise BlogServiceError(
                "VALIDATION",
                "Unable to upload image to media storage. Please try again.",
                status_code=502,
            ) from exc

    media = BlogMedia.objects.create(
        mime_type=detected_mime,
        data=raw_bytes,
        size_bytes=len(raw_bytes),
    )
    _log_blog_activity(admin, "uploaded a blog image")
    return {"url": f"/api/blog/media/{media.id}"}
