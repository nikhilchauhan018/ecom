"""Throttled Public Storefront Ecommerce API routes (/api/ecommerce/*)."""

from django.urls import re_path

from apps.ecommerce.sections.discounts import PublicDiscountRedeemView, PublicDiscountValidateView
from apps.ecommerce.sections.reviews import PublicReviewsView

urlpatterns = [
    re_path(
        r"^discounts/validate/?$",
        PublicDiscountValidateView.as_view(),
        name="public-discount-validate",
    ),
    re_path(
        r"^discounts/redeem/?$",
        PublicDiscountRedeemView.as_view(),
        name="public-discount-redeem",
    ),
    re_path(r"^reviews/?$", PublicReviewsView.as_view(), name="public-reviews"),
]
