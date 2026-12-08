"""Strict server-side validation and serialization for CMS Pages and Revisions."""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

from .models import CmsPage, CmsPageRevision, PageStatus, PageTemplate

RESERVED_SLUGS = frozenset(
    {
        "admin",
        "api",
        "login",
        "logout",
        "cart",
        "checkout",
        "account",
        "products",
        "collections",
        "search",
        "orders",
    }
)

LIMITS = {
    "name": 120,
    "slug": 80,
    "description": 300,
    "heading": 120,
    "blockText": 5000,
    "address": 200,
    "seoTitle": 70,
    "seoDescription": 160,
    "question": 200,
    "answer": 1000,
    "maxBlocks": 30,
    "maxFaqs": 20,
    "maxProductsInCollection": 24,
}

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
PHONE_RE = re.compile(r"^\+?[0-9][0-9\s-]{6,19}$")
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
LOCAL_MEDIA_RE = re.compile(
    r"^/api/pages/media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
)

VALID_STATUSES = set(PageStatus.values)
VALID_TEMPLATES = set(PageTemplate.values)


def _check_text(
    raw: Any,
    *,
    max_len: int,
    required: bool = False,
) -> tuple[str, str | None]:
    if raw is None:
        val = ""
    elif isinstance(raw, str):
        val = raw.strip()
    else:
        return "", "Enter valid text."
    if required and len(val) == 0:
        return val, "This field is required"
    if len(val) > max_len:
        return val, f"Use {max_len} characters or fewer"
    if CONTROL_CHARS_RE.search(val):
        return val, "Contains characters that are not allowed"
    return val, None


def is_valid_page_image_url(value: str) -> bool:
    if value == "":
        return True
    if len(value) > 2048:
        return False
    if LOCAL_MEDIA_RE.match(value):
        return True
    try:
        parsed = urlparse(value)
    except ValueError:
        return False
    return parsed.scheme == "https" and bool(parsed.netloc)


def _validate_blocks(raw_blocks: Any, field_errors: dict[str, str]) -> list[dict[str, Any]]:
    if raw_blocks is None:
        return []
    if not isinstance(raw_blocks, list):
        field_errors["blocks"] = "Blocks must be a list."
        return []
    if len(raw_blocks) > LIMITS["maxBlocks"]:
        field_errors["blocks"] = f"Use {LIMITS['maxBlocks']} blocks or fewer"
        return []

    cleaned: list[dict[str, Any]] = []
    for idx, item in enumerate(raw_blocks):
        prefix = f"blocks.{idx}"
        if not isinstance(item, dict):
            field_errors[prefix] = "Invalid content block."
            continue

        block_id, id_err = _check_text(item.get("id"), max_len=64, required=True)
        if id_err:
            field_errors[f"{prefix}.id"] = id_err

        btype = item.get("type")
        if btype == "heading":
            text_val, err = _check_text(item.get("text"), max_len=LIMITS["heading"], required=True)
            if err:
                field_errors[f"{prefix}.text"] = err
            level = item.get("level")
            if level not in (2, 3) or isinstance(level, bool):
                field_errors[f"{prefix}.level"] = "Heading level must be 2 or 3."
                level = 2
            cleaned.append({"id": block_id, "type": "heading", "text": text_val, "level": level})

        elif btype == "text":
            text_val, err = _check_text(
                item.get("text"), max_len=LIMITS["blockText"], required=True
            )
            if err:
                field_errors[f"{prefix}.text"] = err
            cleaned.append({"id": block_id, "type": "text", "text": text_val})

        elif btype == "map":
            addr, err = _check_text(item.get("address"), max_len=LIMITS["address"], required=True)
            if err:
                field_errors[f"{prefix}.address"] = err
            cleaned.append({"id": block_id, "type": "map", "address": addr})

        elif btype == "contactInfo":
            title, err = _check_text(item.get("title"), max_len=80, required=True)
            if err:
                field_errors[f"{prefix}.title"] = err
            phone, phone_err = _check_text(item.get("phone"), max_len=20, required=False)
            if phone_err:
                field_errors[f"{prefix}.phone"] = phone_err
            elif phone and not PHONE_RE.match(phone):
                field_errors[f"{prefix}.phone"] = "Enter a valid phone number"
            email, email_err = _check_text(item.get("email"), max_len=120, required=False)
            if email_err:
                field_errors[f"{prefix}.email"] = email_err
            elif email and not EMAIL_RE.match(email):
                field_errors[f"{prefix}.email"] = "Enter a valid email address"
            cleaned.append(
                {
                    "id": block_id,
                    "type": "contactInfo",
                    "title": title,
                    "phone": phone,
                    "email": email,
                }
            )

        elif btype == "contactForm":
            msg, err = _check_text(item.get("successMessage"), max_len=200, required=True)
            if err:
                field_errors[f"{prefix}.successMessage"] = err
            cleaned.append({"id": block_id, "type": "contactForm", "successMessage": msg})

        elif btype == "productCollection":
            c_slug, err = _check_text(
                item.get("collectionSlug"), max_len=LIMITS["slug"], required=True
            )
            if err:
                field_errors[f"{prefix}.collectionSlug"] = err
            elif not SLUG_RE.match(c_slug):
                field_errors[f"{prefix}.collectionSlug"] = (
                    "Use lowercase letters, numbers and single hyphens only"
                )
            limit = item.get("limit")
            if isinstance(limit, bool) or not isinstance(limit, int):
                field_errors[f"{prefix}.limit"] = "Use a whole number"
                limit = 4
            elif limit < 1:
                field_errors[f"{prefix}.limit"] = "Minimum is 1"
            elif limit > LIMITS["maxProductsInCollection"]:
                field_errors[f"{prefix}.limit"] = f"Maximum is {LIMITS['maxProductsInCollection']}"
            cleaned.append(
                {
                    "id": block_id,
                    "type": "productCollection",
                    "collectionSlug": c_slug,
                    "limit": limit,
                }
            )

        elif btype == "sizeGuide":
            title, err = _check_text(item.get("title"), max_len=80, required=True)
            if err:
                field_errors[f"{prefix}.title"] = err
            unit = item.get("unit")
            if unit not in ("cm", "inch"):
                field_errors[f"{prefix}.unit"] = "Unit must be cm or inch."
                unit = "cm"
            cleaned.append({"id": block_id, "type": "sizeGuide", "title": title, "unit": unit})

        elif btype == "newsletter":
            heading, err = _check_text(item.get("heading"), max_len=100, required=True)
            if err:
                field_errors[f"{prefix}.heading"] = err
            cleaned.append({"id": block_id, "type": "newsletter", "heading": heading})

        else:
            field_errors[f"{prefix}.type"] = "Unsupported content block type."

    return cleaned


def _validate_faqs(raw_faqs: Any, field_errors: dict[str, str]) -> list[dict[str, str]]:
    if raw_faqs is None:
        return []
    if not isinstance(raw_faqs, list):
        field_errors["faqs"] = "FAQs must be a list."
        return []
    if len(raw_faqs) > LIMITS["maxFaqs"]:
        field_errors["faqs"] = f"Use {LIMITS['maxFaqs']} questions or fewer"
        return []

    cleaned: list[dict[str, str]] = []
    for idx, item in enumerate(raw_faqs):
        prefix = f"faqs.{idx}"
        if not isinstance(item, dict):
            field_errors[prefix] = "Invalid FAQ item."
            continue
        faq_id, id_err = _check_text(item.get("id"), max_len=64, required=True)
        if id_err:
            field_errors[f"{prefix}.id"] = id_err
        q, q_err = _check_text(item.get("question"), max_len=LIMITS["question"], required=True)
        if q_err:
            field_errors[f"{prefix}.question"] = q_err
        a, a_err = _check_text(item.get("answer"), max_len=LIMITS["answer"], required=True)
        if a_err:
            field_errors[f"{prefix}.answer"] = a_err
        cleaned.append({"id": faq_id, "question": q, "answer": a})
    return cleaned


def validate_page_payload(payload: Any) -> tuple[dict[str, Any] | None, dict[str, str]]:
    """Mirror schema.ts strictly on the server and return (cleaned_data, field_errors)."""
    if not isinstance(payload, dict):
        return None, {"_root": "Request body must be a JSON object."}

    field_errors: dict[str, str] = {}

    name, name_err = _check_text(payload.get("name"), max_len=LIMITS["name"], required=True)
    if name_err:
        field_errors["name"] = name_err

    slug, slug_err = _check_text(payload.get("slug"), max_len=LIMITS["slug"], required=True)
    if slug_err:
        field_errors["slug"] = slug_err
    elif not SLUG_RE.match(slug):
        field_errors["slug"] = "Use lowercase letters, numbers and single hyphens only"
    elif slug in RESERVED_SLUGS:
        field_errors["slug"] = "This permalink is reserved. Choose another one"

    description, desc_err = _check_text(
        payload.get("description", ""), max_len=LIMITS["description"], required=False
    )
    if desc_err:
        field_errors["description"] = desc_err

    status_val = payload.get("status", PageStatus.DRAFT)
    if status_val not in VALID_STATUSES:
        field_errors["status"] = "Unknown status."

    template_val = payload.get("template", PageTemplate.DEFAULT)
    if template_val not in VALID_TEMPLATES:
        field_errors["template"] = "Unknown template."

    raw_image = payload.get("imageUrl", "")
    image_url = raw_image.strip() if isinstance(raw_image, str) else ""
    if not isinstance(raw_image, str):
        field_errors["imageUrl"] = "Enter a valid URL starting with https://"
    elif len(image_url) > 2048:
        field_errors["imageUrl"] = "URL is too long"
    elif not is_valid_page_image_url(image_url):
        field_errors["imageUrl"] = "Enter a valid URL starting with https://"

    seo_title, seo_title_err = _check_text(
        payload.get("seoTitle", ""), max_len=LIMITS["seoTitle"], required=False
    )
    if seo_title_err:
        field_errors["seoTitle"] = seo_title_err

    seo_desc, seo_desc_err = _check_text(
        payload.get("seoDescription", ""), max_len=LIMITS["seoDescription"], required=False
    )
    if seo_desc_err:
        field_errors["seoDescription"] = seo_desc_err

    blocks = _validate_blocks(payload.get("blocks", []), field_errors)
    faqs = _validate_faqs(payload.get("faqs", []), field_errors)

    if field_errors:
        return None, field_errors

    return (
        {
            "name": name,
            "slug": slug,
            "description": description,
            "status": status_val,
            "template": template_val,
            "imageUrl": image_url,
            "blocks": blocks,
            "faqs": faqs,
            "seoTitle": seo_title,
            "seoDescription": seo_desc,
            "noindex": bool(payload.get("noindex", False)),
            "showInHeader": bool(payload.get("showInHeader", False)),
            "showInFooter": bool(payload.get("showInFooter", False)),
        },
        {},
    )


def snapshot_from_page(page: CmsPage) -> dict[str, Any]:
    return {
        "name": page.name,
        "slug": page.slug,
        "description": page.description,
        "status": page.status,
        "template": page.template,
        "imageUrl": page.image_url,
        "blocks": page.blocks if isinstance(page.blocks, list) else [],
        "faqs": page.faqs if isinstance(page.faqs, list) else [],
        "seoTitle": page.seo_title,
        "seoDescription": page.seo_description,
        "noindex": page.noindex,
        "showInHeader": page.show_in_header,
        "showInFooter": page.show_in_footer,
    }


def serialize_page(page: CmsPage) -> dict[str, Any]:
    data = snapshot_from_page(page)
    data.update(
        {
            "id": page.id,
            "isSystem": page.is_system,
            "createdAt": page.created_at.isoformat() if page.created_at else None,
            "updatedAt": page.updated_at.isoformat() if page.updated_at else None,
        }
    )
    return data


def serialize_revision(rev: CmsPageRevision) -> dict[str, Any]:
    return {
        "id": str(rev.id),
        "pageId": rev.page_id,
        "createdAt": rev.created_at.isoformat() if rev.created_at else None,
        "author": rev.author,
        "note": rev.note,
        "snapshot": rev.snapshot if isinstance(rev.snapshot, dict) else {},
    }
