"""URL routes for Section 1: Protected Admin Authentication & Owner Invites."""

from django.urls import re_path

from .views import (
    AdminAuthStatusView,
    AdminInviteDetailView,
    AdminInvitesListCreateView,
    AdminLoginView,
    AdminLogoutAllView,
    AdminLogoutView,
    AdminMeView,
    OwnerSetupView,
    StaffRegisterView,
)

# Optional trailing slash matches both frontend `/api/admin/auth/login` and Django `/login/`
urlpatterns = [
    re_path(r"^status/?$", AdminAuthStatusView.as_view(), name="admin-auth-status"),
    re_path(r"^setup/?$", OwnerSetupView.as_view(), name="admin-auth-setup"),
    re_path(r"^register/?$", StaffRegisterView.as_view(), name="admin-auth-register"),
    re_path(r"^login/?$", AdminLoginView.as_view(), name="admin-auth-login"),
    re_path(r"^me/?$", AdminMeView.as_view(), name="admin-auth-me"),
    re_path(r"^logout/?$", AdminLogoutView.as_view(), name="admin-auth-logout"),
    re_path(r"^logout-all/?$", AdminLogoutAllView.as_view(), name="admin-auth-logout-all"),
    re_path(r"^invites/?$", AdminInvitesListCreateView.as_view(), name="admin-auth-invites"),
    re_path(
        r"^invites/(?P<invite_id>[0-9a-f-]{36})/?$",
        AdminInviteDetailView.as_view(),
        name="admin-auth-invite-detail",
    ),
]
