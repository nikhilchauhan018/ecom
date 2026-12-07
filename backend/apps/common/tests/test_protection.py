"""Unit tests for anti-fake-request, payload shield, honeypot, and Redis throttling."""

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient


class RequestProtectionTests(TestCase):
    def setUp(self) -> None:
        cache.clear()
        self.client = APIClient()

    def test_oversized_auth_payload_is_rejected_with_413(self) -> None:
        huge_body = '{"name": "' + ("A" * 40000) + '"}'
        response = self.client.post(
            "/api/admin/auth/login",
            data=huge_body,
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 413)
        self.assertIn("too large", response.json()["error"].lower())

    def test_non_json_auth_post_is_rejected_with_415(self) -> None:
        response = self.client.post(
            "/api/admin/auth/login",
            data="email=owner@clothceiling.com&password=Password123",
            content_type="application/x-www-form-urlencoded",
        )
        self.assertEqual(response.status_code, 415)
        self.assertIn("application/json", response.json()["error"])

    def test_bot_honeypot_field_is_blocked_before_auth(self) -> None:
        response = self.client.post(
            "/api/admin/auth/setup",
            {
                "name": "Bot User",
                "email": "bot@spam.example",
                "password": "BotPassword123",
                "website": "https://spam.example",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["error"], "Request blocked.")

    def test_status_endpoint_caches_owner_state_in_redis_and_throttles_floods(self) -> None:
        # First call populates cache; second call should hit cache with 0 DB queries
        first = self.client.get("/api/admin/auth/status")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first["X-Content-Type-Options"], "nosniff")

        with self.assertNumQueries(0):
            cached = self.client.get("/api/admin/auth/status")
            self.assertEqual(cached.status_code, 200)
            self.assertFalse(cached.json()["ownerExists"])

        # Exceeding 30/min status throttle returns 429
        got_429 = False
        for _ in range(32):
            res = self.client.get("/api/admin/auth/status")
            if res.status_code == 429:
                got_429 = True
                break
        self.assertTrue(got_429, "Expected 429 Too Many Requests when flooding /status")
