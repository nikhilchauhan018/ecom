"""Public storefront URL routes for Payments (/api/payments/*)."""

from django.urls import path

from apps.payments.views import PublicPaymentMethodListView

urlpatterns = [
    path("methods", PublicPaymentMethodListView.as_view(), name="public-payment-methods"),
]
