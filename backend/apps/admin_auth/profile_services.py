"""Profile, Avatar, Password Change, and Account Preferences services for Admin Auth."""

from __future__ import annotations

import base64
import io
import logging
import math
import re

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.common.rate_limit import check_rate_limit, clear_failures, record_failure

from .models import AdminRole, AdminSession, AdminUser
from .services import AuthServiceError, validate_password_strength

logger = logging.getLogger(__name__)

USERNAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{2,39}$")

MAX_AVATAR_BYTES_CLOUD = 2 * 1024 * 1024  # 2 MB when Cloudinary is configured
MAX_AVATAR_BYTES_INLINE = 512 * 1024  # 512 KB local fallback cap to keep DB rows lean

ALLOWED_THEMES = {"light", "dark"}
ALLOWED_LANGUAGES = {"en-IN", "en-US", "hi-IN"}
ALLOWED_TIMEZONES = {
    "Asia/Kolkata",
    "UTC",
    "America/New_York",
    "Europe/London",
    "Asia/Dubai",
    "Asia/Singapore",
}
ALLOWED_DATE_FORMATS = {"DD/MM/YYYY", "YYYY-MM-DD", "MMM DD, YYYY"}

DEFAULT_ADMIN_PREFERENCES: dict = {
    "theme": "light",
    "language": "en-IN",
    "timezone": "Asia/Kolkata",
    "dateFormat": "DD/MM/YYYY",
    "notifyOrders": True,
    "notifyLowStock": True,
    "notifySecurity": True,
    "notifyReviews": True,
}


def split_display_name(full_name: str) -> tuple[str, str]:
    """Derive first and last name cleanly from a stored full display name."""
    cleaned = " ".join((full_name or "").strip().split())
    if not cleaned:
        return "", ""
    parts = cleaned.split(" ", 1)
    if len(parts) == 1:
        return parts[0][:40], ""
    return parts[0][:40], parts[1][:40]


def derive_default_username(email: str) -> str:
    local = (email or "").split("@", 1)[0]
    cleaned = re.sub(r"[^A-Za-z0-9._-]", "", local)[:40]
    if len(cleaned) >= 3 and cleaned[0].isalnum():
        return cleaned
    return "admin"


def normalize_preferences(raw: dict | None) -> dict:
    """Merge stored JSON preferences with strict allowlisted defaults."""
    data = raw if isinstance(raw, dict) else {}
    theme = data.get("theme")
    language = data.get("language")
    tz = data.get("timezone")
    date_format = data.get("dateFormat")
    return {
        "theme": theme if theme in ALLOWED_THEMES else DEFAULT_ADMIN_PREFERENCES["theme"],
        "language": (
            language if language in ALLOWED_LANGUAGES else DEFAULT_ADMIN_PREFERENCES["language"]
        ),
        "timezone": tz if tz in ALLOWED_TIMEZONES else DEFAULT_ADMIN_PREFERENCES["timezone"],
        "dateFormat": (
            date_format
            if date_format in ALLOWED_DATE_FORMATS
            else DEFAULT_ADMIN_PREFERENCES["dateFormat"]
        ),
        "notifyOrders": bool(data.get("notifyOrders", DEFAULT_ADMIN_PREFERENCES["notifyOrders"])),
        "notifyLowStock": bool(
            data.get("notifyLowStock", DEFAULT_ADMIN_PREFERENCES["notifyLowStock"])
        ),
        "notifySecurity": bool(
            data.get("notifySecurity", DEFAULT_ADMIN_PREFERENCES["notifySecurity"])
        ),
        "notifyReviews": bool(
            data.get("notifyReviews", DEFAULT_ADMIN_PREFERENCES["notifyReviews"])
        ),
    }


def detect_image_mime(raw_bytes: bytes) -> str | None:
    """Strictly verify binary magic headers for PNG, JPEG, and WebP (blocks SVG/HTML)."""
    if len(raw_bytes) < 12:
        return None
    if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        return "image/webp"
    return None


def is_cloudinary_configured() -> bool:
    cfg = getattr(settings, "CLOUDINARY_STORAGE", {}) or {}
    return bool(cfg.get("CLOUD_NAME") and cfg.get("API_KEY") and cfg.get("API_SECRET"))


def count_active_sessions(admin: AdminUser) -> int:
    return AdminSession.objects.filter(
        admin_user=admin,
        revoked_at__isnull=True,
        expires_at__gt=timezone.now(),
    ).count()


def _record_profile_activity(admin: AdminUser, action_text: str) -> None:
    from apps.dashboard.models import ActivityActorType
    from apps.dashboard.services import record_admin_activity

    actor_type = (
        ActivityActorType.OWNER if admin.role == AdminRole.OWNER else ActivityActorType.STAFF
    )
    record_admin_activity(
        action_text=action_text,
        actor_type=actor_type,
        actor_admin=admin,
        category="auth",
    )


def update_admin_profile(
    *,
    admin: AdminUser,
    first_name: str,
    last_name: str,
    username: str,
    email: str,
) -> AdminUser:
    """Update the authenticated admin's own profile fields safely."""
    clean_first = " ".join(first_name.strip().split())
    clean_last = " ".join(last_name.strip().split())
    clean_username = username.strip()
    clean_email = email.strip().lower()
    full_name = f"{clean_first} {clean_last}".strip()

    if len(full_name) < 2 or len(full_name) > 80:
        raise AuthServiceError("Full name must be between 2 and 80 characters.", status_code=422)

    if not USERNAME_RE.match(clean_username):
        raise AuthServiceError(
            (
                "Username must be 3-40 characters using letters, numbers, "
                "dots, underscores, or hyphens."
            ),
            status_code=422,
        )

    if AdminUser.objects.exclude(id=admin.id).filter(email__iexact=clean_email).exists():
        raise AuthServiceError(
            "Another admin account is already using this email address.",
            status_code=409,
        )

    if AdminUser.objects.exclude(id=admin.id).filter(username__iexact=clean_username).exists():
        raise AuthServiceError(
            "This username is already taken. Please choose another.",
            status_code=409,
        )

    try:
        with transaction.atomic():
            admin.first_name = clean_first
            admin.last_name = clean_last
            admin.name = full_name
            admin.username = clean_username
            admin.email = clean_email
            admin.save(
                update_fields=[
                    "first_name",
                    "last_name",
                    "name",
                    "username",
                    "email",
                    "updated_at",
                ]
            )
    except IntegrityError as exc:
        raise AuthServiceError(
            "Email or username is already in use by another account.",
            status_code=409,
        ) from exc

    _record_profile_activity(admin, "updated profile details")
    return admin


def _destroy_cloudinary_avatar(public_id: str) -> None:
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
        cloudinary.uploader.destroy(public_id, resource_type="image", invalidate=True)
    except Exception:
        logger.warning("Failed to delete previous Cloudinary avatar %s", public_id)


def update_admin_avatar(*, admin: AdminUser, uploaded_file) -> AdminUser:
    """Verify avatar magic bytes and persist to Cloudinary or bounded inline fallback."""
    if uploaded_file is None:
        raise AuthServiceError("Please select an image file to upload.", status_code=422)

    if uploaded_file.size > MAX_AVATAR_BYTES_CLOUD:
        raise AuthServiceError("Avatar image must be 2 MB or smaller.", status_code=413)

    raw_bytes = uploaded_file.read(MAX_AVATAR_BYTES_CLOUD + 1)
    if not raw_bytes:
        raise AuthServiceError("Uploaded file is empty.", status_code=422)
    if len(raw_bytes) > MAX_AVATAR_BYTES_CLOUD:
        raise AuthServiceError("Avatar image must be 2 MB or smaller.", status_code=413)

    detected_mime = detect_image_mime(raw_bytes)
    if detected_mime is None:
        raise AuthServiceError(
            "Only valid PNG, JPEG, or WebP images are allowed for avatars.",
            status_code=422,
        )

    previous_public_id = admin.avatar_public_id
    new_url = ""
    new_public_id = ""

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
                folder="cloth_ceiling/avatars",
                resource_type="image",
                allowed_formats=["png", "jpg", "jpeg", "webp"],
                transformation=[{"width": 400, "height": 400, "crop": "fill", "gravity": "face"}],
            )
            secure_url = str(upload_result.get("secure_url") or "")
            if not secure_url.startswith("https://"):
                raise AuthServiceError("Unable to store avatar image right now.", status_code=502)
            new_url = secure_url
            new_public_id = str(upload_result.get("public_id") or "")
        except AuthServiceError:
            raise
        except Exception as exc:
            logger.exception("Cloudinary avatar upload failed for admin %s", admin.id)
            raise AuthServiceError(
                "Unable to upload avatar to media storage. Please try again.",
                status_code=502,
            ) from exc
    else:
        if len(raw_bytes) > MAX_AVATAR_BYTES_INLINE:
            raise AuthServiceError(
                "Avatar must be 512 KB or smaller when Cloudinary media storage is not configured.",
                status_code=413,
            )
        encoded = base64.b64encode(raw_bytes).decode("ascii")
        new_url = f"data:{detected_mime};base64,{encoded}"
        new_public_id = ""

    admin.avatar_url = new_url
    admin.avatar_public_id = new_public_id
    admin.save(update_fields=["avatar_url", "avatar_public_id", "updated_at"])

    if previous_public_id and previous_public_id != new_public_id:
        _destroy_cloudinary_avatar(previous_public_id)

    _record_profile_activity(admin, "updated profile avatar")
    return admin


def remove_admin_avatar(*, admin: AdminUser) -> AdminUser:
    """Clear the authenticated admin's avatar and clean up Cloudinary asset if present."""
    previous_public_id = admin.avatar_public_id
    admin.avatar_url = ""
    admin.avatar_public_id = ""
    admin.save(update_fields=["avatar_url", "avatar_public_id", "updated_at"])

    if previous_public_id:
        _destroy_cloudinary_avatar(previous_public_id)

    _record_profile_activity(admin, "removed profile avatar")
    return admin


def change_admin_password(
    *,
    admin: AdminUser,
    current_session: AdminSession,
    current_password: str,
    new_password: str,
    revoke_other_sessions: bool = True,
    client_ip: str = "unknown",
) -> int:
    """Verify current password, update Argon2 hash, and optionally revoke other sessions."""
    rate_bucket = f"admin:pwd_change:{client_ip}:{admin.id}"
    rate = check_rate_limit(rate_bucket)
    if rate.blocked:
        mins = math.ceil(rate.retry_after_sec / 60)
        raise AuthServiceError(
            f"Too many incorrect password attempts. Try again in {mins} minute(s).",
            status_code=429,
            retry_after_sec=rate.retry_after_sec,
        )

    if not admin.verify_password(current_password):
        failure = record_failure(
            rate_bucket,
            max_attempts=settings.ADMIN_MAX_FAILED_ATTEMPTS,
            lockout_seconds=settings.ADMIN_LOCKOUT_MINUTES * 60,
        )
        if failure.blocked:
            mins = math.ceil(failure.retry_after_sec / 60)
            raise AuthServiceError(
                f"Too many incorrect password attempts. Try again in {mins} minute(s).",
                status_code=429,
                retry_after_sec=failure.retry_after_sec,
            )
        raise AuthServiceError("Current password is incorrect.", status_code=400)

    if current_password == new_password:
        raise AuthServiceError(
            "New password must be different from your current password.",
            status_code=422,
        )

    strength_error = validate_password_strength(new_password)
    if strength_error:
        raise AuthServiceError(strength_error, status_code=422)

    revoked_count = 0
    with transaction.atomic():
        admin.set_password(new_password)
        admin.save(update_fields=["password_hash", "updated_at"])
        if revoke_other_sessions:
            revoked_count = (
                AdminSession.objects.filter(admin_user=admin, revoked_at__isnull=True)
                .exclude(id=current_session.id)
                .update(revoked_at=timezone.now())
            )

    clear_failures(rate_bucket)
    _record_profile_activity(admin, "changed password")
    return revoked_count


def update_admin_preferences(*, admin: AdminUser, updates: dict) -> dict:
    """Persist validated per-admin UI & notification preferences in PostgreSQL."""
    merged = normalize_preferences(admin.preferences)
    for key, value in updates.items():
        if key in DEFAULT_ADMIN_PREFERENCES:
            merged[key] = value
    normalized = normalize_preferences(merged)
    admin.preferences = normalized
    admin.save(update_fields=["preferences", "updated_at"])
    _record_profile_activity(admin, "updated account preferences")
    return normalized


def revoke_other_admin_sessions(*, admin: AdminUser, current_session: AdminSession) -> int:
    """Revoke every active session for this admin except the current browser session."""
    revoked_count = (
        AdminSession.objects.filter(admin_user=admin, revoked_at__isnull=True)
        .exclude(id=current_session.id)
        .update(revoked_at=timezone.now())
    )
    if revoked_count:
        _record_profile_activity(admin, "signed out other active devices")
    return revoked_count
