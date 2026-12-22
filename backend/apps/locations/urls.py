"""Admin Locations API URL routing (/api/admin/locations/*)."""

from django.urls import path

from apps.locations.views import (
    AdminCityBulkUpdateView,
    AdminCityDetailView,
    AdminCityListCreateView,
    AdminCityToggleView,
    AdminCountryDetailView,
    AdminCountryListCreateView,
    AdminCountryToggleView,
    AdminLocationRulesView,
    AdminSeedIndiaLocationsView,
    AdminStateDetailView,
    AdminStateListCreateView,
    AdminStateToggleView,
    AdminWaitlistDetailView,
    AdminWaitlistLaunchView,
)

urlpatterns = [
    path("countries", AdminCountryListCreateView.as_view(), name="admin-loc-countries-list"),
    path(
        "countries/<str:country_ref>",
        AdminCountryDetailView.as_view(),
        name="admin-loc-countries-detail",
    ),
    path(
        "countries/<str:country_ref>/toggle",
        AdminCountryToggleView.as_view(),
        name="admin-loc-countries-toggle",
    ),
    path("states", AdminStateListCreateView.as_view(), name="admin-loc-states-list"),
    path("states/<str:state_ref>", AdminStateDetailView.as_view(), name="admin-loc-states-detail"),
    path(
        "states/<str:state_ref>/toggle",
        AdminStateToggleView.as_view(),
        name="admin-loc-states-toggle",
    ),
    path("cities", AdminCityListCreateView.as_view(), name="admin-loc-cities-list"),
    path("cities/bulk", AdminCityBulkUpdateView.as_view(), name="admin-loc-cities-bulk"),
    path("cities/<str:city_ref>", AdminCityDetailView.as_view(), name="admin-loc-cities-detail"),
    path(
        "cities/<str:city_ref>/toggle",
        AdminCityToggleView.as_view(),
        name="admin-loc-cities-toggle",
    ),
    path("rules", AdminLocationRulesView.as_view(), name="admin-loc-rules"),
    path(
        "waitlist/<str:waitlist_ref>/launch",
        AdminWaitlistLaunchView.as_view(),
        name="admin-loc-waitlist-launch",
    ),
    path(
        "waitlist/<str:waitlist_ref>",
        AdminWaitlistDetailView.as_view(),
        name="admin-loc-waitlist-detail",
    ),
    path(
        "seed-india",
        AdminSeedIndiaLocationsView.as_view(),
        name="admin-loc-seed-india",
    ),
]
