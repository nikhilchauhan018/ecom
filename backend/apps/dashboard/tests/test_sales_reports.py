"""Unit tests for Section 2: Sales Reports range filtering, revenue math, and caching."""

from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.dashboard.models import OrderMetricStatus, SalesMetricEntry
from apps.dashboard.services import get_sales_report


class SalesReportTests(TestCase):
    def setUp(self) -> None:
        cache.clear()
        self.client = APIClient()
        session = claim_store_owner(
            name="Nikhil Chauhan",
            email="owner@clothceiling.com",
            password="StrongPassword123",  # noqa: S106
            client_ip="127.0.0.1",
            user_agent="pytest",
        )
        self.auth_headers = {"HTTP_AUTHORIZATION": f"Bearer {session.token}"}

        now = timezone.now()
        # Inside 7d window — valid
        SalesMetricEntry.objects.create(
            order_number=3001,
            customer_name="Kabir Sen",
            customer_email="kabir@example.com",
            primary_product_name="Linen Shirt",
            primary_category="Shirts",
            items_count=2,
            subtotal_inr=3400,
            discount_inr=400,
            total_inr=3000,
            payment_method="UPI",
            status=OrderMetricStatus.DELIVERED,
            occurred_at=now - timedelta(days=1),
        )
        # Inside 7d window — cancelled (excluded from revenue, included in order count/status)
        SalesMetricEntry.objects.create(
            order_number=3002,
            customer_name="Neha Verma",
            customer_email="neha@example.com",
            primary_product_name="Silk Scarf",
            primary_category="Accessories",
            items_count=1,
            subtotal_inr=2000,
            discount_inr=0,
            total_inr=2000,
            payment_method="COD",
            status=OrderMetricStatus.CANCELLED,
            occurred_at=now - timedelta(days=2),
        )
        # Inside 30d window (outside 7d) — valid
        SalesMetricEntry.objects.create(
            order_number=3003,
            customer_name="Riya Das",
            customer_email="riya@example.com",
            primary_product_name="Chino Trousers",
            primary_category="Trousers",
            items_count=1,
            subtotal_inr=5000,
            discount_inr=0,
            total_inr=5000,
            payment_method="Card",
            status=OrderMetricStatus.SHIPPED,
            occurred_at=now - timedelta(days=15),
        )
        # Outside 90d window (only in 'all') — valid
        SalesMetricEntry.objects.create(
            order_number=3004,
            customer_name="Vikram Gill",
            customer_email="vikram@example.com",
            primary_product_name="Winter Trench",
            primary_category="Outerwear",
            items_count=1,
            subtotal_inr=9000,
            discount_inr=1000,
            total_inr=8000,
            payment_method="UPI",
            status=OrderMetricStatus.DELIVERED,
            occurred_at=now - timedelta(days=110),
        )

    def test_report_7d_excludes_cancelled_from_revenue_and_caps_daily_series(self) -> None:
        response = self.client.get("/api/admin/dashboard/reports?range=7d", **self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()

        self.assertEqual(data["range"], "7d")
        self.assertEqual(data["summary"]["revenue"], 3000)
        self.assertEqual(data["summary"]["orders"], 2)
        self.assertEqual(data["summary"]["averageOrderValue"], 3000)
        self.assertEqual(data["summary"]["items"], 2)
        self.assertEqual(data["summary"]["discounts"], 400)
        self.assertEqual(len(data["dailySales"]), 7)
        self.assertEqual(data["topProducts"][0]["name"], "Linen Shirt")
        self.assertEqual(data["categories"], [{"label": "Shirts", "value": 3000}])

    def test_report_30d_and_all_ranges_aggregate_correctly(self) -> None:
        res_30 = self.client.get("/api/admin/dashboard/reports?range=30d", **self.auth_headers)
        self.assertEqual(res_30.status_code, 200)
        self.assertEqual(res_30.json()["summary"]["revenue"], 8000)
        self.assertEqual(res_30.json()["summary"]["averageOrderValue"], 4000)
        self.assertEqual(len(res_30.json()["dailySales"]), 30)

        res_all = self.client.get("/api/admin/dashboard/reports?range=all", **self.auth_headers)
        self.assertEqual(res_all.status_code, 200)
        self.assertEqual(res_all.json()["summary"]["revenue"], 16000)
        self.assertEqual(res_all.json()["summary"]["orders"], 4)
        self.assertLessEqual(len(res_all.json()["dailySales"]), 90)

    def test_invalid_range_returns_422(self) -> None:
        response = self.client.get("/api/admin/dashboard/reports?range=999d", **self.auth_headers)
        self.assertEqual(response.status_code, 422)
        self.assertIn("7d, 30d, 90d, all", response.json()["error"])

    def test_report_uses_redis_cache_on_repeated_requests(self) -> None:
        first = get_sales_report("30d")
        self.assertEqual(first["summary"]["revenue"], 8000)

        with self.assertNumQueries(0):
            second = get_sales_report("30d")
        self.assertEqual(second["summary"]["revenue"], 8000)
