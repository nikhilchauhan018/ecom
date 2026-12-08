"""PostgreSQL models for Protected Admin Auth, Sessions, and Staff Invites."""

from __future__ import annotations

from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.db.models import Q
from django.utils import timezone

from apps.common.models import UUIDTimeStampedModel


class AdminRole(models.TextChoices):
    OWNER = "owner", "Store Owner"
    MANAGER = "manager", "Store Manager"
    FULFILLMENT = "fulfillment", "Fulfillment Staff"
    CATALOG = "catalog", "Catalog Editor"


class AdminStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    SUSPENDED = "suspended", "Suspended"


STAFF_INVITABLE_ROLES = {
    AdminRole.MANAGER,
    AdminRole.FULFILLMENT,
    AdminRole.CATALOG,
}


class AdminUser(UUIDTimeStampedModel):
    """Store administrator account separate from customer accounts."""

    name = models.CharField(max_length=80)
    first_name = models.CharField(max_length=40, blank=True, default="")
    last_name = models.CharField(max_length=40, blank=True, default="")
    username = models.CharField(max_length=40, unique=True, null=True, blank=True, db_index=True)
    email = models.EmailField(max_length=140, unique=True, db_index=True)
    avatar_url = models.TextField(blank=True, default="")
    avatar_public_id = models.CharField(max_length=255, blank=True, default="")
    preferences = models.JSONField(default=dict, blank=True)
    role = models.CharField(
        max_length=20,
        choices=AdminRole.choices,
        default=AdminRole.MANAGER,
        db_index=True,
    )
    status = models.CharField(
        max_length=20,
        choices=AdminStatus.choices,
        default=AdminStatus.ACTIVE,
        db_index=True,
    )
    password_hash = models.CharField(max_length=255)
    last_login_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "admin_users"
        ordering = ["created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["role"],
                condition=Q(role=AdminRole.OWNER, status=AdminStatus.ACTIVE),
                name="unique_active_store_owner",
            )
        ]

    @property
    def is_authenticated(self) -> bool:
        return True

    @property
    def is_owner(self) -> bool:
        return self.role == AdminRole.OWNER and self.status == AdminStatus.ACTIVE

    def set_password(self, raw_password: str) -> None:
        self.password_hash = make_password(raw_password)

    def verify_password(self, raw_password: str) -> bool:
        return check_password(raw_password, self.password_hash)

    def __str__(self) -> str:
        return f"{self.name} <{self.email}> ({self.role})"


class AdminSession(UUIDTimeStampedModel):
    """Server-verified Bearer session storing only the SHA-256 hash of the token."""

    admin_user = models.ForeignKey(
        AdminUser,
        on_delete=models.CASCADE,
        related_name="sessions",
    )
    token_hash = models.CharField(max_length=64, unique=True, db_index=True)
    last_seen_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(db_index=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    ip_address = models.CharField(max_length=64, blank=True, default="")
    user_agent = models.CharField(max_length=255, blank=True, default="")

    class Meta:
        db_table = "admin_sessions"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"Session({self.admin_user.email}, active={self.revoked_at is None})"


class AdminInvite(UUIDTimeStampedModel):
    """Owner-issued single-use, email-bound invite code (stored strictly as SHA-256 hash)."""

    email = models.EmailField(max_length=140, db_index=True)
    role = models.CharField(
        max_length=20,
        choices=[
            (AdminRole.MANAGER, "Store Manager"),
            (AdminRole.FULFILLMENT, "Fulfillment Staff"),
            (AdminRole.CATALOG, "Catalog Editor"),
        ],
        default=AdminRole.MANAGER,
    )
    code_hash = models.CharField(max_length=64, unique=True, db_index=True)
    created_by = models.ForeignKey(
        AdminUser,
        on_delete=models.PROTECT,
        related_name="issued_invites",
    )
    expires_at = models.DateTimeField(db_index=True)
    used_at = models.DateTimeField(null=True, blank=True)
    used_by_email = models.EmailField(max_length=140, null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "admin_invites"
        ordering = ["-created_at"]

    def computed_status(self, now=None) -> str:
        current = now or timezone.now()
        if self.used_at is not None:
            return "used"
        if self.revoked_at is not None:
            return "revoked"
        if self.expires_at <= current:
            return "expired"
        return "active"

    def __str__(self) -> str:
        return f"Invite({self.email}, {self.role}, {self.computed_status()})"
