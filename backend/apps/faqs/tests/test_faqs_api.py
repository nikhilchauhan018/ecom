"""Integration and security tests for Admin & Public FAQs APIs."""

from __future__ import annotations

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.dashboard.models import AdminActivityLog
from apps.faqs.models import FaqCategory, FaqItem


class FaqsAPITests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.owner_session = claim_store_owner(
            name="FAQs Admin",
            email="faqs-owner@example.com",
            password="StrongPassword!123",
            client_ip="127.0.0.1",
        )
        self.auth_headers = {"HTTP_AUTHORIZATION": f"Bearer {self.owner_session.token}"}

    def _create_category(self, name="Shipping & Delivery", slug="", status="published"):
        payload = {
            "name": name,
            "description": f"Questions about {name.lower()}",
            "status": status,
        }
        if slug:
            payload["slug"] = slug
        return self.client.post(
            "/api/admin/faqs/categories",
            payload,
            format="json",
            **self.auth_headers,
        )

    def _create_faq(
        self,
        category_id: str,
        question: str = "How long does standard delivery take?",
        answer: str = (
            "Standard shipping takes 3 to 5 business days across India with full tracking."
        ),
        placements: list[str] | None = None,
        status: str = "published",
        featured: bool = False,
        include_in_schema: bool = True,
    ):
        return self.client.post(
            "/api/admin/faqs/",
            {
                "categoryId": category_id,
                "question": question,
                "answer": answer,
                "placements": placements if placements is not None else ["help_center"],
                "status": status,
                "featured": featured,
                "includeInSchema": include_in_schema,
            },
            format="json",
            **self.auth_headers,
        )

    def test_admin_endpoints_require_auth_while_public_faqs_stay_open(self):
        self.assertEqual(self.client.get("/api/admin/faqs/").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/faqs/categories").status_code, 401)
        self.assertEqual(
            self.client.post(
                "/api/admin/faqs/categories", {"name": "Orders"}, format="json"
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                "/api/admin/faqs/bulk-status", {"ids": ["x"], "status": "draft"}, format="json"
            ).status_code,
            401,
        )
        self.assertEqual(
            self.client.post(
                "/api/admin/faqs/bulk-delete", {"ids": ["x"]}, format="json"
            ).status_code,
            401,
        )

        pub = self.client.get("/api/faqs/")
        self.assertEqual(pub.status_code, 200)
        self.assertEqual(pub.data["data"], [])
        self.assertEqual(pub.data["allPublished"], [])
        self.assertEqual(pub.data["categories"], [])

        vote_missing = self.client.post(
            "/api/faqs/missing-id/vote", {"helpful": True}, format="json"
        )
        self.assertEqual(vote_missing.status_code, 404)
        self.assertEqual(vote_missing["Cache-Control"], "no-store")

    def test_category_crud_reorder_toggle_and_delete_protection(self):
        c1_res = self._create_category("Shipping & Delivery")
        self.assertEqual(c1_res.status_code, 201)
        self.assertEqual(c1_res["Cache-Control"], "no-store")
        c1_id = c1_res.data["id"]
        self.assertEqual(c1_res.data["slug"], "shipping-delivery")
        self.assertEqual(c1_res.data["order"], 1)

        # Duplicate slug rejected
        dup_res = self._create_category("Shipping Delivery", slug="shipping-delivery")
        self.assertEqual(dup_res.status_code, 422)

        c2_res = self._create_category("Returns & Refunds", status="draft")
        self.assertEqual(c2_res.status_code, 201)
        c2_id = c2_res.data["id"]
        self.assertEqual(c2_res.data["order"], 2)

        # Update category
        upd_res = self.client.patch(
            f"/api/admin/faqs/categories/{c2_id}",
            {
                "name": "Returns & Exchanges",
                "slug": "returns-exchanges",
                "description": "Easy 14-day return policy.",
                "status": "draft",
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(upd_res.status_code, 200)
        self.assertEqual(upd_res.data["name"], "Returns & Exchanges")

        # Toggle draft -> published
        tog_res = self.client.post(
            f"/api/admin/faqs/categories/{c2_id}/toggle",
            **self.auth_headers,
        )
        self.assertEqual(tog_res.status_code, 200)
        self.assertEqual(tog_res.data["status"], "published")

        # Reorder c2 up -> becomes #1
        reord_res = self.client.post(
            f"/api/admin/faqs/categories/{c2_id}/reorder",
            {"direction": "up"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(reord_res.status_code, 200)
        self.assertEqual(reord_res.data["data"][0]["id"], c2_id)
        self.assertEqual(reord_res.data["data"][0]["order"], 1)
        self.assertEqual(reord_res.data["data"][1]["id"], c1_id)
        self.assertEqual(reord_res.data["data"][1]["order"], 2)

        # Attach an FAQ to c1 -> deleting c1 must be blocked with 422
        faq_res = self._create_faq(c1_id)
        self.assertEqual(faq_res.status_code, 201)
        faq_id = faq_res.data["id"]

        blocked_del = self.client.delete(
            f"/api/admin/faqs/categories/{c1_id}",
            **self.auth_headers,
        )
        self.assertEqual(blocked_del.status_code, 422)
        self.assertIn("belong to it", blocked_del.data["error"])

        # List categories shows accurate faqCount and summary
        list_res = self.client.get("/api/admin/faqs/categories", **self.auth_headers)
        self.assertEqual(list_res.status_code, 200)
        self.assertEqual(list_res.data["summary"]["total"], 2)
        self.assertEqual(list_res.data["summary"]["published"], 2)
        self.assertEqual(list_res.data["summary"]["totalFaqs"], 1)
        counts_by_id = {row["id"]: row["faqCount"] for row in list_res.data["data"]}
        self.assertEqual(counts_by_id[c1_id], 1)
        self.assertEqual(counts_by_id[c2_id], 0)

        # Delete FAQ first, then deleting c1 succeeds
        self.assertEqual(
            self.client.delete(f"/api/admin/faqs/{faq_id}", **self.auth_headers).status_code,
            200,
        )
        ok_del = self.client.delete(
            f"/api/admin/faqs/categories/{c1_id}",
            **self.auth_headers,
        )
        self.assertEqual(ok_del.status_code, 200)
        self.assertEqual(ok_del.data["deleted"], c1_id)
        self.assertEqual(FaqCategory.objects.count(), 1)

    def test_faq_lifecycle_filters_sorting_bulk_actions_and_public_voting(self):
        shipping_id = self._create_category("Shipping", status="published").data["id"]
        payments_id = self._create_category("Payments", status="published").data["id"]
        draft_cat_id = self._create_category("Internal Drafts", status="draft").data["id"]

        f1 = self._create_faq(
            shipping_id,
            question="How do I track my shipment?",
            answer="Use the tracking link in your dispatch email or account orders page.",
            placements=["help_center", "product_page"],
            status="published",
            featured=True,
        ).data
        f2 = self._create_faq(
            payments_id,
            question="Is Cash on Delivery available nationwide?",
            answer="Yes, COD is supported on eligible pin codes for orders under Rs 15,000.",
            placements=["help_center", "checkout"],
            status="published",
        ).data
        f3 = self._create_faq(
            payments_id,
            question="When will my refund reflect in my bank?",
            answer="Prepaid refunds are processed within 3 to 5 business days of return pickup.",
            placements=["returns_page"],
            status="draft",
        ).data
        # Published FAQ inside a draft category must NOT leak to public storefront
        f4_hidden_cat = self._create_faq(
            draft_cat_id,
            question="Internal draft category question?",
            answer="This FAQ belongs to a draft category and stays hidden from shoppers.",
            placements=["help_center"],
            status="published",
        ).data

        # Public storefront returns only published FAQs inside published categories
        pub_all = self.client.get("/api/faqs/")
        self.assertEqual(pub_all.status_code, 200)
        pub_ids = [item["id"] for item in pub_all.data["allPublished"]]
        self.assertEqual(pub_ids, [f1["id"], f2["id"]])
        self.assertNotIn(f3["id"], pub_ids)
        self.assertNotIn(f4_hidden_cat["id"], pub_ids)
        self.assertEqual(len(pub_all.data["categories"]), 2)

        # Public placement filter
        pub_checkout = self.client.get("/api/faqs/?placement=checkout")
        self.assertEqual(pub_checkout.status_code, 200)
        self.assertEqual([item["id"] for item in pub_checkout.data["data"]], [f2["id"]])

        # Public helpfulness voting (atomic increment)
        v1 = self.client.post(f"/api/faqs/{f1['id']}/vote", {"helpful": True}, format="json")
        self.assertEqual(v1.status_code, 200)
        self.assertEqual(v1.data["helpfulYes"], 1)
        self.assertEqual(v1.data["helpfulNo"], 0)
        self.assertEqual(v1["Cache-Control"], "no-store")

        v2 = self.client.post(f"/api/faqs/{f1['id']}/vote", {"helpful": True}, format="json")
        self.assertEqual(v2.status_code, 200)
        self.assertEqual(v2.data["helpfulYes"], 2)

        v3 = self.client.post(f"/api/faqs/{f1['id']}/vote", {"helpful": False}, format="json")
        self.assertEqual(v3.status_code, 200)
        self.assertEqual(v3.data["helpfulNo"], 1)

        # Voting on draft FAQ or FAQ in draft category returns 404
        self.assertEqual(
            self.client.post(
                f"/api/faqs/{f3['id']}/vote", {"helpful": True}, format="json"
            ).status_code,
            404,
        )
        self.assertEqual(
            self.client.post(
                f"/api/faqs/{f4_hidden_cat['id']}/vote", {"helpful": True}, format="json"
            ).status_code,
            404,
        )

        # Admin list: search, category, placement, sort, pagination & summary metrics
        admin_list = self.client.get(
            "/api/admin/faqs/?sort=helpful&dir=desc&perPage=2&page=1", **self.auth_headers
        )
        self.assertEqual(admin_list.status_code, 200)
        self.assertEqual(admin_list["Cache-Control"], "no-store")
        self.assertEqual(admin_list.data["data"][0]["id"], f1["id"])
        self.assertEqual(admin_list.data["meta"]["total"], 4)
        self.assertEqual(admin_list.data["meta"]["totalPages"], 2)
        self.assertEqual(admin_list.data["summary"]["total"], 4)
        self.assertEqual(admin_list.data["summary"]["published"], 3)
        self.assertEqual(admin_list.data["summary"]["draft"], 1)
        self.assertEqual(admin_list.data["summary"]["featured"], 1)
        self.assertEqual(admin_list.data["summary"]["activeCategories"], 2)
        self.assertEqual(admin_list.data["summary"]["helpfulVotes"], 3)
        self.assertEqual(admin_list.data["summary"]["helpfulRate"], 67)

        filtered = self.client.get(
            f"/api/admin/faqs/?categoryId={payments_id}&placement=checkout&search=COD",
            **self.auth_headers,
        )
        self.assertEqual(filtered.status_code, 200)
        self.assertEqual([row["id"] for row in filtered.data["data"]], [f2["id"]])

        # Get single FAQ detail
        detail = self.client.get(f"/api/admin/faqs/{f1['id']}", **self.auth_headers)
        self.assertEqual(detail.status_code, 200)
        self.assertEqual(detail.data["faq"]["id"], f1["id"])
        self.assertEqual(len(detail.data["categories"]), 3)

        # Update FAQ
        patch_res = self.client.patch(
            f"/api/admin/faqs/{f2['id']}",
            {
                "categoryId": payments_id,
                "question": "Is Cash on Delivery available across India?",
                "answer": "COD is available on over 18,000 pin codes for orders under Rs 15,000.",
                "placements": ["help_center", "checkout", "product_page"],
                "order": 2,
                "featured": True,
                "includeInSchema": True,
                "status": "published",
            },
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertTrue(patch_res.data["featured"])
        self.assertIn("product_page", patch_res.data["placements"])

        # Reorder FAQ f2 up -> becomes #1
        reord_res = self.client.post(
            f"/api/admin/faqs/{f2['id']}/reorder",
            {"direction": "up"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(reord_res.status_code, 200)
        self.assertEqual(reord_res.data["data"][0]["id"], f2["id"])
        self.assertEqual(reord_res.data["data"][0]["order"], 1)

        # Toggle status
        tog_res = self.client.post(f"/api/admin/faqs/{f3['id']}/toggle", **self.auth_headers)
        self.assertEqual(tog_res.status_code, 200)
        self.assertEqual(tog_res.data["status"], "published")

        # Bulk status update
        bulk_st = self.client.post(
            "/api/admin/faqs/bulk-status",
            {"ids": [f1["id"], f2["id"]], "status": "draft"},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bulk_st.status_code, 200)
        self.assertEqual(bulk_st.data["updatedCount"], 2)
        self.assertEqual(bulk_st.data["status"], "draft")

        # Bulk delete
        bulk_del = self.client.post(
            "/api/admin/faqs/bulk-delete",
            {"ids": [f3["id"], f4_hidden_cat["id"]]},
            format="json",
            **self.auth_headers,
        )
        self.assertEqual(bulk_del.status_code, 200)
        self.assertEqual(bulk_del.data["deletedCount"], 2)
        self.assertEqual(FaqItem.objects.count(), 2)

        # Activity logs recorded for mutations
        self.assertGreaterEqual(AdminActivityLog.objects.count(), 8)

    def test_faq_validation_rejects_invalid_inputs(self):
        cat_id = self._create_category("Orders").data["id"]

        # Short question
        res_q = self._create_faq(cat_id, question="Hi?")
        self.assertEqual(res_q.status_code, 422)

        # Short answer
        res_a = self._create_faq(cat_id, answer="Too short.")
        self.assertEqual(res_a.status_code, 422)

        # Invalid placement
        res_p = self._create_faq(cat_id, placements=["nonexistent_slot"])
        self.assertEqual(res_p.status_code, 422)

        # Empty placements
        res_empty_p = self._create_faq(cat_id, placements=[])
        self.assertEqual(res_empty_p.status_code, 422)

        # Unknown category
        res_cat = self._create_faq("unknown-cat-id")
        self.assertEqual(res_cat.status_code, 422)
