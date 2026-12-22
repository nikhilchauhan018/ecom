"""API, security, upload verification, trash/restore, and safe serving tests for Media Library."""

from __future__ import annotations

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.media.models import MediaBinary

# Minimal valid 1x1 PNG bytes
VALID_PNG_1X1 = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR"
    b"\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
    b"\x00\x00\x00\x0bIDATx\x9cc\x60\x00\x02\x00\x00\x05\x00\x01\x0d\n-\xb4"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)
VALID_PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


class MediaLibraryApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.owner = claim_store_owner(
            name="Store Owner",
            email="media-owner@example.com",
            password="StrongPassword!123",
            client_ip="127.0.0.1",
        )
        self.auth = {"HTTP_AUTHORIZATION": f"Bearer {self.owner.token}"}

    def test_admin_media_endpoints_require_authentication(self):
        self.assertEqual(self.client.get("/api/admin/media/").status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/admin/media/folders", {"name": "Banners"}, format="json"
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                "/api/admin/media/items/from-url",
                {"url": "https://cdn.example.com/a.webp"},
                format="json",
            ).status_code,
            401,
        )

    def test_folder_lifecycle_duplicate_checks_and_cascading_trash_restore(self):
        root = self.client.post(
            "/api/admin/media/folders",
            {"name": "Campaigns", "parentId": None},
            format="json",
            **self.auth,
        )
        self.assertEqual(root.status_code, 201, root.content)
        root_id = root.json()["id"]

        # Duplicate sibling rejected & slashes rejected
        dup = self.client.post(
            "/api/admin/media/folders",
            {"name": "campaigns", "parentId": None},
            format="json",
            **self.auth,
        )
        self.assertEqual(dup.status_code, 422)
        slash = self.client.post(
            "/api/admin/media/folders",
            {"name": "Men/Shirts", "parentId": None},
            format="json",
            **self.auth,
        )
        self.assertEqual(slash.status_code, 422)

        sub = self.client.post(
            "/api/admin/media/folders",
            {"name": "Diwali", "parentId": root_id},
            format="json",
            **self.auth,
        )
        self.assertEqual(sub.status_code, 201)
        sub_id = sub.json()["id"]

        renamed = self.client.patch(
            f"/api/admin/media/folders/{sub_id}",
            {"name": "Festive 2026"},
            format="json",
            **self.auth,
        )
        self.assertEqual(renamed.status_code, 200)
        self.assertEqual(renamed.json()["name"], "Festive 2026")

        # Import asset inside child folder
        asset = self.client.post(
            "/api/admin/media/items/from-url",
            {
                "url": "https://cdn.example.com/hero.webp",
                "name": "hero.webp",
                "alt": "Festive hero",
                "folderId": sub_id,
            },
            format="json",
            **self.auth,
        )
        self.assertEqual(asset.status_code, 201, asset.content)
        asset_id = asset.json()["id"]

        # Trashing parent cascades to child folder and asset
        trashed = self.client.post(f"/api/admin/media/folders/{root_id}/trash", **self.auth)
        self.assertEqual(trashed.status_code, 200)
        trash_list = self.client.get("/api/admin/media/?viewScope=trash", **self.auth).json()
        self.assertEqual(len(trash_list["folders"]), 2)
        self.assertTrue(any(i["id"] == asset_id for i in trash_list["items"]))

        # Restoring child when parent is still trashed promotes child to root
        restored = self.client.post(f"/api/admin/media/folders/{sub_id}/restore", **self.auth)
        self.assertEqual(restored.status_code, 200)
        self.assertIsNone(restored.json()["parentId"])

        lib_list = self.client.get(
            f"/api/admin/media/?viewScope=library&folderId={sub_id}", **self.auth
        ).json()
        self.assertTrue(any(i["id"] == asset_id for i in lib_list["items"]))

        # Empty trash removes remaining trashed parent folder
        empty = self.client.post("/api/admin/media/trash/empty", **self.auth)
        self.assertEqual(empty.status_code, 200)
        after_empty = self.client.get("/api/admin/media/?viewScope=trash", **self.auth).json()
        self.assertEqual(len(after_empty["folders"]), 0)

    def test_upload_validates_magic_bytes_blocks_svg_and_sets_safe_headers(self):
        # 1. Valid PNG upload succeeds with extracted 1x1 dimensions
        png_file = SimpleUploadedFile("banner.png", VALID_PNG_1X1, content_type="image/png")
        up_ok = self.client.post(
            "/api/admin/media/items/upload",
            {"files": [png_file]},
            format="multipart",
            **self.auth,
        )
        self.assertEqual(up_ok.status_code, 201, up_ok.content)
        uploaded_png = up_ok.json()["uploaded"][0]
        self.assertEqual(uploaded_png["width"], 1)
        self.assertEqual(uploaded_png["height"], 1)
        self.assertEqual(uploaded_png["mimeType"], "image/png")

        # Serving PNG includes nosniff + sandbox CSP headers and inline display
        serve_png = self.client.get(uploaded_png["url"])
        self.assertEqual(serve_png.status_code, 200)
        self.assertEqual(serve_png["Content-Type"], "image/png")
        self.assertEqual(serve_png["X-Content-Type-Options"], "nosniff")
        self.assertIn("sandbox", serve_png["Content-Security-Policy"])
        self.assertNotIn("Content-Disposition", serve_png)

        # 2. Valid PDF upload succeeds, forced attachment download when served
        pdf_file = SimpleUploadedFile("size-guide.pdf", VALID_PDF, content_type="application/pdf")
        up_pdf = self.client.post(
            "/api/admin/media/items/upload",
            {"files": [pdf_file]},
            format="multipart",
            **self.auth,
        )
        self.assertEqual(up_pdf.status_code, 201, up_pdf.content)
        uploaded_pdf = up_pdf.json()["uploaded"][0]
        serve_pdf = self.client.get(uploaded_pdf["url"])
        self.assertEqual(serve_pdf.status_code, 200)
        self.assertEqual(serve_pdf["X-Content-Type-Options"], "nosniff")
        self.assertIn("attachment;", serve_pdf["Content-Disposition"])

        # 3. SVG upload and spoofed HTML-as-PNG are both rejected
        svg_file = SimpleUploadedFile(
            "xss.svg", b"<svg onload=alert(1)></svg>", content_type="image/svg+xml"
        )
        spoof_png = SimpleUploadedFile(
            "fake.png", b"<html><script>alert(1)</script></html>", content_type="image/png"
        )
        spoof_txt = SimpleUploadedFile(
            "evil.txt", b"<!doctype html><script>alert(1)</script>", content_type="text/plain"
        )
        for bad_file in (svg_file, spoof_png, spoof_txt):
            resp = self.client.post(
                "/api/admin/media/items/upload",
                {"files": [bad_file]},
                format="multipart",
                **self.auth,
            )
            self.assertEqual(resp.status_code, 422, bad_file.name)
            self.assertEqual(len(resp.json()["uploaded"]), 0)

        # 4. Unsafe URL imports blocked
        for bad_url in (
            "//evil.example/a.png",
            "javascript:alert(1)",
            "data:image/svg+xml,<svg/>",
        ):
            r = self.client.post(
                "/api/admin/media/items/from-url",
                {"url": bad_url},
                format="json",
                **self.auth,
            )
            self.assertEqual(r.status_code, 422, bad_url)

        # 5. Trashed binary asset is hidden from public file endpoint & permanent delete cleans DB
        self.client.post(
            "/api/admin/media/items/trash",
            {"ids": [uploaded_png["id"]]},
            format="json",
            **self.auth,
        )
        self.assertEqual(self.client.get(uploaded_png["url"]).status_code, 404)

        del_res = self.client.post(
            "/api/admin/media/items/delete",
            {"ids": [uploaded_png["id"], uploaded_pdf["id"]]},
            format="json",
            **self.auth,
        )
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(del_res.json()["deleted"], 2)
        self.assertEqual(MediaBinary.objects.count(), 0)

    def test_update_favorite_move_and_filter_media_items(self):
        fld = self.client.post(
            "/api/admin/media/folders", {"name": "Lookbook"}, format="json", **self.auth
        ).json()
        item = self.client.post(
            "/api/admin/media/items/from-url",
            {"url": "https://cdn.example.com/look-1.webp", "name": "look-1.webp"},
            format="json",
            **self.auth,
        ).json()

        upd = self.client.patch(
            f"/api/admin/media/items/{item['id']}",
            {"alt": "Autumn jacket", "tags": "autumn, linen, jacket"},
            format="json",
            **self.auth,
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["tags"], ["autumn", "linen", "jacket"])

        fav = self.client.post(f"/api/admin/media/items/{item['id']}/favorite", **self.auth)
        self.assertEqual(fav.status_code, 200)
        self.assertTrue(fav.json()["starred"])

        fav_list = self.client.get("/api/admin/media/?viewScope=favorites", **self.auth).json()
        self.assertEqual(len(fav_list["items"]), 1)

        moved = self.client.post(
            "/api/admin/media/items/move",
            {"ids": [item["id"]], "folderId": fld["id"]},
            format="json",
            **self.auth,
        )
        self.assertEqual(moved.status_code, 200)
        self.assertEqual(moved.json()["moved"], 1)

        in_fld = self.client.get(
            f"/api/admin/media/?viewScope=library&folderId={fld['id']}&search=autumn",
            **self.auth,
        ).json()
        self.assertEqual(len(in_fld["items"]), 1)
