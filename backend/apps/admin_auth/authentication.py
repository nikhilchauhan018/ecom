"""DRF Bearer token authentication for Store Owner & Staff sessions."""

from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from rest_framework import authentication, exceptions

from .models import AdminSession, AdminStatus
from .services import sha256_hex


class AdminBearerAuthentication(authentication.BaseAuthentication):
    """Validates `Authorization: Bearer <token>` against hashed server sessions."""

    keyword = "Bearer"

    def authenticate(self, request):
        header = authentication.get_authorization_header(request).decode("utf-8", errors="ignore")
        if not header or not header.startswith(f"{self.keyword} "):
            return None

        raw_token = header[len(self.keyword) + 1 :].strip()
        if not raw_token or len(raw_token) > 256:
            raise exceptions.AuthenticationFailed("Admin authentication required.")

        token_hash = sha256_hex(raw_token)
        session = (
            AdminSession.objects.select_related("admin_user")
            .filter(token_hash=token_hash, revoked_at__isnull=True)
            .first()
        )
        if session is None:
            raise exceptions.AuthenticationFailed("Session expired. Please sign in again.")

        now = timezone.now()
        idle_ttl = timedelta(minutes=settings.ADMIN_SESSION_IDLE_MINUTES)
        idle_expired = (now - session.last_seen_at) > idle_ttl
        absolute_expired = session.expires_at <= now

        if idle_expired or absolute_expired:
            session.revoked_at = now
            session.save(update_fields=["revoked_at", "updated_at"])
            raise exceptions.AuthenticationFailed("Session expired. Please sign in again.")

        admin = session.admin_user
        if admin.status != AdminStatus.ACTIVE:
            session.revoked_at = now
            session.save(update_fields=["revoked_at", "updated_at"])
            raise exceptions.AuthenticationFailed("Admin account is no longer active.")

        # Throttle DB writes for last_seen_at to at most once every 30 seconds
        if (now - session.last_seen_at) >= timedelta(seconds=30):
            session.last_seen_at = now
            session.save(update_fields=["last_seen_at", "updated_at"])

        effective_expiry = min(session.last_seen_at + idle_ttl, session.expires_at)
        request.admin_session_expires_at_ms = int(effective_expiry.timestamp() * 1000)
        return (admin, session)

    def authenticate_header(self, _request) -> str:
        return self.keyword
