"""Admin URL routes for Ads & Banners (/api/admin/ads/*)."""

from django.urls import path

from apps.ads.views import (
    AdminAdBulkDeleteView,
    AdminAdBulkStatusView,
    AdminAdDetailView,
    AdminAdDuplicateView,
    AdminAdListCreateView,
    AdminAdToggleView,
    AdminAdUploadImageView,
)

urlpatterns = [
    path("", AdminAdListCreateView.as_view(), name="admin-ads-list"),
    path("bulk-status", AdminAdBulkStatusView.as_view(), name="admin-ads-bulk-status"),
    path("bulk-delete", AdminAdBulkDeleteView.as_view(), name="admin-ads-bulk-delete"),
    path("upload-image", AdminAdUploadImageView.as_view(), name="admin-ads-upload-image"),
    path("<str:ad_ref>", AdminAdDetailView.as_view(), name="admin-ads-detail"),
    path("<str:ad_ref>/toggle", AdminAdToggleView.as_view(), name="admin-ads-toggle"),
    path("<str:ad_ref>/duplicate", AdminAdDuplicateView.as_view(), name="admin-ads-duplicate"),
]
