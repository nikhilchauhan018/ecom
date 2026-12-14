"""Domain services for Sliders & Slides CRUD, reordering, image upload, and storefront delivery."""

from __future__ import annotations

import io
import logging
import re
import uuid
from typing import Any
from urllib.parse import urlparse

from django.conf import settings
from django.db import transaction
from django.db.models import Max, Q
from django.utils import timezone

from apps.admin_auth.models import AdminRole
from apps.admin_auth.profile_services import detect_image_mime, is_cloudinary_configured
from apps.dashboard.models import ActivityActorType
from apps.dashboard.services import record_admin_activity
from apps.sliders.cache import invalidate_sliders_cache
from apps.sliders.models import Slide, Slider, SliderMedia, SliderPlacement, SliderStatus

logger = logging.getLogger(__name__)

HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
MAX_SLIDE_IMAGE_BYTES = 5 * 1024 * 1024


class SlidersServiceError(Exception):
    """Domain error with explicit HTTP status code and machine-readable code."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "sliders_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def normalize_slider_key(raw: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", str(raw or "").strip().lower()).strip("-")
    return (cleaned or "home-slider")[:80]


def validate_cta_url(raw: str) -> str:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return "/shop"
    if cleaned.startswith("//"):
        raise SlidersServiceError(
            "Target URL must start with / (storefront path) or https://.",
            status_code=422,
            code="invalid_url",
        )
    if cleaned.startswith("/"):
        return cleaned[:500]
    parsed = urlparse(cleaned)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        return cleaned[:500]
    raise SlidersServiceError(
        "Target URL must start with / (storefront path) or https://.",
        status_code=422,
        code="invalid_url",
    )


def validate_image_url(raw: str, *, field_label: str = "Slide image URL") -> str:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return ""
    if cleaned.startswith("//"):
        raise SlidersServiceError(
            f"{field_label} must start with https:// or a valid media path.",
            status_code=422,
            code="invalid_image_url",
        )
    if cleaned.startswith("/"):
        return cleaned[:1000]
    parsed = urlparse(cleaned)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        return cleaned[:1000]
    raise SlidersServiceError(
        f"{field_label} must use https://, http://, or an uploaded media path.",
        status_code=422,
        code="invalid_image_url",
    )


def validate_backdrop_color(raw: str) -> str:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return "#cbd5cf"
    if not HEX_COLOR_RE.match(cleaned):
        raise SlidersServiceError(
            "Backdrop color must be a valid hex color (e.g. #cbd5cf).",
            status_code=422,
            code="invalid_color",
        )
    return cleaned


def _actor_type(admin) -> str:
    return ActivityActorType.OWNER if admin.role == AdminRole.OWNER else ActivityActorType.STAFF


def _log_slider_activity(*, admin, action_text: str, reference_code: str = "") -> None:
    record_admin_activity(
        actor_type=_actor_type(admin),
        actor_admin=admin,
        action_text=action_text[:180],
        reference_code=reference_code[:40],
        category="sliders",
    )


def _resolve_slider(slider_ref: str) -> Slider | None:
    cleaned = str(slider_ref or "").strip()
    if not cleaned:
        return None
    try:
        parsed_uuid = uuid.UUID(cleaned)
        found = Slider.objects.prefetch_related("slides").filter(id=parsed_uuid).first()
        if found is not None:
            return found
    except (ValueError, TypeError):
        pass
    return Slider.objects.prefetch_related("slides").filter(key__iexact=cleaned).first()


def _resolve_slide(slider: Slider, slide_ref: str) -> Slide | None:
    try:
        parsed_uuid = uuid.UUID(str(slide_ref or "").strip())
    except (ValueError, TypeError):
        return None
    return Slide.objects.filter(slider=slider, id=parsed_uuid).first()


def serialize_slide(slide: Slide) -> dict[str, Any]:
    return {
        "id": str(slide.id),
        "order": int(slide.sort_order),
        "eyebrow": slide.eyebrow,
        "title": slide.title,
        "subtitle": slide.subtitle,
        "ctaLabel": slide.cta_label,
        "ctaUrl": slide.cta_url,
        "openInNewTab": bool(slide.open_in_new_tab),
        "imageUrl": slide.image_url,
        "mobileImageUrl": slide.mobile_image_url,
        "imageAlt": slide.image_alt,
        "backdropColor": slide.backdrop_color,
        "active": bool(slide.active),
    }


def serialize_slider(slider: Slider, *, active_slides_only: bool = False) -> dict[str, Any]:
    slides_qs = sorted(
        slider.slides.all(),
        key=lambda item: (item.sort_order, item.created_at),
    )
    if active_slides_only:
        slides_qs = [item for item in slides_qs if item.active]
    return {
        "id": str(slider.id),
        "name": slider.name,
        "key": slider.key,
        "placement": slider.placement,
        "description": slider.description,
        "status": slider.status,
        "autoplay": bool(slider.autoplay),
        "autoplaySpeed": int(slider.autoplay_speed),
        "showArrows": bool(slider.show_arrows),
        "showDots": bool(slider.show_dots),
        "infiniteLoop": bool(slider.infinite_loop),
        "updatedAt": slider.updated_at.isoformat(),
        "slides": [serialize_slide(slide) for slide in slides_qs],
    }


def summarize_sliders() -> dict[str, int]:
    sliders = list(Slider.objects.prefetch_related("slides").all())
    total_sliders = len(sliders)
    published_sliders = sum(1 for item in sliders if item.status == SliderStatus.PUBLISHED)
    total_slides = sum(len(item.slides.all()) for item in sliders)
    active_slides = sum(1 for item in sliders for slide in item.slides.all() if slide.active)
    return {
        "totalSliders": total_sliders,
        "publishedSliders": published_sliders,
        "totalSlides": total_slides,
        "activeSlides": active_slides,
    }


def list_sliders(
    *,
    search: str = "",
    status_filter: str = "",
    placement_filter: str = "",
) -> dict[str, Any]:
    qs = Slider.objects.prefetch_related("slides").all()
    if search:
        qs = qs.filter(
            Q(name__icontains=search) | Q(key__icontains=search) | Q(description__icontains=search)
        )
    if status_filter and status_filter in SliderStatus.values:
        qs = qs.filter(status=status_filter)
    if placement_filter and placement_filter in SliderPlacement.values:
        qs = qs.filter(placement=placement_filter)

    rows = [serialize_slider(item) for item in qs.order_by("-updated_at")]
    return {
        "data": rows,
        "meta": {"total": len(rows)},
        "summary": summarize_sliders(),
    }


def get_slider(slider_ref: str) -> dict[str, Any] | None:
    slider = _resolve_slider(slider_ref)
    return serialize_slider(slider) if slider is not None else None


def create_slider(*, admin, data: dict[str, Any]) -> dict[str, Any]:
    name = str(data["name"]).strip()
    key = normalize_slider_key(data.get("key") or name)
    if Slider.objects.filter(key__iexact=key).exists():
        raise SlidersServiceError(
            f'A slider with key "{key}" already exists.',
            status_code=422,
            code="duplicate_key",
        )

    with transaction.atomic():
        slider = Slider.objects.create(
            name=name,
            key=key,
            placement=data.get("placement") or SliderPlacement.HOME_HERO_SLIDER,
            description=str(data.get("description") or "").strip(),
            status=data.get("status") or SliderStatus.DRAFT,
            autoplay=bool(data.get("autoplay", True)),
            autoplay_speed=max(1500, int(data.get("autoplaySpeed") or 5000)),
            show_arrows=bool(data.get("showArrows", True)),
            show_dots=bool(data.get("showDots", True)),
            infinite_loop=bool(data.get("infiniteLoop", True)),
        )
        _log_slider_activity(
            admin=admin,
            action_text=f'Created slider "{slider.name}" ({slider.key})',
            reference_code=slider.key,
        )
    invalidate_sliders_cache()
    slider = Slider.objects.prefetch_related("slides").get(id=slider.id)
    return serialize_slider(slider)


def update_slider(*, admin, slider_ref: str, data: dict[str, Any]) -> dict[str, Any]:
    with transaction.atomic():
        slider = _resolve_slider(slider_ref)
        if slider is None:
            raise SlidersServiceError("Slider not found.", status_code=404, code="not_found")

        if "name" in data:
            slider.name = str(data["name"]).strip()
        if "key" in data:
            new_key = normalize_slider_key(data["key"] or slider.name)
            if Slider.objects.exclude(id=slider.id).filter(key__iexact=new_key).exists():
                raise SlidersServiceError(
                    f'A slider with key "{new_key}" already exists.',
                    status_code=422,
                    code="duplicate_key",
                )
            slider.key = new_key
        if "placement" in data:
            slider.placement = data["placement"]
        if "description" in data:
            slider.description = str(data["description"] or "").strip()
        if "status" in data:
            slider.status = data["status"]
        if "autoplay" in data:
            slider.autoplay = bool(data["autoplay"])
        if "autoplaySpeed" in data:
            slider.autoplay_speed = max(1500, int(data["autoplaySpeed"]))
        if "showArrows" in data:
            slider.show_arrows = bool(data["showArrows"])
        if "showDots" in data:
            slider.show_dots = bool(data["showDots"])
        if "infiniteLoop" in data:
            slider.infinite_loop = bool(data["infiniteLoop"])

        slider.save()
        _log_slider_activity(
            admin=admin,
            action_text=f'Updated slider "{slider.name}" ({slider.key})',
            reference_code=slider.key,
        )
    invalidate_sliders_cache()
    slider = Slider.objects.prefetch_related("slides").get(id=slider.id)
    return serialize_slider(slider)


def toggle_slider_status(*, admin, slider_ref: str) -> dict[str, Any]:
    with transaction.atomic():
        slider = _resolve_slider(slider_ref)
        if slider is None:
            raise SlidersServiceError("Slider not found.", status_code=404, code="not_found")
        slider.status = (
            SliderStatus.DRAFT
            if slider.status == SliderStatus.PUBLISHED
            else SliderStatus.PUBLISHED
        )
        slider.save(update_fields=["status", "updated_at"])
        _log_slider_activity(
            admin=admin,
            action_text=f'Set slider "{slider.name}" to {slider.status}',
            reference_code=slider.key,
        )
    invalidate_sliders_cache()
    slider = Slider.objects.prefetch_related("slides").get(id=slider.id)
    return serialize_slider(slider)


def delete_slider(*, admin, slider_ref: str) -> dict[str, bool]:
    with transaction.atomic():
        slider = _resolve_slider(slider_ref)
        if slider is None:
            return {"deleted": False}
        name = slider.name
        key = slider.key
        slider.delete()
        _log_slider_activity(
            admin=admin,
            action_text=f'Deleted slider "{name}" ({key})',
            reference_code=key,
        )
    invalidate_sliders_cache()
    return {"deleted": True}


def add_slide(*, admin, slider_ref: str, data: dict[str, Any]) -> dict[str, Any]:
    cta_url = validate_cta_url(data.get("ctaUrl", "/shop"))
    image_url = validate_image_url(data.get("imageUrl", ""), field_label="Desktop slide image URL")
    mobile_image_url = validate_image_url(
        data.get("mobileImageUrl", ""),
        field_label="Mobile slide image URL",
    )
    backdrop_color = validate_backdrop_color(data.get("backdropColor", "#cbd5cf"))
    title = str(data["title"]).strip()
    image_alt = str(data.get("imageAlt") or title).strip()[:200]

    with transaction.atomic():
        slider = _resolve_slider(slider_ref)
        if slider is None:
            raise SlidersServiceError("Slider not found.", status_code=404, code="not_found")

        max_order = Slide.objects.filter(slider=slider).aggregate(val=Max("sort_order"))["val"] or 0
        Slide.objects.create(
            slider=slider,
            sort_order=max_order + 1,
            eyebrow=str(data.get("eyebrow") or "").strip()[:80],
            title=title[:200],
            subtitle=str(data.get("subtitle") or "").strip()[:300],
            cta_label=str(data.get("ctaLabel") or "").strip()[:60],
            cta_url=cta_url,
            open_in_new_tab=bool(data.get("openInNewTab", False)),
            image_url=image_url,
            mobile_image_url=mobile_image_url,
            image_alt=image_alt,
            backdrop_color=backdrop_color,
            active=bool(data.get("active", True)),
        )
        slider.updated_at = timezone.now()
        slider.save(update_fields=["updated_at"])
        _log_slider_activity(
            admin=admin,
            action_text=f'Added slide "{title[:40]}" to slider "{slider.name}"',
            reference_code=slider.key,
        )
    invalidate_sliders_cache()
    slider = Slider.objects.prefetch_related("slides").get(id=slider.id)
    return serialize_slider(slider)


def update_slide(
    *,
    admin,
    slider_ref: str,
    slide_id: str,
    data: dict[str, Any],
) -> dict[str, Any]:
    cta_url = validate_cta_url(data.get("ctaUrl", "/shop"))
    image_url = validate_image_url(data.get("imageUrl", ""), field_label="Desktop slide image URL")
    mobile_image_url = validate_image_url(
        data.get("mobileImageUrl", ""),
        field_label="Mobile slide image URL",
    )
    backdrop_color = validate_backdrop_color(data.get("backdropColor", "#cbd5cf"))
    title = str(data["title"]).strip()
    image_alt = str(data.get("imageAlt") or title).strip()[:200]

    with transaction.atomic():
        slider = _resolve_slider(slider_ref)
        if slider is None:
            raise SlidersServiceError("Slider not found.", status_code=404, code="not_found")
        slide = _resolve_slide(slider, slide_id)
        if slide is None:
            raise SlidersServiceError("Slide not found.", status_code=404, code="slide_not_found")

        slide.eyebrow = str(data.get("eyebrow") or "").strip()[:80]
        slide.title = title[:200]
        slide.subtitle = str(data.get("subtitle") or "").strip()[:300]
        slide.cta_label = str(data.get("ctaLabel") or "").strip()[:60]
        slide.cta_url = cta_url
        slide.open_in_new_tab = bool(data.get("openInNewTab", False))
        slide.image_url = image_url
        slide.mobile_image_url = mobile_image_url
        slide.image_alt = image_alt
        slide.backdrop_color = backdrop_color
        slide.active = bool(data.get("active", True))
        slide.save()

        slider.updated_at = timezone.now()
        slider.save(update_fields=["updated_at"])
        _log_slider_activity(
            admin=admin,
            action_text=f'Updated slide "{title[:40]}" in slider "{slider.name}"',
            reference_code=slider.key,
        )
    invalidate_sliders_cache()
    slider = Slider.objects.prefetch_related("slides").get(id=slider.id)
    return serialize_slider(slider)


def toggle_slide_status(*, admin, slider_ref: str, slide_id: str) -> dict[str, Any]:
    with transaction.atomic():
        slider = _resolve_slider(slider_ref)
        if slider is None:
            raise SlidersServiceError("Slider not found.", status_code=404, code="not_found")
        slide = _resolve_slide(slider, slide_id)
        if slide is None:
            raise SlidersServiceError("Slide not found.", status_code=404, code="slide_not_found")

        slide.active = not slide.active
        slide.save(update_fields=["active", "updated_at"])
        slider.updated_at = timezone.now()
        slider.save(update_fields=["updated_at"])
        _log_slider_activity(
            admin=admin,
            action_text=(
                f"{'Activated' if slide.active else 'Paused'} slide "
                f'"{slide.title[:40]}" in "{slider.name}"'
            ),
            reference_code=slider.key,
        )
    invalidate_sliders_cache()
    slider = Slider.objects.prefetch_related("slides").get(id=slider.id)
    return serialize_slider(slider)


def reorder_slide(
    *,
    admin,
    slider_ref: str,
    index: int,
    direction: str,
) -> dict[str, Any]:
    with transaction.atomic():
        slider = _resolve_slider(slider_ref)
        if slider is None:
            raise SlidersServiceError("Slider not found.", status_code=404, code="not_found")

        slides = list(Slide.objects.filter(slider=slider).order_by("sort_order", "created_at"))
        next_index = index - 1 if direction == "up" else index + 1
        if 0 <= index < len(slides) and 0 <= next_index < len(slides):
            moved = slides.pop(index)
            slides.insert(next_index, moved)
            for idx, item in enumerate(slides, start=1):
                if item.sort_order != idx:
                    item.sort_order = idx
                    item.save(update_fields=["sort_order", "updated_at"])
            slider.updated_at = timezone.now()
            slider.save(update_fields=["updated_at"])
            _log_slider_activity(
                admin=admin,
                action_text=f'Reordered slides in slider "{slider.name}"',
                reference_code=slider.key,
            )
    invalidate_sliders_cache()
    slider = Slider.objects.prefetch_related("slides").get(id=slider.id)
    return serialize_slider(slider)


def delete_slide(*, admin, slider_ref: str, slide_id: str) -> dict[str, Any]:
    with transaction.atomic():
        slider = _resolve_slider(slider_ref)
        if slider is None:
            raise SlidersServiceError("Slider not found.", status_code=404, code="not_found")
        slide = _resolve_slide(slider, slide_id)
        if slide is None:
            raise SlidersServiceError("Slide not found.", status_code=404, code="slide_not_found")

        slide_title = slide.title[:40]
        slide.delete()

        remaining = list(Slide.objects.filter(slider=slider).order_by("sort_order", "created_at"))
        for idx, item in enumerate(remaining, start=1):
            if item.sort_order != idx:
                item.sort_order = idx
                item.save(update_fields=["sort_order", "updated_at"])

        slider.updated_at = timezone.now()
        slider.save(update_fields=["updated_at"])
        _log_slider_activity(
            admin=admin,
            action_text=f'Removed slide "{slide_title}" from slider "{slider.name}"',
            reference_code=slider.key,
        )
    invalidate_sliders_cache()
    slider = Slider.objects.prefetch_related("slides").get(id=slider.id)
    return serialize_slider(slider)


def upload_slider_image(*, admin, uploaded_file) -> dict[str, str]:
    """Validate slide image via magic bytes and persist to Cloudinary or DB fallback."""
    if uploaded_file is None:
        raise SlidersServiceError(
            "Please select an image file to upload.",
            status_code=422,
            code="missing_file",
        )

    size = int(getattr(uploaded_file, "size", 0) or 0)
    if size <= 0 or size > MAX_SLIDE_IMAGE_BYTES:
        raise SlidersServiceError(
            "Slide image must be between 1 byte and 5 MB.",
            status_code=422,
            code="invalid_file_size",
        )

    raw_bytes = uploaded_file.read()
    detected_mime = detect_image_mime(raw_bytes)
    if not detected_mime:
        raise SlidersServiceError(
            "Only PNG, JPG, and WebP images are allowed (SVG and non-image files are blocked).",
            status_code=422,
            code="invalid_image_type",
        )

    if is_cloudinary_configured() and not getattr(settings, "TESTING", False):
        try:
            import cloudinary.uploader

            upload_result = cloudinary.uploader.upload(
                io.BytesIO(raw_bytes),
                folder="cloth_ceiling/sliders",
                resource_type="image",
                allowed_formats=["png", "jpg", "jpeg", "webp"],
            )
            secure_url = str(upload_result.get("secure_url") or "")
            if not secure_url.startswith("https://"):
                raise SlidersServiceError(
                    "Unable to store slide image right now.",
                    status_code=502,
                    code="upload_failed",
                )
            _log_slider_activity(admin=admin, action_text="Uploaded a slide image")
            return {"url": secure_url}
        except SlidersServiceError:
            raise
        except Exception as exc:
            logger.exception("Cloudinary slide image upload failed")
            raise SlidersServiceError(
                "Unable to upload image to media storage. Please try again.",
                status_code=502,
                code="upload_failed",
            ) from exc

    safe_name = str(getattr(uploaded_file, "name", "slide.png") or "slide.png")[:255]
    media = SliderMedia.objects.create(
        filename=safe_name,
        mime_type=detected_mime,
        size_bytes=len(raw_bytes),
        data=raw_bytes,
    )
    _log_slider_activity(admin=admin, action_text="Uploaded a slide image")
    return {"url": f"/api/sliders/media/{media.id}"}


def get_published_slider_by_placement(placement: str = "") -> dict[str, Any] | None:
    """Return the latest published slider for a placement that has >=1 active slide."""
    qs = Slider.objects.prefetch_related("slides").filter(status=SliderStatus.PUBLISHED)
    slot = str(placement or "").strip()
    if slot:
        qs = qs.filter(placement=slot)

    for slider in qs.order_by("-updated_at"):
        serialized = serialize_slider(slider, active_slides_only=True)
        if serialized["slides"]:
            return serialized
    return None
