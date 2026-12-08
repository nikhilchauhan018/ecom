"""End-to-end API, validation, revision, system-page, and upload tests for CMS Pages."""

from __future__ import annotations

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.pages.models import CmsPage

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\x0bIDATx\x9cc\x00"
    b"\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _sample_payload(**overrides):
    base = {
        "name": "About Cloth Ceiling",
        "slug": "about-cloth-ceiling",
        "description": "Our story and craft.",
        "status": "published",
        "template": "default",
        "imageUrl": "https://cdn.example.com/about.jpg",
        "blocks": [
            {"id": "b1", "type": "heading", "text": "Crafted in India", "level": 2},
            {"id": "b2", "type": "text", "text": "Breathable natural fabrics."},
            {"id": "b3", "type": "sizeGuide", "title": "Size Chart", "unit": "cm"},
        ],
        "faqs": [
            {
                "id": "f1",
                "question": "How long does shipping take?",
                "answer": "Usually 3 to 5 business days.",
            }
        ],
        "seoTitle": "About Us | Cloth Ceiling",
        "seoDescription": "Learn how we craft our garments.",
        "noindex": False,
        "showInHeader": True,
        "showInFooter": True,
    }
    base.update(overrides)
    return base


class CmsPagesApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        session = claim_store_owner(
            name="Nikhil Chauhan",
            email="owner@clothceiling.in",
            password="OwnerPassword123!",
            client_ip="127.0.0.1",
        )
        self.headers = {"HTTP_AUTHORIZATION": f"Bearer {session.token}"}

    def test_admin_endpoints_require_authentication(self):
        self.assertEqual(self.client.get("/api/admin/pages/").status_code, 401)
        self.assertEqual(
            self.client.post("/api/admin/pages/", _sample_payload(), format="json").status_code,
            401,
        )

    def test_crud_filters_revisions_restore_and_public_storefront(self):
        created = self.client.post(
            "/api/admin/pages/",
            _sample_payload(),
            format="json",
            **self.headers,
        )
        self.assertEqual(created.status_code, 201)
        page = created.json()
        page_id = page["id"]
        self.assertEqual(page["slug"], "about-cloth-ceiling")
        self.assertFalse(page["isSystem"])

        # Create a draft page too
        draft = self.client.post(
            "/api/admin/pages/",
            _sample_payload(
                name="Lookbook Draft",
                slug="lookbook-draft",
                status="draft",
                template="full-width",
            ),
            format="json",
            **self.headers,
        )
        self.assertEqual(draft.status_code, 201)

        # Admin list filtering & page clamping
        listed = self.client.get(
            "/api/admin/pages/?search=cloth&status=published&template=default&page=99&pageSize=10",
            **self.headers,
        ).json()
        self.assertEqual(listed["total"], 1)
        self.assertEqual(listed["page"], 1)
        self.assertEqual(listed["items"][0]["id"], page_id)

        # Public storefront returns published page only (hides draft)
        pub_list = self.client.get("/api/pages/").json()["items"]
        self.assertEqual([p["slug"] for p in pub_list], ["about-cloth-ceiling"])

        pub_ok = self.client.get("/api/pages/about-cloth-ceiling")
        self.assertEqual(pub_ok.status_code, 200)
        self.assertEqual(pub_ok.json()["name"], "About Cloth Ceiling")

        pub_draft = self.client.get("/api/pages/lookbook-draft")
        self.assertEqual(pub_draft.status_code, 404)

        # Update creates a second revision; restoring reverts content cleanly
        updated = self.client.patch(
            f"/api/admin/pages/{page_id}",
            _sample_payload(name="About Cloth Ceiling v2"),
            format="json",
            **self.headers,
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["name"], "About Cloth Ceiling v2")

        revs = self.client.get(f"/api/admin/pages/{page_id}/revisions", **self.headers).json()[
            "items"
        ]
        self.assertEqual(len(revs), 2)
        self.assertEqual(revs[0]["author"], "Nikhil Chauhan")
        oldest_rev_id = revs[-1]["id"]

        restored = self.client.post(
            f"/api/admin/pages/{page_id}/revisions/{oldest_rev_id}/restore",
            {},
            format="json",
            **self.headers,
        )
        self.assertEqual(restored.status_code, 200)
        self.assertEqual(restored.json()["name"], "About Cloth Ceiling")

        revs_after = self.client.get(
            f"/api/admin/pages/{page_id}/revisions", **self.headers
        ).json()["items"]
        self.assertEqual(len(revs_after), 3)

    def test_validation_reserved_slugs_duplicates_and_unsafe_urls(self):
        reserved = self.client.post(
            "/api/admin/pages/",
            _sample_payload(slug="checkout"),
            format="json",
            **self.headers,
        )
        self.assertEqual(reserved.status_code, 422)
        self.assertEqual(reserved.json()["code"], "VALIDATION")
        self.assertIn("slug", reserved.json()["fieldErrors"])

        unsafe_img = self.client.post(
            "/api/admin/pages/",
            _sample_payload(imageUrl="javascript:alert(1)"),
            format="json",
            **self.headers,
        )
        self.assertEqual(unsafe_img.status_code, 422)
        self.assertIn("imageUrl", unsafe_img.json()["fieldErrors"])

        first = self.client.post(
            "/api/admin/pages/",
            _sample_payload(slug="shipping-info"),
            format="json",
            **self.headers,
        )
        self.assertEqual(first.status_code, 201)

        dup = self.client.post(
            "/api/admin/pages/",
            _sample_payload(slug="shipping-info"),
            format="json",
            **self.headers,
        )
        self.assertEqual(dup.status_code, 409)
        self.assertEqual(dup.json()["code"], "CONFLICT")
        self.assertIn("slug", dup.json()["fieldErrors"])

    def test_system_page_protection_and_bulk_actions(self):
        sys_page = CmsPage.objects.create(
            name="Privacy policy",
            slug="privacy-policy",
            status="published",
            template="default",
            is_system=True,
        )
        normal = self.client.post(
            "/api/admin/pages/",
            _sample_payload(name="Careers", slug="careers", status="draft"),
            format="json",
            **self.headers,
        ).json()

        # Cannot change system page slug
        slug_locked = self.client.patch(
            f"/api/admin/pages/{sys_page.id}",
            _sample_payload(name="Privacy policy", slug="privacy-new"),
            format="json",
            **self.headers,
        )
        self.assertEqual(slug_locked.status_code, 403)
        self.assertEqual(slug_locked.json()["code"], "FORBIDDEN")

        # Cannot delete system page
        del_sys = self.client.delete(f"/api/admin/pages/{sys_page.id}", **self.headers)
        self.assertEqual(del_sys.status_code, 403)

        # Bulk status updates only changed rows and rejects invalid ID lists
        bad_bulk = self.client.post(
            "/api/admin/pages/bulk-status",
            {"ids": [], "status": "published"},
            format="json",
            **self.headers,
        )
        self.assertEqual(bad_bulk.status_code, 422)

        ok_bulk = self.client.post(
            "/api/admin/pages/bulk-status",
            {"ids": [sys_page.id, normal["id"]], "status": "published"},
            format="json",
            **self.headers,
        )
        self.assertEqual(ok_bulk.status_code, 200)
        self.assertEqual(ok_bulk.json()["updated"], 1)

        # Bulk delete skips system page and deletes normal page
        bulk_del = self.client.post(
            "/api/admin/pages/bulk-delete",
            {"ids": [sys_page.id, normal["id"]]},
            format="json",
            **self.headers,
        )
        self.assertEqual(bulk_del.status_code, 200)
        self.assertEqual(bulk_del.json(), {"deleted": 1, "skipped": 1})
        self.assertTrue(CmsPage.objects.filter(id=sys_page.id).exists())
        self.assertFalse(CmsPage.objects.filter(id=normal["id"]).exists())

    def test_image_upload_validates_magic_bytes_and_serves_media(self):
        fake_svg = SimpleUploadedFile(
            "evil.png",
            b"<svg onload=alert(1)></svg>",
            content_type="image/png",
        )
        rejected = self.client.post(
            "/api/admin/pages/upload-image",
            {"image": fake_svg},
            format="multipart",
            **self.headers,
        )
        self.assertEqual(rejected.status_code, 422)

        real_png = SimpleUploadedFile(
            "hero.png",
            VALID_PNG_BYTES,
            content_type="image/png",
        )
        uploaded = self.client.post(
            "/api/admin/pages/upload-image",
            {"image": real_png},
            format="multipart",
            **self.headers,
        )
        self.assertEqual(uploaded.status_code, 201)
        media_url = uploaded.json()["url"]
        self.assertTrue(media_url.startswith("/api/pages/media/"))

        # Uploaded URL is accepted on page creation and serves binary PNG safely
        created = self.client.post(
            "/api/admin/pages/",
            _sample_payload(slug="with-media", imageUrl=media_url),
            format="json",
            **self.headers,
        )
        self.assertEqual(created.status_code, 201)

        served = self.client.get(media_url)
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served["Content-Type"], "image/png")
        self.assertEqual(served["X-Content-Type-Options"], "nosniff")
