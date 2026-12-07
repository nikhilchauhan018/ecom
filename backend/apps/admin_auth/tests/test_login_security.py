"""Unit tests for brute-force login lockout, Bearer sessions, expiry, and logout."""

from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.admin_auth.models import AdminSession, AdminStatus, AdminUser


class LoginSecurityTests(TestCase):
    def setUp(self) -> None:
        cache.clear()
        self.client = APIClient()
        res = self.client.post(
            "/api/admin/auth/setup",
            {
                "name": "Nikhil Chauhan",
                "email": "owner@clothceiling.com",
                "password": "OwnerPassword123",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201)
        self.initial_token = res.json()["token"]

    def test_valid_login_and_me_verification(self) -> None:
        login = self.client.post(
            "/api/admin/auth/login",
            {"email": "owner@clothceiling.com", "password": "OwnerPassword123"},
            format="json",
        )
        self.assertEqual(login.status_code, 200)
        token = login.json()["token"]

        me = self.client.get(
            "/api/admin/auth/me",
            HTTP_AUTHORIZATION=f"Bearer {token}",
        )
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.json()["admin"]["email"], "owner@clothceiling.com")

    def test_five_failed_logins_trigger_429_lockout(self) -> None:
        for attempt in range(4):
            res = self.client.post(
                "/api/admin/auth/login",
                {"email": "owner@clothceiling.com", "password": f"WrongPass{attempt}99"},
                format="json",
            )
            self.assertEqual(res.status_code, 401)

        fifth = self.client.post(
            "/api/admin/auth/login",
            {"email": "owner@clothceiling.com", "password": "WrongPassFinal99"},
            format="json",
        )
        self.assertEqual(fifth.status_code, 429)
        self.assertGreater(fifth.json().get("retryAfterSec", 0), 0)

        # Even the right password is blocked while locked out
        blocked = self.client.post(
            "/api/admin/auth/login",
            {"email": "owner@clothceiling.com", "password": "OwnerPassword123"},
            format="json",
        )
        self.assertEqual(blocked.status_code, 429)

    def test_logout_and_logout_all_revoke_sessions(self) -> None:
        login_a = self.client.post(
            "/api/admin/auth/login",
            {"email": "owner@clothceiling.com", "password": "OwnerPassword123"},
            format="json",
        ).json()["token"]
        login_b = self.client.post(
            "/api/admin/auth/login",
            {"email": "owner@clothceiling.com", "password": "OwnerPassword123"},
            format="json",
        ).json()["token"]

        logout_a = self.client.post(
            "/api/admin/auth/logout",
            HTTP_AUTHORIZATION=f"Bearer {login_a}",
        )
        self.assertEqual(logout_a.status_code, 200)

        # Session A revoked, Session B still valid
        res_a = self.client.get("/api/admin/auth/me", HTTP_AUTHORIZATION=f"Bearer {login_a}")
        self.assertEqual(res_a.status_code, 401)

        res_b = self.client.get("/api/admin/auth/me", HTTP_AUTHORIZATION=f"Bearer {login_b}")
        self.assertEqual(res_b.status_code, 200)

        # Logout all revokes remaining sessions including initial token
        self.assertEqual(
            self.client.post(
                "/api/admin/auth/logout-all",
                HTTP_AUTHORIZATION=f"Bearer {login_b}",
            ).status_code,
            200,
        )
        res_b_after = self.client.get("/api/admin/auth/me", HTTP_AUTHORIZATION=f"Bearer {login_b}")
        self.assertEqual(res_b_after.status_code, 401)
        self.assertEqual(
            self.client.get(
                "/api/admin/auth/me",
                HTTP_AUTHORIZATION=f"Bearer {self.initial_token}",
            ).status_code,
            401,
        )

    def test_idle_expired_session_and_suspended_admin_are_rejected(self) -> None:
        session = AdminSession.objects.first()
        session.last_seen_at = timezone.now() - timedelta(minutes=45)
        session.save(update_fields=["last_seen_at"])

        expired = self.client.get(
            "/api/admin/auth/me",
            HTTP_AUTHORIZATION=f"Bearer {self.initial_token}",
        )
        self.assertEqual(expired.status_code, 401)

        # Fresh login then suspend user
        fresh_token = self.client.post(
            "/api/admin/auth/login",
            {"email": "owner@clothceiling.com", "password": "OwnerPassword123"},
            format="json",
        ).json()["token"]
        AdminUser.objects.filter(email="owner@clothceiling.com").update(
            status=AdminStatus.SUSPENDED
        )
        suspended = self.client.get(
            "/api/admin/auth/me",
            HTTP_AUTHORIZATION=f"Bearer {fresh_token}",
        )
        self.assertEqual(suspended.status_code, 401)
