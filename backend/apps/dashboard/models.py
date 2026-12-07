"""PostgreSQL models for Dashboard Analytics, Audit Trail, Alerts, and Widget Preferences."""

from __future__ import annotations

from django.db import models
from django.utils import timezone

from apps.admin_auth.models import AdminUser
from apps.common.models import UUIDTimeStampedModel


class ActivityActorType(models.TextChoices):
    OWNER = "owner", "Owner"
    STAFF = "staff", "Staff"
    SYSTEM = "system", "System"


class AdminActivityLog(UUIDTimeStampedModel):
    """Immutable audit log of admin and system operational events."""

    actor_type = models.CharField(
        max_length=16,
        choices=ActivityActorType.choices,
        default=ActivityActorType.SYSTEM,
        db_index=True,
    )
    actor_admin = models.ForeignKey(
        AdminUser,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="activity_logs",
    )
    action_text = models.CharField(max_length=180)
    reference_code = models.CharField(max_length=40, blank=True, default="")
    amount_inr = models.PositiveIntegerField(null=True, blank=True)
    category = models.CharField(max_length=32, default="general", db_index=True)

    class Meta:
        db_table = "admin_activity_logs"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"[{self.actor_type}] {self.action_text}"


class NotificationSeverity(models.TextChoices):
    INFO = "info", "Info"
    WARNING = "warning", "Warning"
    CRITICAL = "critical", "Critical"


class NotificationCategory(models.TextChoices):
    ORDER = "order", "Order"
    PAYMENT = "payment", "Payment"
    RETURN = "return", "Return"
    REVIEW = "review", "Review"
    SECURITY = "security", "Security"


class AdminNotification(UUIDTimeStampedModel):
    """Operational store alerts shown in Dashboard and Notifications center."""

    text = models.CharField(max_length=200)
    category = models.CharField(
        max_length=24,
        choices=NotificationCategory.choices,
        default=NotificationCategory.ORDER,
        db_index=True,
    )
    severity = models.CharField(
        max_length=16,
        choices=NotificationSeverity.choices,
        default=NotificationSeverity.INFO,
    )
    amount_inr = models.PositiveIntegerField(null=True, blank=True)
    reference_code = models.CharField(max_length=40, blank=True, default="")
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "admin_notifications"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.text} (read={self.is_read})"


class AdminDashboardPreference(UUIDTimeStampedModel):
    """Per-admin dashboard widget visibility and default analytics range."""

    admin_user = models.OneToOneField(
        AdminUser,
        on_delete=models.CASCADE,
        related_name="dashboard_preference",
    )
    hidden_widgets = models.JSONField(default=list, blank=True)
    default_report_range = models.CharField(max_length=8, default="30d")

    class Meta:
        db_table = "admin_dashboard_preferences"

    def __str__(self) -> str:
        return f"DashboardPreference({self.admin_user.email})"


class OrderMetricStatus(models.TextChoices):
    PENDING = "pending", "Pending"
    CONFIRMED = "confirmed", "Confirmed"
    PACKED = "packed", "Packed"
    SHIPPED = "shipped", "Shipped"
    OUT_FOR_DELIVERY = "out_for_delivery", "Out for delivery"
    DELIVERED = "delivered", "Delivered"
    CANCELLED = "cancelled", "Cancelled"
    RETURNED = "returned", "Returned"


class SalesMetricEntry(UUIDTimeStampedModel):
    """Indexed order-level sales ledger powering fast Dashboard & Sales Report SQL queries."""

    order_number = models.PositiveIntegerField(unique=True, db_index=True)
    customer_name = models.CharField(max_length=100)
    customer_email = models.EmailField(max_length=140, db_index=True)
    primary_product_name = models.CharField(max_length=140)
    primary_category = models.CharField(max_length=60, db_index=True)
    items_count = models.PositiveIntegerField(default=1)
    subtotal_inr = models.PositiveIntegerField(default=0)
    discount_inr = models.PositiveIntegerField(default=0)
    total_inr = models.PositiveIntegerField(default=0)
    payment_method = models.CharField(max_length=32, default="UPI", db_index=True)
    status = models.CharField(
        max_length=24,
        choices=OrderMetricStatus.choices,
        default=OrderMetricStatus.PENDING,
        db_index=True,
    )
    return_requested = models.BooleanField(default=False, db_index=True)
    occurred_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "dashboard_sales_metrics"
        ordering = ["-occurred_at"]
        indexes = [
            models.Index(fields=["occurred_at", "status"], name="idx_sales_occurred_status"),
            models.Index(fields=["primary_category", "occurred_at"], name="idx_sales_cat_occurred"),
        ]

    def __str__(self) -> str:
        return f"Order #{self.order_number} ({self.status} · INR {self.total_inr})"
