"""Business logic & cryptographic security primitives for Protected Admin Auth."""

from __future__ import annotations

import hashlib
import hmac
import math
import re
import secrets
from dataclasses import dataclass
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.common.rate_limit import check_rate_limit, clear_failures, record_failure

from .models import AdminInvite, AdminRole, AdminSession, AdminStatus, AdminUser

_UPPER_RE = re.compile(r"[A-Z]")
_LOWER_RE = re.compile(r"[a-z]")
_DIGIT_RE = re.compile(r"\d")

# Pre-computed dummy hash to equalize timing when login email does not exist
_DUMMY_PASSWORD_HASH = make_password("Dummy!TimingEqualizer999")


class AuthServiceError(Exception):
    """Domain error with explicit HTTP status code and optional retry metadata."""

    def __init__(self, message: str, status_code: int = 400, retry_after_sec: int | None = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.retry_after_sec = retry_after_sec


@dataclass(frozen=True)
class SessionIssueResult:
    token: str
    expires_at_ms: int
    admin: AdminUser


@dataclass(frozen=True)
class InviteIssueResult:
    invite_code: str
    invite: AdminInvite


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def safe_equal(left: str, right: str) -> bool:
    return hmac.compare_digest(left.encode("utf-8"), right.encode("utf-8"))


def normalize_invite_code(code: str) -> str:
    if not isinstance(code, str):
        return ""
    return code.strip().upper()


def _split_name_parts(full_name: str) -> tuple[str, str]:
    cleaned = " ".join((full_name or "").strip().split())
    if not cleaned:
        return "", ""
    parts = cleaned.split(" ", 1)
    if len(parts) == 1:
        return parts[0][:40], ""
    return parts[0][:40], parts[1][:40]


def generate_invite_code() -> str:
    """Generate a 128-bit single-use Owner Invite Code formatted as INV-XXXX-XXXX-XXXX-XXXX."""
    hex_body = secrets.token_hex(8).upper()
    parts = [hex_body[i : i + 4] for i in range(0, 16, 4)]
    return f"INV-{'-'.join(parts)}"


def validate_password_strength(password: str) -> str | None:
    if not isinstance(password, str) or len(password) < 10:
        return "Password must be at least 10 characters long."
    if len(password) > 128:
        return "Password must be 128 characters or fewer."
    if not _UPPER_RE.search(password):
        return "Password must include at least one uppercase letter."
    if not _LOWER_RE.search(password):
        return "Password must include at least one lowercase letter."
    if not _DIGIT_RE.search(password):
        return "Password must include at least one number."
    return None


_OWNER_EXISTS_CACHE_KEY = "admin_auth:owner_exists"
_OWNER_EXISTS_CACHE_TTL = 60


def owner_exists(*, bypass_cache: bool = False) -> bool:
    if not bypass_cache:
        cached = cache.get(_OWNER_EXISTS_CACHE_KEY)
        if isinstance(cached, bool):
            return cached
    exists = AdminUser.objects.filter(role=AdminRole.OWNER, status=AdminStatus.ACTIVE).exists()
    cache.set(_OWNER_EXISTS_CACHE_KEY, exists, timeout=_OWNER_EXISTS_CACHE_TTL)
    return exists


def invalidate_owner_status_cache() -> None:
    cache.delete(_OWNER_EXISTS_CACHE_KEY)


def get_auth_status() -> dict:
    claimed = owner_exists()
    setup_secret = getattr(settings, "ADMIN_SETUP_SECRET", "").strip()
    require_secret = bool(getattr(settings, "REQUIRE_ADMIN_SETUP_SECRET", False))
    web_setup_blocked = require_secret and len(setup_secret) < 16
    return {
        "ownerExists": claimed or web_setup_blocked,
        "setupCodeRequired": bool(setup_secret) or require_secret,
        "registrationMode": "invite_only" if (claimed or web_setup_blocked) else "initial_setup",
    }


def _issue_session(
    admin: AdminUser,
    *,
    ip_address: str = "",
    user_agent: str = "",
) -> SessionIssueResult:
    now = timezone.now()
    raw_token = secrets.token_urlsafe(32)
    idle_ttl = timedelta(minutes=settings.ADMIN_SESSION_IDLE_MINUTES)
    absolute_ttl = timedelta(hours=settings.ADMIN_SESSION_ABSOLUTE_HOURS)
    absolute_expiry = now + absolute_ttl

    AdminSession.objects.create(
        admin_user=admin,
        token_hash=sha256_hex(raw_token),
        last_seen_at=now,
        expires_at=absolute_expiry,
        ip_address=ip_address[:64],
        user_agent=user_agent[:255],
    )

    effective_expiry = min(now + idle_ttl, absolute_expiry)
    return SessionIssueResult(
        token=raw_token,
        expires_at_ms=int(effective_expiry.timestamp() * 1000),
        admin=admin,
    )


def _log_auth_activity(
    *,
    admin: AdminUser,
    action_text: str,
    reference_code: str = "",
) -> None:
    """Persist a real audit event in AdminActivityLog and invalidate Dashboard cache."""
    from apps.dashboard.models import ActivityActorType
    from apps.dashboard.services import record_admin_activity

    actor_type = (
        ActivityActorType.OWNER if admin.role == AdminRole.OWNER else ActivityActorType.STAFF
    )
    record_admin_activity(
        action_text=action_text,
        actor_type=actor_type,
        actor_admin=admin,
        reference_code=reference_code,
        category="auth",
    )


def claim_store_owner(
    *,
    name: str,
    email: str,
    password: str,
    setup_code: str = "",
    client_ip: str = "unknown",
    user_agent: str = "",
) -> SessionIssueResult:
    """One-time initial Store Owner claim; locks permanently once claimed."""
    if owner_exists():
        raise AuthServiceError(
            "Store Owner account is already claimed. Public admin registration is locked.",
            status_code=403,
        )

    rate_bucket = f"admin:setup:{client_ip}"
    rate = check_rate_limit(rate_bucket)
    if rate.blocked:
        mins = math.ceil(rate.retry_after_sec / 60)
        raise AuthServiceError(
            f"Too many setup attempts. Try again in {mins} minute(s).",
            status_code=429,
            retry_after_sec=rate.retry_after_sec,
        )

    configured_secret = getattr(settings, "ADMIN_SETUP_SECRET", "").strip()
    require_secret = bool(getattr(settings, "REQUIRE_ADMIN_SETUP_SECRET", False))
    if require_secret and len(configured_secret) < 16:
        raise AuthServiceError(
            "Web owner setup is disabled. Use CLI setup or configure a strong setup secret.",
            status_code=403,
        )

    if configured_secret:
        provided = (setup_code or "").strip()
        if not provided or not safe_equal(provided, configured_secret):
            record_failure(
                rate_bucket,
                max_attempts=settings.ADMIN_MAX_FAILED_ATTEMPTS,
                lockout_seconds=settings.ADMIN_LOCKOUT_MINUTES * 60,
            )
            raise AuthServiceError("Invalid Admin Setup Secret.", status_code=403)

    now = timezone.now()
    try:
        with transaction.atomic():
            if owner_exists(bypass_cache=True):
                raise AuthServiceError(
                    "Store Owner account is already claimed. Public admin registration is locked.",
                    status_code=403,
                )
            first_name, last_name = _split_name_parts(name)
            owner = AdminUser(
                name=name,
                first_name=first_name,
                last_name=last_name,
                email=email,
                role=AdminRole.OWNER,
                status=AdminStatus.ACTIVE,
                last_login_at=now,
            )
            owner.set_password(password)
            owner.save()
    except IntegrityError as exc:
        raise AuthServiceError(
            "Store Owner account is already claimed. Public admin registration is locked.",
            status_code=403,
        ) from exc

    invalidate_owner_status_cache()
    clear_failures(rate_bucket)
    _log_auth_activity(admin=owner, action_text="claimed Store Owner access")
    return _issue_session(owner, ip_address=client_ip, user_agent=user_agent)


def register_invited_staff(
    *,
    name: str,
    email: str,
    password: str,
    invite_code: str,
    client_ip: str = "unknown",
    user_agent: str = "",
) -> SessionIssueResult:
    """Invite-only staff registration bound strictly to email + single-use 24h code."""
    if not owner_exists():
        raise AuthServiceError(
            "Initial Store Owner setup must be completed before inviting staff.",
            status_code=403,
        )

    rate_bucket = f"admin:register:{client_ip}"
    rate = check_rate_limit(rate_bucket)
    if rate.blocked:
        mins = math.ceil(rate.retry_after_sec / 60)
        raise AuthServiceError(
            f"Too many failed registration attempts. Try again in {mins} minute(s).",
            status_code=429,
            retry_after_sec=rate.retry_after_sec,
        )

    normalized_code = normalize_invite_code(invite_code)
    if not normalized_code or len(normalized_code) < 10:
        record_failure(
            rate_bucket,
            max_attempts=settings.ADMIN_MAX_FAILED_ATTEMPTS,
            lockout_seconds=settings.ADMIN_LOCKOUT_MINUTES * 60,
        )
        raise AuthServiceError(
            (
                "Admin registration is invite-only. "
                "A valid invite code from the Store Owner is required."
            ),
            status_code=403,
        )

    submitted_hash = sha256_hex(normalized_code)
    now = timezone.now()

    with transaction.atomic():
        invite = (
            AdminInvite.objects.select_for_update()
            .filter(
                email=email,
                code_hash=submitted_hash,
                used_at__isnull=True,
                revoked_at__isnull=True,
                expires_at__gt=now,
            )
            .first()
        )
        if invite is None:
            record_failure(
                rate_bucket,
                max_attempts=settings.ADMIN_MAX_FAILED_ATTEMPTS,
                lockout_seconds=settings.ADMIN_LOCKOUT_MINUTES * 60,
            )
            raise AuthServiceError(
                "Invalid, expired, or email-mismatched invite code. Contact the Store Owner.",
                status_code=403,
            )

        if AdminUser.objects.filter(email=email).exists():
            raise AuthServiceError(
                "An admin account with this email already exists.",
                status_code=409,
            )

        first_name, last_name = _split_name_parts(name)
        staff_admin = AdminUser(
            name=name,
            first_name=first_name,
            last_name=last_name,
            email=email,
            role=invite.role,
            status=AdminStatus.ACTIVE,
            last_login_at=now,
        )
        staff_admin.set_password(password)
        staff_admin.save()

        invite.used_at = now
        invite.used_by_email = email
        invite.save(update_fields=["used_at", "used_by_email", "updated_at"])

    clear_failures(rate_bucket)
    _log_auth_activity(admin=staff_admin, action_text="activated invited staff account")
    return _issue_session(staff_admin, ip_address=client_ip, user_agent=user_agent)


def authenticate_admin(
    *,
    email: str,
    password: str,
    client_ip: str = "unknown",
    user_agent: str = "",
) -> SessionIssueResult:
    """Authenticate an active admin with Redis brute-force lockout and timing safety."""
    rate_bucket = f"admin:login:{client_ip}:{email}"
    rate = check_rate_limit(rate_bucket)
    if rate.blocked:
        mins = math.ceil(rate.retry_after_sec / 60)
        raise AuthServiceError(
            f"Account temporarily locked due to failed attempts. Try again in {mins} minute(s).",
            status_code=429,
            retry_after_sec=rate.retry_after_sec,
        )

    admin = AdminUser.objects.filter(email=email).first()
    if admin is None or admin.status != AdminStatus.ACTIVE:
        check_password(password, _DUMMY_PASSWORD_HASH)
        failure = record_failure(
            rate_bucket,
            max_attempts=settings.ADMIN_MAX_FAILED_ATTEMPTS,
            lockout_seconds=settings.ADMIN_LOCKOUT_MINUTES * 60,
        )
        if failure.blocked:
            mins = math.ceil(failure.retry_after_sec / 60)
            raise AuthServiceError(
                f"Too many failed sign-in attempts. Try again in {mins} minute(s).",
                status_code=429,
                retry_after_sec=failure.retry_after_sec,
            )
        raise AuthServiceError("Invalid email or password.", status_code=401)

    if not admin.verify_password(password):
        failure = record_failure(
            rate_bucket,
            max_attempts=settings.ADMIN_MAX_FAILED_ATTEMPTS,
            lockout_seconds=settings.ADMIN_LOCKOUT_MINUTES * 60,
        )
        if failure.blocked:
            mins = math.ceil(failure.retry_after_sec / 60)
            raise AuthServiceError(
                f"Too many failed sign-in attempts. Try again in {mins} minute(s).",
                status_code=429,
                retry_after_sec=failure.retry_after_sec,
            )
        raise AuthServiceError("Invalid email or password.", status_code=401)

    clear_failures(rate_bucket)
    admin.last_login_at = timezone.now()
    admin.save(update_fields=["last_login_at", "updated_at"])
    _log_auth_activity(admin=admin, action_text="logged in")

    return _issue_session(admin, ip_address=client_ip, user_agent=user_agent)


def issue_staff_invite(*, owner: AdminUser, email: str, role: str) -> InviteIssueResult:
    """Generate a single-use, email-bound invite code (only callable by Store Owner)."""
    if AdminUser.objects.filter(email=email).exists():
        raise AuthServiceError("This email already has an admin account.", status_code=409)

    raw_code = generate_invite_code()
    expires_at = timezone.now() + timedelta(hours=settings.ADMIN_INVITE_TTL_HOURS)
    invite = AdminInvite.objects.create(
        email=email,
        role=role,
        code_hash=sha256_hex(raw_code),
        created_by=owner,
        expires_at=expires_at,
    )
    _log_auth_activity(
        admin=owner,
        action_text=f"issued {role} invite",
        reference_code=email,
    )
    return InviteIssueResult(invite_code=raw_code, invite=invite)


def revoke_staff_invite(*, invite_id) -> None:
    invite = AdminInvite.objects.filter(id=invite_id).first()
    if invite is None:
        raise AuthServiceError("Invite not found.", status_code=404)
    if invite.used_at is not None:
        raise AuthServiceError("Used invites cannot be revoked.", status_code=409)
    invite.revoked_at = timezone.now()
    invite.save(update_fields=["revoked_at", "updated_at"])


def revoke_session(session: AdminSession) -> None:
    session.revoked_at = timezone.now()
    session.save(update_fields=["revoked_at", "updated_at"])


def revoke_all_sessions(admin: AdminUser) -> None:
    AdminSession.objects.filter(admin_user=admin, revoked_at__isnull=True).update(
        revoked_at=timezone.now()
    )
