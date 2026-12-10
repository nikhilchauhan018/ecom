"""DRF request serializers for Payments admin APIs."""

from __future__ import annotations

from rest_framework import serializers

from apps.payments.models import PaymentMethodMode, PaymentMethodType, TransactionStatus

MAX_BULK_TRANSACTIONS = 200
VALID_CURRENCIES = {"INR", "USD", "EUR", "GBP", "AED", "CAD", "AUD", "SGD"}


class PaymentMethodCreateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=1, max_length=120, trim_whitespace=True)
    code = serializers.CharField(required=False, allow_blank=True, max_length=64, default="")
    provider = serializers.CharField(required=False, allow_blank=True, max_length=120, default="")
    docsUrl = serializers.CharField(required=False, allow_blank=True, max_length=500, default="")
    logoUrl = serializers.CharField(
        required=False, allow_blank=True, max_length=700_000, default=""
    )
    type = serializers.ChoiceField(
        choices=PaymentMethodType.choices,
        required=False,
        default=PaymentMethodType.ONLINE,
    )
    description = serializers.CharField(
        required=False, allow_blank=True, max_length=1000, default=""
    )
    enabled = serializers.BooleanField(required=False, default=True)
    isDefault = serializers.BooleanField(required=False, default=False)
    mode = serializers.ChoiceField(
        choices=PaymentMethodMode.choices,
        required=False,
        default=PaymentMethodMode.LIVE,
    )
    feePercent = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=0,
        max_value=100,
        required=False,
        default=0,
    )
    fixedFee = serializers.IntegerField(
        min_value=0, max_value=10_000_000, required=False, default=0
    )
    minAmount = serializers.IntegerField(
        min_value=0, max_value=100_000_000, required=False, default=0
    )
    maxAmount = serializers.IntegerField(
        min_value=0, max_value=100_000_000, required=False, default=0
    )
    settlementDays = serializers.CharField(
        required=False, allow_blank=True, max_length=80, default="1-2 business days"
    )
    currencies = serializers.ListField(
        child=serializers.CharField(min_length=3, max_length=8),
        required=False,
        default=list,
    )
    displayOrder = serializers.IntegerField(min_value=1, max_value=9999, required=False)
    instructions = serializers.CharField(
        required=False, allow_blank=True, max_length=2000, default=""
    )
    config = serializers.DictField(required=False, default=dict)


class PaymentMethodUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=1, max_length=120, trim_whitespace=True, required=False)
    provider = serializers.CharField(required=False, allow_blank=True, max_length=120)
    docsUrl = serializers.CharField(required=False, allow_blank=True, max_length=500)
    logoUrl = serializers.CharField(required=False, allow_blank=True, max_length=700_000)
    type = serializers.ChoiceField(choices=PaymentMethodType.choices, required=False)
    description = serializers.CharField(required=False, allow_blank=True, max_length=1000)
    enabled = serializers.BooleanField(required=False)
    isDefault = serializers.BooleanField(required=False)
    mode = serializers.ChoiceField(choices=PaymentMethodMode.choices, required=False)
    feePercent = serializers.DecimalField(
        max_digits=5,
        decimal_places=2,
        min_value=0,
        max_value=100,
        required=False,
    )
    fixedFee = serializers.IntegerField(min_value=0, max_value=10_000_000, required=False)
    minAmount = serializers.IntegerField(min_value=0, max_value=100_000_000, required=False)
    maxAmount = serializers.IntegerField(min_value=0, max_value=100_000_000, required=False)
    settlementDays = serializers.CharField(required=False, allow_blank=True, max_length=80)
    currencies = serializers.ListField(
        child=serializers.CharField(min_length=3, max_length=8),
        required=False,
    )
    displayOrder = serializers.IntegerField(min_value=1, max_value=9999, required=False)
    instructions = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    config = serializers.DictField(required=False)


class TransactionCreateSerializer(serializers.Serializer):
    orderId = serializers.UUIDField(required=False, allow_null=True)
    orderNumber = serializers.CharField(required=False, allow_blank=True, max_length=40, default="")
    chargeId = serializers.CharField(required=False, allow_blank=True, max_length=80, default="")
    customer = serializers.DictField(required=False, default=dict)
    paymentMethod = serializers.DictField(required=False, default=dict)
    currency = serializers.CharField(required=False, max_length=8, default="INR")
    amount = serializers.IntegerField(min_value=0, max_value=100_000_000)
    fee = serializers.IntegerField(min_value=0, max_value=10_000_000, required=False)
    status = serializers.ChoiceField(
        choices=TransactionStatus.choices,
        required=False,
        default=TransactionStatus.PENDING,
    )
    gatewayMessage = serializers.CharField(
        required=False, allow_blank=True, max_length=255, default=""
    )


class TransactionStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=TransactionStatus.choices)
    note = serializers.CharField(required=False, allow_blank=True, max_length=500, default="")


class TransactionRefundSerializer(serializers.Serializer):
    amount = serializers.IntegerField(min_value=1, max_value=100_000_000)
    reason = serializers.CharField(required=False, allow_blank=True, max_length=500, default="")


class TransactionBulkStatusSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(min_length=1, max_length=64),
        min_length=1,
        max_length=MAX_BULK_TRANSACTIONS,
    )
    status = serializers.ChoiceField(choices=TransactionStatus.choices)


class TransactionBulkDeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(min_length=1, max_length=64),
        min_length=1,
        max_length=MAX_BULK_TRANSACTIONS,
    )


class StorefrontCheckoutItemSerializer(serializers.Serializer):
    productId = serializers.CharField(required=False, allow_blank=True, max_length=80, default="")
    name = serializers.CharField(min_length=1, max_length=140, trim_whitespace=True)
    variant = serializers.CharField(required=False, allow_blank=True, max_length=120, default="")
    sku = serializers.CharField(required=False, allow_blank=True, max_length=80, default="")
    image = serializers.CharField(required=False, allow_blank=True, max_length=500, default="")
    qty = serializers.IntegerField(min_value=1, max_value=99, default=1)
    unitPrice = serializers.FloatField(min_value=0, max_value=10_000_000, required=False)
    price = serializers.FloatField(min_value=0, max_value=10_000_000, required=False)


class StorefrontCheckoutInitiateSerializer(serializers.Serializer):
    paymentMethodCode = serializers.CharField(min_length=1, max_length=64, trim_whitespace=True)
    items = StorefrontCheckoutItemSerializer(many=True, min_length=1, max_length=50)
    customer = serializers.DictField(required=False, default=dict)
    shippingAddress = serializers.DictField(required=False, default=dict)
    couponCode = serializers.CharField(required=False, allow_blank=True, max_length=40, default="")
    shipping = serializers.IntegerField(min_value=0, max_value=100_000, required=False, default=0)
    currency = serializers.CharField(required=False, allow_blank=True, max_length=8, default="INR")
    deliveryEstimate = serializers.CharField(
        required=False, allow_blank=True, max_length=80, default="3-5 business days"
    )
    paymentReference = serializers.CharField(
        required=False, allow_blank=True, max_length=120, default=""
    )
    returnOrigin = serializers.CharField(
        required=False, allow_blank=True, max_length=300, default=""
    )


class RazorpayVerifySerializer(serializers.Serializer):
    orderId = serializers.CharField(min_length=1, max_length=64, trim_whitespace=True)
    razorpay_order_id = serializers.CharField(min_length=1, max_length=80, trim_whitespace=True)
    razorpay_payment_id = serializers.CharField(min_length=1, max_length=80, trim_whitespace=True)
    razorpay_signature = serializers.CharField(min_length=1, max_length=256, trim_whitespace=True)


class StripeVerifySerializer(serializers.Serializer):
    orderId = serializers.CharField(min_length=1, max_length=64, trim_whitespace=True)
    sessionId = serializers.CharField(min_length=1, max_length=140, trim_whitespace=True)


class PayPalVerifySerializer(serializers.Serializer):
    orderId = serializers.CharField(min_length=1, max_length=64, trim_whitespace=True)
    paypalOrderId = serializers.CharField(min_length=1, max_length=64, trim_whitespace=True)
