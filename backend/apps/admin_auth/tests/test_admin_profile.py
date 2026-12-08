"""Unit tests for Admin Profile, Avatar security, Password Change, and Preferences."""

from __future__ import annotations

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.models import AdminUser
from apps.admin_auth.services import (
    authenticate_admin,
    claim_store_owner,
    issue_staff_invite,
    register_invited_staff,
)
from apps.dashboard.models import AdminActivityLog

# Minimal valid 1x1 PNG binary (magic header + valid IHDR/IDAT/IEND chunks)
_MINIMAL_PNG = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
    b"\x00\x00\x00\nIDATx\x9cc`\x00\x00\x00\x02\x00\x01H\xaf\xa4q"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)


class AdminProfileTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.owner_session = claim_store_owner(
            name="GYLO ADMIN",
            email="gyloofficial1@gmail.com",
            password="OwnerPassword123!",
            client_ip="127.0.0.1",
        )
        self.owner = self.owner_session.admin
        self.owner_headers = {"HTTP_AUTHORIZATION": f"Bearer {self.owner_session.token}"}

    def test_profile_requires_authentication(self):
        resp = self.client.get("/api/admin/auth/profile")
        self.assertEqual(resp.status_code, 401)

    def test_get_and_update_profile_persists_and_logs_activity(self):
        get_resp = self.client.get("/api/admin/auth/profile", **self.owner_headers)
        self.assertEqual(get_resp.status_code, 200)
        admin_data = get_resp.json()["admin"]
        self.assertEqual(admin_data["firstName"], "GYLO")
        self.assertEqual(admin_data["lastName"], "ADMIN")
        self.assertEqual(admin_data["email"], "gyloofficial1@gmail.com")
        self.assertEqual(admin_data["activeSessionsCount"], 1)

        patch_resp = self.client.patch(
            "/api/admin/auth/profile",
            {
                "firstName": "Nikhil",
                "lastName": "Chauhan",
                "username": "GyloOwner",
                "email": "nikhil.owner@clothceiling.in",
            },
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(patch_resp.status_code, 200)
        updated = patch_resp.json()["admin"]
        self.assertEqual(updated["name"], "Nikhil Chauhan")
        self.assertEqual(updated["firstName"], "Nikhil")
        self.assertEqual(updated["lastName"], "Chauhan")
        self.assertEqual(updated["username"], "GyloOwner")
        self.assertEqual(updated["email"], "nikhil.owner@clothceiling.in")

        self.owner.refresh_from_db()
        self.assertEqual(self.owner.name, "Nikhil Chauhan")
        self.assertEqual(self.owner.username, "GyloOwner")
        self.assertTrue(
            AdminActivityLog.objects.filter(
                actor_admin=self.owner,
                action_text="updated profile details",
            ).exists()
        )

    def test_profile_rejects_duplicate_username_or_email(self):
        invite = issue_staff_invite(
            owner=self.owner,
            email="staff@clothceiling.in",
            role="manager",
        )
        staff_session = register_invited_staff(
            name="Staff One",
            email="staff@clothceiling.in",
            password="StaffPassword123!",
            invite_code=invite.invite_code,
            client_ip="127.0.0.2",
        )
        staff = AdminUser.objects.get(id=staff_session.admin.id)
        staff.username = "taken_handle"
        staff.save(update_fields=["username"])

        dup_email = self.client.patch(
            "/api/admin/auth/profile",
            {
                "firstName": "GYLO",
                "lastName": "ADMIN",
                "username": "GyloMain",
                "email": "staff@clothceiling.in",
            },
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(dup_email.status_code, 409)

        dup_user = self.client.patch(
            "/api/admin/auth/profile",
            {
                "firstName": "GYLO",
                "lastName": "ADMIN",
                "username": "TAKEN_HANDLE",
                "email": "gyloofficial1@gmail.com",
            },
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(dup_user.status_code, 409)

    def test_avatar_upload_accepts_valid_png_rejects_svg_and_deletes(self):
        # Spoofed SVG disguised with image/png content-type must be rejected via magic bytes
        svg_file = SimpleUploadedFile(
            "evil.png",
            b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
            content_type="image/png",
        )
        bad_resp = self.client.post(
            "/api/admin/auth/profile/avatar",
            {"avatar": svg_file},
            format="multipart",
            **self.owner_headers,
        )
        self.assertEqual(bad_resp.status_code, 422)

        good_file = SimpleUploadedFile("avatar.png", _MINIMAL_PNG, content_type="image/png")
        ok_resp = self.client.post(
            "/api/admin/auth/profile/avatar",
            {"avatar": good_file},
            format="multipart",
            **self.owner_headers,
        )
        self.assertEqual(ok_resp.status_code, 200)
        avatar_url = ok_resp.json()["admin"]["avatarUrl"]
        self.assertTrue(avatar_url.startswith("data:image/png;base64,"))

        del_resp = self.client.delete("/api/admin/auth/profile/avatar", **self.owner_headers)
        self.assertEqual(del_resp.status_code, 200)
        self.assertEqual(del_resp.json()["admin"]["avatarUrl"], "")

    def test_password_change_verifies_current_and_revokes_other_sessions(self):
        second_session = authenticate_admin(
            email="gyloofficial1@gmail.com",
            password="OwnerPassword123!",
            client_ip="127.0.0.9",
        )
        second_headers = {"HTTP_AUTHORIZATION": f"Bearer {second_session.token}"}

        # Wrong current password rejected
        wrong_resp = self.client.post(
            "/api/admin/auth/profile/password",
            {
                "currentPassword": "WrongPassword123!",
                "newPassword": "BrandNewPassword999!",
                "confirmPassword": "BrandNewPassword999!",
                "revokeOtherSessions": True,
            },
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(wrong_resp.status_code, 400)

        # Valid change revokes second session but preserves current session
        ok_resp = self.client.post(
            "/api/admin/auth/profile/password",
            {
                "currentPassword": "OwnerPassword123!",
                "newPassword": "BrandNewPassword999!",
                "confirmPassword": "BrandNewPassword999!",
                "revokeOtherSessions": True,
            },
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(ok_resp.status_code, 200)
        self.assertEqual(ok_resp.json()["revokedOtherSessions"], 1)
        self.assertEqual(ok_resp.json()["admin"]["activeSessionsCount"], 1)

        # Current session still works, second session is revoked
        me_ok = self.client.get("/api/admin/auth/me", **self.owner_headers)
        me_revoked = self.client.get("/api/admin/auth/me", **second_headers)
        self.assertEqual(me_ok.status_code, 200)
        self.assertEqual(me_revoked.status_code, 401)

        # Activity audit log recorded "changed password"
        self.assertTrue(
            AdminActivityLog.objects.filter(
                actor_admin=self.owner,
                action_text="changed password",
            ).exists()
        )

    def test_preferences_update_and_revoke_other_sessions(self):
        authenticate_admin(
            email="gyloofficial1@gmail.com",
            password="OwnerPassword123!",
            client_ip="127.0.0.8",
        )

        pref_resp = self.client.patch(
            "/api/admin/auth/profile/preferences",
            {
                "theme": "dark",
                "language": "hi-IN",
                "timezone": "Asia/Kolkata",
                "dateFormat": "YYYY-MM-DD",
                "notifyOrders": True,
                "notifyLowStock": False,
            },
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(pref_resp.status_code, 200)
        prefs = pref_resp.json()["admin"]["preferences"]
        self.assertEqual(prefs["theme"], "dark")
        self.assertEqual(prefs["language"], "hi-IN")
        self.assertEqual(prefs["dateFormat"], "YYYY-MM-DD")
        self.assertFalse(prefs["notifyLowStock"])
        self.assertTrue(prefs["notifyOrders"])

        revoke_resp = self.client.post(
            "/api/admin/auth/profile/revoke-other-sessions",
            {},
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(revoke_resp.status_code, 200)
        self.assertEqual(revoke_resp.json()["revokedOtherSessions"], 1)
        self.assertEqual(revoke_resp.json()["admin"]["activeSessionsCount"], 1)
