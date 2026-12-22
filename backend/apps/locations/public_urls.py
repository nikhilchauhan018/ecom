"""Public storefront Locations API URL routing (/api/locations/*)."""

from django.urls import path

from apps.locations.views import (
    PublicLocationCheckView,
    PublicLocationConfigView,
    PublicReverseGeocodeView,
    PublicWaitlistCreateView,
)

urlpatterns = [
    path("config", PublicLocationConfigView.as_view(), name="public-loc-config"),
    path("check", PublicLocationCheckView.as_view(), name="public-loc-check"),
    path("reverse-geocode", PublicReverseGeocodeView.as_view(), name="public-loc-reverse-geocode"),
    path("waitlist", PublicWaitlistCreateView.as_view(), name="public-loc-waitlist"),
]
