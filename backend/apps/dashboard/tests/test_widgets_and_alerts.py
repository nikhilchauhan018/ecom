"""Unit tests for Section 2: Per-Admin Widget Preferences, Notifications, and Activity Logs."""

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.admin_auth.models import AdminRole
from apps.admin_auth.services import (
    claim_store_owner,
    issue_staff_invite,
    register_invited_staff,
)
from apps.dashboard.models import (
    ActivityActorType,
    AdminNotification,
    NotificationCategory,
    NotificationSeverity,
)
from apps.dashboard.services import get_dashboard_summary, record_admin_activity


class WidgetsNotificationsActivityTests(TestCase):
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
        self.owner_headers = {"HTTP_AUTHORIZATION": f"Bearer {self.owner_session.token}"}

        # Create a second invited staff admin to verify preference isolation
        invite_res = issue_staff_invite(
            owner=self.owner_session.admin,
            email="manager@clothceiling.com",
            role=AdminRole.MANAGER,
        )
        self.staff_session = register_invited_staff(
            name="Store Manager",
            email="manager@clothceiling.com",
            password="ManagerPassword123",  # noqa: S106
            invite_code=invite_res.invite_code,
            client_ip="127.0.0.1",
            user_agent="pytest",
        )
        self.staff_headers = {"HTTP_AUTHORIZATION": f"Bearer {self.staff_session.token}"}

    def test_widget_preferences_are_isolated_per_admin_and_validate_keys(self) -> None:
        initial = self.client.get("/api/admin/dashboard/widgets", **self.owner_headers)
        self.assertEqual(initial.status_code, 200)
        self.assertEqual(
            initial.json(),
            {"hiddenWidgets": [], "defaultReportRange": "30d"},
        )

        updated = self.client.patch(
            "/api/admin/dashboard/widgets",
            {"hiddenWidgets": ["modules", "security", "modules"], "defaultReportRange": "90d"},
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(
            updated.json(),
            {"hiddenWidgets": ["modules", "security"], "defaultReportRange": "90d"},
        )

        # Staff admin still sees their own untouched defaults
        staff_prefs = self.client.get("/api/admin/dashboard/widgets", **self.staff_headers)
        self.assertEqual(staff_prefs.status_code, 200)
        self.assertEqual(
            staff_prefs.json(),
            {"hiddenWidgets": [], "defaultReportRange": "30d"},
        )

        # Invalid widget key rejected with 422
        invalid = self.client.patch(
            "/api/admin/dashboard/widgets",
            {"hiddenWidgets": ["nonExistentWidget"]},
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(invalid.status_code, 422)
        self.assertIn("Unknown widget key", invalid.json()["error"])

    def test_notifications_filter_mark_read_and_bust_dashboard_cache(self) -> None:
        alert_1 = AdminNotification.objects.create(
            text="Review waiting approval #1",
            category=NotificationCategory.REVIEW,
            severity=NotificationSeverity.INFO,
            is_read=False,
        )
        AdminNotification.objects.create(
            text="High-value COD order #9001",
            category=NotificationCategory.ORDER,
            severity=NotificationSeverity.WARNING,
            amount_inr=12500,
            is_read=False,
        )

        # Warm summary cache -> pending reviews should be 1
        summary_before = get_dashboard_summary()
        self.assertEqual(summary_before["tiles"][3]["value"], 1)

        listed = self.client.get(
            "/api/admin/dashboard/notifications?unread=true",
            **self.owner_headers,
        )
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.json()["unreadCount"], 2)
        self.assertEqual(len(listed.json()["items"]), 2)

        # Mark the review notification read -> should invalidate dashboard cache
        mark_one = self.client.post(
            "/api/admin/dashboard/notifications/mark-read",
            {"ids": [str(alert_1.id)]},
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(mark_one.status_code, 200)
        self.assertEqual(mark_one.json()["updated"], 1)

        summary_after = get_dashboard_summary()
        self.assertEqual(summary_after["tiles"][3]["value"], 0)

        # Mark all remaining alerts read
        mark_all = self.client.post(
            "/api/admin/dashboard/notifications/mark-read",
            {"all": True},
            format="json",
            **self.owner_headers,
        )
        self.assertEqual(mark_all.status_code, 200)
        self.assertEqual(mark_all.json()["updated"], 1)

        unread_after = self.client.get(
            "/api/admin/dashboard/notifications?unread=true",
            **self.owner_headers,
        )
        self.assertEqual(unread_after.json()["unreadCount"], 0)
        self.assertEqual(unread_after.json()["items"], [])

    def test_activity_log_records_and_filters_by_category(self) -> None:
        record_admin_activity(
            actor_type=ActivityActorType.OWNER,
            action_text="Created staff invite for manager@clothceiling.com",
            category="auth",
        )
        record_admin_activity(
            actor_type=ActivityActorType.STAFF,
            action_text="Marked order #1042 packed",
            reference_code="#1042",
            amount_inr=3499,
            category="orders",
        )

        all_logs = self.client.get("/api/admin/dashboard/activity", **self.owner_headers)
        self.assertEqual(all_logs.status_code, 200)
        # 3 automatic auth logs from setUp (owner claim, invite, staff activation) + 2 added above
        self.assertEqual(all_logs.json()["total"], 5)

        auth_logs = self.client.get(
            "/api/admin/dashboard/activity?category=auth",
            **self.owner_headers,
        )
        self.assertEqual(auth_logs.status_code, 200)
        self.assertEqual(auth_logs.json()["total"], 4)
        self.assertEqual(auth_logs.json()["items"][0]["category"], "auth")

        order_logs = self.client.get(
            "/api/admin/dashboard/activity?category=orders",
            **self.owner_headers,
        )
        self.assertEqual(order_logs.status_code, 200)
        self.assertEqual(order_logs.json()["total"], 1)
        self.assertEqual(order_logs.json()["items"][0]["ref"], "#1042")
