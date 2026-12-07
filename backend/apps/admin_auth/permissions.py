"""Server-side RBAC permissions for Admin endpoints."""

from rest_framework import permissions

from .models import AdminStatus, AdminUser


class IsAuthenticatedAdmin(permissions.BasePermission):
    """Requires an authenticated, active AdminUser."""

    message = "Admin authentication required."

    def has_permission(self, request, _view) -> bool:
        user = request.user
        return isinstance(user, AdminUser) and user.status == AdminStatus.ACTIVE


class IsStoreOwner(permissions.BasePermission):
    """Restricts sensitive actions (such as issuing or revoking invites) to Store Owner."""

    message = "Only the Store Owner can perform this action."

    def has_permission(self, request, _view) -> bool:
        user = request.user
        return isinstance(user, AdminUser) and user.is_owner
