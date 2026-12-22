"""PostgreSQL models for Newsletter Subscribers, Email Campaigns, and Signup Settings."""

from __future__ import annotations

from django.db import models
from django.utils import timezone

from apps.common.models import UUIDTimeStampedModel


class SubscriberStatus(models.TextChoices):
    SUBSCRIBED = "subscribed", "Subscribed"
    PENDING = "pending", "Pending"
    UNSUBSCRIBED = "unsubscribed", "Unsubscribed"
    BOUNCED = "bounced", "Bounced"


class SubscriberSource(models.TextChoices):
    FOOTER_FORM = "footer_form", "Footer Form"
    CHECKOUT_OPTIN = "checkout_optin", "Checkout Opt-in"
    WELCOME_POPUP = "welcome_popup", "Welcome Popup"
    MANUAL_IMPORT = "manual_import", "Manual / Admin"


PUBLIC_SUBSCRIBER_SOURCES = {
    SubscriberSource.FOOTER_FORM,
    SubscriberSource.CHECKOUT_OPTIN,
    SubscriberSource.WELCOME_POPUP,
}


class CampaignStatus(models.TextChoices):
    DRAFT = "draft", "Draft"
    SCHEDULED = "scheduled", "Scheduled"
    SENT = "sent", "Sent"


class AudienceSegment(models.TextChoices):
    ALL_ACTIVE = "all_active", "All Active Subscribers"
    CHECKOUT_BUYERS = "checkout_buyers", "Checkout Buyers"
    VIP_TAG = "vip_tag", "VIP & Repeat Shoppers"
    RECENT_30D = "recent_30d", "New Subscribers (30 days)"


class NewsletterSubscriber(UUIDTimeStampedModel):
    """Email newsletter subscriber."""

    email = models.EmailField(max_length=160, unique=True, db_index=True)
    name = models.CharField(max_length=80, blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=SubscriberStatus.choices,
        default=SubscriberStatus.SUBSCRIBED,
        db_index=True,
    )
    source = models.CharField(
        max_length=24,
        choices=SubscriberSource.choices,
        default=SubscriberSource.FOOTER_FORM,
        db_index=True,
    )
    tags = models.JSONField(default=list, blank=True)
    subscribed_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "newsletter_subscribers"
        ordering = ["-subscribed_at", "-created_at"]

    def __str__(self) -> str:
        return f"{self.email} ({self.status})"


class NewsletterCampaign(UUIDTimeStampedModel):
    """Promotional or announcement email campaign."""

    subject = models.CharField(max_length=140)
    preview_text = models.CharField(max_length=180, blank=True, default="")
    segment = models.CharField(
        max_length=24,
        choices=AudienceSegment.choices,
        default=AudienceSegment.ALL_ACTIVE,
    )
    body = models.TextField(max_length=10000)
    cta_label = models.CharField(max_length=40, blank=True, default="")
    cta_url = models.CharField(max_length=300, blank=True, default="")
    coupon_code = models.CharField(max_length=24, blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=CampaignStatus.choices,
        default=CampaignStatus.DRAFT,
        db_index=True,
    )
    recipients_count = models.PositiveIntegerField(default=0)
    opened_count = models.PositiveIntegerField(default=0)
    clicked_count = models.PositiveIntegerField(default=0)
    sent_at = models.DateTimeField(null=True, blank=True)
    scheduled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "newsletter_campaigns"
        ordering = ["-updated_at", "-created_at"]

    def __str__(self) -> str:
        return f"{self.subject} ({self.status})"


class NewsletterSettings(UUIDTimeStampedModel):
    """Singleton storefront newsletter signup & sender configuration."""

    singleton_key = models.CharField(max_length=32, unique=True, default="default")
    sender_name = models.CharField(max_length=80, default="Store Newsletter")
    reply_to_email = models.EmailField(max_length=160, default="support@example.com")
    signup_heading = models.CharField(max_length=120, default="Stay in the loop")
    signup_subtitle = models.CharField(
        max_length=280,
        blank=True,
        default="Follow our seasonal releases and subscriber-only edits.",
    )
    welcome_discount_code = models.CharField(max_length=24, blank=True, default="")
    double_opt_in = models.BooleanField(default=False)
    send_welcome_email = models.BooleanField(default=True)
    checkout_opt_in_default = models.BooleanField(default=False)
    footer_address = models.CharField(max_length=240, blank=True, default="")

    class Meta:
        db_table = "newsletter_settings"

    def __str__(self) -> str:
        return f"NewsletterSettings ({self.sender_name})"
