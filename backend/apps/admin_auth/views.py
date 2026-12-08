"""DRF API views for Protected Admin Authentication & Owner Invites."""

from __future__ import annotations

from django.conf import settings
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.rate_limit import get_client_ip, record_failure
from apps.common.throttling import (
    AdminAuthBurstThrottle,
    AdminAuthenticatedThrottle,
    AdminStatusThrottle,
)

from .authentication import AdminBearerAuthentication
from .models import AdminInvite, AdminUser
from .permissions import IsAuthenticatedAdmin, IsStoreOwner
from .profile_services import (
    change_admin_password,
    remove_admin_avatar,
    revoke_other_admin_sessions,
    update_admin_avatar,
    update_admin_preferences,
    update_admin_profile,
)
from .serializers import (
    AdminLoginSerializer,
    CreateInviteSerializer,
    OwnerSetupSerializer,
    PasswordChangeSerializer,
    PreferencesUpdateSerializer,
    ProfileUpdateSerializer,
    StaffRegisterSerializer,
    serialize_admin,
    serialize_invite,
)
from .services import (
    AuthServiceError,
    authenticate_admin,
    claim_store_owner,
    get_auth_status,
    issue_staff_invite,
    register_invited_staff,
    revoke_all_sessions,
    revoke_session,
    revoke_staff_invite,
)

_HONEYPOT_FIELDS = ("website", "company_url", "hp_field")


class NoStoreAPIView(APIView):
    """Adds `Cache-Control: no-store` to every auth response."""

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


def _service_error_response(exc: AuthServiceError) -> Response:
    payload: dict = {"error": exc.message}
    if exc.retry_after_sec is not None:
        payload["retryAfterSec"] = exc.retry_after_sec
    response = Response(payload, status=exc.status_code)
    if exc.status_code == 429 and exc.retry_after_sec:
        response["Retry-After"] = str(exc.retry_after_sec)
    return response


def _first_serializer_error(errors: dict) -> str:
    for value in errors.values():
        if isinstance(value, list) and value:
            return str(value[0])
        if isinstance(value, str):
            return value
    return "Invalid input provided."


def _is_bot_honeypot_triggered(request) -> bool:
    """Reject automated bot submissions that populate hidden trap fields."""
    if not isinstance(request.data, dict):
        return False
    for field in _HONEYPOT_FIELDS:
        value = request.data.get(field)
        if isinstance(value, str) and value.strip():
            record_failure(
                f"admin:bot:{get_client_ip(request)}",
                max_attempts=settings.ADMIN_MAX_FAILED_ATTEMPTS,
                lockout_seconds=settings.ADMIN_LOCKOUT_MINUTES * 60,
            )
            return True
    return False


class AdminAuthStatusView(NoStoreAPIView):
    """GET /api/admin/auth/status — Redis-cached status probe with IP throttle."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [AdminStatusThrottle]

    def get(self, _request):
        return Response(get_auth_status(), status=status.HTTP_200_OK)


class OwnerSetupView(NoStoreAPIView):
    """POST /api/admin/auth/setup — one-time Store Owner registration."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [AdminAuthBurstThrottle]

    def post(self, request):
        if _is_bot_honeypot_triggered(request):
            return Response({"error": "Request blocked."}, status=status.HTTP_403_FORBIDDEN)

        serializer = OwnerSetupSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": _first_serializer_error(serializer.errors)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        data = serializer.validated_data
        try:
            result = claim_store_owner(
                name=data["name"],
                email=data["email"],
                password=data["password"],
                setup_code=data.get("setupCode", ""),
                client_ip=get_client_ip(request),
                user_agent=request.META.get("HTTP_USER_AGENT", ""),
            )
        except AuthServiceError as exc:
            return _service_error_response(exc)

        return Response(
            {
                "token": result.token,
                "expiresAt": result.expires_at_ms,
                "admin": serialize_admin(result.admin),
            },
            status=status.HTTP_201_CREATED,
        )


class StaffRegisterView(NoStoreAPIView):
    """POST /api/admin/auth/register — invite-only staff onboarding."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [AdminAuthBurstThrottle]

    def post(self, request):
        if _is_bot_honeypot_triggered(request):
            return Response({"error": "Request blocked."}, status=status.HTTP_403_FORBIDDEN)

        serializer = StaffRegisterSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": _first_serializer_error(serializer.errors)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        data = serializer.validated_data
        try:
            result = register_invited_staff(
                name=data["name"],
                email=data["email"],
                password=data["password"],
                invite_code=data["inviteCode"],
                client_ip=get_client_ip(request),
                user_agent=request.META.get("HTTP_USER_AGENT", ""),
            )
        except AuthServiceError as exc:
            return _service_error_response(exc)

        return Response(
            {
                "token": result.token,
                "expiresAt": result.expires_at_ms,
                "admin": serialize_admin(result.admin),
            },
            status=status.HTTP_201_CREATED,
        )


class AdminLoginView(NoStoreAPIView):
    """POST /api/admin/auth/login — brute-force-protected admin login."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [AdminAuthBurstThrottle]

    def post(self, request):
        if _is_bot_honeypot_triggered(request):
            return Response({"error": "Request blocked."}, status=status.HTTP_403_FORBIDDEN)

        serializer = AdminLoginSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": "Please enter both your email and password."},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        data = serializer.validated_data
        try:
            result = authenticate_admin(
                email=data["email"],
                password=data["password"],
                client_ip=get_client_ip(request),
                user_agent=request.META.get("HTTP_USER_AGENT", ""),
            )
        except AuthServiceError as exc:
            return _service_error_response(exc)

        return Response(
            {
                "token": result.token,
                "expiresAt": result.expires_at_ms,
                "admin": serialize_admin(result.admin),
            },
            status=status.HTTP_200_OK,
        )


class AdminMeView(NoStoreAPIView):
    """GET /api/admin/auth/me — returns currently authenticated admin profile."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def get(self, request):
        return Response(
            {
                "admin": serialize_admin(request.user),
                "expiresAt": getattr(request, "admin_session_expires_at_ms", None),
            },
            status=status.HTTP_200_OK,
        )


class AdminLogoutView(NoStoreAPIView):
    """POST /api/admin/auth/logout — revokes current Bearer session."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def post(self, request):
        revoke_session(request.auth)
        return Response({"ok": True}, status=status.HTTP_200_OK)


class AdminLogoutAllView(NoStoreAPIView):
    """POST /api/admin/auth/logout-all — revokes all sessions for the signed-in admin."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def post(self, request):
        revoke_all_sessions(request.user)
        return Response({"ok": True}, status=status.HTTP_200_OK)


class AdminInvitesListCreateView(NoStoreAPIView):
    """GET/POST /api/admin/auth/invites — Owner-only staff invite management."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin, IsStoreOwner]
    throttle_classes = [AdminAuthenticatedThrottle]

    def get(self, _request):
        now = timezone.now()
        admins = AdminUser.objects.all()
        invites = AdminInvite.objects.all()
        return Response(
            {
                "admins": [serialize_admin(a) for a in admins],
                "invites": [serialize_invite(inv, now) for inv in invites],
            },
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = CreateInviteSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": _first_serializer_error(serializer.errors)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        data = serializer.validated_data
        try:
            result = issue_staff_invite(
                owner=request.user,
                email=data["email"],
                role=data["role"],
            )
        except AuthServiceError as exc:
            return _service_error_response(exc)

        return Response(
            {
                "inviteCode": result.invite_code,
                "invite": serialize_invite(result.invite),
            },
            status=status.HTTP_201_CREATED,
        )


class AdminInviteDetailView(NoStoreAPIView):
    """DELETE /api/admin/auth/invites/<id> — Owner-only invite revocation."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin, IsStoreOwner]
    throttle_classes = [AdminAuthenticatedThrottle]

    def delete(self, _request, invite_id):
        try:
            revoke_staff_invite(invite_id=invite_id)
        except AuthServiceError as exc:
            return _service_error_response(exc)
        return Response({"ok": True}, status=status.HTTP_200_OK)


class AdminProfileView(NoStoreAPIView):
    """GET/PATCH /api/admin/auth/profile — authenticated admin's own profile."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def get(self, request):
        return Response(
            {"admin": serialize_admin(request.user, include_session_stats=True)},
            status=status.HTTP_200_OK,
        )

    def patch(self, request):
        serializer = ProfileUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": _first_serializer_error(serializer.errors)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        data = serializer.validated_data
        try:
            updated = update_admin_profile(
                admin=request.user,
                first_name=data["firstName"],
                last_name=data.get("lastName", ""),
                username=data["username"],
                email=data["email"],
            )
        except AuthServiceError as exc:
            return _service_error_response(exc)

        return Response(
            {"admin": serialize_admin(updated, include_session_stats=True)},
            status=status.HTTP_200_OK,
        )


class AdminProfileAvatarView(NoStoreAPIView):
    """POST/DELETE /api/admin/auth/profile/avatar — magic-byte-verified avatar upload."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded_file = request.FILES.get("avatar")
        try:
            updated = update_admin_avatar(admin=request.user, uploaded_file=uploaded_file)
        except AuthServiceError as exc:
            return _service_error_response(exc)

        return Response(
            {"admin": serialize_admin(updated, include_session_stats=True)},
            status=status.HTTP_200_OK,
        )

    def delete(self, request):
        updated = remove_admin_avatar(admin=request.user)
        return Response(
            {"admin": serialize_admin(updated, include_session_stats=True)},
            status=status.HTTP_200_OK,
        )


class AdminProfilePasswordView(NoStoreAPIView):
    """POST /api/admin/auth/profile/password — verified password change with session control."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthBurstThrottle]

    def post(self, request):
        serializer = PasswordChangeSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": _first_serializer_error(serializer.errors)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        data = serializer.validated_data
        try:
            revoked_count = change_admin_password(
                admin=request.user,
                current_session=request.auth,
                current_password=data["currentPassword"],
                new_password=data["newPassword"],
                revoke_other_sessions=data.get("revokeOtherSessions", True),
                client_ip=get_client_ip(request),
            )
        except AuthServiceError as exc:
            return _service_error_response(exc)

        return Response(
            {
                "ok": True,
                "revokedOtherSessions": revoked_count,
                "admin": serialize_admin(request.user, include_session_stats=True),
            },
            status=status.HTTP_200_OK,
        )


class AdminProfilePreferencesView(NoStoreAPIView):
    """GET/PATCH /api/admin/auth/profile/preferences — per-admin preferences in PostgreSQL."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def get(self, request):
        return Response(
            {"admin": serialize_admin(request.user, include_session_stats=True)},
            status=status.HTTP_200_OK,
        )

    def patch(self, request):
        serializer = PreferencesUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": _first_serializer_error(serializer.errors)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        update_admin_preferences(admin=request.user, updates=serializer.validated_data)
        return Response(
            {"admin": serialize_admin(request.user, include_session_stats=True)},
            status=status.HTTP_200_OK,
        )


class AdminProfileRevokeOtherSessionsView(NoStoreAPIView):
    """POST /api/admin/auth/profile/revoke-other-sessions — signs out other devices."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def post(self, request):
        revoked = revoke_other_admin_sessions(admin=request.user, current_session=request.auth)
        return Response(
            {
                "ok": True,
                "revokedOtherSessions": revoked,
                "admin": serialize_admin(request.user, include_session_stats=True),
            },
            status=status.HTTP_200_OK,
        )
