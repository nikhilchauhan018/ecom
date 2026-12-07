"""URL routes for Section 2: Admin Dashboard & Analytics."""

from django.urls import re_path

from .views import (
    DashboardActivityView,
    DashboardCacheRefreshView,
    DashboardNotificationsMarkReadView,
    DashboardNotificationsView,
    DashboardSummaryView,
    DashboardWidgetsView,
    SalesReportView,
)

urlpatterns = [
    re_path(r"^summary/?$", DashboardSummaryView.as_view(), name="dashboard-summary"),
    re_path(r"^reports/?$", SalesReportView.as_view(), name="dashboard-reports"),
    re_path(r"^widgets/?$", DashboardWidgetsView.as_view(), name="dashboard-widgets"),
    re_path(
        r"^notifications/?$",
        DashboardNotificationsView.as_view(),
        name="dashboard-notifications",
    ),
    re_path(
        r"^notifications/mark-read/?$",
        DashboardNotificationsMarkReadView.as_view(),
        name="dashboard-notifications-mark-read",
    ),
    re_path(r"^activity/?$", DashboardActivityView.as_view(), name="dashboard-activity"),
    re_path(
        r"^cache/refresh/?$",
        DashboardCacheRefreshView.as_view(),
        name="dashboard-cache-refresh",
    ),
]
