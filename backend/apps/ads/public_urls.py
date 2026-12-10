"""Public storefront URL routes for Ads & Banners (/api/ads/*)."""

from django.urls import path

from apps.ads.views import (
    PublicAdClickView,
    PublicAdImpressionView,
    PublicAdMediaView,
    PublicAdsByPlacementView,
)

urlpatterns = [
    path("placements", PublicAdsByPlacementView.as_view(), name="public-ads-placements"),
    path("media/<str:media_id>", PublicAdMediaView.as_view(), name="public-ads-media"),
    path("<str:ad_ref>/impression", PublicAdImpressionView.as_view(), name="public-ads-impression"),
    path("<str:ad_ref>/click", PublicAdClickView.as_view(), name="public-ads-click"),
]
