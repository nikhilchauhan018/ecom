"""Public storefront URL routes for Payments & Checkout (/api/payments/*)."""

from django.urls import path

from apps.payments.views import (
    PublicCheckoutInitiateView,
    PublicPaymentMethodListView,
    PublicPayPalVerifyView,
    PublicRazorpayVerifyView,
    PublicStripeVerifyView,
)

urlpatterns = [
    path("methods", PublicPaymentMethodListView.as_view(), name="public-payment-methods"),
    path(
        "checkout/initiate", PublicCheckoutInitiateView.as_view(), name="public-checkout-initiate"
    ),
    path(
        "checkout/razorpay/verify",
        PublicRazorpayVerifyView.as_view(),
        name="public-checkout-razorpay-verify",
    ),
    path(
        "checkout/stripe/verify",
        PublicStripeVerifyView.as_view(),
        name="public-checkout-stripe-verify",
    ),
    path(
        "checkout/paypal/verify",
        PublicPayPalVerifyView.as_view(),
        name="public-checkout-paypal-verify",
    ),
]
