"""PostgreSQL models for Payment Methods and Payment Transactions."""

from __future__ import annotations

from decimal import Decimal

from django.db import models

from apps.common.models import UUIDTimeStampedModel


class PaymentMethodType(models.TextChoices):
    ONLINE = "online", "Online gateway"
    OFFLINE = "offline", "Offline / Manual"


class PaymentMethodMode(models.TextChoices):
    LIVE = "live", "Live"
    SANDBOX = "sandbox", "Sandbox / Test"


class TransactionStatus(models.TextChoices):
    COMPLETED = "completed", "Completed"
    PENDING = "pending", "Pending"
    FAILED = "failed", "Failed"
    REFUNDED = "refunded", "Refunded"
    PARTIALLY_REFUNDED = "partially_refunded", "Partially refunded"


class PaymentMethod(UUIDTimeStampedModel):
    """Store payment gateway or offline settlement configuration.

    Sensitive gateway credentials are stored exclusively in ``secret_config``
    (write-only, encrypted/signed at rest) and are NEVER serialized to API responses.
    """

    code = models.SlugField(max_length=64, unique=True, db_index=True)
    name = models.CharField(max_length=120)
    provider = models.CharField(max_length=120, blank=True, default="")
    docs_url = models.CharField(max_length=500, blank=True, default="")
    logo_url = models.TextField(blank=True, default="")
    method_type = models.CharField(
        max_length=16,
        choices=PaymentMethodType.choices,
        default=PaymentMethodType.ONLINE,
        db_index=True,
    )
    description = models.TextField(blank=True, default="")
    enabled = models.BooleanField(default=True, db_index=True)
    is_default = models.BooleanField(default=False, db_index=True)
    mode = models.CharField(
        max_length=16,
        choices=PaymentMethodMode.choices,
        default=PaymentMethodMode.LIVE,
    )
    fee_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=Decimal("0.00"),
    )
    fixed_fee = models.PositiveIntegerField(default=0)
    min_amount = models.PositiveIntegerField(default=0)
    max_amount = models.PositiveIntegerField(default=0)
    settlement_days = models.CharField(max_length=80, blank=True, default="1-2 business days")
    currencies = models.JSONField(default=list, blank=True)
    display_order = models.PositiveIntegerField(default=1, db_index=True)
    instructions = models.TextField(blank=True, default="")
    public_config = models.JSONField(default=dict, blank=True)
    secret_config = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = "payment_methods"
        ordering = ["display_order", "created_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class PaymentTransaction(UUIDTimeStampedModel):
    """Financial ledger entry for captured, pending, failed, and refunded payments."""

    txn_seq = models.PositiveIntegerField(unique=True, db_index=True)
    code = models.CharField(max_length=32, unique=True, db_index=True)
    charge_id = models.CharField(max_length=80, blank=True, default="", db_index=True)
    order = models.ForeignKey(
        "ecommerce.Order",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payment_transactions",
    )
    order_number = models.CharField(max_length=40, blank=True, default="", db_index=True)
    customer_name = models.CharField(max_length=120, blank=True, default="")
    customer_email = models.EmailField(max_length=140, blank=True, default="", db_index=True)
    customer_phone = models.CharField(max_length=32, blank=True, default="")
    payment_method_code = models.CharField(max_length=64, default="cod", db_index=True)
    payment_method_label = models.CharField(max_length=120, default="Cash on delivery (COD)")
    currency = models.CharField(max_length=8, default="INR")
    amount = models.PositiveIntegerField(default=0)
    fee = models.PositiveIntegerField(default=0)
    refunded_amount = models.PositiveIntegerField(default=0)
    net_amount = models.PositiveIntegerField(default=0)
    status = models.CharField(
        max_length=24,
        choices=TransactionStatus.choices,
        default=TransactionStatus.PENDING,
        db_index=True,
    )
    gateway_message = models.CharField(max_length=255, blank=True, default="")
    refunds = models.JSONField(default=list, blank=True)
    history = models.JSONField(default=list, blank=True)

    class Meta:
        db_table = "payment_transactions"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "-created_at"]),
            models.Index(fields=["payment_method_code", "-created_at"]),
        ]

    def __str__(self) -> str:
        return f"{self.code} ({self.status})"
