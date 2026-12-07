"""Unit tests for Owner-only RBAC and single-use email-bound staff invites."""

from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.admin_auth.models import AdminInvite


class StaffInviteTests(TestCase):
    def setUp(self) -> None:
        cache.clear()
        self.client = APIClient()
        owner_res = self.client.post(
            "/api/admin/auth/setup",
            {
                "name": "Nikhil Chauhan",
                "email": "owner@clothceiling.com",
                "password": "OwnerPassword123",
            },
            format="json",
        )
        self.owner_token = owner_res.json()["token"]

    def test_public_registration_without_valid_invite_is_blocked(self) -> None:
        res = self.client.post(
            "/api/admin/auth/register",
            {
                "name": "Random Visitor",
                "email": "visitor@example.com",
                "password": "ValidPassword123",
                "inviteCode": "",
            },
            format="json",
        )
        self.assertEqual(res.status_code, 403)

    def test_single_use_email_bound_invite_flow_and_rbac(self) -> None:
        # Owner issues invite bound to manager@clothceiling.com
        create_res = self.client.post(
            "/api/admin/auth/invites",
            {"email": "manager@clothceiling.com", "role": "manager"},
            format="json",
            HTTP_AUTHORIZATION=f"Bearer {self.owner_token}",
        )
        self.assertEqual(create_res.status_code, 201)
        invite_code = create_res.json()["inviteCode"]
        self.assertTrue(invite_code.startswith("INV-"))

        # Wrong email cannot hijack the invite code
        wrong_email = self.client.post(
            "/api/admin/auth/register",
            {
                "name": "Wrong Person",
                "email": "other@example.com",
                "password": "ValidPassword123",
                "inviteCode": invite_code,
            },
            format="json",
        )
        self.assertEqual(wrong_email.status_code, 403)

        # Matching email succeeds
        ok_res = self.client.post(
            "/api/admin/auth/register",
            {
                "name": "Aarav Manager",
                "email": "manager@clothceiling.com",
                "password": "ValidPassword123",
                "inviteCode": invite_code,
            },
            format="json",
        )
        self.assertEqual(ok_res.status_code, 201)
        staff_token = ok_res.json()["token"]
        self.assertEqual(ok_res.json()["admin"]["role"], "manager")

        # Replaying the same invite code fails
        replay = self.client.post(
            "/api/admin/auth/register",
            {
                "name": "Replay Attempt",
                "email": "manager@clothceiling.com",
                "password": "ValidPassword123",
                "inviteCode": invite_code,
            },
            format="json",
        )
        self.assertEqual(replay.status_code, 403)

        # Non-owner manager cannot list or create invites (Owner-only RBAC)
        list_denied = self.client.get(
            "/api/admin/auth/invites",
            HTTP_AUTHORIZATION=f"Bearer {staff_token}",
        )
        self.assertEqual(list_denied.status_code, 403)

        create_denied = self.client.post(
            "/api/admin/auth/invites",
            {"email": "newstaff@clothceiling.com", "role": "catalog"},
            format="json",
            HTTP_AUTHORIZATION=f"Bearer {staff_token}",
        )
        self.assertEqual(create_denied.status_code, 403)

    def test_revoked_and_expired_invites_are_rejected(self) -> None:
        created = self.client.post(
            "/api/admin/auth/invites",
            {"email": "ops@clothceiling.com", "role": "fulfillment"},
            format="json",
            HTTP_AUTHORIZATION=f"Bearer {self.owner_token}",
        ).json()
        invite_id = created["invite"]["id"]
        code = created["inviteCode"]

        revoke = self.client.delete(
            f"/api/admin/auth/invites/{invite_id}",
            HTTP_AUTHORIZATION=f"Bearer {self.owner_token}",
        )
        self.assertEqual(revoke.status_code, 200)

        after_revoke = self.client.post(
            "/api/admin/auth/register",
            {
                "name": "Ops Staff",
                "email": "ops@clothceiling.com",
                "password": "ValidPassword123",
                "inviteCode": code,
            },
            format="json",
        )
        self.assertEqual(after_revoke.status_code, 403)

        # Expired invite check
        exp_created = self.client.post(
            "/api/admin/auth/invites",
            {"email": "catalog@clothceiling.com", "role": "catalog"},
            format="json",
            HTTP_AUTHORIZATION=f"Bearer {self.owner_token}",
        ).json()
        AdminInvite.objects.filter(id=exp_created["invite"]["id"]).update(
            expires_at=timezone.now() - timedelta(minutes=5)
        )
        after_expiry = self.client.post(
            "/api/admin/auth/register",
            {
                "name": "Catalog Editor",
                "email": "catalog@clothceiling.com",
                "password": "ValidPassword123",
                "inviteCode": exp_created["inviteCode"],
            },
            format="json",
        )
        self.assertEqual(after_expiry.status_code, 403)
