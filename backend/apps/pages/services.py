"""Business logic for CMS Pages, Revision History, Bulk Actions, and Image Upload."""

from __future__ import annotations

import io
import logging
import math
import uuid
from typing import Any

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q

from apps.admin_auth.models import AdminRole
from apps.admin_auth.profile_services import detect_image_mime, is_cloudinary_configured
from apps.dashboard.models import ActivityActorType
from apps.dashboard.services import record_admin_activity

from .cache import invalidate_pages_cache, pages_cache_get_or_set
from .models import CmsPage, CmsPageMedia, CmsPageRevision, PageStatus, PageTemplate
from .serializers import (
    serialize_page,
    serialize_revision,
    snapshot_from_page,
    validate_page_payload,
)

logger = logging.getLogger(__name__)

MAX_REVISIONS_PER_PAGE = 50
MAX_BULK_IDS = 100
MAX_SEARCH_LENGTH = 100
MAX_PAGE_IMAGE_BYTES = 5 * 1024 * 1024


class PageServiceError(Exception):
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


def _log_page_activity(admin, action_text: str, reference_code: str = "") -> None:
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
        category="pages",
    )


def _author_label(admin) -> str:
    name = getattr(admin, "name", "") or getattr(admin, "username", "") or "Admin"
    return str(name).strip()[:80] or "Admin"


def _add_revision(page: CmsPage, *, author: str, note: str) -> CmsPageRevision:
    rev = CmsPageRevision.objects.create(
        page=page,
        author=author[:80],
        note=note[:200],
        snapshot=snapshot_from_page(page),
    )
    overflow_ids = list(
        CmsPageRevision.objects.filter(page=page)
        .order_by("-created_at")
        .values_list("id", flat=True)[MAX_REVISIONS_PER_PAGE:]
    )
    if overflow_ids:
        CmsPageRevision.objects.filter(id__in=overflow_ids).delete()
    return rev


def _validate_bulk_ids(ids: Any) -> list[int]:
    if not isinstance(ids, list) or len(ids) == 0 or len(ids) > MAX_BULK_IDS:
        raise PageServiceError("VALIDATION", "Select between 1 and 100 pages.", status_code=422)
    cleaned: list[int] = []
    for item in ids:
        if isinstance(item, bool) or not isinstance(item, int) or item <= 0:
            raise PageServiceError("VALIDATION", "Select between 1 and 100 pages.", status_code=422)
        cleaned.append(item)
    return list(dict.fromkeys(cleaned))


def list_pages_query(query_params) -> dict[str, Any]:
    search = str(query_params.get("search") or "").strip()[:MAX_SEARCH_LENGTH]
    status_filter = str(query_params.get("status") or "all").strip()
    template_filter = str(query_params.get("template") or "all").strip()

    try:
        raw_page_size = int(query_params.get("pageSize", 10))
    except (TypeError, ValueError):
        raw_page_size = 10
    page_size = min(100, max(5, raw_page_size))

    try:
        raw_page = int(query_params.get("page", 1))
    except (TypeError, ValueError):
        raw_page = 1
    requested_page = max(1, raw_page)

    params = {
        "search": search.lower(),
        "status": status_filter,
        "template": template_filter,
        "page": requested_page,
        "pageSize": page_size,
    }

    def _build():
        qs = CmsPage.objects.all()
        if status_filter in PageStatus.values:
            qs = qs.filter(status=status_filter)
        if template_filter in PageTemplate.values:
            qs = qs.filter(template=template_filter)
        if search:
            qs = qs.filter(Q(name__icontains=search) | Q(slug__icontains=search))

        qs = qs.order_by("-id")
        total = qs.count()
        total_pages = max(1, math.ceil(total / page_size)) if total > 0 else 1
        clamped_page = min(total_pages, requested_page)
        start = (clamped_page - 1) * page_size
        items = [serialize_page(p) for p in qs[start : start + page_size]]
        return {
            "items": items,
            "total": total,
            "page": clamped_page,
            "pageSize": page_size,
        }

    return pages_cache_get_or_set("admin_list", params, _build)


def get_page_by_id(page_id: int) -> dict[str, Any]:
    page = CmsPage.objects.filter(id=page_id).first()
    if page is None:
        raise PageServiceError("NOT_FOUND", "This page no longer exists.", status_code=404)
    return serialize_page(page)


def list_published_pages() -> list[dict[str, Any]]:
    def _build():
        qs = CmsPage.objects.filter(status=PageStatus.PUBLISHED).order_by("name")
        return [serialize_page(p) for p in qs]

    return pages_cache_get_or_set("public_list", None, _build)


def get_published_page_by_slug(slug: str) -> dict[str, Any] | None:
    cleaned = str(slug or "").strip().lower()
    if not cleaned:
        return None

    def _build():
        page = CmsPage.objects.filter(slug=cleaned, status=PageStatus.PUBLISHED).first()
        return serialize_page(page) if page else None

    return pages_cache_get_or_set("public_slug", {"slug": cleaned}, _build)


def create_page(*, admin, payload: Any) -> dict[str, Any]:
    cleaned, field_errors = validate_page_payload(payload)
    if cleaned is None:
        raise PageServiceError(
            "VALIDATION",
            "Fix the highlighted fields.",
            status_code=422,
            field_errors=field_errors,
        )

    if CmsPage.objects.filter(slug__iexact=cleaned["slug"]).exists():
        raise PageServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors={"slug": "This permalink is already used by another page"},
        )

    try:
        with transaction.atomic():
            page = CmsPage.objects.create(
                name=cleaned["name"],
                slug=cleaned["slug"],
                description=cleaned["description"],
                status=cleaned["status"],
                template=cleaned["template"],
                image_url=cleaned["imageUrl"],
                blocks=cleaned["blocks"],
                faqs=cleaned["faqs"],
                seo_title=cleaned["seoTitle"],
                seo_description=cleaned["seoDescription"],
                noindex=cleaned["noindex"],
                show_in_header=cleaned["showInHeader"],
                show_in_footer=cleaned["showInFooter"],
                is_system=False,
            )
            _add_revision(page, author=_author_label(admin), note="Page created")
    except IntegrityError as exc:
        raise PageServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors={"slug": "This permalink is already used by another page"},
        ) from exc

    invalidate_pages_cache()
    _log_page_activity(admin, f"created page {page.name}", reference_code=f"/{page.slug}")
    return serialize_page(page)


def update_page(*, admin, page_id: int, payload: Any, note: str = "Page updated") -> dict[str, Any]:
    existing = CmsPage.objects.filter(id=page_id).first()
    if existing is None:
        raise PageServiceError("NOT_FOUND", "This page no longer exists.", status_code=404)

    cleaned, field_errors = validate_page_payload(payload)
    if cleaned is None:
        raise PageServiceError(
            "VALIDATION",
            "Fix the highlighted fields.",
            status_code=422,
            field_errors=field_errors,
        )

    if existing.is_system and cleaned["slug"] != existing.slug:
        raise PageServiceError(
            "FORBIDDEN",
            "The permalink of a system page cannot be changed.",
            status_code=403,
            field_errors={"slug": "Permalink is locked for system pages"},
        )

    if CmsPage.objects.exclude(id=page_id).filter(slug__iexact=cleaned["slug"]).exists():
        raise PageServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors={"slug": "This permalink is already used by another page"},
        )

    try:
        with transaction.atomic():
            existing.name = cleaned["name"]
            existing.slug = cleaned["slug"]
            existing.description = cleaned["description"]
            existing.status = cleaned["status"]
            existing.template = cleaned["template"]
            existing.image_url = cleaned["imageUrl"]
            existing.blocks = cleaned["blocks"]
            existing.faqs = cleaned["faqs"]
            existing.seo_title = cleaned["seoTitle"]
            existing.seo_description = cleaned["seoDescription"]
            existing.noindex = cleaned["noindex"]
            existing.show_in_header = cleaned["showInHeader"]
            existing.show_in_footer = cleaned["showInFooter"]
            existing.save()
            _add_revision(existing, author=_author_label(admin), note=note)
    except IntegrityError as exc:
        raise PageServiceError(
            "CONFLICT",
            "This permalink is already used.",
            status_code=409,
            field_errors={"slug": "This permalink is already used by another page"},
        ) from exc

    invalidate_pages_cache()
    _log_page_activity(admin, f"updated page {existing.name}", reference_code=f"/{existing.slug}")
    return serialize_page(existing)


def delete_page(*, admin, page_id: int) -> dict[str, int]:
    existing = CmsPage.objects.filter(id=page_id).first()
    if existing is None:
        raise PageServiceError("NOT_FOUND", "This page no longer exists.", status_code=404)
    if existing.is_system:
        raise PageServiceError(
            "FORBIDDEN",
            f'"{existing.name}" is a system page and cannot be deleted.',
            status_code=403,
        )

    name = existing.name
    slug = existing.slug
    with transaction.atomic():
        existing.delete()

    invalidate_pages_cache()
    _log_page_activity(admin, f"deleted page {name}", reference_code=f"/{slug}")
    return {"id": page_id}


def bulk_set_status(*, admin, ids: Any, next_status: Any) -> dict[str, int]:
    valid_ids = _validate_bulk_ids(ids)
    if next_status not in (PageStatus.PUBLISHED, PageStatus.DRAFT):
        raise PageServiceError("VALIDATION", "Unknown status.", status_code=422)

    author = _author_label(admin)
    note = "Published" if next_status == PageStatus.PUBLISHED else "Moved to draft"
    updated = 0
    with transaction.atomic():
        targets = list(CmsPage.objects.select_for_update().filter(id__in=valid_ids))
        for page in targets:
            if page.status != next_status:
                page.status = next_status
                page.save(update_fields=["status", "updated_at"])
                _add_revision(page, author=author, note=note)
                updated += 1

    if updated > 0:
        invalidate_pages_cache()
        _log_page_activity(admin, f"set {updated} page(s) to {next_status}")
    return {"updated": updated}


def bulk_delete_pages(*, admin, ids: Any) -> dict[str, int]:
    valid_ids = _validate_bulk_ids(ids)
    with transaction.atomic():
        targets = list(CmsPage.objects.select_for_update().filter(id__in=valid_ids))
        deletable_ids = [p.id for p in targets if not p.is_system]
        skipped = len(targets) - len(deletable_ids)
        if deletable_ids:
            CmsPage.objects.filter(id__in=deletable_ids).delete()

    if deletable_ids:
        invalidate_pages_cache()
        _log_page_activity(admin, f"deleted {len(deletable_ids)} page(s)")
    return {"deleted": len(deletable_ids), "skipped": skipped}


def list_revisions(page_id: int) -> list[dict[str, Any]]:
    if not CmsPage.objects.filter(id=page_id).exists():
        raise PageServiceError("NOT_FOUND", "This page no longer exists.", status_code=404)
    revs = CmsPageRevision.objects.filter(page_id=page_id).order_by("-created_at")
    return [serialize_revision(r) for r in revs]


def restore_revision(*, admin, page_id: int, revision_id: str) -> dict[str, Any]:
    try:
        parsed_rev_id = uuid.UUID(str(revision_id))
    except (ValueError, TypeError) as exc:
        raise PageServiceError(
            "NOT_FOUND", "This version no longer exists.", status_code=404
        ) from exc

    revision = CmsPageRevision.objects.filter(id=parsed_rev_id, page_id=page_id).first()
    if revision is None:
        raise PageServiceError("NOT_FOUND", "This version no longer exists.", status_code=404)

    date_part = revision.created_at.strftime("%Y-%m-%d") if revision.created_at else "previous"
    return update_page(
        admin=admin,
        page_id=page_id,
        payload=revision.snapshot,
        note=f"Restored version from {date_part}",
    )


def upload_page_image(*, admin, uploaded_file) -> dict[str, str]:
    """Validate binary image header and persist to Cloudinary or bounded DB fallback."""
    if uploaded_file is None:
        raise PageServiceError("VALIDATION", "Please select an image file.", status_code=422)

    if uploaded_file.size == 0:
        raise PageServiceError("VALIDATION", "Uploaded image is empty.", status_code=422)
    if uploaded_file.size > MAX_PAGE_IMAGE_BYTES:
        raise PageServiceError("VALIDATION", "Image must be 5 MB or smaller.", status_code=413)

    raw_bytes = uploaded_file.read(MAX_PAGE_IMAGE_BYTES + 1)
    if not raw_bytes:
        raise PageServiceError("VALIDATION", "Uploaded image is empty.", status_code=422)
    if len(raw_bytes) > MAX_PAGE_IMAGE_BYTES:
        raise PageServiceError("VALIDATION", "Image must be 5 MB or smaller.", status_code=413)

    detected_mime = detect_image_mime(raw_bytes)
    if detected_mime is None:
        raise PageServiceError(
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
                folder="cloth_ceiling/pages",
                resource_type="image",
                allowed_formats=["png", "jpg", "jpeg", "webp"],
            )
            secure_url = str(upload_result.get("secure_url") or "")
            if not secure_url.startswith("https://"):
                raise PageServiceError(
                    "VALIDATION", "Unable to store page image right now.", status_code=502
                )
            _log_page_activity(admin, "uploaded a page image")
            return {"url": secure_url}
        except PageServiceError:
            raise
        except Exception as exc:
            logger.exception("Cloudinary page image upload failed")
            raise PageServiceError(
                "VALIDATION",
                "Unable to upload image to media storage. Please try again.",
                status_code=502,
            ) from exc

    media = CmsPageMedia.objects.create(
        mime_type=detected_mime,
        data=raw_bytes,
        size_bytes=len(raw_bytes),
    )
    _log_page_activity(admin, "uploaded a page image")
    return {"url": f"/api/pages/media/{media.id}"}
