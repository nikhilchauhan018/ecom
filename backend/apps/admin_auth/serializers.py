"""Input validation and safe public response serializers for Admin Auth."""

from __future__ import annotations

from django.utils import timezone
from rest_framework import serializers

from .models import STAFF_INVITABLE_ROLES, AdminInvite, AdminUser
from .services import normalize_invite_code, validate_password_strength


def serialize_admin(admin: AdminUser) -> dict:
    """Return safe public admin metadata (never password hash)."""
    return {
        "id": str(admin.id),
        "name": admin.name,
        "email": admin.email,
        "role": admin.role,
        "status": admin.status,
        "createdAt": admin.created_at.isoformat() if admin.created_at else None,
        "lastLoginAt": admin.last_login_at.isoformat() if admin.last_login_at else None,
    }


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
