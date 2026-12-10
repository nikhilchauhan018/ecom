"""Domain services for Ads & Banners CRUD, storefront delivery, tracking, and media uploads."""

from __future__ import annotations

import io
import logging
import re
import uuid
from datetime import date
from urllib.parse import urlparse

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, F, Q
from django.utils import timezone

from apps.admin_auth.models import AdminRole
from apps.admin_auth.profile_services import detect_image_mime, is_cloudinary_configured
from apps.ads.cache import invalidate_ads_cache
from apps.ads.models import AdCampaign, AdMedia, AdPlacement, AdStatus
from apps.dashboard.models import ActivityActorType
from apps.dashboard.services import record_admin_activity

logger = logging.getLogger(__name__)

HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$")
DATE_ISO_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
MAX_AD_IMAGE_BYTES = 5 * 1024 * 1024


class AdsServiceError(Exception):
    """Domain error with explicit HTTP status code and machine-readable code."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "ads_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def normalize_ad_key(raw: str) -> str:
    cleaned = re.sub(r"[^A-Z0-9]+", "-", str(raw or "").strip().upper()).strip("-")
    return (cleaned or "HOME-AD")[:64]


def calculate_ctr(clicks: int, impressions: int) -> float:
    safe_impressions = int(impressions or 0)
    if safe_impressions <= 0:
        return 0.0
    safe_clicks = max(0, int(clicks or 0))
    return round((safe_clicks / safe_impressions) * 100, 2)


def validate_cta_url(raw: str) -> str:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return "/shop"
    if cleaned.startswith("//"):
        raise AdsServiceError(
            "Target URL must start with / (storefront path) or https://.",
            status_code=422,
            code="invalid_url",
        )
    if cleaned.startswith("/"):
        return cleaned[:500]
    parsed = urlparse(cleaned)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        return cleaned[:500]
    raise AdsServiceError(
        "Target URL must start with / (storefront path) or https://.",
        status_code=422,
        code="invalid_url",
    )


def validate_image_url(raw: str, *, field_label: str = "Banner image URL") -> str:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return ""
    if cleaned.startswith("//"):
        raise AdsServiceError(
            f"{field_label} must start with https:// or a valid media path.",
            status_code=422,
            code="invalid_image_url",
        )
    if cleaned.startswith("/"):
        return cleaned[:1000]
    parsed = urlparse(cleaned)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        return cleaned[:1000]
    raise AdsServiceError(
        f"{field_label} must use https://, http://, or an uploaded media path.",
        status_code=422,
        code="invalid_image_url",
    )


def validate_backdrop_color(raw: str) -> str:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return "#cbd5cf"
    if not HEX_COLOR_RE.match(cleaned):
        raise AdsServiceError(
            "Backdrop color must be a valid hex code (e.g. #f5dfd5).",
            status_code=422,
            code="invalid_color",
        )
    return cleaned.lower()


def parse_optional_date(raw: str | None, *, field_label: str) -> date | None:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return None
    if not DATE_ISO_RE.match(cleaned):
        raise AdsServiceError(
            f"{field_label} must be in YYYY-MM-DD format.",
            status_code=422,
            code="invalid_date",
        )
    try:
        return date.fromisoformat(cleaned)
    except ValueError as exc:
        raise AdsServiceError(
            f"{field_label} is not a valid calendar date.",
            status_code=422,
            code="invalid_date",
        ) from exc


def serialize_ad(ad: AdCampaign) -> dict:
    return {
        "id": str(ad.id),
        "key": ad.key,
        "name": ad.name,
        "placement": ad.placement,
        "eyebrow": ad.eyebrow,
        "title": ad.title,
        "subtitle": ad.subtitle,
        "ctaLabel": ad.cta_label,
        "ctaUrl": ad.cta_url,
        "openInNewTab": ad.open_in_new_tab,
        "imageUrl": ad.image_url,
        "mobileImageUrl": ad.mobile_image_url,
        "imageAlt": ad.image_alt,
        "backdropColor": ad.backdrop_color,
        "status": ad.status,
        "priority": ad.priority,
        "startsAt": ad.starts_at.isoformat() if ad.starts_at else "",
        "endsAt": ad.ends_at.isoformat() if ad.ends_at else "",
        "impressions": ad.impressions,
        "clicks": ad.clicks,
        "updatedAt": ad.updated_at.isoformat() if ad.updated_at else None,
        "createdAt": ad.created_at.isoformat() if ad.created_at else None,
    }


def summarize_ads(items: list[dict]) -> dict:
    totals = {
        "total": 0,
        "published": 0,
        "scheduled": 0,
        "draft": 0,
        "impressions": 0,
        "clicks": 0,
    }
    for item in items:
        totals["total"] += 1
        st = item["status"]
        if st == AdStatus.PUBLISHED:
            totals["published"] += 1
        elif st == AdStatus.SCHEDULED:
            totals["scheduled"] += 1
        elif st == AdStatus.DRAFT:
            totals["draft"] += 1
        totals["impressions"] += int(item["impressions"] or 0)
        totals["clicks"] += int(item["clicks"] or 0)

    return {
        **totals,
        "avgCtr": calculate_ctr(totals["clicks"], totals["impressions"]),
    }


def _log_ads_activity(*, admin, action_text: str, reference_code: str = "") -> None:
    if admin is None:
        actor_type = ActivityActorType.SYSTEM
    elif getattr(admin, "role", "") == AdminRole.OWNER:
        actor_type = ActivityActorType.OWNER
    else:
        actor_type = ActivityActorType.STAFF

    record_admin_activity(
        action_text=action_text[:255],
        actor_type=actor_type,
        actor_admin=admin,
        reference_code=reference_code[:40],
        category="ads",
    )


def _resolve_ad(ad_ref: str, *, for_update: bool = False) -> AdCampaign | None:
    raw = str(ad_ref or "").strip()
    if not raw:
        return None
    qs = AdCampaign.objects.select_for_update() if for_update else AdCampaign.objects
    try:
        parsed = uuid.UUID(raw)
        return qs.filter(id=parsed).first()
    except ValueError:
        return qs.filter(key__iexact=raw).first()


# ---------------------------------------------------------------------------
# Admin CRUD & Bulk Operations
# ---------------------------------------------------------------------------


def list_ads(
    *,
    search: str = "",
    placement: str = "",
    status_filter: str = "",
    sort_field: str = "updatedAt",
    sort_order: str = "desc",
    page: int = 1,
    page_size: int = 10,
) -> dict:
    qs = AdCampaign.objects.all()
    if placement:
        qs = qs.filter(placement=placement)
    if status_filter:
        qs = qs.filter(status=status_filter)

    q = search.strip().lower()
    matched: list[dict] = []
    for ad in qs:
        if q:
            hay = f"{ad.name} {ad.key} {ad.title} {ad.eyebrow} {ad.cta_url}".lower()
            if q not in hay:
                continue
        matched.append(serialize_ad(ad))

    summary = summarize_ads(matched)

    reverse = sort_order.lower() != "asc"
    if sort_field == "name":
        matched.sort(key=lambda item: item["name"].lower(), reverse=reverse)
    elif sort_field == "placement":
        matched.sort(key=lambda item: item["placement"], reverse=reverse)
    elif sort_field == "priority":
        matched.sort(key=lambda item: int(item["priority"] or 0), reverse=reverse)
    elif sort_field == "impressions":
        matched.sort(key=lambda item: int(item["impressions"] or 0), reverse=reverse)
    elif sort_field == "clicks":
        matched.sort(key=lambda item: int(item["clicks"] or 0), reverse=reverse)
    elif sort_field == "ctr":
        matched.sort(
            key=lambda item: calculate_ctr(item["clicks"], item["impressions"]),
            reverse=reverse,
        )
    elif sort_field == "status":
        matched.sort(key=lambda item: item["status"], reverse=reverse)
    else:
        matched.sort(key=lambda item: item["updatedAt"] or "", reverse=reverse)

    safe_size = max(1, min(100, int(page_size or 10)))
    total = len(matched)
    total_pages = max(1, (total + safe_size - 1) // safe_size)
    safe_page = min(max(1, int(page or 1)), total_pages)
    start = (safe_page - 1) * safe_size

    counts_qs = (
        AdCampaign.objects.filter(status=AdStatus.PUBLISHED)
        .values("placement")
        .annotate(cnt=Count("id"))
    )
    live_by_slot = {row["placement"]: row["cnt"] for row in counts_qs}
    placement_counts = {slot.value: live_by_slot.get(slot.value, 0) for slot in AdPlacement}

    return {
        "data": matched[start : start + safe_size],
        "meta": {
            "page": safe_page,
            "pageSize": safe_size,
            "total": total,
            "totalPages": total_pages,
        },
        "summary": summary,
        "placementCounts": placement_counts,
    }


def get_ad(ad_ref: str) -> dict | None:
    ad = _resolve_ad(ad_ref)
    return serialize_ad(ad) if ad is not None else None


def create_ad(*, admin, data: dict) -> dict:
    name = str(data.get("name") or "").strip()
    title = str(data.get("title") or "").strip()
    key = normalize_ad_key(data.get("key") or name)

    if AdCampaign.objects.filter(key__iexact=key).exists():
        raise AdsServiceError(
            f'An ad with key "{key}" already exists.',
            status_code=409,
            code="duplicate_key",
        )

    starts_at = parse_optional_date(data.get("startsAt"), field_label="Start date")
    ends_at = parse_optional_date(data.get("endsAt"), field_label="End date")
    if starts_at and ends_at and ends_at < starts_at:
        raise AdsServiceError(
            "End date cannot be earlier than start date.",
            status_code=422,
            code="invalid_schedule",
        )

    cta_url = validate_cta_url(data.get("ctaUrl", "/shop"))
    image_url = validate_image_url(data.get("imageUrl", ""), field_label="Desktop banner image")
    mobile_image_url = validate_image_url(
        data.get("mobileImageUrl", ""), field_label="Mobile banner image"
    )
    backdrop_color = validate_backdrop_color(data.get("backdropColor", "#cbd5cf"))

    try:
        ad = AdCampaign.objects.create(
            key=key,
            name=name[:140],
            placement=data["placement"],
            eyebrow=str(data.get("eyebrow") or "").strip()[:80],
            title=title[:240],
            subtitle=str(data.get("subtitle") or "").strip()[:320],
            cta_label=str(data.get("ctaLabel") or "").strip()[:60],
            cta_url=cta_url,
            open_in_new_tab=bool(data.get("openInNewTab", False)),
            image_url=image_url,
            mobile_image_url=mobile_image_url,
            image_alt=(str(data.get("imageAlt") or name).strip())[:180],
            backdrop_color=backdrop_color,
            status=data.get("status", AdStatus.DRAFT),
            priority=max(1, int(data.get("priority") or 1)),
            starts_at=starts_at,
            ends_at=ends_at,
        )
    except IntegrityError as exc:
        raise AdsServiceError(
            f'An ad with key "{key}" already exists.',
            status_code=409,
            code="duplicate_key",
        ) from exc

    invalidate_ads_cache()
    _log_ads_activity(
        admin=admin, action_text=f"created ad campaign {ad.name}", reference_code=ad.key
    )
    return serialize_ad(ad)


def update_ad(*, admin, ad_ref: str, data: dict) -> dict:
    with transaction.atomic():
        ad = _resolve_ad(ad_ref, for_update=True)
        if ad is None:
            raise AdsServiceError("Ad campaign not found.", status_code=404, code="not_found")

        if "key" in data:
            next_key = normalize_ad_key(data["key"] or ad.name)
            if AdCampaign.objects.exclude(id=ad.id).filter(key__iexact=next_key).exists():
                raise AdsServiceError(
                    f'An ad with key "{next_key}" already exists.',
                    status_code=409,
                    code="duplicate_key",
                )
            ad.key = next_key

        if "name" in data:
            ad.name = str(data["name"]).strip()[:140]
        if "placement" in data:
            ad.placement = data["placement"]
        if "eyebrow" in data:
            ad.eyebrow = str(data["eyebrow"] or "").strip()[:80]
        if "title" in data:
            ad.title = str(data["title"]).strip()[:240]
        if "subtitle" in data:
            ad.subtitle = str(data["subtitle"] or "").strip()[:320]
        if "ctaLabel" in data:
            ad.cta_label = str(data["ctaLabel"] or "").strip()[:60]
        if "ctaUrl" in data:
            ad.cta_url = validate_cta_url(data["ctaUrl"])
        if "openInNewTab" in data:
            ad.open_in_new_tab = bool(data["openInNewTab"])
        if "imageUrl" in data:
            ad.image_url = validate_image_url(data["imageUrl"], field_label="Desktop banner image")
        if "mobileImageUrl" in data:
            ad.mobile_image_url = validate_image_url(
                data["mobileImageUrl"], field_label="Mobile banner image"
            )
        if "imageAlt" in data:
            ad.image_alt = (str(data["imageAlt"] or ad.name).strip())[:180]
        if "backdropColor" in data:
            ad.backdrop_color = validate_backdrop_color(data["backdropColor"])
        if "status" in data:
            ad.status = data["status"]
        if "priority" in data:
            ad.priority = max(1, int(data["priority"]))

        next_start = (
            parse_optional_date(data["startsAt"], field_label="Start date")
            if "startsAt" in data
            else ad.starts_at
        )
        next_end = (
            parse_optional_date(data["endsAt"], field_label="End date")
            if "endsAt" in data
            else ad.ends_at
        )
        if next_start and next_end and next_end < next_start:
            raise AdsServiceError(
                "End date cannot be earlier than start date.",
                status_code=422,
                code="invalid_schedule",
            )
        ad.starts_at = next_start
        ad.ends_at = next_end

        try:
            ad.save()
        except IntegrityError as exc:
            raise AdsServiceError(
                f'An ad with key "{ad.key}" already exists.',
                status_code=409,
                code="duplicate_key",
            ) from exc

    invalidate_ads_cache()
    _log_ads_activity(
        admin=admin, action_text=f"updated ad campaign {ad.name}", reference_code=ad.key
    )
    return serialize_ad(ad)


def toggle_ad_status(*, admin, ad_ref: str) -> dict:
    with transaction.atomic():
        ad = _resolve_ad(ad_ref, for_update=True)
        if ad is None:
            raise AdsServiceError("Ad campaign not found.", status_code=404, code="not_found")
        ad.status = AdStatus.DRAFT if ad.status == AdStatus.PUBLISHED else AdStatus.PUBLISHED
        ad.save(update_fields=["status", "updated_at"])

    invalidate_ads_cache()
    _log_ads_activity(
        admin=admin,
        action_text=f"changed ad {ad.name} status to {ad.status}",
        reference_code=ad.key,
    )
    return serialize_ad(ad)


def duplicate_ad(*, admin, ad_ref: str) -> dict:
    source = _resolve_ad(ad_ref)
    if source is None:
        raise AdsServiceError("Ad campaign not found.", status_code=404, code="not_found")

    suffix = uuid.uuid4().hex[:6].upper()
    base_key = source.key[:50]
    copy_key = normalize_ad_key(f"{base_key}-COPY-{suffix}")
    copy_name = f"{source.name[:130]} (Copy)"

    copy = AdCampaign.objects.create(
        key=copy_key,
        name=copy_name,
        placement=source.placement,
        eyebrow=source.eyebrow,
        title=source.title,
        subtitle=source.subtitle,
        cta_label=source.cta_label,
        cta_url=source.cta_url,
        open_in_new_tab=source.open_in_new_tab,
        image_url=source.image_url,
        mobile_image_url=source.mobile_image_url,
        image_alt=source.image_alt,
        backdrop_color=source.backdrop_color,
        status=AdStatus.DRAFT,
        priority=source.priority,
        starts_at=source.starts_at,
        ends_at=source.ends_at,
        impressions=0,
        clicks=0,
    )

    invalidate_ads_cache()
    _log_ads_activity(
        admin=admin, action_text=f"duplicated ad campaign {source.name}", reference_code=copy.key
    )
    return serialize_ad(copy)


def delete_ad(*, admin, ad_ref: str) -> dict:
    with transaction.atomic():
        ad = _resolve_ad(ad_ref, for_update=True)
        if ad is None:
            return {"deleted": False}
        name = ad.name
        key = ad.key
        ad.delete()

    invalidate_ads_cache()
    _log_ads_activity(admin=admin, action_text=f"deleted ad campaign {name}", reference_code=key)
    return {"deleted": True}


def bulk_update_ad_status(*, admin, refs: list[str], target_status: str) -> dict:
    updated: list[str] = []
    with transaction.atomic():
        for raw_ref in dict.fromkeys(refs):
            ad = _resolve_ad(raw_ref, for_update=True)
            if ad is None:
                continue
            ad.status = target_status
            ad.save(update_fields=["status", "updated_at"])
            updated.append(str(ad.id))

    if updated:
        invalidate_ads_cache()
        _log_ads_activity(
            admin=admin,
            action_text=f"bulk updated {len(updated)} ad campaign(s) to {target_status}",
        )
    return {"updated": updated}


def bulk_delete_ads(*, admin, refs: list[str]) -> dict:
    deleted: list[str] = []
    with transaction.atomic():
        for raw_ref in dict.fromkeys(refs):
            ad = _resolve_ad(raw_ref, for_update=True)
            if ad is None:
                continue
            deleted.append(str(ad.id))
            ad.delete()

    if deleted:
        invalidate_ads_cache()
        _log_ads_activity(admin=admin, action_text=f"deleted {len(deleted)} ad campaign(s)")
    return {"deleted": deleted}


def upload_ad_image(*, admin, uploaded_file) -> dict[str, str]:
    """Validate binary image header and persist banner to Cloudinary or bounded DB fallback."""
    if uploaded_file is None:
        raise AdsServiceError("Please select an image file.", status_code=422, code="no_file")
    if uploaded_file.size == 0:
        raise AdsServiceError("Uploaded image is empty.", status_code=422, code="empty_file")
    if uploaded_file.size > MAX_AD_IMAGE_BYTES:
        raise AdsServiceError("Image must be 5 MB or smaller.", status_code=413, code="too_large")

    raw_bytes = uploaded_file.read(MAX_AD_IMAGE_BYTES + 1)
    if not raw_bytes:
        raise AdsServiceError("Uploaded image is empty.", status_code=422, code="empty_file")
    if len(raw_bytes) > MAX_AD_IMAGE_BYTES:
        raise AdsServiceError("Image must be 5 MB or smaller.", status_code=413, code="too_large")

    detected_mime = detect_image_mime(raw_bytes)
    if detected_mime is None:
        raise AdsServiceError(
            "Only valid JPG, PNG, or WebP images are allowed.",
            status_code=422,
            code="invalid_image",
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
                folder="cloth_ceiling/ads",
                resource_type="image",
                allowed_formats=["png", "jpg", "jpeg", "webp"],
            )
            secure_url = str(upload_result.get("secure_url") or "")
            if not secure_url.startswith("https://"):
                raise AdsServiceError(
                    "Unable to store banner image right now.",
                    status_code=502,
                    code="upload_failed",
                )
            _log_ads_activity(admin=admin, action_text="uploaded an ad banner image")
            return {"url": secure_url}
        except AdsServiceError:
            raise
        except Exception as exc:
            logger.exception("Cloudinary ad banner upload failed")
            raise AdsServiceError(
                "Unable to upload image to media storage. Please try again.",
                status_code=502,
                code="upload_failed",
            ) from exc

    media = AdMedia.objects.create(
        mime_type=detected_mime,
        data=raw_bytes,
        size_bytes=len(raw_bytes),
    )
    _log_ads_activity(admin=admin, action_text="uploaded an ad banner image")
    return {"url": f"/api/ads/media/{media.id}"}


# ---------------------------------------------------------------------------
# Public Storefront Delivery & Atomic Engagement Tracking
# ---------------------------------------------------------------------------


def list_published_ads_by_placement(placement: str = "") -> list[dict]:
    today = timezone.localdate()
    qs = AdCampaign.objects.filter(status=AdStatus.PUBLISHED).filter(
        Q(starts_at__isnull=True) | Q(starts_at__lte=today),
        Q(ends_at__isnull=True) | Q(ends_at__gte=today),
    )
    slot = str(placement or "").strip()
    if slot:
        qs = qs.filter(placement=slot)
    qs = qs.order_by("priority", "-updated_at")
    return [serialize_ad(ad) for ad in qs]


def record_ad_engagement(ad_ref: str, *, metric: str) -> dict | None:
    """Atomically increment impressions or clicks for a published ad campaign."""
    ad = _resolve_ad(ad_ref)
    if ad is None or ad.status != AdStatus.PUBLISHED:
        return None
    if metric == "impressions":
        AdCampaign.objects.filter(id=ad.id).update(impressions=F("impressions") + 1)
    elif metric == "clicks":
        AdCampaign.objects.filter(id=ad.id).update(clicks=F("clicks") + 1)
    else:
        return None
    ad.refresh_from_db(fields=["impressions", "clicks"])
    invalidate_ads_cache()
    return {"id": str(ad.id), "impressions": ad.impressions, "clicks": ad.clicks}
