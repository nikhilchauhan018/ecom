"""PostgreSQL models for Customer Contact Messages and Support Settings."""

from __future__ import annotations

from django.db import models

from apps.common.models import UUIDTimeStampedModel


class ContactStatus(models.TextChoices):
    UNREAD = "unread", "Unread"
    READ = "read", "Read"
    REPLIED = "replied", "Replied"
    RESOLVED = "resolved", "Resolved"
    SPAM = "spam", "Spam"


class ContactTopic(models.TextChoices):
    ORDER_ISSUE = "order_issue", "Order & Delivery"
    RETURN_REFUND = "return_refund", "Return & Refund"
    PRODUCT_QUERY = "product_query", "Product & Sizing"
    PAYMENT_BILLING = "payment_billing", "Payment & Billing"
    BULK_WHOLESALE = "bulk_wholesale", "Bulk / Wholesale"
    GENERAL = "general", "General Inquiry"


class ContactPriority(models.TextChoices):
    HIGH = "high", "High"
    NORMAL = "normal", "Normal"
    LOW = "low", "Low"


class ContactMessage(UUIDTimeStampedModel):
    """Customer inquiry ticket submitted via storefront contact forms."""

    ticket_seq = models.PositiveIntegerField(unique=True, db_index=True)
    code = models.CharField(max_length=24, unique=True, db_index=True)
    name = models.CharField(max_length=100)
    email = models.EmailField(max_length=140, db_index=True)
    phone = models.CharField(max_length=32, blank=True, default="")
    topic = models.CharField(
        max_length=24,
        choices=ContactTopic.choices,
        default=ContactTopic.GENERAL,
        db_index=True,
    )
    order_number = models.CharField(max_length=40, blank=True, default="")
    order_id_ref = models.CharField(max_length=64, blank=True, default="")
    subject = models.CharField(max_length=160)
    message = models.TextField(max_length=2500)
    priority = models.CharField(
        max_length=16,
        choices=ContactPriority.choices,
        default=ContactPriority.NORMAL,
        db_index=True,
    )
    status = models.CharField(
        max_length=16,
        choices=ContactStatus.choices,
        default=ContactStatus.UNREAD,
        db_index=True,
    )
    replies = models.JSONField(default=list, blank=True)
    notes = models.JSONField(default=list, blank=True)
    source_ip = models.CharField(max_length=64, blank=True, default="")

    class Meta:
        db_table = "contact_messages"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "created_at"], name="idx_contact_status_created"),
            models.Index(fields=["priority", "status"], name="idx_contact_priority_status"),
            models.Index(fields=["topic", "created_at"], name="idx_contact_topic_created"),
        ]

    def __str__(self) -> str:
        return f"{self.code} · {self.name} ({self.status})"


class ContactSettings(UUIDTimeStampedModel):
    """Singleton store support channel configuration and auto-reply settings."""

    singleton_key = models.CharField(max_length=32, unique=True, default="default")
    support_email = models.EmailField(max_length=140, blank=True, default="")
    phone = models.CharField(max_length=40, blank=True, default="")
    whatsapp = models.CharField(max_length=40, blank=True, default="")
    business_hours = models.CharField(
        max_length=160,
        blank=True,
        default="Mon–Sat, 10:00 AM – 7:00 PM",
    )
    response_sla = models.CharField(
        max_length=120,
        blank=True,
        default="Within 24 hours",
    )
    address = models.TextField(max_length=500, blank=True, default="")
    auto_reply_enabled = models.BooleanField(default=True)
    auto_reply_message = models.TextField(
        max_length=1200,
        blank=True,
        default=(
            "Thank you for contacting us. Our support team has received your inquiry "
            "and will reply shortly."
        ),
    )

    class Meta:
        db_table = "contact_settings"

    def __str__(self) -> str:
        return f"ContactSettings({self.support_email or 'unconfigured'})"
