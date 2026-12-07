"""Root URL configuration for Cloth Ceiling backend API."""

from django.urls import include, path

urlpatterns = [
    path("api/", include("apps.common.urls")),
    path("api/admin/auth/", include("apps.admin_auth.urls")),
    path("api/admin/dashboard/", include("apps.dashboard.urls")),
]
