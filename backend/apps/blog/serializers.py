"""Strict server-side validation and serialization for Blog Posts, Categories, and Tags."""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

from .models import BlogPost, BlogTerm, PostStatus, TermKind

LIMITS = {
    "title": 150,
    "slug": 80,
    "excerpt": 300,
    "heading": 150,
    "text": 10000,
    "quote": 500,
    "cite": 100,
    "alt": 125,
    "termName": 60,
    "termDescription": 200,
    "seoTitle": 70,
    "seoDescription": 160,
    "maxBlocks": 100,
    "maxTags": 10,
    "totalChars": 100000,
}

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
CONTROL_CHARS_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
LOCAL_MEDIA_RE = re.compile(
    r"^/api/blog/media/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
)

VALID_STATUSES = set(PostStatus.values)
VALID_KINDS = set(TermKind.values)


def _check_text(
    raw: Any,
    *,
    max_len: int,
    required: bool = False,
    required_msg: str = "This field is required",
) -> tuple[str, str | None]:
    if raw is None:
        val = ""
    elif isinstance(raw, str):
        val = raw.strip()
    else:
        return "", "Enter valid text."
    if required and len(val) == 0:
        return val, required_msg
    if len(val) > max_len:
        return val, f"Use {max_len} characters or fewer"
    if CONTROL_CHARS_RE.search(val):
        return val, "Contains characters that are not allowed"
    return val, None


def is_valid_blog_image_url(value: str) -> bool:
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
    total_chars = 0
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
            total_chars += len(text_val)
            cleaned.append({"id": block_id, "type": "heading", "text": text_val, "level": level})

        elif btype == "text":
            text_val, err = _check_text(item.get("text"), max_len=LIMITS["text"], required=True)
            if err:
                field_errors[f"{prefix}.text"] = err
            total_chars += len(text_val)
            cleaned.append({"id": block_id, "type": "text", "text": text_val})

        elif btype == "quote":
            text_val, err = _check_text(item.get("text"), max_len=LIMITS["quote"], required=True)
            if err:
                field_errors[f"{prefix}.text"] = err
            cite_val, cite_err = _check_text(
                item.get("cite", ""), max_len=LIMITS["cite"], required=False
            )
            if cite_err:
                field_errors[f"{prefix}.cite"] = cite_err
            total_chars += len(text_val)
            cleaned.append({"id": block_id, "type": "quote", "text": text_val, "cite": cite_val})

        elif btype == "image":
            raw_url = item.get("url", "")
            url_val = raw_url.strip() if isinstance(raw_url, str) else ""
            if not isinstance(raw_url, str) or not url_val:
                field_errors[f"{prefix}.url"] = "Upload an image or paste an https:// link"
            elif not is_valid_blog_image_url(url_val):
                field_errors[f"{prefix}.url"] = "Enter a valid URL starting with https://"
            alt_val, alt_err = _check_text(item.get("alt"), max_len=LIMITS["alt"], required=True)
            if alt_err:
                field_errors[f"{prefix}.alt"] = alt_err
            total_chars += len(alt_val)
            cleaned.append({"id": block_id, "type": "image", "url": url_val, "alt": alt_val})

        else:
            field_errors[f"{prefix}.type"] = "Unsupported content block type."

    if total_chars > LIMITS["totalChars"] and "blocks" not in field_errors:
        field_errors["blocks"] = "This post is too long. Split it into two posts"

    return cleaned


def validate_post_payload(payload: Any) -> tuple[dict[str, Any] | None, dict[str, str]]:
    """Mirror src/client/blog/schema.ts postInputSchema strictly on the server."""
    if not isinstance(payload, dict):
        return None, {"_root": "Request body must be a JSON object."}

    field_errors: dict[str, str] = {}

    title, title_err = _check_text(payload.get("title"), max_len=LIMITS["title"], required=True)
    if title_err:
        field_errors["title"] = title_err

    slug, slug_err = _check_text(
        payload.get("slug"),
        max_len=LIMITS["slug"],
        required=True,
        required_msg="Permalink is required",
    )
    if slug_err:
        field_errors["slug"] = slug_err
    elif not SLUG_RE.match(slug):
        field_errors["slug"] = "Use lowercase letters, numbers and single hyphens only"

    excerpt, excerpt_err = _check_text(
        payload.get("excerpt", ""), max_len=LIMITS["excerpt"], required=False
    )
    if excerpt_err:
        field_errors["excerpt"] = excerpt_err

    status_val = payload.get("status", PostStatus.DRAFT)
    if status_val not in VALID_STATUSES:
        field_errors["status"] = "Unknown status."

    raw_cat_id = payload.get("categoryId", None)
    category_id: int | None = None
    if raw_cat_id is not None and raw_cat_id != "":
        if isinstance(raw_cat_id, bool) or not isinstance(raw_cat_id, int) or raw_cat_id <= 0:
            field_errors["categoryId"] = "Choose an existing category"
        else:
            category_id = raw_cat_id

    raw_tag_ids = payload.get("tagIds", [])
    tag_ids: list[int] = []
    if not isinstance(raw_tag_ids, list):
        field_errors["tagIds"] = "Tags must be a list."
    elif len(raw_tag_ids) > LIMITS["maxTags"]:
        field_errors["tagIds"] = f"Use {LIMITS['maxTags']} tags or fewer"
    else:
        seen: set[int] = set()
        for tid in raw_tag_ids:
            if isinstance(tid, bool) or not isinstance(tid, int) or tid <= 0:
                field_errors["tagIds"] = "One of the selected tags is invalid"
                break
            if tid in seen:
                field_errors["tagIds"] = "Each tag can be added only once"
                break
            seen.add(tid)
            tag_ids.append(tid)

    raw_image = payload.get("imageUrl", "")
    image_url = raw_image.strip() if isinstance(raw_image, str) else ""
    if not isinstance(raw_image, str):
        field_errors["imageUrl"] = "Enter a valid URL starting with https://"
    elif len(image_url) > 2048:
        field_errors["imageUrl"] = "URL is too long"
    elif not is_valid_blog_image_url(image_url):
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

    if field_errors:
        return None, field_errors

    return (
        {
            "title": title,
            "slug": slug,
            "excerpt": excerpt,
            "status": status_val,
            "categoryId": category_id,
            "tagIds": tag_ids,
            "imageUrl": image_url,
            "blocks": blocks,
            "seoTitle": seo_title,
            "seoDescription": seo_desc,
            "noindex": bool(payload.get("noindex", False)),
        },
        {},
    )


def validate_term_payload(payload: Any) -> tuple[dict[str, str] | None, dict[str, str]]:
    """Mirror src/client/blog/schema.ts termInputSchema strictly on the server."""
    if not isinstance(payload, dict):
        return None, {"_root": "Request body must be a JSON object."}

    field_errors: dict[str, str] = {}

    name, name_err = _check_text(payload.get("name"), max_len=LIMITS["termName"], required=True)
    if name_err:
        field_errors["name"] = name_err

    slug, slug_err = _check_text(
        payload.get("slug"),
        max_len=LIMITS["slug"],
        required=True,
        required_msg="Permalink is required",
    )
    if slug_err:
        field_errors["slug"] = slug_err
    elif not SLUG_RE.match(slug):
        field_errors["slug"] = "Use lowercase letters, numbers and single hyphens only"

    description, desc_err = _check_text(
        payload.get("description", ""), max_len=LIMITS["termDescription"], required=False
    )
    if desc_err:
        field_errors["description"] = desc_err

    if field_errors:
        return None, field_errors

    return {"name": name, "slug": slug, "description": description}, {}


def serialize_term(term: BlogTerm, *, post_count: int | None = None) -> dict[str, Any]:
    data: dict[str, Any] = {
        "id": term.id,
        "name": term.name,
        "slug": term.slug,
        "description": term.description,
        "createdAt": term.created_at.isoformat() if term.created_at else None,
    }
    if post_count is not None:
        data["postCount"] = post_count
    return data


def serialize_post(post: BlogPost, *, tag_ids: list[int] | None = None) -> dict[str, Any]:
    resolved_tags = tag_ids if tag_ids is not None else [t.id for t in post.tags.all()]
    return {
        "id": post.id,
        "title": post.title,
        "slug": post.slug,
        "excerpt": post.excerpt,
        "status": post.status,
        "categoryId": post.category_id,
        "tagIds": resolved_tags,
        "imageUrl": post.image_url,
        "blocks": post.blocks if isinstance(post.blocks, list) else [],
        "seoTitle": post.seo_title,
        "seoDescription": post.seo_description,
        "noindex": post.noindex,
        "author": post.author,
        "createdAt": post.created_at.isoformat() if post.created_at else None,
        "updatedAt": post.updated_at.isoformat() if post.updated_at else None,
        "publishedAt": post.published_at.isoformat() if post.published_at else None,
    }
