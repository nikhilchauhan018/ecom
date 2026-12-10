"""Integration and security tests for Admin & Public Ads APIs."""

from __future__ import annotations

from datetime import timedelta

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.ads.models import AdCampaign, AdPlacement, AdStatus

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx"
    b"\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d"
    b"\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
)


class AdsAPITests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.owner_session = claim_store_owner(
            name="Ads Admin",
            email="ads-owner@example.com",
            password="StrongPassword!123",
            client_ip="127.0.0.1",
        )
        self.auth_headers = {"HTTP_AUTHORIZATION": f"Bearer {self.owner_session.token}"}

    def _create_payload(self, **overrides):
        base = {
            "name": "Winter Coat Spotlight",
            "key": "HOME-WINTER-COAT",
            "placement": AdPlacement.HOME_AFTER_CATEGORIES,
            "eyebrow": "Winter 2026",
            "title": "Outerwear engineered for cold mornings",
            "subtitle": "Limited batch merino and down pieces.",
            "ctaLabel": "Shop Winter",
            "ctaUrl": "/shop?category=outerwear",
            "openInNewTab": False,
            "imageUrl": "https://cdn.example.com/banners/winter-coat.webp",
            "mobileImageUrl": "https://cdn.example.com/banners/winter-coat-mobile.webp",
            "imageAlt": "Winter coat spotlight banner",
            "backdropColor": "#cbd5cf",
            "status": AdStatus.PUBLISHED,
            "priority": 1,
            "startsAt": "",
            "endsAt": "",
        }
        base.update(overrides)
        return base

    def test_admin_endpoints_require_authentication_while_public_endpoints_stay_open(self):
        self.assertEqual(self.client.get("/api/admin/ads/").status_code, 401)
        self.assertEqual(
            self.client.post("/api/admin/ads/", self._create_payload(), format="json").status_code,
            401,
        )
        self.assertEqual(self.client.post("/api/admin/ads/upload-image").status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/admin/ads/bulk-status",
                {"ids": ["HOME-WINTER-COAT"], "status": "draft"},
                format="json",
            ).status_code,
            401,
        )

        public_resp = self.client.get("/api/ads/placements?placement=home_after_categories")
        self.assertEqual(public_resp.status_code, 200)
        self.assertEqual(public_resp.json()["data"], [])

    def test_full_crud_duplicate_toggle_and_bulk_operations(self):
        # Create
        create_resp = self.client.post(
            "/api/admin/ads/",
            self._create_payload(),
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(create_resp.status_code, 201)
        self.assertEqual(create_resp["Cache-Control"], "no-store")
        created = create_resp.json()
        ad_id = created["id"]
        self.assertEqual(created["key"], "HOME-WINTER-COAT")
        self.assertEqual(created["status"], "published")
        self.assertEqual(created["impressions"], 0)
        self.assertEqual(created["clicks"], 0)

        # Duplicate key rejected with 409
        dup_key_resp = self.client.post(
            "/api/admin/ads/",
            self._create_payload(name="Another Banner", key="home-winter-coat"),
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(dup_key_resp.status_code, 409)

        # List with summary and placementCounts
        list_resp = self.client.get("/api/admin/ads/", **self.auth_headers)
        self.assertEqual(list_resp.status_code, 200)
        self.assertEqual(list_resp["Cache-Control"], "no-store")
        list_data = list_resp.json()
        self.assertEqual(list_data["meta"]["total"], 1)
        self.assertEqual(list_data["summary"]["published"], 1)
        self.assertEqual(list_data["placementCounts"]["home_after_categories"], 1)

        # Detail & Patch
        detail_resp = self.client.get(f"/api/admin/ads/{ad_id}", **self.auth_headers)
        self.assertEqual(detail_resp.status_code, 200)
        self.assertEqual(detail_resp.json()["name"], "Winter Coat Spotlight")

        patch_resp = self.client.patch(
            f"/api/admin/ads/{ad_id}",
            {"title": "Updated Winter Spotlight", "priority": 3, "backdropColor": "#F5DFD5"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(patch_resp.status_code, 200)
        self.assertEqual(patch_resp.json()["title"], "Updated Winter Spotlight")
        self.assertEqual(patch_resp.json()["priority"], 3)
        self.assertEqual(patch_resp.json()["backdropColor"], "#f5dfd5")

        # Record impressions & clicks so we can confirm duplicate resets them
        AdCampaign.objects.filter(id=ad_id).update(impressions=420, clicks=35)

        # Duplicate campaign creates draft copy with reset counters
        copy_resp = self.client.post(
            f"/api/admin/ads/{ad_id}/duplicate",
            {},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(copy_resp.status_code, 201)
        copy_data = copy_resp.json()
        self.assertEqual(copy_data["status"], "draft")
        self.assertEqual(copy_data["impressions"], 0)
        self.assertEqual(copy_data["clicks"], 0)
        self.assertNotEqual(copy_data["key"], created["key"])

        # Toggle status flips published -> draft -> published
        toggle_resp = self.client.post(
            f"/api/admin/ads/{ad_id}/toggle",
            {},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(toggle_resp.status_code, 200)
        self.assertEqual(toggle_resp.json()["status"], "draft")

        # Bulk status update
        bulk_status_resp = self.client.post(
            "/api/admin/ads/bulk-status",
            {"ids": [ad_id, copy_data["id"]], "status": "published"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bulk_status_resp.status_code, 200)
        self.assertEqual(len(bulk_status_resp.json()["updated"]), 2)

        # Bulk delete
        bulk_delete_resp = self.client.post(
            "/api/admin/ads/bulk-delete",
            {"ids": [ad_id, copy_data["id"]]},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bulk_delete_resp.status_code, 200)
        self.assertEqual(len(bulk_delete_resp.json()["deleted"]), 2)
        self.assertEqual(AdCampaign.objects.count(), 0)

    def test_input_validation_blocks_unsafe_urls_colors_and_dates(self):
        # javascript: CTA URL rejected
        resp = self.client.post(
            "/api/admin/ads/",
            self._create_payload(key="BAD-JS-CTA", ctaUrl="javascript:alert(1)"),
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(resp.status_code, 422)

        # Protocol-relative CTA URL rejected
        resp = self.client.post(
            "/api/admin/ads/",
            self._create_payload(key="BAD-PROTO-CTA", ctaUrl="//evil.example.com/phish"),
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(resp.status_code, 422)

        # Unsafe image URL rejected
        resp = self.client.post(
            "/api/admin/ads/",
            self._create_payload(
                key="BAD-IMG-URL",
                imageUrl="data:image/svg+xml,<svg onload=alert(1)>",
            ),
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(resp.status_code, 422)

        # Invalid hex backdrop color rejected
        resp = self.client.post(
            "/api/admin/ads/",
            self._create_payload(key="BAD-HEX", backdropColor="red;background:url(x)"),
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(resp.status_code, 422)

        # End date earlier than start date rejected
        resp = self.client.post(
            "/api/admin/ads/",
            self._create_payload(
                key="BAD-DATES",
                startsAt="2026-12-20",
                endsAt="2026-12-10",
            ),
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(resp.status_code, 422)

    def test_public_placements_enforce_schedule_and_priority_and_track_engagement(self):
        today = timezone.localdate()
        yesterday = (today - timedelta(days=1)).isoformat()
        tomorrow = (today + timedelta(days=1)).isoformat()
        last_week = (today - timedelta(days=7)).isoformat()
        next_week = (today + timedelta(days=7)).isoformat()

        # Active published priority 2
        active_p2 = self.client.post(
            "/api/admin/ads/",
            self._create_payload(
                key="ACTIVE-P2",
                name="Active Priority 2",
                priority=2,
                startsAt=yesterday,
                endsAt=tomorrow,
                status="published",
            ),
            format="json",
            **self.auth_headers,
        ).json()

        # Active published priority 1 (no dates)
        active_p1 = self.client.post(
            "/api/admin/ads/",
            self._create_payload(
                key="ACTIVE-P1",
                name="Active Priority 1",
                priority=1,
                status="published",
            ),
            format="json",
            **self.auth_headers,
        ).json()

        # Future published ad (should NOT appear yet)
        self.client.post(
            "/api/admin/ads/",
            self._create_payload(
                key="FUTURE-AD",
                name="Future Campaign",
                priority=1,
                startsAt=tomorrow,
                endsAt=next_week,
                status="published",
            ),
            format="json",
            **self.auth_headers,
        )

        # Past published ad (should NOT appear)
        self.client.post(
            "/api/admin/ads/",
            self._create_payload(
                key="PAST-AD",
                name="Expired Window",
                priority=1,
                startsAt=last_week,
                endsAt=yesterday,
                status="published",
            ),
            format="json",
            **self.auth_headers,
        )

        # Draft ad (should NOT appear and tracking should ignore it)
        draft_ad = self.client.post(
            "/api/admin/ads/",
            self._create_payload(
                key="DRAFT-AD",
                name="Draft Campaign",
                priority=1,
                status="draft",
            ),
            format="json",
            **self.auth_headers,
        ).json()

        resp = self.client.get("/api/ads/placements?placement=home_after_categories")
        self.assertEqual(resp.status_code, 200)
        returned_keys = [item["key"] for item in resp.json()["data"]]
        self.assertEqual(returned_keys, ["ACTIVE-P1", "ACTIVE-P2"])

        # Track impression and click on published ad
        imp_resp = self.client.post(f"/api/ads/{active_p1['id']}/impression")
        self.assertEqual(imp_resp.status_code, 200)
        self.assertTrue(imp_resp.json()["recorded"])
        self.assertEqual(imp_resp.json()["impressions"], 1)

        click_resp = self.client.post(f"/api/ads/{active_p1['id']}/click")
        self.assertEqual(click_resp.status_code, 200)
        self.assertTrue(click_resp.json()["recorded"])
        self.assertEqual(click_resp.json()["clicks"], 1)

        # Tracking on draft ad is safely ignored
        draft_track = self.client.post(f"/api/ads/{draft_ad['id']}/impression")
        self.assertEqual(draft_track.status_code, 200)
        self.assertFalse(draft_track.json()["recorded"])
        self.assertEqual(AdCampaign.objects.get(id=draft_ad["id"]).impressions, 0)

        # Ensure other active ad was unaffected
        self.assertEqual(AdCampaign.objects.get(id=active_p2["id"]).impressions, 0)

    def test_upload_ad_image_validates_magic_bytes_and_serves_media_safely(self):
        # Reject SVG script payload disguised with .png extension
        fake_svg = SimpleUploadedFile(
            "banner.png",
            b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
            content_type="image/png",
        )
        bad_resp = self.client.post(
            "/api/admin/ads/upload-image",
            {"image": fake_svg},
            format="multipart",
            **self.auth_headers,
        )
        self.assertEqual(bad_resp.status_code, 422)

        # Accept valid PNG and serve via public media route
        good_png = SimpleUploadedFile(
            "hero-banner.png",
            VALID_PNG_BYTES,
            content_type="image/png",
        )
        ok_resp = self.client.post(
            "/api/admin/ads/upload-image",
            {"image": good_png},
            format="multipart",
            **self.auth_headers,
        )
        self.assertEqual(ok_resp.status_code, 201)
        media_url = ok_resp.json()["url"]
        self.assertTrue(media_url.startswith("/api/ads/media/"))

        # Verify uploaded URL can be saved into an ad campaign
        save_resp = self.client.post(
            "/api/admin/ads/",
            self._create_payload(key="UPLOADED-BANNER", imageUrl=media_url),
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(save_resp.status_code, 201)
        self.assertEqual(save_resp.json()["imageUrl"], media_url)

        # Public media serving returns binary image with nosniff
        serve_resp = self.client.get(media_url)
        self.assertEqual(serve_resp.status_code, 200)
        self.assertEqual(serve_resp["Content-Type"], "image/png")
        self.assertEqual(serve_resp["X-Content-Type-Options"], "nosniff")
        self.assertEqual(serve_resp.content, VALID_PNG_BYTES)
