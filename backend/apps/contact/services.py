"""Domain services for Contact Messages, Admin Replies/Notes, and Store Support Settings."""

from __future__ import annotations

import logging
import re
import uuid
from typing import Any

from django.db import IntegrityError, transaction
from django.db.models import Case, Count, IntegerField, Max, Q, Value, When
from django.utils import timezone

from apps.admin_auth.models import AdminRole
from apps.contact.cache import invalidate_contact_cache
from apps.contact.models import (
    ContactMessage,
    ContactPriority,
    ContactSettings,
    ContactStatus,
    ContactTopic,
)
from apps.dashboard.models import (
    ActivityActorType,
    AdminNotification,
    NotificationCategory,
    NotificationSeverity,
)
from apps.dashboard.services import record_admin_activity
from apps.ecommerce.sections.orders import Order

logger = logging.getLogger(__name__)

TOPIC_ALIASES: dict[str, str] = {
    "order": ContactTopic.ORDER_ISSUE,
    "shipping": ContactTopic.ORDER_ISSUE,
    "order_issue": ContactTopic.ORDER_ISSUE,
    "return": ContactTopic.RETURN_REFUND,
    "refund": ContactTopic.RETURN_REFUND,
    "return_refund": ContactTopic.RETURN_REFUND,
    "product": ContactTopic.PRODUCT_QUERY,
    "sizing": ContactTopic.PRODUCT_QUERY,
    "product_query": ContactTopic.PRODUCT_QUERY,
    "payment": ContactTopic.PAYMENT_BILLING,
    "billing": ContactTopic.PAYMENT_BILLING,
    "payment_billing": ContactTopic.PAYMENT_BILLING,
    "bulk": ContactTopic.BULK_WHOLESALE,
    "wholesale": ContactTopic.BULK_WHOLESALE,
    "bulk_wholesale": ContactTopic.BULK_WHOLESALE,
    "general": ContactTopic.GENERAL,
}

HIGH_PRIORITY_TOPICS = {
    ContactTopic.ORDER_ISSUE,
    ContactTopic.RETURN_REFUND,
    ContactTopic.PAYMENT_BILLING,
}


class ContactServiceError(Exception):
    """Domain error with explicit HTTP status code and machine-readable code."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "contact_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def normalize_topic(raw: str | None) -> str:
    cleaned = str(raw or "").strip().lower()
    return TOPIC_ALIASES.get(cleaned, ContactTopic.GENERAL)


def _actor_type(admin) -> str:
    return ActivityActorType.OWNER if admin.role == AdminRole.OWNER else ActivityActorType.STAFF


def _actor_display_name(admin) -> str:
    display_name = str(getattr(admin, "name", "") or getattr(admin, "full_name", "") or "").strip()
    if display_name:
        return display_name
    return "Owner" if getattr(admin, "role", "") == AdminRole.OWNER else "Support"


def _find_contact_by_ref(contact_ref: str) -> ContactMessage | None:
    cleaned = str(contact_ref or "").strip()
    if not cleaned:
        return None
    by_code = ContactMessage.objects.filter(code__iexact=cleaned).first()
    if by_code is not None:
        return by_code
    try:
        parsed_uuid = uuid.UUID(cleaned)
    except (ValueError, TypeError):
        return None
    return ContactMessage.objects.filter(id=parsed_uuid).first()


def _resolve_linked_order(raw_order_number: str) -> tuple[str, str]:
    """Match customer-provided order reference against real store orders."""
    cleaned = str(raw_order_number or "").strip()[:40]
    if not cleaned:
        return "", ""

    query = Q(number__iexact=cleaned)
    digits_match = re.search(r"(\d+)", cleaned)
    if digits_match:
        digits = digits_match.group(1)
        query |= Q(number__iexact=f"#{digits}")
        try:
            seq_val = int(digits)
            if seq_val > 0:
                query |= Q(order_seq=seq_val)
        except ValueError:
            pass

    matched = Order.objects.filter(query).only("id", "number").first()
    if matched is not None:
        return matched.number, str(matched.id)
    return cleaned, ""


def serialize_contact(msg: ContactMessage) -> dict[str, Any]:
    return {
        "id": msg.code,
        "uuid": str(msg.id),
        "name": msg.name,
        "email": msg.email,
        "phone": msg.phone,
        "topic": msg.topic,
        "orderNumber": msg.order_number,
        "orderId": msg.order_id_ref,
        "subject": msg.subject,
        "message": msg.message,
        "priority": msg.priority,
        "status": msg.status,
        "replies": list(msg.replies or []),
        "notes": list(msg.notes or []),
        "createdAt": msg.created_at.isoformat(),
        "updatedAt": msg.updated_at.isoformat(),
    }


def serialize_public_contact_confirmation(msg: ContactMessage) -> dict[str, Any]:
    """Safe customer confirmation payload (never leaks internal notes or metadata)."""
    return {
        "id": msg.code,
        "name": msg.name,
        "email": msg.email,
        "topic": msg.topic,
        "orderNumber": msg.order_number,
        "subject": msg.subject,
        "status": msg.status,
        "createdAt": msg.created_at.isoformat(),
    }


def serialize_contact_settings(settings_obj: ContactSettings) -> dict[str, Any]:
    return {
        "supportEmail": settings_obj.support_email,
        "phone": settings_obj.phone,
        "whatsapp": settings_obj.whatsapp,
        "businessHours": settings_obj.business_hours,
        "responseSla": settings_obj.response_sla,
        "address": settings_obj.address,
        "autoReplyEnabled": settings_obj.auto_reply_enabled,
        "autoReplyMessage": settings_obj.auto_reply_message,
        "updatedAt": settings_obj.updated_at.isoformat(),
    }


def serialize_public_contact_settings(settings_obj: ContactSettings) -> dict[str, Any]:
    return {
        "supportEmail": settings_obj.support_email,
        "phone": settings_obj.phone,
        "whatsapp": settings_obj.whatsapp,
        "businessHours": settings_obj.business_hours,
        "responseSla": settings_obj.response_sla,
        "address": settings_obj.address,
        "autoReplyEnabled": settings_obj.auto_reply_enabled,
    }


def get_or_create_contact_settings() -> ContactSettings:
    obj, _created = ContactSettings.objects.get_or_create(singleton_key="default")
    return obj


def get_contact_settings() -> dict[str, Any]:
    return serialize_contact_settings(get_or_create_contact_settings())


def get_public_contact_settings() -> dict[str, Any]:
    return serialize_public_contact_settings(get_or_create_contact_settings())


def update_contact_settings(*, admin, data: dict[str, Any]) -> dict[str, Any]:
    with transaction.atomic():
        settings_obj = get_or_create_contact_settings()
        settings_obj.support_email = str(data["supportEmail"]).strip().lower()
        settings_obj.phone = str(data["phone"]).strip()
        settings_obj.whatsapp = str(data.get("whatsapp") or "").strip()
        settings_obj.business_hours = str(data.get("businessHours") or "").strip()
        settings_obj.response_sla = str(data.get("responseSla") or "").strip()
        settings_obj.address = str(data.get("address") or "").strip()
        settings_obj.auto_reply_enabled = bool(data.get("autoReplyEnabled", True))
        settings_obj.auto_reply_message = str(data.get("autoReplyMessage") or "").strip()
        settings_obj.save()

        record_admin_activity(
            actor_type=_actor_type(admin),
            actor_admin=admin,
            action_text="Updated store contact settings and support channels",
            reference_code="CONTACT-SETTINGS",
            category="contact",
        )
    invalidate_contact_cache()
    return serialize_contact_settings(settings_obj)


def summarize_contacts() -> dict[str, int]:
    agg = ContactMessage.objects.aggregate(
        total=Count("id"),
        unread=Count("id", filter=Q(status=ContactStatus.UNREAD)),
        read=Count("id", filter=Q(status=ContactStatus.READ)),
        replied=Count("id", filter=Q(status=ContactStatus.REPLIED)),
        resolved=Count("id", filter=Q(status=ContactStatus.RESOLVED)),
        spam=Count("id", filter=Q(status=ContactStatus.SPAM)),
        high_priority_open=Count(
            "id",
            filter=Q(priority=ContactPriority.HIGH)
            & ~Q(status__in=[ContactStatus.RESOLVED, ContactStatus.SPAM]),
        ),
    )
    return {
        "total": int(agg["total"] or 0),
        "unread": int(agg["unread"] or 0),
        "read": int(agg["read"] or 0),
        "replied": int(agg["replied"] or 0),
        "resolved": int(agg["resolved"] or 0),
        "spam": int(agg["spam"] or 0),
        "highPriorityOpen": int(agg["high_priority_open"] or 0),
    }


def get_unread_contact_count() -> dict[str, int]:
    count = ContactMessage.objects.filter(status=ContactStatus.UNREAD).count()
    return {"unreadContactsCount": int(count)}


def list_contacts(
    *,
    search: str = "",
    status_filter: str = "",
    topic_filter: str = "",
    priority_filter: str = "",
    sort_field: str = "createdAt",
    sort_order: str = "desc",
    page: int = 1,
    page_size: int = 10,
) -> dict[str, Any]:
    qs = ContactMessage.objects.all()

    if search:
        qs = qs.filter(
            Q(code__icontains=search)
            | Q(name__icontains=search)
            | Q(email__icontains=search)
            | Q(phone__icontains=search)
            | Q(order_number__icontains=search)
            | Q(subject__icontains=search)
            | Q(message__icontains=search)
        )
    if status_filter and status_filter in ContactStatus.values:
        qs = qs.filter(status=status_filter)
    if topic_filter and topic_filter in ContactTopic.values:
        qs = qs.filter(topic=topic_filter)
    if priority_filter and priority_filter in ContactPriority.values:
        qs = qs.filter(priority=priority_filter)

    direction = "" if sort_order == "asc" else "-"
    if sort_field == "priority":
        qs = qs.annotate(
            _priority_rank=Case(
                When(priority=ContactPriority.HIGH, then=Value(3)),
                When(priority=ContactPriority.NORMAL, then=Value(2)),
                default=Value(1),
                output_field=IntegerField(),
            )
        ).order_by(f"{direction}_priority_rank", "-created_at")
    else:
        field_map = {
            "name": "name",
            "subject": "subject",
            "topic": "topic",
            "status": "status",
            "createdAt": "created_at",
        }
        order_col = field_map.get(sort_field, "created_at")
        qs = qs.order_by(f"{direction}{order_col}", "-created_at")

    safe_size = max(1, min(int(page_size or 10), 100))
    total = qs.count()
    total_pages = max(1, (total + safe_size - 1) // safe_size)
    safe_page = max(1, min(int(page or 1), total_pages))
    start = (safe_page - 1) * safe_size

    rows = [serialize_contact(item) for item in qs[start : start + safe_size]]
    return {
        "data": rows,
        "meta": {
            "page": safe_page,
            "pageSize": safe_size,
            "total": total,
            "totalPages": total_pages,
        },
        "summary": summarize_contacts(),
    }


def get_contact(contact_ref: str) -> dict[str, Any] | None:
    with transaction.atomic():
        msg = _find_contact_by_ref(contact_ref)
        if msg is None:
            return None
        if msg.status == ContactStatus.UNREAD:
            msg.status = ContactStatus.READ
            msg.save(update_fields=["status", "updated_at"])
            invalidate_contact_cache()
        return serialize_contact(msg)


def update_contact(*, admin, contact_ref: str, data: dict[str, Any]) -> dict[str, Any]:
    with transaction.atomic():
        msg = _find_contact_by_ref(contact_ref)
        if msg is None:
            raise ContactServiceError("Message not found.", status_code=404, code="not_found")

        changed_fields: list[str] = []
        if "status" in data and data["status"] in ContactStatus.values:
            msg.status = data["status"]
            changed_fields.append("status")
        if "priority" in data and data["priority"] in ContactPriority.values:
            msg.priority = data["priority"]
            changed_fields.append("priority")
        if "topic" in data and data["topic"] in ContactTopic.values:
            msg.topic = data["topic"]
            changed_fields.append("topic")

        if changed_fields:
            msg.save(update_fields=[*changed_fields, "updated_at"])
            record_admin_activity(
                actor_type=_actor_type(admin),
                actor_admin=admin,
                action_text=f"Updated contact ticket {msg.code} ({', '.join(changed_fields)})",
                reference_code=msg.code,
                category="contact",
            )
    invalidate_contact_cache()
    return serialize_contact(msg)


def reply_to_contact(
    *,
    admin,
    contact_ref: str,
    message: str,
    mark_resolved: bool = False,
) -> dict[str, Any]:
    clean_message = str(message or "").strip()
    if not clean_message:
        raise ContactServiceError(
            "Enter a reply message before sending.",
            status_code=422,
            code="empty_reply",
        )

    with transaction.atomic():
        msg = _find_contact_by_ref(contact_ref)
        if msg is None:
            raise ContactServiceError("Message not found.", status_code=404, code="not_found")

        now_iso = timezone.now().isoformat()
        replies = list(msg.replies or [])
        replies.append(
            {
                "id": f"rep-{uuid.uuid4().hex[:8]}",
                "message": clean_message,
                "by": _actor_display_name(admin),
                "at": now_iso,
            }
        )
        msg.replies = replies
        msg.status = ContactStatus.RESOLVED if mark_resolved else ContactStatus.REPLIED
        msg.save(update_fields=["replies", "status", "updated_at"])

        record_admin_activity(
            actor_type=_actor_type(admin),
            actor_admin=admin,
            action_text=(
                f"Replied to {msg.code} ({msg.email})"
                + (" and resolved ticket" if mark_resolved else "")
            ),
            reference_code=msg.code,
            category="contact",
        )
    invalidate_contact_cache()
    return serialize_contact(msg)


def add_contact_note(*, admin, contact_ref: str, text: str) -> dict[str, Any]:
    clean_text = str(text or "").strip()
    if not clean_text:
        raise ContactServiceError(
            "Note text cannot be empty.",
            status_code=422,
            code="empty_note",
        )

    with transaction.atomic():
        msg = _find_contact_by_ref(contact_ref)
        if msg is None:
            raise ContactServiceError("Message not found.", status_code=404, code="not_found")

        now_iso = timezone.now().isoformat()
        notes = list(msg.notes or [])
        notes.insert(
            0,
            {
                "id": f"cn-{uuid.uuid4().hex[:8]}",
                "text": clean_text,
                "by": _actor_display_name(admin),
                "at": now_iso,
            },
        )
        msg.notes = notes
        msg.save(update_fields=["notes", "updated_at"])

        record_admin_activity(
            actor_type=_actor_type(admin),
            actor_admin=admin,
            action_text=f"Added internal note on {msg.code}",
            reference_code=msg.code,
            category="contact",
        )
    invalidate_contact_cache()
    return serialize_contact(msg)


def delete_contact(*, admin, contact_ref: str) -> dict[str, bool]:
    with transaction.atomic():
        msg = _find_contact_by_ref(contact_ref)
        if msg is None:
            return {"deleted": False}
        code = msg.code
        msg.delete()
        record_admin_activity(
            actor_type=_actor_type(admin),
            actor_admin=admin,
            action_text=f"Deleted contact message {code}",
            reference_code=code,
            category="contact",
        )
    invalidate_contact_cache()
    return {"deleted": True}


def bulk_update_contact_status(
    *,
    admin,
    refs: list[str],
    target_status: str,
) -> dict[str, list[str]]:
    if target_status not in ContactStatus.values:
        raise ContactServiceError("Invalid status.", status_code=422, code="invalid_status")

    updated_codes: list[str] = []
    with transaction.atomic():
        for ref in refs:
            msg = _find_contact_by_ref(ref)
            if msg is None:
                continue
            msg.status = target_status
            msg.save(update_fields=["status", "updated_at"])
            updated_codes.append(msg.code)

        if updated_codes:
            record_admin_activity(
                actor_type=_actor_type(admin),
                actor_admin=admin,
                action_text=(
                    f"Bulk updated {len(updated_codes)} contact message(s) to {target_status}"
                ),
                reference_code=updated_codes[0],
                category="contact",
            )
    invalidate_contact_cache()
    return {"updated": updated_codes}


def bulk_delete_contacts(*, admin, refs: list[str]) -> dict[str, list[str]]:
    deleted_codes: list[str] = []
    with transaction.atomic():
        for ref in refs:
            msg = _find_contact_by_ref(ref)
            if msg is None:
                continue
            deleted_codes.append(msg.code)
            msg.delete()

        if deleted_codes:
            record_admin_activity(
                actor_type=_actor_type(admin),
                actor_admin=admin,
                action_text=f"Bulk deleted {len(deleted_codes)} contact message(s)",
                reference_code=deleted_codes[0],
                category="contact",
            )
    invalidate_contact_cache()
    return {"deleted": deleted_codes}


def submit_public_contact_inquiry(
    *,
    data: dict[str, Any],
    source_ip: str = "",
) -> dict[str, Any]:
    """Persist a public storefront contact inquiry and notify admins."""
    settings_obj = get_or_create_contact_settings()
    auto_reply = settings_obj.auto_reply_message if settings_obj.auto_reply_enabled else ""
    response_sla = settings_obj.response_sla or ""

    # Silent honeypot drop for automated spam bots
    if str(data.get("website") or "").strip():
        return {
            "contact": {
                "id": "MSG-0000",
                "name": str(data.get("name") or "").strip()[:100],
                "email": str(data.get("email") or "").strip().lower()[:140],
                "topic": normalize_topic(data.get("topic")),
                "orderNumber": "",
                "subject": str(data.get("subject") or "").strip()[:160],
                "status": ContactStatus.UNREAD,
                "createdAt": timezone.now().isoformat(),
            },
            "autoReply": auto_reply,
            "responseSla": response_sla,
        }

    clean_name = str(data["name"]).strip()[:100]
    clean_email = str(data["email"]).strip().lower()[:140]
    clean_phone = str(data.get("phone") or "").strip()[:32]
    clean_subject = str(data["subject"]).strip()[:160]
    clean_message = str(data["message"]).strip()[:2000]
    topic = normalize_topic(data.get("topic"))
    priority = ContactPriority.HIGH if topic in HIGH_PRIORITY_TOPICS else ContactPriority.NORMAL
    order_number, order_id_ref = _resolve_linked_order(str(data.get("orderNumber") or ""))

    created: ContactMessage | None = None
    for _attempt in range(5):
        try:
            with transaction.atomic():
                max_seq = ContactMessage.objects.aggregate(val=Max("ticket_seq"))["val"] or 1000
                next_seq = max_seq + 1
                code = f"MSG-{next_seq}"
                created = ContactMessage.objects.create(
                    ticket_seq=next_seq,
                    code=code,
                    name=clean_name,
                    email=clean_email,
                    phone=clean_phone,
                    topic=topic,
                    order_number=order_number,
                    order_id_ref=order_id_ref,
                    subject=clean_subject,
                    message=clean_message,
                    priority=priority,
                    status=ContactStatus.UNREAD,
                    replies=[],
                    notes=[],
                    source_ip=str(source_ip or "")[:64],
                )
                AdminNotification.objects.create(
                    text=f"New contact inquiry ({code}) from {clean_name}: {clean_subject}"[:200],
                    category=(
                        NotificationCategory.ORDER
                        if topic in HIGH_PRIORITY_TOPICS
                        else NotificationCategory.REVIEW
                    ),
                    severity=(
                        NotificationSeverity.WARNING
                        if priority == ContactPriority.HIGH
                        else NotificationSeverity.INFO
                    ),
                    reference_code=code,
                )
                break
        except IntegrityError:
            continue

    if created is None:
        raise ContactServiceError(
            "Unable to submit your message right now. Please try again.",
            status_code=503,
            code="ticket_allocation_failed",
        )

    invalidate_contact_cache()
    return {
        "contact": serialize_public_contact_confirmation(created),
        "autoReply": auto_reply,
        "responseSla": response_sla,
    }
