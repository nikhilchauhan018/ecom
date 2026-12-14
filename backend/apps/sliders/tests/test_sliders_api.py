"""Integration and security tests for Admin & Public Sliders APIs."""

from __future__ import annotations

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.dashboard.models import AdminActivityLog
from apps.sliders.models import Slide, Slider

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx"
    b"\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d"
    b"\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
)


class SlidersAPITests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.owner_session = claim_store_owner(
            name="Sliders Admin",
            email="sliders-owner@example.com",
            password="StrongPassword!123",
            client_ip="127.0.0.1",
        )
        self.auth_headers = {"HTTP_AUTHORIZATION": f"Bearer {self.owner_session.token}"}

    def test_admin_endpoints_require_auth_while_public_placement_stays_open(self):
        self.assertEqual(self.client.get("/api/admin/sliders/").status_code, 401)
        self.assertEqual(
            self.client.post("/api/admin/sliders/", {"name": "Hero"}, format="json").status_code,
            401,
        )
        self.assertEqual(self.client.get("/api/admin/sliders/nonexistent").status_code, 401)

        pub = self.client.get("/api/sliders/placement?placement=home_hero_slider")
        self.assertEqual(pub.status_code, 200)
        self.assertIsNone(pub.data["slider"])

    def test_slider_and_slides_full_lifecycle_reorder_and_public_delivery(self):
        # Create slider
        create_res = self.client.post(
            "/api/admin/sliders/",
            {
                "name": "Home Hero Slider",
                "key": "Home Hero Slider",
                "placement": "home_hero_slider",
                "description": "Main storefront carousel",
                "status": "draft",
                "autoplay": True,
                "autoplaySpeed": 4500,
                "showArrows": True,
                "showDots": True,
                "infiniteLoop": True,
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(create_res.status_code, 201)
        self.assertEqual(create_res["Cache-Control"], "no-store")
        slider_id = create_res.data["id"]
        self.assertEqual(create_res.data["key"], "home-hero-slider")

        # Duplicate key is rejected
        dup_res = self.client.post(
            "/api/admin/sliders/",
            {"name": "Duplicate", "key": "home-hero-slider"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(dup_res.status_code, 422)

        # Add two slides
        s1_res = self.client.post(
            f"/api/admin/sliders/{slider_id}/slides",
            {
                "eyebrow": "New arrivals",
                "title": "Fresh Linen Drop",
                "subtitle": "Breathable summer essentials",
                "ctaLabel": "Shop now",
                "ctaUrl": "/shop?sort=newest",
                "backdropColor": "#cbd5cf",
                "active": True,
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(s1_res.status_code, 201)
        slide1_id = s1_res.data["slides"][0]["id"]

        s2_res = self.client.post(
            f"/api/admin/sliders/{slider_id}/slides",
            {
                "eyebrow": "Festive edit",
                "title": "Silk Kurtis Sale",
                "ctaLabel": "Explore",
                "ctaUrl": "/shop?category=ethnic",
                "backdropColor": "#eed3d6",
                "active": True,
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(s2_res.status_code, 201)
        self.assertEqual(len(s2_res.data["slides"]), 2)
        slide2_id = s2_res.data["slides"][1]["id"]

        # Draft slider is NOT returned publicly
        pub_draft = self.client.get("/api/sliders/placement?placement=home_hero_slider")
        self.assertEqual(pub_draft.status_code, 200)
        self.assertIsNone(pub_draft.data["slider"])

        # Reorder slide 2 up -> becomes order 1
        reorder_res = self.client.post(
            f"/api/admin/sliders/{slider_id}/slides/reorder",
            {"index": 1, "direction": "up"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(reorder_res.status_code, 200)
        self.assertEqual(reorder_res.data["slides"][0]["id"], slide2_id)
        self.assertEqual(reorder_res.data["slides"][0]["order"], 1)
        self.assertEqual(reorder_res.data["slides"][1]["id"], slide1_id)
        self.assertEqual(reorder_res.data["slides"][1]["order"], 2)

        # Pause slide 1 (currently at index 1)
        toggle_slide_res = self.client.post(
            f"/api/admin/sliders/{slider_id}/slides/{slide1_id}/toggle",
            **self.auth_headers,
        )
        self.assertEqual(toggle_slide_res.status_code, 200)

        # Publish slider via toggle
        toggle_slider_res = self.client.post(
            f"/api/admin/sliders/{slider_id}/toggle",
            **self.auth_headers,
        )
        self.assertEqual(toggle_slider_res.status_code, 200)
        self.assertEqual(toggle_slider_res.data["status"], "published")

        # Public placement returns published slider with ONLY active slide2
        pub_live = self.client.get("/api/sliders/placement?placement=home_hero_slider")
        self.assertEqual(pub_live.status_code, 200)
        self.assertIsNotNone(pub_live.data["slider"])
        self.assertEqual(pub_live.data["slider"]["key"], "home-hero-slider")
        self.assertEqual(len(pub_live.data["slider"]["slides"]), 1)
        self.assertEqual(pub_live.data["slider"]["slides"][0]["id"], slide2_id)

        # Update slide 2
        upd_slide_res = self.client.patch(
            f"/api/admin/sliders/{slider_id}/slides/{slide2_id}",
            {
                "eyebrow": "Updated",
                "title": "Silk Kurtis Updated",
                "ctaLabel": "Buy now",
                "ctaUrl": "/shop",
                "backdropColor": "#fae8cd",
                "active": True,
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(upd_slide_res.status_code, 200)
        self.assertEqual(upd_slide_res.data["slides"][0]["title"], "Silk Kurtis Updated")

        # List with summary counts
        list_res = self.client.get("/api/admin/sliders/", **self.auth_headers)
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(list_res.data["summary"]["totalSliders"], 1)
        self.assertEqual(list_res.data["summary"]["publishedSliders"], 1)
        self.assertEqual(list_res.data["summary"]["totalSlides"], 2)
        self.assertEqual(list_res.data["summary"]["activeSlides"], 1)

        # Delete slide 2 and confirm order compaction
        del_slide_res = self.client.delete(
            f"/api/admin/sliders/{slider_id}/slides/{slide2_id}",
            **self.auth_headers,
        )
        self.assertEqual(del_slide_res.status_code, 200)
        self.assertEqual(len(del_slide_res.data["slides"]), 1)
        self.assertEqual(del_slide_res.data["slides"][0]["order"], 1)

        # Delete slider cascades slides
        del_slider_res = self.client.delete(
            f"/api/admin/sliders/{slider_id}",
            **self.auth_headers,
        )
        self.assertEqual(del_slider_res.status_code, 200)
        self.assertTrue(del_slider_res.data["deleted"])
        self.assertEqual(Slider.objects.count(), 0)
        self.assertEqual(Slide.objects.count(), 0)
        self.assertTrue(AdminActivityLog.objects.filter(category="sliders").exists())

    def test_validation_blocks_unsafe_urls_colors_and_spoofed_images(self):
        slider_res = self.client.post(
            "/api/admin/sliders/",
            {"name": "Promo Slider", "placement": "shop_promo_slider", "status": "published"},
            format="json",
            **self.auth_headers,
        )
        slider_id = slider_res.data["id"]

        # Unsafe CTA URL blocked
        bad_cta = self.client.post(
            f"/api/admin/sliders/{slider_id}/slides",
            {"title": "Bad CTA", "ctaUrl": "javascript:alert(1)"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bad_cta.status_code, 422)

        # Protocol-relative image URL blocked
        bad_img = self.client.post(
            f"/api/admin/sliders/{slider_id}/slides",
            {"title": "Bad Img", "imageUrl": "//evil.example/banner.png"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bad_img.status_code, 422)

        # Invalid hex color blocked
        bad_color = self.client.post(
            f"/api/admin/sliders/{slider_id}/slides",
            {"title": "Bad Color", "backdropColor": "red;background:url(x)"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bad_color.status_code, 422)

        # Spoofed SVG upload blocked
        svg_file = SimpleUploadedFile(
            "evil.png",
            b"<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
            content_type="image/png",
        )
        bad_upload = self.client.post(
            "/api/admin/sliders/upload-image",
            {"image": svg_file},
            format="multipart",
            **self.auth_headers,
        )
        self.assertEqual(bad_upload.status_code, 422)

        # Valid PNG upload succeeds and serves safely with nosniff
        png_file = SimpleUploadedFile("hero.png", VALID_PNG_BYTES, content_type="image/png")
        good_upload = self.client.post(
            "/api/admin/sliders/upload-image",
            {"image": png_file},
            format="multipart",
            **self.auth_headers,
        )
        self.assertEqual(good_upload.status_code, 201)
        media_url = good_upload.data["url"]
        self.assertTrue(media_url.startswith("/api/sliders/media/"))

        served = self.client.get(media_url)
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served["Content-Type"], "image/png")
        self.assertEqual(served["X-Content-Type-Options"], "nosniff")
