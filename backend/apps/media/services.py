"""Domain services for Media Library folders, uploads, URL imports, trash, and safe serving."""

from __future__ import annotations

import io
import json
import logging
import re
import uuid
from typing import Any
from urllib.parse import urlparse

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.admin_auth.models import AdminRole
from apps.admin_auth.profile_services import is_cloudinary_configured
from apps.dashboard.models import ActivityActorType
from apps.dashboard.services import record_admin_activity
from apps.media.cache import invalidate_media_cache
from apps.media.models import MediaAsset, MediaBinary, MediaFolder, MediaType

logger = logging.getLogger(__name__)

MAX_MEDIA_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._-]+")
SAFE_RASTER_DATA_RE = re.compile(r"^data:image/(png|jpe?g|webp|gif|avif);base64,", re.IGNORECASE)
IMAGE_EXT_RE = re.compile(r"\.(png|jpe?g|webp|gif|avif)$", re.IGNORECASE)
VIDEO_EXT_RE = re.compile(r"\.(mp4|webm|mov|m4v|ogg)$", re.IGNORECASE)
DOC_EXT_MAP = {
    ".pdf": "application/pdf",
    ".csv": "text/csv",
    ".txt": "text/plain",
    ".json": "application/json",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
IMAGE_EXT_FROM_MIME = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
}
VIDEO_EXT_MIME = {
    ".mp4": "video/mp4",
    ".m4v": "video/mp4",
    ".mov": "video/quicktime",
    ".webm": "video/webm",
    ".ogg": "video/ogg",
}
INLINE_SAFE_IMAGE_MIMES = frozenset(IMAGE_EXT_FROM_MIME.keys())
INLINE_SAFE_VIDEO_MIMES = frozenset(VIDEO_EXT_MIME.values())
MARKUP_SNIFF_RE = re.compile(
    rb"^\s*(?:<\?xml|<!doctype\s+html|<html|<svg|<script|<!--)",
    re.IGNORECASE,
)


class MediaServiceError(Exception):
    """Domain error with explicit HTTP status code and machine-readable code."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "media_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def sanitize_filename(raw: str, fallback: str = "asset") -> str:
    base = str(raw or "").replace("\\", "/").split("/")[-1].strip()
    cleaned = SAFE_FILENAME_RE.sub("-", base).strip(".-")
    return (cleaned or fallback)[:160]


def normalize_tags(raw: Any) -> list[str]:
    if isinstance(raw, list):
        items = raw
    elif isinstance(raw, str):
        items = raw.split(",")
    else:
        return []
    out: list[str] = []
    seen: set[str] = set()
    for item in items:
        clean = str(item or "").strip()[:40]
        if not clean:
            continue
        key = clean.lower()
        if key not in seen:
            seen.add(key)
            out.append(clean)
        if len(out) >= 12:
            break
    return out


def validate_folder_name(raw_name: str) -> str:
    name = str(raw_name or "").strip()
    if not name:
        raise MediaServiceError("Folder name is required.", status_code=422, code="invalid_name")
    if len(name) > 60:
        raise MediaServiceError(
            "Folder name must be 60 characters or fewer.",
            status_code=422,
            code="invalid_name",
        )
    if "/" in name or "\\" in name:
        raise MediaServiceError(
            "Folder name cannot contain slashes.",
            status_code=422,
            code="invalid_name",
        )
    return name


def validate_asset_url(raw_url: str) -> str:
    trimmed = str(raw_url or "").strip()
    if not trimmed:
        raise MediaServiceError("Asset URL is required.", status_code=422, code="invalid_url")
    if trimmed.startswith("//"):
        raise MediaServiceError(
            "Protocol-relative URLs are not allowed.",
            status_code=422,
            code="invalid_url",
        )
    if trimmed.startswith("/"):
        return trimmed[:1000]
    if SAFE_RASTER_DATA_RE.match(trimmed):
        return trimmed
    parsed = urlparse(trimmed)
    if parsed.scheme in ("http", "https") and parsed.netloc:
        return trimmed[:1000]
    raise MediaServiceError(
        "Enter a valid http(s) URL or local asset path (SVG and script URLs are blocked).",
        status_code=422,
        code="invalid_url",
    )


def infer_media_type(mime_type: str = "", file_name: str = "") -> str:
    mime = str(mime_type or "").lower()
    name = str(file_name or "").lower()
    if mime.startswith("image/") or IMAGE_EXT_RE.search(name):
        return MediaType.IMAGE
    if mime.startswith("video/") or VIDEO_EXT_RE.search(name):
        return MediaType.VIDEO
    return MediaType.DOCUMENT


def _get_ext(file_name: str) -> str:
    lower = str(file_name or "").lower().strip()
    dot = lower.rfind(".")
    return lower[dot:] if dot != -1 else ""


def detect_verified_upload(raw_bytes: bytes, file_name: str, claimed_mime: str = "") -> dict:
    """Verify upload bytes & allowlist. Rejects SVG, HTML, executables, and spoofed MIME."""
    lower_name = str(file_name or "").lower()
    lower_mime = str(claimed_mime or "").lower()
    if lower_name.endswith(".svg") or "svg" in lower_mime:
        raise MediaServiceError(
            "SVG uploads are blocked for security. Upload PNG, JPG, WebP, GIF, or AVIF instead.",
            status_code=422,
            code="svg_blocked",
        )

    head = raw_bytes[:64]

    # 1. Verified raster images via magic bytes
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return {"media_type": MediaType.IMAGE, "mime_type": "image/png", "inline_safe": True}
    if head.startswith(b"\xff\xd8\xff"):
        return {"media_type": MediaType.IMAGE, "mime_type": "image/jpeg", "inline_safe": True}
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return {"media_type": MediaType.IMAGE, "mime_type": "image/webp", "inline_safe": True}
    if head.startswith((b"GIF87a", b"GIF89a")):
        return {"media_type": MediaType.IMAGE, "mime_type": "image/gif", "inline_safe": True}
    if len(head) >= 12 and head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand in (b"avif", b"avis"):
            return {"media_type": MediaType.IMAGE, "mime_type": "image/avif", "inline_safe": True}
        # MP4 / MOV / M4V ISO BMFF container
        ext = _get_ext(lower_name)
        if ext in (".mp4", ".mov", ".m4v") or lower_mime.startswith("video/"):
            mime = "video/quicktime" if ext == ".mov" else "video/mp4"
            return {"media_type": MediaType.VIDEO, "mime_type": mime, "inline_safe": True}

    # 2. WebM (EBML) & Ogg video containers
    if head.startswith(b"\x1a\x45\xdf\xa3"):
        ext = _get_ext(lower_name)
        if ext == ".webm" or lower_mime == "video/webm":
            return {"media_type": MediaType.VIDEO, "mime_type": "video/webm", "inline_safe": True}
    if head.startswith(b"OggS"):
        ext = _get_ext(lower_name)
        if ext == ".ogg" or lower_mime == "video/ogg":
            return {"media_type": MediaType.VIDEO, "mime_type": "video/ogg", "inline_safe": True}

    # 3. Verified documents (always served as attachment with sandbox CSP)
    ext = _get_ext(lower_name)
    if ext == ".pdf" or lower_mime == "application/pdf":
        if head.startswith(b"%PDF-"):
            return {
                "media_type": MediaType.DOCUMENT,
                "mime_type": "application/pdf",
                "inline_safe": False,
            }
        raise MediaServiceError(
            "File does not appear to be a valid PDF document.",
            status_code=422,
            code="invalid_document",
        )

    if ext in (".docx", ".xlsx"):
        if head.startswith((b"PK\x03\x04", b"PK\x05\x06")):
            return {
                "media_type": MediaType.DOCUMENT,
                "mime_type": DOC_EXT_MAP[ext],
                "inline_safe": False,
            }
        raise MediaServiceError(
            f"File does not match expected {ext.upper()} format.",
            status_code=422,
            code="invalid_document",
        )

    if ext in (".doc", ".xls"):
        if head.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
            return {
                "media_type": MediaType.DOCUMENT,
                "mime_type": DOC_EXT_MAP[ext],
                "inline_safe": False,
            }
        raise MediaServiceError(
            f"File does not match expected {ext.upper()} format.",
            status_code=422,
            code="invalid_document",
        )

    if ext in (".txt", ".csv", ".json"):
        if b"\x00" in raw_bytes[:4096] or MARKUP_SNIFF_RE.match(raw_bytes[:256]):
            raise MediaServiceError(
                "Markup or binary content cannot be uploaded as a text document.",
                status_code=422,
                code="unsafe_document",
            )
        if ext == ".json":
            try:
                json.loads(raw_bytes.decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                raise MediaServiceError(
                    "Invalid JSON file content.",
                    status_code=422,
                    code="invalid_json",
                ) from exc
        else:
            try:
                raw_bytes[:4096].decode("utf-8")
            except UnicodeDecodeError as exc:
                raise MediaServiceError(
                    "Text/CSV file must be valid UTF-8.",
                    status_code=422,
                    code="invalid_text",
                ) from exc
        return {
            "media_type": MediaType.DOCUMENT,
            "mime_type": DOC_EXT_MAP[ext],
            "inline_safe": False,
        }

    raise MediaServiceError(
        "Unsupported or invalid file content. Upload PNG, JPG, WebP, GIF, AVIF, MP4/WebM, "
        "or PDF/CSV/TXT/Office documents.",
        status_code=422,
        code="unsupported_type",
    )


def _extract_image_dimensions(raw_bytes: bytes, mime_type: str) -> tuple[int | None, int | None]:
    """Best-effort fast header parse for PNG/GIF/JPEG/WebP dimensions (zero extra deps)."""
    try:
        if mime_type == "image/png" and len(raw_bytes) >= 24:
            w = int.from_bytes(raw_bytes[16:20], "big")
            h = int.from_bytes(raw_bytes[20:24], "big")
            return (w or None, h or None)
        if mime_type == "image/gif" and len(raw_bytes) >= 10:
            w = int.from_bytes(raw_bytes[6:8], "little")
            h = int.from_bytes(raw_bytes[8:10], "little")
            return (w or None, h or None)
        if mime_type == "image/jpeg":
            idx = 2
            size = len(raw_bytes)
            while idx + 9 < size:
                if raw_bytes[idx] != 0xFF:
                    idx += 1
                    continue
                marker = raw_bytes[idx + 1]
                if marker in (0xC0, 0xC1, 0xC2):
                    h = int.from_bytes(raw_bytes[idx + 5 : idx + 7], "big")
                    w = int.from_bytes(raw_bytes[idx + 7 : idx + 9], "big")
                    return (w or None, h or None)
                seg_len = int.from_bytes(raw_bytes[idx + 2 : idx + 4], "big")
                if seg_len < 2:
                    break
                idx += 2 + seg_len
        if mime_type == "image/webp" and len(raw_bytes) >= 30:
            chunk = raw_bytes[12:16]
            if chunk == b"VP8X":
                w = int.from_bytes(raw_bytes[24:27], "little") + 1
                h = int.from_bytes(raw_bytes[27:30], "little") + 1
                return (w or None, h or None)
    except Exception:
        return (None, None)
    return (None, None)


def _log_media_activity(*, admin, action_text: str, reference_code: str = "") -> None:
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
        category="media",
    )


def _parse_uuid(raw_id: str | None) -> uuid.UUID | None:
    cleaned = str(raw_id or "").strip()
    if not cleaned:
        return None
    try:
        return uuid.UUID(cleaned)
    except (ValueError, TypeError):
        return None


def _resolve_folder(folder_ref: str | None, *, required: bool = False) -> MediaFolder | None:
    if folder_ref is None or str(folder_ref).strip() == "":
        return None
    parsed = _parse_uuid(folder_ref)
    if parsed is None:
        if required:
            raise MediaServiceError("Folder not found.", status_code=404, code="folder_not_found")
        raise MediaServiceError("Invalid folder reference.", status_code=422, code="invalid_folder")
    folder = MediaFolder.objects.filter(id=parsed).first()
    if folder is None:
        raise MediaServiceError("Folder not found.", status_code=404, code="folder_not_found")
    return folder


def _get_descendant_folder_ids(
    all_folders: list[MediaFolder], root_id: uuid.UUID
) -> set[uuid.UUID]:
    result = {root_id}
    added = True
    while added:
        added = False
        for folder in all_folders:
            if folder.parent_id and folder.parent_id in result and folder.id not in result:
                result.add(folder.id)
                added = True
    return result


def serialize_folder(folder: MediaFolder) -> dict[str, Any]:
    return {
        "id": str(folder.id),
        "name": folder.name,
        "parentId": str(folder.parent_id) if folder.parent_id else None,
        "createdAt": folder.created_at.isoformat() if folder.created_at else None,
        "trashedAt": folder.trashed_at.isoformat() if folder.trashed_at else None,
    }


def serialize_asset(asset: MediaAsset) -> dict[str, Any]:
    return {
        "id": str(asset.id),
        "name": asset.name,
        "folderId": str(asset.folder_id) if asset.folder_id else None,
        "type": asset.media_type,
        "mimeType": asset.mime_type,
        "size": int(asset.size_bytes or 0),
        "width": asset.width,
        "height": asset.height,
        "alt": asset.alt,
        "tags": list(asset.tags) if isinstance(asset.tags, list) else [],
        "starred": bool(asset.starred),
        "url": asset.url,
        "isExternal": bool(asset.is_external),
        "createdAt": asset.created_at.isoformat() if asset.created_at else None,
        "updatedAt": asset.updated_at.isoformat() if asset.updated_at else None,
        "trashedAt": asset.trashed_at.isoformat() if asset.trashed_at else None,
    }


def _summarize(folders: list[MediaFolder], assets: list[MediaAsset]) -> dict[str, int]:
    acc = {
        "totalFiles": 0,
        "totalBytes": 0,
        "totalFolders": sum(1 for f in folders if f.trashed_at is None),
        "imageCount": 0,
        "videoCount": 0,
        "documentCount": 0,
        "favoriteCount": 0,
        "trashCount": sum(1 for f in folders if f.trashed_at is not None),
    }
    for asset in assets:
        if asset.trashed_at is not None:
            acc["trashCount"] += 1
            continue
        acc["totalFiles"] += 1
        acc["totalBytes"] += int(asset.size_bytes or 0)
        if asset.media_type == MediaType.IMAGE:
            acc["imageCount"] += 1
        elif asset.media_type == MediaType.VIDEO:
            acc["videoCount"] += 1
        else:
            acc["documentCount"] += 1
        if asset.starred:
            acc["favoriteCount"] += 1
    return acc


def list_media(
    *,
    folder_id: str | None = None,
    view_scope: str = "library",
    search: str = "",
    media_type: str = "all",
    sort_by: str = "newest",
) -> dict[str, Any]:
    all_folders = list(MediaFolder.objects.all())
    all_assets = list(MediaAsset.objects.defer("binary"))
    scope = view_scope if view_scope in ("library", "recent", "favorites", "trash") else "library"
    target_folder_uuid = _parse_uuid(folder_id) if folder_id else None
    query = str(search or "").strip().lower()

    visible_folders: list[MediaFolder] = []
    if scope == "library":
        for folder in all_folders:
            if folder.trashed_at is not None:
                continue
            if query:
                if query in folder.name.lower():
                    visible_folders.append(folder)
            elif folder.parent_id == target_folder_uuid:
                visible_folders.append(folder)
    elif scope == "trash":
        for folder in all_folders:
            if folder.trashed_at is None:
                continue
            if query and query not in folder.name.lower():
                continue
            visible_folders.append(folder)
    visible_folders.sort(key=lambda f: f.name.lower())

    visible_assets: list[MediaAsset] = []
    for asset in all_assets:
        if scope == "trash":
            if asset.trashed_at is None:
                continue
        else:
            if asset.trashed_at is not None:
                continue
            if scope == "favorites" and not asset.starred:
                continue
            if scope == "library" and not query and asset.folder_id != target_folder_uuid:
                continue

        if media_type and media_type != "all" and asset.media_type != media_type:
            continue

        if query:
            tags_str = " ".join(asset.tags) if isinstance(asset.tags, list) else ""
            hay = f"{asset.name} {asset.alt} {tags_str}".lower()
            if query not in hay:
                continue
        visible_assets.append(asset)

    if sort_by == "oldest":
        visible_assets.sort(key=lambda a: a.created_at)
    elif sort_by == "name_asc":
        visible_assets.sort(key=lambda a: a.name.lower())
    elif sort_by == "name_desc":
        visible_assets.sort(key=lambda a: a.name.lower(), reverse=True)
    elif sort_by == "size_desc":
        visible_assets.sort(key=lambda a: int(a.size_bytes or 0), reverse=True)
    elif sort_by == "size_asc":
        visible_assets.sort(key=lambda a: int(a.size_bytes or 0))
    else:
        visible_assets.sort(key=lambda a: a.created_at, reverse=True)

    return {
        "folders": [serialize_folder(f) for f in visible_folders],
        "items": [serialize_asset(a) for a in visible_assets],
        "allFolders": [serialize_folder(f) for f in all_folders if f.trashed_at is None],
        "allItemsCount": len(all_assets),
        "summary": _summarize(all_folders, all_assets),
    }


def create_folder(*, admin, name: str, parent_id: str | None = None) -> dict[str, Any]:
    clean_name = validate_folder_name(name)
    parent = _resolve_folder(parent_id, required=False) if parent_id else None
    if parent is not None and parent.trashed_at is not None:
        raise MediaServiceError(
            "Cannot create a folder inside a trashed folder.",
            status_code=422,
            code="parent_trashed",
        )
    duplicate = MediaFolder.objects.filter(
        parent=parent,
        trashed_at__isnull=True,
        name__iexact=clean_name,
    ).exists()
    if duplicate:
        raise MediaServiceError(
            "A folder with this name already exists here.",
            status_code=422,
            code="duplicate_folder",
        )
    folder = MediaFolder.objects.create(name=clean_name, parent=parent)
    _log_media_activity(
        admin=admin,
        action_text=f'Created media folder "{folder.name}"',
        reference_code="MEDIA-FLD",
    )
    invalidate_media_cache()
    return serialize_folder(folder)


def rename_folder(*, admin, folder_ref: str, name: str) -> dict[str, Any]:
    folder = _resolve_folder(folder_ref, required=True)
    assert folder is not None
    clean_name = validate_folder_name(name)
    duplicate = (
        MediaFolder.objects.filter(
            parent_id=folder.parent_id,
            trashed_at__isnull=True,
            name__iexact=clean_name,
        )
        .exclude(id=folder.id)
        .exists()
    )
    if duplicate:
        raise MediaServiceError(
            "A folder with this name already exists here.",
            status_code=422,
            code="duplicate_folder",
        )
    folder.name = clean_name
    folder.save(update_fields=["name", "updated_at"])
    _log_media_activity(
        admin=admin,
        action_text=f'Renamed media folder to "{folder.name}"',
        reference_code="MEDIA-FLD",
    )
    invalidate_media_cache()
    return serialize_folder(folder)


def trash_folder(*, admin, folder_ref: str) -> dict[str, Any]:
    folder = _resolve_folder(folder_ref, required=True)
    assert folder is not None
    now = timezone.now()
    with transaction.atomic():
        all_folders = list(MediaFolder.objects.all())
        target_ids = _get_descendant_folder_ids(all_folders, folder.id)
        MediaFolder.objects.filter(id__in=target_ids, trashed_at__isnull=True).update(
            trashed_at=now, updated_at=now
        )
        MediaAsset.objects.filter(folder_id__in=target_ids, trashed_at__isnull=True).update(
            trashed_at=now, updated_at=now
        )
    _log_media_activity(
        admin=admin,
        action_text=f'Moved media folder "{folder.name}" to Trash',
        reference_code="MEDIA-TRASH",
    )
    invalidate_media_cache()
    return {"trashedFolderIds": [str(fid) for fid in target_ids]}


def restore_folder(*, admin, folder_ref: str) -> dict[str, Any]:
    folder = _resolve_folder(folder_ref, required=True)
    assert folder is not None
    now = timezone.now()
    with transaction.atomic():
        all_folders = list(MediaFolder.objects.all())
        target_ids = _get_descendant_folder_ids(all_folders, folder.id)
        if folder.parent_id:
            parent = MediaFolder.objects.filter(id=folder.parent_id).first()
            if parent is None or parent.trashed_at is not None:
                folder.parent = None
                folder.save(update_fields=["parent", "updated_at"])
        MediaFolder.objects.filter(id__in=target_ids).update(trashed_at=None, updated_at=now)
        MediaAsset.objects.filter(folder_id__in=target_ids).update(trashed_at=None, updated_at=now)
        folder.refresh_from_db()
    _log_media_activity(
        admin=admin,
        action_text=f'Restored media folder "{folder.name}"',
        reference_code="MEDIA-RESTORE",
    )
    invalidate_media_cache()
    return serialize_folder(folder)


def _destroy_cloudinary_asset(public_id: str, resource_type: str) -> None:
    if not public_id or not is_cloudinary_configured():
        return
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
        res_type = resource_type if resource_type in ("image", "video", "raw") else "image"
        cloudinary.uploader.destroy(public_id, resource_type=res_type)
    except Exception:
        logger.warning("Failed to destroy Cloudinary asset %s", public_id)


def _permanently_delete_assets_qs(qs) -> int:
    assets = list(qs.select_related("binary"))
    if not assets:
        return 0
    binary_ids = [a.binary_id for a in assets if a.binary_id]
    cloud_refs = [(a.cloudinary_public_id, a.cloudinary_resource_type) for a in assets]
    count = len(assets)
    with transaction.atomic():
        qs.delete()
        if binary_ids:
            MediaBinary.objects.filter(id__in=binary_ids).delete()
    for public_id, res_type in cloud_refs:
        if public_id:
            _destroy_cloudinary_asset(public_id, res_type)
    return count


def delete_folder_permanently(*, admin, folder_ref: str) -> dict[str, bool]:
    folder = _resolve_folder(folder_ref, required=True)
    assert folder is not None
    all_folders = list(MediaFolder.objects.all())
    target_ids = _get_descendant_folder_ids(all_folders, folder.id)
    _permanently_delete_assets_qs(MediaAsset.objects.filter(folder_id__in=target_ids))
    MediaFolder.objects.filter(id__in=target_ids).delete()
    _log_media_activity(
        admin=admin,
        action_text=f'Permanently deleted media folder "{folder.name}"',
        reference_code="MEDIA-DEL",
    )
    invalidate_media_cache()
    return {"deleted": True}


def _upload_to_cloudinary(
    raw_bytes: bytes,
    *,
    media_type: str,
    mime_type: str,
    file_name: str,
) -> tuple[str, str, str]:
    import cloudinary
    import cloudinary.uploader

    cfg = settings.CLOUDINARY_STORAGE
    cloudinary.config(
        cloud_name=cfg["CLOUD_NAME"],
        api_key=cfg["API_KEY"],
        api_secret=cfg["API_SECRET"],
        secure=True,
    )
    resource_type = (
        "image"
        if media_type == MediaType.IMAGE
        else "video"
        if media_type == MediaType.VIDEO
        else "raw"
    )
    kwargs: dict[str, Any] = {
        "folder": "cloth_ceiling/library",
        "resource_type": resource_type,
        "use_filename": False,
        "unique_filename": True,
    }
    if resource_type == "image":
        kwargs["allowed_formats"] = list(IMAGE_EXT_FROM_MIME.values()) + ["jpeg"]
    upload_result = cloudinary.uploader.upload(io.BytesIO(raw_bytes), **kwargs)
    secure_url = str(upload_result.get("secure_url") or "")
    if not secure_url.startswith("https://"):
        raise MediaServiceError(
            "Unable to store uploaded file right now.",
            status_code=502,
            code="upload_failed",
        )
    public_id = str(upload_result.get("public_id") or "")
    return secure_url, public_id, resource_type


def upload_media_file(
    *,
    admin,
    uploaded_file,
    folder_id: str | None = None,
) -> dict[str, Any]:
    if uploaded_file is None:
        raise MediaServiceError("Please select a file to upload.", status_code=422, code="no_file")
    if uploaded_file.size == 0:
        raise MediaServiceError("Uploaded file is empty.", status_code=422, code="empty_file")
    if uploaded_file.size > MAX_MEDIA_UPLOAD_BYTES:
        raise MediaServiceError(
            "File exceeds the 10 MB upload limit.",
            status_code=413,
            code="too_large",
        )

    raw_bytes = uploaded_file.read(MAX_MEDIA_UPLOAD_BYTES + 1)
    if not raw_bytes:
        raise MediaServiceError("Uploaded file is empty.", status_code=422, code="empty_file")
    if len(raw_bytes) > MAX_MEDIA_UPLOAD_BYTES:
        raise MediaServiceError(
            "File exceeds the 10 MB upload limit.",
            status_code=413,
            code="too_large",
        )

    safe_name = sanitize_filename(getattr(uploaded_file, "name", "asset"))
    claimed_mime = str(getattr(uploaded_file, "content_type", "") or "")
    verified = detect_verified_upload(raw_bytes, safe_name, claimed_mime)
    folder = _resolve_folder(folder_id, required=False) if folder_id else None
    if folder is not None and folder.trashed_at is not None:
        folder = None

    width, height = (None, None)
    if verified["media_type"] == MediaType.IMAGE:
        width, height = _extract_image_dimensions(raw_bytes, verified["mime_type"])

    base_alt = re.sub(r"\.[^.]+$", "", safe_name)
    base_alt = re.sub(r"[-_]+", " ", base_alt).strip()[:240]

    url = ""
    cloud_public_id = ""
    cloud_resource_type = ""
    binary_obj: MediaBinary | None = None

    if is_cloudinary_configured():
        try:
            url, cloud_public_id, cloud_resource_type = _upload_to_cloudinary(
                raw_bytes,
                media_type=verified["media_type"],
                mime_type=verified["mime_type"],
                file_name=safe_name,
            )
        except MediaServiceError:
            raise
        except Exception as exc:
            logger.exception("Cloudinary media library upload failed")
            raise MediaServiceError(
                "Unable to upload file to media storage. Please try again.",
                status_code=502,
                code="upload_failed",
            ) from exc
    else:
        binary_obj = MediaBinary.objects.create(
            mime_type=verified["mime_type"],
            file_name=safe_name,
            is_inline_safe=bool(verified["inline_safe"]),
            data=raw_bytes,
            size_bytes=len(raw_bytes),
        )
        url = f"/api/media/files/{binary_obj.id}"

    asset = MediaAsset.objects.create(
        name=safe_name,
        folder=folder,
        media_type=verified["media_type"],
        mime_type=verified["mime_type"],
        size_bytes=len(raw_bytes),
        width=width,
        height=height,
        alt=base_alt,
        tags=[],
        starred=False,
        url=url,
        cloudinary_public_id=cloud_public_id,
        cloudinary_resource_type=cloud_resource_type,
        binary=binary_obj,
        is_external=False,
    )
    _log_media_activity(
        admin=admin,
        action_text=f'Uploaded media asset "{asset.name}"',
        reference_code="MEDIA-UP",
    )
    invalidate_media_cache()
    return serialize_asset(asset)


def add_media_from_url(*, admin, data: dict[str, Any]) -> dict[str, Any]:
    safe_url = validate_asset_url(data.get("url", ""))
    raw_name = str(data.get("name") or "").strip()
    if not raw_name:
        if safe_url.startswith("data:"):
            raw_name = f"imported-image-{int(timezone.now().timestamp())}.png"
        else:
            path_part = safe_url.split("?")[0].split("#")[0].rstrip("/")
            raw_name = path_part.split("/")[-1] if path_part else ""
    safe_name = sanitize_filename(raw_name, fallback=f"remote-asset-{uuid.uuid4().hex[:6]}.jpg")

    if safe_name.lower().endswith(".svg"):
        raise MediaServiceError(
            "SVG assets are blocked for security.",
            status_code=422,
            code="svg_blocked",
        )

    folder = _resolve_folder(data.get("folderId"), required=False) if data.get("folderId") else None
    if folder is not None and folder.trashed_at is not None:
        folder = None

    media_type = (
        MediaType.IMAGE if safe_url.startswith("data:image/") else infer_media_type("", safe_name)
    )
    if media_type == MediaType.IMAGE:
        mime_type = "image/jpeg"
        ext = _get_ext(safe_name)
        if ext == ".png":
            mime_type = "image/png"
        elif ext == ".webp":
            mime_type = "image/webp"
        elif ext == ".gif":
            mime_type = "image/gif"
        elif ext == ".avif":
            mime_type = "image/avif"
    elif media_type == MediaType.VIDEO:
        mime_type = VIDEO_EXT_MIME.get(_get_ext(safe_name), "video/mp4")
    else:
        mime_type = DOC_EXT_MAP.get(_get_ext(safe_name), "application/pdf")

    alt_text = str(data.get("alt") or "").strip()[:240]
    if not alt_text:
        alt_text = re.sub(r"[-_]+", " ", re.sub(r"\.[^.]+$", "", safe_name)).strip()[:240]

    asset = MediaAsset.objects.create(
        name=safe_name,
        folder=folder,
        media_type=media_type,
        mime_type=mime_type,
        size_bytes=0,
        width=data.get("width"),
        height=data.get("height"),
        alt=alt_text,
        tags=["imported"],
        starred=False,
        url=safe_url,
        is_external=not safe_url.startswith("/"),
    )
    _log_media_activity(
        admin=admin,
        action_text=f'Imported media URL "{asset.name}"',
        reference_code="MEDIA-URL",
    )
    invalidate_media_cache()
    return serialize_asset(asset)


def _resolve_asset(asset_ref: str) -> MediaAsset | None:
    parsed = _parse_uuid(asset_ref)
    if parsed is None:
        return None
    return MediaAsset.objects.defer("binary").filter(id=parsed).first()


def update_media_item(*, admin, asset_ref: str, data: dict[str, Any]) -> dict[str, Any]:
    asset = _resolve_asset(asset_ref)
    if asset is None:
        raise MediaServiceError("Media item not found.", status_code=404, code="not_found")
    update_fields = ["updated_at"]
    if "name" in data:
        clean_name = sanitize_filename(data["name"], fallback="")
        if not clean_name:
            raise MediaServiceError(
                "File name cannot be empty.", status_code=422, code="invalid_name"
            )
        asset.name = clean_name
        update_fields.append("name")
    if "alt" in data:
        asset.alt = str(data["alt"] or "").strip()[:240]
        update_fields.append("alt")
    if "folderId" in data:
        fid = data.get("folderId")
        folder = _resolve_folder(fid, required=False) if fid else None
        asset.folder = folder
        update_fields.append("folder")
    if "starred" in data:
        asset.starred = bool(data["starred"])
        update_fields.append("starred")
    if "tags" in data:
        asset.tags = normalize_tags(data["tags"])
        update_fields.append("tags")

    asset.save(update_fields=update_fields)
    invalidate_media_cache()
    return serialize_asset(asset)


def toggle_media_favorite(*, admin, asset_ref: str) -> dict[str, Any]:
    asset = _resolve_asset(asset_ref)
    if asset is None:
        raise MediaServiceError("Media item not found.", status_code=404, code="not_found")
    asset.starred = not asset.starred
    asset.save(update_fields=["starred", "updated_at"])
    invalidate_media_cache()
    return serialize_asset(asset)


def _parse_id_list(ids: list[str]) -> list[uuid.UUID]:
    out: list[uuid.UUID] = []
    for raw in ids:
        parsed = _parse_uuid(raw)
        if parsed is not None:
            out.append(parsed)
    return out


def move_media_items(*, ids: list[str], folder_id: str | None = None) -> dict[str, int]:
    uuids = _parse_id_list(ids)
    if not uuids:
        return {"moved": 0}
    target = _resolve_folder(folder_id, required=False) if folder_id else None
    if target is not None and target.trashed_at is not None:
        raise MediaServiceError(
            "Cannot move files into a trashed folder.",
            status_code=422,
            code="target_trashed",
        )
    moved = MediaAsset.objects.filter(id__in=uuids).update(folder=target, updated_at=timezone.now())
    if moved:
        invalidate_media_cache()
    return {"moved": int(moved)}


def trash_media_items(*, admin, ids: list[str]) -> dict[str, int]:
    uuids = _parse_id_list(ids)
    if not uuids:
        return {"trashed": 0}
    now = timezone.now()
    trashed = MediaAsset.objects.filter(id__in=uuids, trashed_at__isnull=True).update(
        trashed_at=now, updated_at=now
    )
    if trashed:
        _log_media_activity(
            admin=admin,
            action_text=f"Moved {trashed} media file(s) to Trash",
            reference_code="MEDIA-TRASH",
        )
        invalidate_media_cache()
    return {"trashed": int(trashed)}


def restore_media_items(*, admin, ids: list[str]) -> dict[str, int]:
    uuids = _parse_id_list(ids)
    if not uuids:
        return {"restored": 0}
    now = timezone.now()
    restored = 0
    with transaction.atomic():
        for asset in MediaAsset.objects.select_related("folder").filter(
            id__in=uuids, trashed_at__isnull=False
        ):
            if asset.folder_id and (asset.folder is None or asset.folder.trashed_at is not None):
                asset.folder = None
            asset.trashed_at = None
            asset.updated_at = now
            asset.save(update_fields=["folder", "trashed_at", "updated_at"])
            restored += 1
    if restored:
        _log_media_activity(
            admin=admin,
            action_text=f"Restored {restored} media file(s) from Trash",
            reference_code="MEDIA-RESTORE",
        )
        invalidate_media_cache()
    return {"restored": restored}


def delete_media_permanently(*, admin, ids: list[str]) -> dict[str, int]:
    uuids = _parse_id_list(ids)
    if not uuids:
        return {"deleted": 0}
    deleted = _permanently_delete_assets_qs(MediaAsset.objects.filter(id__in=uuids))
    if deleted:
        _log_media_activity(
            admin=admin,
            action_text=f"Permanently deleted {deleted} media file(s)",
            reference_code="MEDIA-DEL",
        )
        invalidate_media_cache()
    return {"deleted": deleted}


def empty_media_trash(*, admin) -> dict[str, Any]:
    deleted_files = _permanently_delete_assets_qs(
        MediaAsset.objects.filter(trashed_at__isnull=False)
    )
    deleted_folders, _ = MediaFolder.objects.filter(trashed_at__isnull=False).delete()
    _log_media_activity(
        admin=admin,
        action_text=(f"Emptied media trash ({deleted_files} file(s), {deleted_folders} folder(s))"),
        reference_code="MEDIA-EMPTY",
    )
    invalidate_media_cache()
    return {"emptied": True, "deletedFiles": deleted_files}
