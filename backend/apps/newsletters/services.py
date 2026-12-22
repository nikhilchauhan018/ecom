"""Domain services for Newsletter Subscribers, Campaigns, Settings, and Storefront Opt-in."""

from __future__ import annotations

import logging
import uuid
from datetime import timedelta
from typing import Any

from django.conf import settings as django_settings
from django.core.mail import EmailMessage
from django.db import transaction
from django.utils import timezone

from apps.admin_auth.models import AdminRole
from apps.dashboard.models import ActivityActorType
from apps.dashboard.services import record_admin_activity
from apps.newsletters.cache import invalidate_newsletters_cache
from apps.newsletters.models import (
    AudienceSegment,
    CampaignStatus,
    NewsletterCampaign,
    NewsletterSettings,
    NewsletterSubscriber,
    SubscriberSource,
    SubscriberStatus,
)
from apps.newsletters.serializers import normalize_tags_value

logger = logging.getLogger(__name__)


class NewslettersServiceError(Exception):
    """Domain error with explicit HTTP status code and machine-readable code."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "newsletters_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def _actor_type(admin) -> str:
    return ActivityActorType.OWNER if admin.role == AdminRole.OWNER else ActivityActorType.STAFF


def _log_newsletter_activity(*, admin, action_text: str, reference_code: str = "") -> None:
    record_admin_activity(
        actor_type=_actor_type(admin),
        actor_admin=admin,
        action_text=action_text[:180],
        reference_code=reference_code[:40],
        category="newsletters",
    )


def _resolve_subscriber(sub_ref: str) -> NewsletterSubscriber | None:
    cleaned = str(sub_ref or "").strip()
    if not cleaned:
        return None
    try:
        parsed_uuid = uuid.UUID(cleaned)
        return NewsletterSubscriber.objects.filter(id=parsed_uuid).first()
    except ValueError:
        return None


def _resolve_campaign(camp_ref: str) -> NewsletterCampaign | None:
    cleaned = str(camp_ref or "").strip()
    if not cleaned:
        return None
    try:
        parsed_uuid = uuid.UUID(cleaned)
        return NewsletterCampaign.objects.filter(id=parsed_uuid).first()
    except ValueError:
        return None


def _ensure_aware(dt):
    if dt is None:
        return None
    if timezone.is_naive(dt):
        return timezone.make_aware(dt, timezone.get_current_timezone())
    return dt


# ---------------------------------------------------------------------------
# Serializers (Model -> API JSON shape)
# ---------------------------------------------------------------------------


def serialize_subscriber(sub: NewsletterSubscriber) -> dict[str, Any]:
    return {
        "id": str(sub.id),
        "email": sub.email,
        "name": sub.name,
        "status": sub.status,
        "source": sub.source,
        "tags": list(sub.tags or []),
        "subscribedAt": sub.subscribed_at.isoformat() if sub.subscribed_at else "",
        "createdAt": sub.created_at.isoformat(),
        "updatedAt": sub.updated_at.isoformat(),
    }


def serialize_campaign(camp: NewsletterCampaign) -> dict[str, Any]:
    return {
        "id": str(camp.id),
        "subject": camp.subject,
        "previewText": camp.preview_text,
        "segment": camp.segment,
        "body": camp.body,
        "ctaLabel": camp.cta_label,
        "ctaUrl": camp.cta_url,
        "couponCode": camp.coupon_code,
        "status": camp.status,
        "recipientsCount": int(camp.recipients_count),
        "openedCount": int(camp.opened_count),
        "clickedCount": int(camp.clicked_count),
        "sentAt": camp.sent_at.isoformat() if camp.sent_at else "",
        "scheduledAt": camp.scheduled_at.isoformat() if camp.scheduled_at else "",
        "updatedAt": camp.updated_at.isoformat(),
    }


def serialize_settings(cfg: NewsletterSettings) -> dict[str, Any]:
    return {
        "senderName": cfg.sender_name,
        "replyToEmail": cfg.reply_to_email,
        "signupHeading": cfg.signup_heading,
        "signupSubtitle": cfg.signup_subtitle,
        "welcomeDiscountCode": cfg.welcome_discount_code,
        "doubleOptIn": bool(cfg.double_opt_in),
        "sendWelcomeEmail": bool(cfg.send_welcome_email),
        "checkoutOptInDefault": bool(cfg.checkout_opt_in_default),
        "footerAddress": cfg.footer_address,
    }


def serialize_public_config(cfg: NewsletterSettings) -> dict[str, Any]:
    return {
        "signupHeading": cfg.signup_heading,
        "signupSubtitle": cfg.signup_subtitle,
        "doubleOptIn": bool(cfg.double_opt_in),
        "checkoutOptInDefault": bool(cfg.checkout_opt_in_default),
        "welcomeDiscountCode": cfg.welcome_discount_code if cfg.send_welcome_email else "",
    }


def get_or_create_settings() -> NewsletterSettings:
    cfg, _ = NewsletterSettings.objects.get_or_create(singleton_key="default")
    return cfg


# ---------------------------------------------------------------------------
# Audience Segmentation & Summary Helpers
# ---------------------------------------------------------------------------


def filter_segment_subscribers(
    subscribers: list[NewsletterSubscriber],
    segment: str,
) -> list[NewsletterSubscriber]:
    active = [s for s in subscribers if s.status == SubscriberStatus.SUBSCRIBED]
    if segment == AudienceSegment.CHECKOUT_BUYERS:
        return [s for s in active if s.source == SubscriberSource.CHECKOUT_OPTIN]
    if segment == AudienceSegment.VIP_TAG:
        return [s for s in active if any(tag in {"vip", "repeat"} for tag in (s.tags or []))]
    if segment == AudienceSegment.RECENT_30D:
        cutoff = timezone.now() - timedelta(days=30)
        return [s for s in active if s.subscribed_at and s.subscribed_at >= cutoff]
    return active


def summarize_newsletters(
    subscribers: list[NewsletterSubscriber],
    campaigns: list[NewsletterCampaign],
) -> dict[str, Any]:
    active = 0
    pending = 0
    unsubscribed = 0
    bounced = 0
    for sub in subscribers:
        if sub.status == SubscriberStatus.SUBSCRIBED:
            active += 1
        elif sub.status == SubscriberStatus.PENDING:
            pending += 1
        elif sub.status == SubscriberStatus.BOUNCED:
            bounced += 1
        else:
            unsubscribed += 1

    sent_campaigns = [c for c in campaigns if c.status == CampaignStatus.SENT]
    scheduled_campaigns = [c for c in campaigns if c.status == CampaignStatus.SCHEDULED]

    total_delivered = sum(int(c.recipients_count) for c in sent_campaigns)
    total_opened = sum(int(c.opened_count) for c in sent_campaigns)
    total_clicked = sum(int(c.clicked_count) for c in sent_campaigns)

    avg_open_rate = round((total_opened / total_delivered) * 100, 1) if total_delivered > 0 else 0
    avg_click_rate = round((total_clicked / total_delivered) * 100, 1) if total_delivered > 0 else 0

    return {
        "totalSubscribers": len(subscribers),
        "active": active,
        "pending": pending,
        "unsubscribed": unsubscribed,
        "bounced": bounced,
        "sentCount": len(sent_campaigns),
        "scheduledCount": len(scheduled_campaigns),
        "avgOpenRate": avg_open_rate,
        "avgClickRate": avg_click_rate,
    }


def _dispatch_campaign_emails(
    campaign: NewsletterCampaign,
    recipients: list[NewsletterSubscriber],
    cfg: NewsletterSettings,
) -> None:
    """Send campaign emails via configured SMTP when EMAIL_HOST is set."""
    if not recipients:
        return
    if not getattr(django_settings, "EMAIL_HOST", ""):
        return

    body_lines = [campaign.body]
    if campaign.coupon_code:
        body_lines.append(f"\nPromo code: {campaign.coupon_code}")
    if campaign.cta_label and campaign.cta_url:
        body_lines.append(f"\n{campaign.cta_label}: {campaign.cta_url}")
    if cfg.footer_address:
        body_lines.append(f"\n---\n{cfg.footer_address}")
    full_body = "\n".join(body_lines)

    from_email = getattr(django_settings, "DEFAULT_FROM_EMAIL", "") or cfg.reply_to_email
    reply_to = [cfg.reply_to_email] if cfg.reply_to_email else None

    for sub in recipients:
        try:
            msg = EmailMessage(
                subject=campaign.subject,
                body=full_body,
                from_email=f"{cfg.sender_name} <{from_email}>" if cfg.sender_name else from_email,
                to=[sub.email],
                reply_to=reply_to,
            )
            msg.send(fail_silently=True)
        except Exception:  # pragma: no cover - defensive SMTP safeguard
            logger.warning("Failed to dispatch campaign email for campaign=%s", campaign.id)


# ---------------------------------------------------------------------------
# Admin Subscribers Services
# ---------------------------------------------------------------------------


def list_subscribers(
    *,
    search: str = "",
    status_filter: str = "",
    source_filter: str = "",
    sort_field: str = "subscribedAt",
    sort_dir: str = "desc",
    page: int = 1,
    per_page: int = 10,
) -> dict[str, Any]:
    all_subs = list(NewsletterSubscriber.objects.all())
    all_camps = list(NewsletterCampaign.objects.all())

    rows = [serialize_subscriber(sub) for sub in all_subs]

    if status_filter:
        rows = [row for row in rows if row["status"] == status_filter]
    if source_filter:
        rows = [row for row in rows if row["source"] == source_filter]
    if search:
        q = search.lower()
        rows = [
            row
            for row in rows
            if q in row["email"].lower()
            or q in (row["name"] or "").lower()
            or any(q in tag.lower() for tag in row["tags"])
        ]

    reverse = sort_dir == "desc"
    if sort_field == "email":
        rows.sort(key=lambda r: r["email"].lower(), reverse=reverse)
    elif sort_field == "name":
        rows.sort(key=lambda r: (r["name"] or "").lower(), reverse=reverse)
    elif sort_field == "status":
        rows.sort(key=lambda r: r["status"].lower(), reverse=reverse)
    else:
        rows.sort(key=lambda r: r["subscribedAt"] or "", reverse=reverse)

    total = len(rows)
    safe_per_page = max(1, min(100, int(per_page) if per_page else 10))
    total_pages = max(1, (total + safe_per_page - 1) // safe_per_page)
    current_page = min(max(1, int(page) if page else 1), total_pages)
    start = (current_page - 1) * safe_per_page
    page_data = rows[start : start + safe_per_page]

    return {
        "data": page_data,
        "filteredAll": rows,
        "summary": summarize_newsletters(all_subs, all_camps),
        "meta": {
            "page": current_page,
            "perPage": safe_per_page,
            "total": total,
            "totalPages": total_pages,
        },
    }


def create_subscriber(*, admin, data: dict[str, Any]) -> dict[str, Any]:
    email = data["email"].strip().lower()
    if NewsletterSubscriber.objects.filter(email__iexact=email).exists():
        raise NewslettersServiceError(
            f'"{email}" is already on the subscriber list.',
            status_code=422,
            code="duplicate_email",
        )

    with transaction.atomic():
        sub = NewsletterSubscriber.objects.create(
            email=email,
            name=data.get("name", ""),
            status=data.get("status", SubscriberStatus.SUBSCRIBED),
            source=data.get("source", SubscriberSource.MANUAL_IMPORT),
            tags=normalize_tags_value(data.get("tags")),
            subscribed_at=timezone.now(),
        )
        _log_newsletter_activity(
            admin=admin,
            action_text=f"Added newsletter subscriber {sub.email}",
            reference_code=sub.source,
        )
    invalidate_newsletters_cache()
    return serialize_subscriber(sub)


def update_subscriber(*, admin, sub_ref: str, data: dict[str, Any]) -> dict[str, Any]:
    email = data["email"].strip().lower()
    with transaction.atomic():
        sub = _resolve_subscriber(sub_ref)
        if sub is None:
            raise NewslettersServiceError(
                "Subscriber not found.", status_code=404, code="not_found"
            )
        if NewsletterSubscriber.objects.filter(email__iexact=email).exclude(id=sub.id).exists():
            raise NewslettersServiceError(
                f'Another subscriber already uses "{email}".',
                status_code=422,
                code="duplicate_email",
            )
        sub.email = email
        sub.name = data.get("name", "")
        sub.status = data.get("status", sub.status)
        sub.source = data.get("source", sub.source)
        sub.tags = normalize_tags_value(data.get("tags"))
        sub.save()
        _log_newsletter_activity(
            admin=admin,
            action_text=f"Updated newsletter subscriber {sub.email}",
            reference_code=sub.status,
        )
    invalidate_newsletters_cache()
    return serialize_subscriber(sub)


def toggle_subscriber_status(*, admin, sub_ref: str) -> dict[str, Any]:
    with transaction.atomic():
        sub = _resolve_subscriber(sub_ref)
        if sub is None:
            raise NewslettersServiceError(
                "Subscriber not found.", status_code=404, code="not_found"
            )
        sub.status = (
            SubscriberStatus.UNSUBSCRIBED
            if sub.status == SubscriberStatus.SUBSCRIBED
            else SubscriberStatus.SUBSCRIBED
        )
        sub.save(update_fields=["status", "updated_at"])
        _log_newsletter_activity(
            admin=admin,
            action_text=f"Marked subscriber {sub.email} as {sub.status}",
            reference_code=sub.status,
        )
    invalidate_newsletters_cache()
    return serialize_subscriber(sub)


def delete_subscriber(*, admin, sub_ref: str) -> dict[str, str]:
    with transaction.atomic():
        sub = _resolve_subscriber(sub_ref)
        if sub is None:
            raise NewslettersServiceError(
                "Subscriber not found.", status_code=404, code="not_found"
            )
        deleted_id = str(sub.id)
        email = sub.email
        sub.delete()
        _log_newsletter_activity(
            admin=admin,
            action_text=f"Deleted newsletter subscriber {email}",
            reference_code="SUB-DEL",
        )
    invalidate_newsletters_cache()
    return {"deleted": deleted_id}


def _parse_uuids(raw_ids: list[str]) -> list[uuid.UUID]:
    parsed: list[uuid.UUID] = []
    for raw in raw_ids:
        try:
            parsed.append(uuid.UUID(str(raw).strip()))
        except ValueError:
            continue
    return parsed


def bulk_update_subscriber_status(
    *,
    admin,
    ids: list[str],
    target_status: str,
) -> dict[str, Any]:
    parsed_ids = _parse_uuids(ids)
    with transaction.atomic():
        updated_count = (
            NewsletterSubscriber.objects.filter(id__in=parsed_ids).update(
                status=target_status,
                updated_at=timezone.now(),
            )
            if parsed_ids
            else 0
        )
        if updated_count:
            _log_newsletter_activity(
                admin=admin,
                action_text=f"Bulk updated {updated_count} subscriber(s) to {target_status}",
                reference_code="SUB-BULK",
            )
    invalidate_newsletters_cache()
    return {"updatedCount": int(updated_count), "status": target_status}


def bulk_delete_subscribers(*, admin, ids: list[str]) -> dict[str, int]:
    parsed_ids = _parse_uuids(ids)
    with transaction.atomic():
        deleted_count = 0
        if parsed_ids:
            deleted_count, _ = NewsletterSubscriber.objects.filter(id__in=parsed_ids).delete()
        if deleted_count:
            _log_newsletter_activity(
                admin=admin,
                action_text=f"Bulk deleted {deleted_count} subscriber(s)",
                reference_code="SUB-BULK",
            )
    invalidate_newsletters_cache()
    return {"deletedCount": int(deleted_count)}


# ---------------------------------------------------------------------------
# Admin Campaigns Services
# ---------------------------------------------------------------------------


def list_campaigns(*, search: str = "", status_filter: str = "") -> dict[str, Any]:
    qs = NewsletterCampaign.objects.all().order_by("-updated_at", "-created_at")
    if status_filter:
        qs = qs.filter(status=status_filter)

    rows = [serialize_campaign(c) for c in qs]
    if search:
        q = search.lower()
        rows = [
            row
            for row in rows
            if q in row["subject"].lower()
            or q in (row["previewText"] or "").lower()
            or q in (row["couponCode"] or "").lower()
        ]

    subscribers = [serialize_subscriber(sub) for sub in NewsletterSubscriber.objects.all()]
    cfg = get_or_create_settings()
    return {
        "data": rows,
        "subscribers": subscribers,
        "settings": serialize_settings(cfg),
    }


def get_campaign_form_context(*, camp_ref: str = "") -> dict[str, Any]:
    campaign_data = None
    if camp_ref:
        found = _resolve_campaign(camp_ref)
        if found is None:
            raise NewslettersServiceError("Campaign not found.", status_code=404, code="not_found")
        campaign_data = serialize_campaign(found)
    subscribers = [serialize_subscriber(sub) for sub in NewsletterSubscriber.objects.all()]
    cfg = get_or_create_settings()
    return {
        "campaign": campaign_data,
        "subscribers": subscribers,
        "settings": serialize_settings(cfg),
    }


def create_campaign(*, admin, data: dict[str, Any]) -> dict[str, Any]:
    target_status = data.get("status", CampaignStatus.DRAFT)
    is_sending_now = target_status == CampaignStatus.SENT
    segment = data.get("segment", AudienceSegment.ALL_ACTIVE)

    all_subs = list(NewsletterSubscriber.objects.all())
    matched_recipients = filter_segment_subscribers(all_subs, segment) if is_sending_now else []
    now = timezone.now()

    with transaction.atomic():
        camp = NewsletterCampaign.objects.create(
            subject=data["subject"],
            preview_text=data.get("previewText", ""),
            segment=segment,
            body=data["body"],
            cta_label=data.get("ctaLabel", ""),
            cta_url=data.get("ctaUrl", ""),
            coupon_code=data.get("couponCode", ""),
            status=target_status,
            recipients_count=len(matched_recipients) if is_sending_now else 0,
            sent_at=now if is_sending_now else None,
            scheduled_at=(
                _ensure_aware(data.get("scheduledAtParsed"))
                if target_status == CampaignStatus.SCHEDULED
                else None
            ),
        )
        _log_newsletter_activity(
            admin=admin,
            action_text=(
                f'Sent campaign "{camp.subject[:60]}" to {camp.recipients_count} subscriber(s)'
                if is_sending_now
                else f'Created campaign "{camp.subject[:60]}" ({camp.status})'
            ),
            reference_code=camp.segment,
        )

    if is_sending_now:
        _dispatch_campaign_emails(camp, matched_recipients, get_or_create_settings())

    invalidate_newsletters_cache()
    return serialize_campaign(camp)


def update_campaign(*, admin, camp_ref: str, data: dict[str, Any]) -> dict[str, Any]:
    with transaction.atomic():
        camp = _resolve_campaign(camp_ref)
        if camp is None:
            raise NewslettersServiceError("Campaign not found.", status_code=404, code="not_found")
        if camp.status == CampaignStatus.SENT:
            raise NewslettersServiceError(
                "Sent campaigns cannot be modified. Duplicate it to create a new draft.",
                status_code=422,
                code="already_sent",
            )

        target_status = data.get("status", camp.status)
        is_sending_now = target_status == CampaignStatus.SENT
        segment = data.get("segment", camp.segment)

        matched_recipients = (
            filter_segment_subscribers(list(NewsletterSubscriber.objects.all()), segment)
            if is_sending_now
            else []
        )
        now = timezone.now()

        camp.subject = data["subject"]
        camp.preview_text = data.get("previewText", "")
        camp.segment = segment
        camp.body = data["body"]
        camp.cta_label = data.get("ctaLabel", "")
        camp.cta_url = data.get("ctaUrl", "")
        camp.coupon_code = data.get("couponCode", "")
        camp.status = target_status
        if is_sending_now:
            camp.recipients_count = len(matched_recipients)
            camp.sent_at = now
            camp.scheduled_at = None
        elif target_status == CampaignStatus.SCHEDULED:
            camp.scheduled_at = _ensure_aware(data.get("scheduledAtParsed"))
        else:
            camp.scheduled_at = None
        camp.save()

        _log_newsletter_activity(
            admin=admin,
            action_text=(
                f'Sent campaign "{camp.subject[:60]}" to {camp.recipients_count} subscriber(s)'
                if is_sending_now
                else f'Updated campaign "{camp.subject[:60]}"'
            ),
            reference_code=camp.segment,
        )

    if is_sending_now:
        _dispatch_campaign_emails(camp, matched_recipients, get_or_create_settings())

    invalidate_newsletters_cache()
    return serialize_campaign(camp)


def send_campaign_now(*, admin, camp_ref: str) -> dict[str, Any]:
    with transaction.atomic():
        camp = _resolve_campaign(camp_ref)
        if camp is None:
            raise NewslettersServiceError("Campaign not found.", status_code=404, code="not_found")
        if camp.status == CampaignStatus.SENT:
            raise NewslettersServiceError(
                "This campaign has already been sent.",
                status_code=422,
                code="already_sent",
            )

        matched_recipients = filter_segment_subscribers(
            list(NewsletterSubscriber.objects.all()),
            camp.segment,
        )
        camp.status = CampaignStatus.SENT
        camp.recipients_count = len(matched_recipients)
        camp.sent_at = timezone.now()
        camp.scheduled_at = None
        camp.save(
            update_fields=["status", "recipients_count", "sent_at", "scheduled_at", "updated_at"]
        )

        _log_newsletter_activity(
            admin=admin,
            action_text=(
                f'Sent campaign "{camp.subject[:60]}" to {camp.recipients_count} subscriber(s)'
            ),
            reference_code=camp.segment,
        )

    _dispatch_campaign_emails(camp, matched_recipients, get_or_create_settings())
    invalidate_newsletters_cache()
    return serialize_campaign(camp)


def duplicate_campaign(*, admin, camp_ref: str) -> dict[str, Any]:
    with transaction.atomic():
        source = _resolve_campaign(camp_ref)
        if source is None:
            raise NewslettersServiceError("Campaign not found.", status_code=404, code="not_found")

        suffix = " (Copy)"
        base_subject = source.subject[: 140 - len(suffix)]
        copy = NewsletterCampaign.objects.create(
            subject=f"{base_subject}{suffix}",
            preview_text=source.preview_text,
            segment=source.segment,
            body=source.body,
            cta_label=source.cta_label,
            cta_url=source.cta_url,
            coupon_code=source.coupon_code,
            status=CampaignStatus.DRAFT,
            recipients_count=0,
            opened_count=0,
            clicked_count=0,
            sent_at=None,
            scheduled_at=None,
        )
        _log_newsletter_activity(
            admin=admin,
            action_text=f'Duplicated campaign "{source.subject[:60]}"',
            reference_code=copy.segment,
        )
    invalidate_newsletters_cache()
    return serialize_campaign(copy)


def delete_campaign(*, admin, camp_ref: str) -> dict[str, str]:
    with transaction.atomic():
        camp = _resolve_campaign(camp_ref)
        if camp is None:
            raise NewslettersServiceError("Campaign not found.", status_code=404, code="not_found")
        deleted_id = str(camp.id)
        subject = camp.subject
        camp.delete()
        _log_newsletter_activity(
            admin=admin,
            action_text=f'Deleted campaign "{subject[:60]}"',
            reference_code="CAMP-DEL",
        )
    invalidate_newsletters_cache()
    return {"deleted": deleted_id}


# ---------------------------------------------------------------------------
# Admin Settings & Public Storefront Services
# ---------------------------------------------------------------------------


def get_newsletter_settings() -> dict[str, Any]:
    return serialize_settings(get_or_create_settings())


def update_newsletter_settings(*, admin, data: dict[str, Any]) -> dict[str, Any]:
    with transaction.atomic():
        cfg = get_or_create_settings()
        cfg.sender_name = data["senderName"]
        cfg.reply_to_email = data["replyToEmail"]
        cfg.signup_heading = data["signupHeading"]
        cfg.signup_subtitle = data.get("signupSubtitle", "")
        cfg.welcome_discount_code = data.get("welcomeDiscountCode", "")
        cfg.double_opt_in = bool(data.get("doubleOptIn", False))
        cfg.send_welcome_email = bool(data.get("sendWelcomeEmail", True))
        cfg.checkout_opt_in_default = bool(data.get("checkoutOptInDefault", False))
        cfg.footer_address = data.get("footerAddress", "")
        cfg.save()
        _log_newsletter_activity(
            admin=admin,
            action_text="Updated newsletter signup settings",
            reference_code="NL-CFG",
        )
    invalidate_newsletters_cache()
    return serialize_settings(cfg)


def get_public_newsletter_config() -> dict[str, Any]:
    return serialize_public_config(get_or_create_settings())


def subscribe_storefront_newsletter(*, data: dict[str, Any]) -> dict[str, Any]:
    cfg = get_or_create_settings()
    welcome_code = cfg.welcome_discount_code if cfg.send_welcome_email else ""

    # Silent honeypot drop for automated bots
    if str(data.get("website") or "").strip():
        return {
            "subscribed": True,
            "alreadySubscribed": False,
            "pendingConfirmation": bool(cfg.double_opt_in),
            "welcomeDiscountCode": welcome_code,
        }

    email = data["email"].strip().lower()
    name = data.get("name", "")
    source = data.get("source", SubscriberSource.FOOTER_FORM)
    target_status = SubscriberStatus.PENDING if cfg.double_opt_in else SubscriberStatus.SUBSCRIBED

    with transaction.atomic():
        existing = NewsletterSubscriber.objects.filter(email__iexact=email).first()
        if existing is not None:
            already_active = existing.status == SubscriberStatus.SUBSCRIBED
            if not already_active:
                existing.status = target_status
                existing.subscribed_at = timezone.now()
                if name and not existing.name:
                    existing.name = name
                existing.save(update_fields=["status", "subscribed_at", "name", "updated_at"])
            invalidate_newsletters_cache()
            return {
                "subscribed": True,
                "alreadySubscribed": already_active,
                "pendingConfirmation": existing.status == SubscriberStatus.PENDING,
                "welcomeDiscountCode": welcome_code,
            }

        NewsletterSubscriber.objects.create(
            email=email,
            name=name,
            status=target_status,
            source=source,
            tags=["storefront"],
            subscribed_at=timezone.now(),
        )

    invalidate_newsletters_cache()
    return {
        "subscribed": True,
        "alreadySubscribed": False,
        "pendingConfirmation": target_status == SubscriberStatus.PENDING,
        "welcomeDiscountCode": welcome_code,
    }


def unsubscribe_storefront_newsletter(*, email: str) -> dict[str, bool]:
    """Always returns generic confirmation without leaking account existence."""
    clean_email = email.strip().lower()
    updated = NewsletterSubscriber.objects.filter(email__iexact=clean_email).update(
        status=SubscriberStatus.UNSUBSCRIBED,
        updated_at=timezone.now(),
    )
    if updated:
        invalidate_newsletters_cache()
    return {"unsubscribed": True}
