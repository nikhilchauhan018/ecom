"""Unit tests for one-time Store Owner setup, lock enforcement, and setup secret."""

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient


class OwnerSetupTests(TestCase):
    def setUp(self) -> None:
        cache.clear()
        self.client = APIClient()

    def test_initial_status_reports_open_owner_setup(self) -> None:
        response = self.client.get("/api/admin/auth/status")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertEqual(
            response.json(),
            {
                "ownerExists": False,
                "setupCodeRequired": False,
                "registrationMode": "initial_setup",
            },
        )

    def test_owner_claim_succeeds_once_and_locks_public_setup_permanently(self) -> None:
        first = self.client.post(
            "/api/admin/auth/setup",
            {
                "name": "Nikhil Chauhan",
                "email": "owner@clothceiling.com",
                "password": "StrongPassword123",
            },
            format="json",
        )
        self.assertEqual(first.status_code, 201)
        data = first.json()
        self.assertIn("token", data)
        self.assertEqual(data["admin"]["role"], "owner")
        self.assertEqual(data["admin"]["email"], "owner@clothceiling.com")
        self.assertNotIn("password_hash", data["admin"])

        status_res = self.client.get("/api/admin/auth/status")
        self.assertEqual(status_res.json()["ownerExists"], True)
        self.assertEqual(status_res.json()["registrationMode"], "invite_only")

        second = self.client.post(
            "/api/admin/auth/setup",
            {
                "name": "Intruder",
                "email": "attacker@example.com",
                "password": "StrongPassword123",
            },
            format="json",
        )
        self.assertEqual(second.status_code, 403)
        self.assertIn("locked", second.json()["error"].lower())

    def test_weak_password_is_rejected_with_422(self) -> None:
        response = self.client.post(
            "/api/admin/auth/setup",
            {
                "name": "Nikhil Chauhan",
                "email": "owner@clothceiling.com",
                "password": "short",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 422)
        self.assertIn("10 characters", response.json()["error"])

    @override_settings(ADMIN_SETUP_SECRET="TopSecretSetupKey2026")  # noqa: S106
    def test_admin_setup_secret_blocks_unauthorized_first_setup(self) -> None:
        status_res = self.client.get("/api/admin/auth/status")
        self.assertTrue(status_res.json()["setupCodeRequired"])

        wrong = self.client.post(
            "/api/admin/auth/setup",
            {
                "name": "Stranger",
                "email": "stranger@example.com",
                "password": "StrongPassword123",
                "setupCode": "WrongKey",
            },
            format="json",
        )
        self.assertEqual(wrong.status_code, 403)

        valid = self.client.post(
            "/api/admin/auth/setup",
            {
                "name": "Nikhil Chauhan",
                "email": "owner@clothceiling.com",
                "password": "StrongPassword123",
                "setupCode": "TopSecretSetupKey2026",
            },
            format="json",
        )
        self.assertEqual(valid.status_code, 201)
        self.assertEqual(valid.json()["admin"]["role"], "owner")

    @override_settings(REQUIRE_ADMIN_SETUP_SECRET=True, ADMIN_SETUP_SECRET="")
    def test_production_blocks_web_owner_setup_without_strong_secret(self) -> None:
        status_res = self.client.get("/api/admin/auth/status")
        self.assertEqual(status_res.status_code, 200)
        self.assertTrue(status_res.json()["ownerExists"])
        self.assertEqual(status_res.json()["registrationMode"], "invite_only")

        blocked = self.client.post(
            "/api/admin/auth/setup",
            {
                "name": "Stranger",
                "email": "stranger@example.com",
                "password": "StrongPassword123",
            },
            format="json",
        )
        self.assertEqual(blocked.status_code, 403)
