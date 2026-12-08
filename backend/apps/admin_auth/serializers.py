"""Input validation and safe public response serializers for Admin Auth."""

from __future__ import annotations

from django.utils import timezone
from rest_framework import serializers

from .models import STAFF_INVITABLE_ROLES, AdminInvite, AdminUser
from .profile_services import (
    ALLOWED_DATE_FORMATS,
    ALLOWED_LANGUAGES,
    ALLOWED_THEMES,
    ALLOWED_TIMEZONES,
    USERNAME_RE,
    count_active_sessions,
    derive_default_username,
    is_cloudinary_configured,
    normalize_preferences,
    split_display_name,
)
from .services import normalize_invite_code, validate_password_strength


def serialize_admin(admin: AdminUser, *, include_session_stats: bool = False) -> dict:
    """Return safe public admin metadata (never password hash)."""
    fallback_first, fallback_last = split_display_name(admin.name)
    first_name = admin.first_name or fallback_first
    last_name = admin.last_name or fallback_last
    username = admin.username or derive_default_username(admin.email)

    payload = {
        "id": str(admin.id),
        "name": admin.name,
        "firstName": first_name,
        "lastName": last_name,
        "username": username,
        "email": admin.email,
        "avatarUrl": admin.avatar_url or "",
        "role": admin.role,
        "status": admin.status,
        "preferences": normalize_preferences(admin.preferences),
        "createdAt": admin.created_at.isoformat() if admin.created_at else None,
        "lastLoginAt": admin.last_login_at.isoformat() if admin.last_login_at else None,
    }
    if include_session_stats:
        payload["activeSessionsCount"] = count_active_sessions(admin)
        payload["mediaStorage"] = "cloudinary" if is_cloudinary_configured() else "inline"
    return payload


def serialize_invite(invite: AdminInvite, now=None) -> dict:
    """Return safe invite metadata (never code hash)."""
    current = now or timezone.now()
    return {
        "id": str(invite.id),
        "email": invite.email,
        "role": invite.role,
        "status": invite.computed_status(current),
        "createdAt": invite.created_at.isoformat() if invite.created_at else None,
        "expiresAt": invite.expires_at.isoformat() if invite.expires_at else None,
        "usedAt": invite.used_at.isoformat() if invite.used_at else None,
        "revokedAt": invite.revoked_at.isoformat() if invite.revoked_at else None,
    }


class OwnerSetupSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80, trim_whitespace=True)
    email = serializers.EmailField(max_length=140)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    setupCode = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        write_only=True,
        max_length=256,
    )

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_password(self, value: str) -> str:
        error = validate_password_strength(value)
        if error:
            raise serializers.ValidationError(error)
        return value


class StaffRegisterSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80, trim_whitespace=True)
    email = serializers.EmailField(max_length=140)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    inviteCode = serializers.CharField(write_only=True, allow_blank=True, max_length=64)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_inviteCode(self, value: str) -> str:
        return normalize_invite_code(value)

    def validate_password(self, value: str) -> str:
        error = validate_password_strength(value)
        if error:
            raise serializers.ValidationError(error)
        return value


class AdminLoginSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=140)
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class CreateInviteSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=140)
    role = serializers.CharField(default="manager", max_length=20)

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_role(self, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned not in STAFF_INVITABLE_ROLES:
            raise serializers.ValidationError("Role must be manager, fulfillment, or catalog.")
        return cleaned


class ProfileUpdateSerializer(serializers.Serializer):
    firstName = serializers.CharField(min_length=1, max_length=40, trim_whitespace=True)
    lastName = serializers.CharField(
        required=False,
        allow_blank=True,
        default="",
        max_length=40,
        trim_whitespace=True,
    )
    username = serializers.CharField(min_length=3, max_length=40, trim_whitespace=True)
    email = serializers.EmailField(max_length=140)

    def validate_username(self, value: str) -> str:
        cleaned = value.strip()
        if not USERNAME_RE.match(cleaned):
            raise serializers.ValidationError(
                "Username must be 3-40 characters using letters, numbers, "
                "dots, underscores, or hyphens."
            )
        return cleaned

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class PasswordChangeSerializer(serializers.Serializer):
    currentPassword = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    newPassword = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    confirmPassword = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    revokeOtherSessions = serializers.BooleanField(required=False, default=True)

    def validate_newPassword(self, value: str) -> str:
        error = validate_password_strength(value)
        if error:
            raise serializers.ValidationError(error)
        return value

    def validate(self, attrs: dict) -> dict:
        if attrs["newPassword"] != attrs["confirmPassword"]:
            raise serializers.ValidationError(
                {"confirmPassword": "New password and confirmation do not match."}
            )
        return attrs


class PreferencesUpdateSerializer(serializers.Serializer):
    theme = serializers.ChoiceField(choices=sorted(ALLOWED_THEMES), required=False)
    language = serializers.ChoiceField(choices=sorted(ALLOWED_LANGUAGES), required=False)
    timezone = serializers.ChoiceField(choices=sorted(ALLOWED_TIMEZONES), required=False)
    dateFormat = serializers.ChoiceField(choices=sorted(ALLOWED_DATE_FORMATS), required=False)
    notifyOrders = serializers.BooleanField(required=False)
    notifyLowStock = serializers.BooleanField(required=False)
    notifySecurity = serializers.BooleanField(required=False)
    notifyReviews = serializers.BooleanField(required=False)
