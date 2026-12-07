"""Unit tests for Section 2: Dashboard Summary KPIs, Security Overview, and Redis Caching."""

from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.admin_auth.services import claim_store_owner
from apps.dashboard.models import (
    ActivityActorType,
    AdminActivityLog,
    AdminNotification,
    NotificationCategory,
    NotificationSeverity,
    OrderMetricStatus,
    SalesMetricEntry,
)
from apps.dashboard.services import get_dashboard_summary


class DashboardSummaryTests(TestCase):
    def setUp(self) -> None:
        cache.clear()
        self.client = APIClient()
        self.owner_session = claim_store_owner(
            name="Nikhil Chauhan",
            email="owner@clothceiling.com",
            password="StrongPassword123",  # noqa: S106
            client_ip="127.0.0.1",
            user_agent="pytest",
        )
        self.auth_headers = {"HTTP_AUTHORIZATION": f"Bearer {self.owner_session.token}"}

    def test_summary_requires_admin_authentication(self) -> None:
        response = self.client.get("/api/admin/dashboard/summary")
        self.assertEqual(response.status_code, 401)
        self.assertEqual(response["Cache-Control"], "no-store")

    def test_summary_handles_empty_database_gracefully(self) -> None:
        response = self.client.get("/api/admin/dashboard/summary", **self.auth_headers)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "no-store")

        data = response.json()
        self.assertEqual(len(data["tiles"]), 4)
        self.assertEqual(data["tiles"][0]["value"], "₹0")
        self.assertEqual(data["tiles"][1]["value"], 0)
        self.assertEqual(len(data["salesByDay"]), 7)
        self.assertEqual(data["recentOrders"], [])
        self.assertEqual(data["topCategories"], [])
        self.assertEqual(data["security"]["access"][1]["value"], "Active")

    def test_summary_aggregates_live_orders_queues_alerts_and_audit(self) -> None:
        now = timezone.now()
        # Current 30d valid orders (total = 12,000)
        SalesMetricEntry.objects.create(
            order_number=1049,
            customer_name="Aarav Mehta",
            customer_email="aarav@example.com",
            primary_product_name="Linen Overshirt",
            primary_category="Shirts",
            items_count=2,
            subtotal_inr=4500,
            discount_inr=500,
            total_inr=4000,
            payment_method="COD",
            status=OrderMetricStatus.PENDING,
            occurred_at=now - timedelta(days=1),
        )
        SalesMetricEntry.objects.create(
            order_number=1050,
            customer_name="Priya Nair",
            customer_email="priya@example.com",
            primary_product_name="Silk Kurta Set",
            primary_category="Ethnic",
            items_count=1,
            subtotal_inr=8000,
            discount_inr=0,
            total_inr=8000,
            payment_method="UPI",
            status=OrderMetricStatus.DELIVERED,
            occurred_at=now - timedelta(days=2),
        )
        # Cancelled order should be excluded from gross revenue
        SalesMetricEntry.objects.create(
            order_number=1051,
            customer_name="Rohan Kapoor",
            customer_email="rohan@example.com",
            primary_product_name="Denim Jacket",
            primary_category="Outerwear",
            items_count=1,
            subtotal_inr=5000,
            discount_inr=0,
            total_inr=5000,
            payment_method="Card",
            status=OrderMetricStatus.CANCELLED,
            return_requested=True,
            occurred_at=now - timedelta(days=1),
        )
        # Previous 30d valid order (total = 6,000 -> +100% revenue delta)
        SalesMetricEntry.objects.create(
            order_number=1010,
            customer_name="Meera Joshi",
            customer_email="meera@example.com",
            primary_product_name="Cotton Tee",
            primary_category="Shirts",
            items_count=3,
            subtotal_inr=6000,
            discount_inr=0,
            total_inr=6000,
            payment_method="UPI",
            status=OrderMetricStatus.DELIVERED,
            occurred_at=now - timedelta(days=40),
        )

        AdminNotification.objects.create(
            text="New 5-star review waiting for approval",
            category=NotificationCategory.REVIEW,
            severity=NotificationSeverity.INFO,
            is_read=False,
        )
        AdminActivityLog.objects.create(
            actor_type=ActivityActorType.OWNER,
            action_text="Updated winter collection pricing",
            reference_code="#1050",
            amount_inr=8000,
            category="catalog",
        )

        response = self.client.get("/api/admin/dashboard/summary", **self.auth_headers)
        self.assertEqual(response.status_code, 200)
        data = response.json()

        self.assertEqual(data["tiles"][0]["value"], "₹12.0K")
        self.assertEqual(data["tiles"][0]["delta"], "+100%")
        self.assertEqual(data["tiles"][1]["value"], 3)
        self.assertEqual(data["tiles"][2]["value"], 2)
        self.assertEqual(data["tiles"][3]["value"], 1)

        todo_map = {item["label"]: item["count"] for item in data["todo"]}
        self.assertEqual(todo_map["Orders to pack"], 1)
        self.assertEqual(todo_map["COD orders to confirm"], 1)
        self.assertEqual(todo_map["Returns to review"], 1)
        self.assertEqual(todo_map["Reviews to approve"], 1)

        self.assertEqual(len(data["recentOrders"]), 4)
        self.assertEqual(data["activity"][0]["ref"], "#1050")
        self.assertEqual(data["notifications"][0]["isRead"], False)
        self.assertEqual(data["topCategories"][0]["name"], "Shirts")

    def test_summary_uses_redis_cache_and_manual_refresh_invalidates_it(self) -> None:
        now = timezone.now()
        SalesMetricEntry.objects.create(
            order_number=2001,
            customer_name="Dev Shah",
            customer_email="dev@example.com",
            primary_product_name="Oxford Shirt",
            primary_category="Shirts",
            items_count=1,
            subtotal_inr=2500,
            discount_inr=0,
            total_inr=2500,
            payment_method="UPI",
            status=OrderMetricStatus.DELIVERED,
            occurred_at=now,
        )

        # First call warms Redis cache
        first = get_dashboard_summary()
        self.assertEqual(first["tiles"][0]["value"], "₹2,500")

        # Second call hits Redis with zero database queries
        with self.assertNumQueries(0):
            second = get_dashboard_summary()
        self.assertEqual(second["tiles"][0]["value"], "₹2,500")

        # Insert a new order directly into DB, then bust cache via API endpoint
        SalesMetricEntry.objects.create(
            order_number=2002,
            customer_name="Ananya Rao",
            customer_email="ananya@example.com",
            primary_product_name="Wool Blazer",
            primary_category="Outerwear",
            items_count=1,
            subtotal_inr=7500,
            discount_inr=0,
            total_inr=7500,
            payment_method="Card",
            status=OrderMetricStatus.DELIVERED,
            occurred_at=now,
        )

        refresh = self.client.post("/api/admin/dashboard/cache/refresh", **self.auth_headers)
        self.assertEqual(refresh.status_code, 200)
        self.assertTrue(refresh.json()["ok"])

        refreshed = self.client.get("/api/admin/dashboard/summary", **self.auth_headers)
        self.assertEqual(refreshed.status_code, 200)
        self.assertEqual(refreshed.json()["tiles"][0]["value"], "₹10.0K")
