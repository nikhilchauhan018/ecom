"""End-to-end API, validation, term-protection, storefront, and upload tests for Blog."""

from __future__ import annotations

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\x0bIDATx\x9cc\x00"
    b"\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _sample_post(category_id=None, tag_ids=None, **overrides):
    base = {
        "title": "Care Guide for Linen Shirts",
        "slug": "care-guide-for-linen-shirts",
        "excerpt": "How to wash, dry, and press breathable linen.",
        "status": "published",
        "categoryId": category_id,
        "tagIds": tag_ids or [],
        "imageUrl": "https://cdn.example.com/linen-guide.jpg",
        "blocks": [
            {"id": "b1", "type": "heading", "text": "Cold water wash", "level": 2},
            {"id": "b2", "type": "text", "text": "Use gentle detergent and air dry in shade."},
            {
                "id": "b3",
                "type": "quote",
                "text": "Good linen gets softer with every wash.",
                "cite": "Cloth Ceiling Studio",
            },
        ],
        "seoTitle": "Linen Shirt Care | Cloth Ceiling",
        "seoDescription": "Simple washing and care rules for pure linen.",
        "noindex": False,
    }
    base.update(overrides)
    return base


class BlogApiTests(TestCase):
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

    def test_admin_blog_endpoints_require_authentication(self):
        self.assertEqual(self.client.get("/api/admin/blog/posts").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/blog/terms/category").status_code, 401)
        self.assertEqual(
            self.client.post("/api/admin/blog/posts", _sample_post(), format="json").status_code,
            401,
        )

    def test_terms_posts_crud_counts_and_storefront_isolation(self):
        cat = self.client.post(
            "/api/admin/blog/terms/category",
            {"name": "Care tips", "slug": "care-tips", "description": "Fabric maintenance guides"},
            format="json",
            **self.headers,
        )
        self.assertEqual(cat.status_code, 201)
        cat_id = cat.json()["id"]

        # Same slug allowed across different term kinds (category vs tag)
        tag = self.client.post(
            "/api/admin/blog/terms/tag",
            {"name": "Care tips", "slug": "care-tips", "description": ""},
            format="json",
            **self.headers,
        )
        self.assertEqual(tag.status_code, 201)
        tag_id = tag.json()["id"]

        # Duplicate slug within same kind rejected with 409 CONFLICT
        dup_cat = self.client.post(
            "/api/admin/blog/terms/category",
            {"name": "Care Tips 2", "slug": "care-tips", "description": ""},
            format="json",
            **self.headers,
        )
        self.assertEqual(dup_cat.status_code, 409)
        self.assertEqual(dup_cat.json()["code"], "CONFLICT")

        # Create published post & draft post
        pub = self.client.post(
            "/api/admin/blog/posts",
            _sample_post(category_id=cat_id, tag_ids=[tag_id]),
            format="json",
            **self.headers,
        )
        self.assertEqual(pub.status_code, 201)
        pub_data = pub.json()
        self.assertEqual(pub_data["author"], "Nikhil Chauhan")
        self.assertIsNotNone(pub_data["publishedAt"])

        draft = self.client.post(
            "/api/admin/blog/posts",
            _sample_post(
                title="Studio Preview",
                slug="studio-preview",
                status="draft",
                category_id=cat_id,
            ),
            format="json",
            **self.headers,
        )
        self.assertEqual(draft.status_code, 201)
        self.assertIsNone(draft.json()["publishedAt"])

        # Admin sees both posts; category postCount is 2
        admin_cats = self.client.get("/api/admin/blog/terms/category", **self.headers).json()[
            "items"
        ]
        self.assertEqual(admin_cats[0]["postCount"], 2)

        # Cannot delete category or tag while referenced by posts
        blocked = self.client.delete(f"/api/admin/blog/terms/category/{cat_id}", **self.headers)
        self.assertEqual(blocked.status_code, 409)
        self.assertEqual(blocked.json()["code"], "CONFLICT")

        # Public storefront sees published post only and published postCount == 1
        pub_list = self.client.get("/api/blog/posts").json()
        self.assertEqual(pub_list["total"], 1)
        self.assertEqual(pub_list["items"][0]["slug"], "care-guide-for-linen-shirts")

        pub_cats = self.client.get("/api/blog/terms/category").json()["items"]
        self.assertEqual(pub_cats[0]["postCount"], 1)

        self.assertEqual(
            self.client.get("/api/blog/posts/care-guide-for-linen-shirts").status_code, 200
        )
        self.assertEqual(self.client.get("/api/blog/posts/studio-preview").status_code, 404)

        # Updating draft to published sets publishedAt permanently
        draft_id = draft.json()["id"]
        published_now = self.client.patch(
            f"/api/admin/blog/posts/{draft_id}",
            _sample_post(title="Studio Preview Live", slug="studio-preview", status="published"),
            format="json",
            **self.headers,
        )
        self.assertEqual(published_now.status_code, 200)
        first_pub_at = published_now.json()["publishedAt"]
        self.assertIsNotNone(first_pub_at)

        # Moving back to draft preserves first publishedAt timestamp
        moved_back = self.client.patch(
            f"/api/admin/blog/posts/{draft_id}",
            _sample_post(title="Studio Preview Live", slug="studio-preview", status="draft"),
            format="json",
            **self.headers,
        )
        self.assertEqual(moved_back.json()["publishedAt"], first_pub_at)

        # Deleting posts unblocks category deletion
        self.assertEqual(
            self.client.delete(
                f"/api/admin/blog/posts/{pub_data['id']}", **self.headers
            ).status_code,
            200,
        )
        self.assertEqual(
            self.client.delete(f"/api/admin/blog/posts/{draft_id}", **self.headers).status_code,
            200,
        )
        self.assertEqual(
            self.client.delete(
                f"/api/admin/blog/terms/category/{cat_id}", **self.headers
            ).status_code,
            200,
        )

    def test_validation_references_and_image_upload(self):
        # Missing category / tag references rejected cleanly with 422
        bad_refs = self.client.post(
            "/api/admin/blog/posts",
            _sample_post(category_id=999, tag_ids=[888]),
            format="json",
            **self.headers,
        )
        self.assertEqual(bad_refs.status_code, 422)
        self.assertIn("categoryId", bad_refs.json()["fieldErrors"])
        self.assertIn("tagIds", bad_refs.json()["fieldErrors"])

        # Unsafe image URL rejected with 422
        unsafe = self.client.post(
            "/api/admin/blog/posts",
            _sample_post(imageUrl="javascript:alert(1)"),
            format="json",
            **self.headers,
        )
        self.assertEqual(unsafe.status_code, 422)
        self.assertIn("imageUrl", unsafe.json()["fieldErrors"])

        # Fake SVG rejected; valid PNG uploaded and served safely
        fake_svg = SimpleUploadedFile(
            "bad.png", b"<svg onload=alert(1)></svg>", content_type="image/png"
        )
        self.assertEqual(
            self.client.post(
                "/api/admin/blog/upload-image",
                {"image": fake_svg},
                format="multipart",
                **self.headers,
            ).status_code,
            422,
        )

        real_png = SimpleUploadedFile("cover.png", VALID_PNG_BYTES, content_type="image/png")
        uploaded = self.client.post(
            "/api/admin/blog/upload-image",
            {"image": real_png},
            format="multipart",
            **self.headers,
        )
        self.assertEqual(uploaded.status_code, 201)
        media_url = uploaded.json()["url"]
        self.assertTrue(media_url.startswith("/api/blog/media/"))

        # Uploaded media URL works in both featured image and inline image block
        created = self.client.post(
            "/api/admin/blog/posts",
            _sample_post(
                slug="visual-lookbook",
                imageUrl=media_url,
                blocks=[{"id": "img1", "type": "image", "url": media_url, "alt": "Linen weave"}],
            ),
            format="json",
            **self.headers,
        )
        self.assertEqual(created.status_code, 201)

        served = self.client.get(media_url)
        self.assertEqual(served.status_code, 200)
        self.assertEqual(served["Content-Type"], "image/png")
        self.assertEqual(served["X-Content-Type-Options"], "nosniff")
