"""Unit tests for Discounts, Reviews, and Shipping sections."""

from __future__ import annotations

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner


class DiscountsReviewsShippingTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        session = claim_store_owner(
            name="Store Owner",
            email="owner@clothceiling.in",
            password="OwnerPassword123!",
            client_ip="127.0.0.1",
        )
        self.headers = {"HTTP_AUTHORIZATION": f"Bearer {session.token}"}

    def test_discounts_crud_public_validate_and_usage_limit(self):
        created = self.client.post(
            "/api/admin/ecommerce/discounts",
            {
                "code": "welcome10",
                "name": "Welcome Offer",
                "type": "percentage",
                "value": 10,
                "status": "active",
                "usageLimit": 1,
            },
            format="json",
            **self.headers,
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["code"], "WELCOME10")

        # Public validation works without admin token
        val = self.client.post(
            "/api/ecommerce/discounts/validate",
            {"code": "welcome10", "subtotal": 2000},
            format="json",
        )
        self.assertEqual(val.status_code, 200)
        self.assertTrue(val.json()["valid"])
        self.assertEqual(val.json()["discountAmount"], 200)

        # First redemption succeeds, second is blocked at usageLimit=1
        first = self.client.post(
            "/api/ecommerce/discounts/redeem",
            {"code": "WELCOME10"},
            format="json",
        )
        self.assertEqual(first.status_code, 200)
        self.assertEqual(first.json()["usageCount"], 1)

        second = self.client.post(
            "/api/ecommerce/discounts/redeem",
            {"code": "WELCOME10"},
            format="json",
        )
        self.assertEqual(second.status_code, 409)

    def test_reviews_public_submission_and_admin_moderation(self):
        submitted = self.client.post(
            "/api/ecommerce/reviews",
            {
                "productId": "prod-linen-shirt",
                "productName": "Linen Shirt",
                "customerName": "Rohan Kapoor",
                "customerEmail": "rohan@example.com",
                "rating": 5,
                "title": "Great breathable weave",
                "body": "Wore this all day in Delhi heat and it stayed crisp and cool.",
            },
            format="json",
        )
        self.assertEqual(submitted.status_code, 201)
        review_id = submitted.json()["id"]
        self.assertEqual(submitted.json()["status"], "pending")

        # Pending review is NOT public until approved by admin
        pub_before = self.client.get("/api/ecommerce/reviews?productId=prod-linen-shirt").json()[
            "data"
        ]
        self.assertEqual(len(pub_before), 0)

        # Admin publishes review
        approved = self.client.patch(
            f"/api/admin/ecommerce/reviews/{review_id}",
            {"status": "published"},
            format="json",
            **self.headers,
        )
        self.assertEqual(approved.status_code, 200)

        pub_after = self.client.get("/api/ecommerce/reviews?productId=prod-linen-shirt").json()[
            "data"
        ]
        self.assertEqual(len(pub_after), 1)

    def test_shipping_zones_and_methods_crud(self):
        zone_resp = self.client.post(
            "/api/admin/ecommerce/shipping/zones",
            {"name": "Domestic", "regions": ["Delhi", "Mumbai", "Bengaluru"]},
            format="json",
            **self.headers,
        )
        self.assertEqual(zone_resp.status_code, 201)
        zone_id = zone_resp.json()["id"]

        method_resp = self.client.post(
            "/api/admin/ecommerce/shipping/methods",
            {
                "name": "Standard Delivery",
                "zoneId": zone_id,
                "carrier": "BlueDart",
                "deliveryTime": "3-5 business days",
                "price": 80,
                "status": "active",
            },
            format="json",
            **self.headers,
        )
        self.assertEqual(method_resp.status_code, 201)
        self.assertEqual(method_resp.json()["zoneName"], "Domestic")

        listed = self.client.get("/api/admin/ecommerce/shipping/methods", **self.headers).json()
        self.assertEqual(listed["meta"]["total"], 1)

        # Malformed UUID query param must return empty list cleanly rather than 500
        bad_zone = self.client.get(
            "/api/admin/ecommerce/shipping/methods?zoneId=not-a-uuid", **self.headers
        )
        self.assertEqual(bad_zone.status_code, 200)
        self.assertEqual(bad_zone.json()["data"], [])
