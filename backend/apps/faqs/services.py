"""Domain services for FAQ Categories, Help Center FAQs, Reordering, Bulk Actions, and Voting."""

from __future__ import annotations

import re
import uuid
from typing import Any

from django.db import transaction
from django.db.models import Count, F, Max, Q

from apps.admin_auth.models import AdminRole
from apps.dashboard.models import ActivityActorType
from apps.dashboard.services import record_admin_activity
from apps.faqs.cache import invalidate_faqs_cache
from apps.faqs.models import ALLOWED_FAQ_PLACEMENTS, FaqCategory, FaqItem, FaqStatus


class FaqsServiceError(Exception):
    """Domain error with explicit HTTP status code and machine-readable code."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "faqs_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def slugify_faq_category(raw: str) -> str:
    cleaned = re.sub(r"[^a-z0-9]+", "-", str(raw or "").strip().lower()).strip("-")
    return cleaned[:64]


def _normalize_placements(raw_placements: list[str] | None) -> list[str]:
    seen: list[str] = []
    for code in raw_placements or []:
        cleaned = str(code or "").strip()
        if cleaned in ALLOWED_FAQ_PLACEMENTS and cleaned not in seen:
            seen.append(cleaned)
    return seen or ["help_center"]


def _actor_type(admin) -> str:
    return ActivityActorType.OWNER if admin.role == AdminRole.OWNER else ActivityActorType.STAFF


def _log_faq_activity(*, admin, action_text: str, reference_code: str = "") -> None:
    record_admin_activity(
        actor_type=_actor_type(admin),
        actor_admin=admin,
        action_text=action_text[:180],
        reference_code=reference_code[:40],
        category="faqs",
    )


def _resolve_category(category_ref: str) -> FaqCategory | None:
    cleaned = str(category_ref or "").strip()
    if not cleaned:
        return None
    try:
        parsed_uuid = uuid.UUID(cleaned)
        found = FaqCategory.objects.filter(id=parsed_uuid).first()
        if found is not None:
            return found
    except (ValueError, TypeError):
        pass
    return FaqCategory.objects.filter(slug__iexact=cleaned).first()


def _resolve_faq(faq_ref: str) -> FaqItem | None:
    try:
        parsed_uuid = uuid.UUID(str(faq_ref or "").strip())
    except (ValueError, TypeError):
        return None
    return FaqItem.objects.select_related("category").filter(id=parsed_uuid).first()


def serialize_category(cat: FaqCategory, *, faq_count: int | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "id": str(cat.id),
        "name": cat.name,
        "slug": cat.slug,
        "description": cat.description,
        "order": int(cat.sort_order),
        "status": cat.status,
        "updatedAt": cat.updated_at.isoformat(),
    }
    if faq_count is not None:
        payload["faqCount"] = int(faq_count)
    return payload


def serialize_faq(item: FaqItem) -> dict[str, Any]:
    return {
        "id": str(item.id),
        "categoryId": str(item.category_id),
        "categoryName": item.category.name if item.category_id else "Uncategorized",
        "categorySlug": item.category.slug if item.category_id else "uncategorized",
        "question": item.question,
        "answer": item.answer,
        "placements": list(item.placements or ["help_center"]),
        "order": int(item.sort_order),
        "featured": bool(item.featured),
        "includeInSchema": bool(item.include_in_schema),
        "status": item.status,
        "helpfulYes": int(item.helpful_yes or 0),
        "helpfulNo": int(item.helpful_no or 0),
        "updatedAt": item.updated_at.isoformat(),
    }


def _summarize_faqs_and_categories() -> dict[str, int]:
    all_faqs = list(FaqItem.objects.only("status", "featured", "helpful_yes", "helpful_no").all())
    all_categories = list(FaqCategory.objects.only("status").all())

    published = sum(1 for item in all_faqs if item.status == FaqStatus.PUBLISHED)
    draft = len(all_faqs) - published
    featured = sum(1 for item in all_faqs if item.featured)
    helpful_yes = sum(int(item.helpful_yes or 0) for item in all_faqs)
    helpful_no = sum(int(item.helpful_no or 0) for item in all_faqs)
    helpful_total = helpful_yes + helpful_no
    helpful_rate = round((helpful_yes / helpful_total) * 100) if helpful_total > 0 else 0
    active_categories = sum(1 for cat in all_categories if cat.status == FaqStatus.PUBLISHED)

    return {
        "total": len(all_faqs),
        "published": published,
        "draft": draft,
        "featured": featured,
        "activeCategories": active_categories,
        "totalCategories": len(all_categories),
        "helpfulRate": helpful_rate,
        "helpfulVotes": helpful_total,
    }


# ---------------------------------------------------------------------------
# FAQ Categories CRUD
# ---------------------------------------------------------------------------


def list_faq_categories(*, search: str = "", status_filter: str = "") -> dict[str, Any]:
    all_cats = list(
        FaqCategory.objects.annotate(_faq_count=Count("faqs")).order_by("sort_order", "created_at")
    )
    total_faqs = FaqItem.objects.count()
    summary = {
        "total": len(all_cats),
        "published": sum(1 for c in all_cats if c.status == FaqStatus.PUBLISHED),
        "draft": sum(1 for c in all_cats if c.status == FaqStatus.DRAFT),
        "totalFaqs": total_faqs,
    }

    rows = all_cats
    if status_filter and status_filter in FaqStatus.values:
        rows = [c for c in rows if c.status == status_filter]
    if search:
        q = search.lower()
        rows = [
            c
            for c in rows
            if q in c.name.lower() or q in c.slug.lower() or q in c.description.lower()
        ]

    data = [serialize_category(c, faq_count=c._faq_count) for c in rows]
    return {"data": data, "total": len(data), "summary": summary}


def create_faq_category(*, admin, data: dict[str, Any]) -> dict[str, Any]:
    name = str(data["name"]).strip()
    slug = slugify_faq_category(data.get("slug") or name)
    if not slug:
        raise FaqsServiceError("Enter a valid URL slug.", status_code=422, code="invalid_slug")
    if FaqCategory.objects.filter(slug__iexact=slug).exists():
        raise FaqsServiceError(
            f'A category with slug "{slug}" already exists.',
            status_code=422,
            code="duplicate_slug",
        )

    with transaction.atomic():
        max_order = FaqCategory.objects.aggregate(val=Max("sort_order"))["val"] or 0
        cat = FaqCategory.objects.create(
            name=name,
            slug=slug,
            description=str(data.get("description") or "").strip(),
            sort_order=int(data.get("order") or (max_order + 1)),
            status=data.get("status") or FaqStatus.PUBLISHED,
        )
        _log_faq_activity(
            admin=admin,
            action_text=f'Created FAQ category "{cat.name}"',
            reference_code=cat.slug,
        )
    invalidate_faqs_cache()
    return serialize_category(cat, faq_count=0)


def update_faq_category(*, admin, category_ref: str, data: dict[str, Any]) -> dict[str, Any]:
    with transaction.atomic():
        cat = _resolve_category(category_ref)
        if cat is None:
            raise FaqsServiceError("FAQ category not found.", status_code=404, code="not_found")

        name = str(data["name"]).strip()
        slug = slugify_faq_category(data.get("slug") or name)
        if not slug:
            raise FaqsServiceError("Enter a valid URL slug.", status_code=422, code="invalid_slug")
        if FaqCategory.objects.exclude(id=cat.id).filter(slug__iexact=slug).exists():
            raise FaqsServiceError(
                f'Another category already uses slug "{slug}".',
                status_code=422,
                code="duplicate_slug",
            )

        cat.name = name
        cat.slug = slug
        cat.description = str(data.get("description") or "").strip()
        if data.get("order") is not None:
            cat.sort_order = int(data["order"])
        if data.get("status") in FaqStatus.values:
            cat.status = data["status"]
        cat.save()

        faq_count = cat.faqs.count()
        _log_faq_activity(
            admin=admin,
            action_text=f'Updated FAQ category "{cat.name}"',
            reference_code=cat.slug,
        )
    invalidate_faqs_cache()
    return serialize_category(cat, faq_count=faq_count)


def toggle_faq_category_status(*, admin, category_ref: str) -> dict[str, Any]:
    with transaction.atomic():
        cat = _resolve_category(category_ref)
        if cat is None:
            raise FaqsServiceError("FAQ category not found.", status_code=404, code="not_found")
        cat.status = FaqStatus.DRAFT if cat.status == FaqStatus.PUBLISHED else FaqStatus.PUBLISHED
        cat.save(update_fields=["status", "updated_at"])
        faq_count = cat.faqs.count()
        _log_faq_activity(
            admin=admin,
            action_text=f'Set FAQ category "{cat.name}" to {cat.status}',
            reference_code=cat.slug,
        )
    invalidate_faqs_cache()
    return serialize_category(cat, faq_count=faq_count)


def reorder_faq_category(*, admin, category_ref: str, direction: str) -> list[dict[str, Any]]:
    with transaction.atomic():
        target = _resolve_category(category_ref)
        if target is None:
            raise FaqsServiceError("FAQ category not found.", status_code=404, code="not_found")

        ordered = list(FaqCategory.objects.order_by("sort_order", "created_at"))
        idx = next((i for i, item in enumerate(ordered) if item.id == target.id), -1)
        next_idx = idx - 1 if direction == "up" else idx + 1
        if 0 <= idx < len(ordered) and 0 <= next_idx < len(ordered):
            moved = ordered.pop(idx)
            ordered.insert(next_idx, moved)
            for pos, item in enumerate(ordered, start=1):
                if item.sort_order != pos:
                    item.sort_order = pos
                    item.save(update_fields=["sort_order", "updated_at"])
            _log_faq_activity(
                admin=admin,
                action_text=f'Reordered FAQ category "{target.name}"',
                reference_code=target.slug,
            )
    invalidate_faqs_cache()
    return [serialize_category(item) for item in ordered]


def delete_faq_category(*, admin, category_ref: str) -> dict[str, str]:
    with transaction.atomic():
        cat = _resolve_category(category_ref)
        if cat is None:
            raise FaqsServiceError("FAQ category not found.", status_code=404, code="not_found")

        linked_count = cat.faqs.count()
        if linked_count > 0:
            plural = "" if linked_count == 1 else "s"
            raise FaqsServiceError(
                f'Cannot delete "{cat.name}" while {linked_count} FAQ{plural} belong to it. '
                "Reassign or delete those FAQs first.",
                status_code=422,
                code="category_in_use",
            )

        deleted_id = str(cat.id)
        name = cat.name
        slug = cat.slug
        cat.delete()

        remaining = list(FaqCategory.objects.order_by("sort_order", "created_at"))
        for pos, item in enumerate(remaining, start=1):
            if item.sort_order != pos:
                item.sort_order = pos
                item.save(update_fields=["sort_order", "updated_at"])

        _log_faq_activity(
            admin=admin,
            action_text=f'Deleted FAQ category "{name}"',
            reference_code=slug,
        )
    invalidate_faqs_cache()
    return {"deleted": deleted_id}


# ---------------------------------------------------------------------------
# FAQs CRUD, Reorder, Bulk Ops
# ---------------------------------------------------------------------------


def list_faqs(
    *,
    search: str = "",
    category_id: str = "",
    status_filter: str = "",
    placement: str = "",
    sort_field: str = "order",
    sort_dir: str = "asc",
    page: int = 1,
    per_page: int = 10,
) -> dict[str, Any]:
    qs = FaqItem.objects.select_related("category").all()

    if category_id:
        cat = _resolve_category(category_id)
        if cat is not None:
            qs = qs.filter(category=cat)
        else:
            qs = qs.none()

    if status_filter and status_filter in FaqStatus.values:
        qs = qs.filter(status=status_filter)

    if search:
        qs = qs.filter(
            Q(question__icontains=search)
            | Q(answer__icontains=search)
            | Q(category__name__icontains=search)
        )

    rows = [serialize_faq(item) for item in qs]
    if placement:
        rows = [item for item in rows if placement in item["placements"]]

    reverse = sort_dir == "desc"
    if sort_field == "question":
        rows.sort(key=lambda item: item["question"].lower(), reverse=reverse)
    elif sort_field == "category":
        rows.sort(key=lambda item: item["categoryName"].lower(), reverse=reverse)
    elif sort_field == "updatedAt":
        rows.sort(key=lambda item: item["updatedAt"], reverse=reverse)
    elif sort_field == "helpful":
        rows.sort(key=lambda item: item["helpfulYes"], reverse=reverse)
    else:
        rows.sort(key=lambda item: item["order"], reverse=reverse)

    safe_per_page = max(1, min(int(per_page or 10), 100))
    total = len(rows)
    total_pages = max(1, (total + safe_per_page - 1) // safe_per_page)
    current_page = max(1, min(int(page or 1), total_pages))
    start = (current_page - 1) * safe_per_page
    page_data = rows[start : start + safe_per_page]

    all_published = [
        serialize_faq(item)
        for item in FaqItem.objects.select_related("category")
        .filter(status=FaqStatus.PUBLISHED)
        .order_by("sort_order", "created_at")
    ]
    categories = [
        serialize_category(cat) for cat in FaqCategory.objects.order_by("sort_order", "created_at")
    ]

    return {
        "data": page_data,
        "allPublished": all_published,
        "categories": categories,
        "summary": _summarize_faqs_and_categories(),
        "meta": {
            "page": current_page,
            "perPage": safe_per_page,
            "total": total,
            "totalPages": total_pages,
        },
    }


def get_faq(faq_ref: str) -> dict[str, Any] | None:
    faq = _resolve_faq(faq_ref)
    if faq is None:
        return None
    categories = [
        serialize_category(cat) for cat in FaqCategory.objects.order_by("sort_order", "created_at")
    ]
    return {"faq": serialize_faq(faq), "categories": categories}


def create_faq(*, admin, data: dict[str, Any]) -> dict[str, Any]:
    category = _resolve_category(data["categoryId"])
    if category is None:
        raise FaqsServiceError(
            "Select a valid FAQ category.",
            status_code=422,
            code="invalid_category",
        )

    with transaction.atomic():
        max_order = FaqItem.objects.aggregate(val=Max("sort_order"))["val"] or 0
        faq = FaqItem.objects.create(
            category=category,
            question=str(data["question"]).strip(),
            answer=str(data["answer"]).strip(),
            placements=_normalize_placements(data.get("placements")),
            sort_order=int(data.get("order") or (max_order + 1)),
            featured=bool(data.get("featured", False)),
            include_in_schema=bool(data.get("includeInSchema", True)),
            status=data.get("status") or FaqStatus.PUBLISHED,
        )
        _log_faq_activity(
            admin=admin,
            action_text=f'Created FAQ "{faq.question[:60]}"',
            reference_code=category.slug,
        )
    invalidate_faqs_cache()
    faq = FaqItem.objects.select_related("category").get(id=faq.id)
    return serialize_faq(faq)


def update_faq(*, admin, faq_ref: str, data: dict[str, Any]) -> dict[str, Any]:
    category = _resolve_category(data["categoryId"])
    if category is None:
        raise FaqsServiceError(
            "Select a valid FAQ category.",
            status_code=422,
            code="invalid_category",
        )

    with transaction.atomic():
        faq = _resolve_faq(faq_ref)
        if faq is None:
            raise FaqsServiceError("FAQ not found.", status_code=404, code="not_found")

        faq.category = category
        faq.question = str(data["question"]).strip()
        faq.answer = str(data["answer"]).strip()
        faq.placements = _normalize_placements(data.get("placements"))
        if data.get("order") is not None:
            faq.sort_order = int(data["order"])
        faq.featured = bool(data.get("featured", False))
        faq.include_in_schema = bool(data.get("includeInSchema", True))
        if data.get("status") in FaqStatus.values:
            faq.status = data["status"]
        faq.save()

        _log_faq_activity(
            admin=admin,
            action_text=f'Updated FAQ "{faq.question[:60]}"',
            reference_code=category.slug,
        )
    invalidate_faqs_cache()
    faq = FaqItem.objects.select_related("category").get(id=faq.id)
    return serialize_faq(faq)


def toggle_faq_status(*, admin, faq_ref: str) -> dict[str, Any]:
    with transaction.atomic():
        faq = _resolve_faq(faq_ref)
        if faq is None:
            raise FaqsServiceError("FAQ not found.", status_code=404, code="not_found")
        faq.status = FaqStatus.DRAFT if faq.status == FaqStatus.PUBLISHED else FaqStatus.PUBLISHED
        faq.save(update_fields=["status", "updated_at"])
        _log_faq_activity(
            admin=admin,
            action_text=f'Set FAQ "{faq.question[:60]}" to {faq.status}',
            reference_code=faq.category.slug,
        )
    invalidate_faqs_cache()
    return serialize_faq(faq)


def reorder_faq(*, admin, faq_ref: str, direction: str) -> list[dict[str, Any]]:
    with transaction.atomic():
        target = _resolve_faq(faq_ref)
        if target is None:
            raise FaqsServiceError("FAQ not found.", status_code=404, code="not_found")

        ordered = list(
            FaqItem.objects.select_related("category").order_by("sort_order", "created_at")
        )
        idx = next((i for i, item in enumerate(ordered) if item.id == target.id), -1)
        next_idx = idx - 1 if direction == "up" else idx + 1
        if 0 <= idx < len(ordered) and 0 <= next_idx < len(ordered):
            moved = ordered.pop(idx)
            ordered.insert(next_idx, moved)
            for pos, item in enumerate(ordered, start=1):
                if item.sort_order != pos:
                    item.sort_order = pos
                    item.save(update_fields=["sort_order", "updated_at"])
            _log_faq_activity(
                admin=admin,
                action_text=f'Reordered FAQ "{target.question[:60]}"',
                reference_code=target.category.slug,
            )
    invalidate_faqs_cache()
    return [serialize_faq(item) for item in ordered]


def delete_faq(*, admin, faq_ref: str) -> dict[str, str]:
    with transaction.atomic():
        faq = _resolve_faq(faq_ref)
        if faq is None:
            raise FaqsServiceError("FAQ not found.", status_code=404, code="not_found")
        deleted_id = str(faq.id)
        question_snippet = faq.question[:60]
        faq.delete()

        remaining = list(FaqItem.objects.order_by("sort_order", "created_at"))
        for pos, item in enumerate(remaining, start=1):
            if item.sort_order != pos:
                item.sort_order = pos
                item.save(update_fields=["sort_order", "updated_at"])

        _log_faq_activity(
            admin=admin,
            action_text=f'Deleted FAQ "{question_snippet}"',
            reference_code="FAQ-DELETE",
        )
    invalidate_faqs_cache()
    return {"deleted": deleted_id}


def bulk_update_faq_status(*, admin, ids: list[str], target_status: str) -> dict[str, Any]:
    if target_status not in FaqStatus.values:
        raise FaqsServiceError("Invalid status.", status_code=422, code="invalid_status")

    parsed_ids: list[uuid.UUID] = []
    for raw in ids:
        try:
            parsed_ids.append(uuid.UUID(str(raw).strip()))
        except (ValueError, TypeError):
            continue

    with transaction.atomic():
        updated_count = FaqItem.objects.filter(id__in=parsed_ids).update(status=target_status)
        if updated_count > 0:
            _log_faq_activity(
                admin=admin,
                action_text=f"Bulk updated {updated_count} FAQ(s) to {target_status}",
                reference_code="FAQ-BULK",
            )
    invalidate_faqs_cache()
    return {"updatedCount": int(updated_count), "status": target_status}


def bulk_delete_faqs(*, admin, ids: list[str]) -> dict[str, int]:
    parsed_ids: list[uuid.UUID] = []
    for raw in ids:
        try:
            parsed_ids.append(uuid.UUID(str(raw).strip()))
        except (ValueError, TypeError):
            continue

    with transaction.atomic():
        deleted_count, _details = FaqItem.objects.filter(id__in=parsed_ids).delete()
        if deleted_count > 0:
            remaining = list(FaqItem.objects.order_by("sort_order", "created_at"))
            for pos, item in enumerate(remaining, start=1):
                if item.sort_order != pos:
                    item.sort_order = pos
                    item.save(update_fields=["sort_order", "updated_at"])
            _log_faq_activity(
                admin=admin,
                action_text=f"Bulk deleted {deleted_count} FAQ(s)",
                reference_code="FAQ-BULK",
            )
    invalidate_faqs_cache()
    return {"deletedCount": int(deleted_count)}


# ---------------------------------------------------------------------------
# Public Storefront Delivery & Atomic Helpfulness Voting
# ---------------------------------------------------------------------------


def list_published_faqs(
    *,
    placement: str = "",
    category_id: str = "",
    search: str = "",
) -> dict[str, Any]:
    categories_qs = FaqCategory.objects.filter(status=FaqStatus.PUBLISHED).order_by(
        "sort_order",
        "created_at",
    )
    categories = [serialize_category(cat) for cat in categories_qs]

    qs = (
        FaqItem.objects.select_related("category")
        .filter(status=FaqStatus.PUBLISHED, category__status=FaqStatus.PUBLISHED)
        .order_by("sort_order", "created_at")
    )
    if category_id:
        cat = _resolve_category(category_id)
        if cat is not None and cat.status == FaqStatus.PUBLISHED:
            qs = qs.filter(category=cat)
        else:
            qs = qs.none()

    if search:
        qs = qs.filter(
            Q(question__icontains=search)
            | Q(answer__icontains=search)
            | Q(category__name__icontains=search)
        )

    rows = [serialize_faq(item) for item in qs]
    if placement:
        rows = [item for item in rows if placement in item["placements"]]

    return {
        "data": rows,
        "allPublished": rows,
        "categories": categories,
    }


def vote_faq_helpful(*, faq_ref: str, helpful: bool = True) -> dict[str, Any] | None:
    """Atomically increment helpful_yes or helpful_no for a published FAQ."""
    faq = _resolve_faq(faq_ref)
    if (
        faq is None
        or faq.status != FaqStatus.PUBLISHED
        or faq.category.status != FaqStatus.PUBLISHED
    ):
        return None
    if helpful:
        FaqItem.objects.filter(id=faq.id).update(helpful_yes=F("helpful_yes") + 1)
    else:
        FaqItem.objects.filter(id=faq.id).update(helpful_no=F("helpful_no") + 1)
    faq.refresh_from_db(fields=["helpful_yes", "helpful_no"])
    invalidate_faqs_cache()
    return serialize_faq(faq)
