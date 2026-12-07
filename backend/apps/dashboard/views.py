"""Authenticated DRF API views for Section 2: Admin Dashboard & Analytics."""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.common.throttling import AdminAuthenticatedThrottle

from .cache import invalidate_dashboard_cache
from .serializers import (
    DashboardPreferenceUpdateSerializer,
    MarkNotificationsReadSerializer,
    ReportQuerySerializer,
)
from .services import (
    get_dashboard_summary,
    get_sales_report,
    get_widget_preferences,
    list_activity_logs,
    list_notifications,
    mark_notifications_read,
    update_widget_preferences,
)


class ProtectedAdminView(APIView):
    """Base view enforcing Bearer auth, active admin status, rate throttling, and no-store."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


def _first_error(errors: dict) -> str:
    for value in errors.values():
        if isinstance(value, list) and value:
            return str(value[0])
        if isinstance(value, str):
            return value
    return "Invalid request parameters."


class DashboardSummaryView(ProtectedAdminView):
    """GET /api/admin/dashboard/summary — Redis-cached KPI summary and operational queues."""

    def get(self, _request):
        data = get_dashboard_summary()
        return Response(data, status=status.HTTP_200_OK)


class SalesReportView(ProtectedAdminView):
    """GET /api/admin/dashboard/reports?range=7d|30d|90d|all — Redis-cached sales analytics."""

    def get(self, request):
        serializer = ReportQuerySerializer(data={"range": request.query_params.get("range", "30d")})
        if not serializer.is_valid():
            return Response(
                {"error": _first_error(serializer.errors)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        report = get_sales_report(serializer.validated_data["range"])
        return Response(report, status=status.HTTP_200_OK)


class DashboardWidgetsView(ProtectedAdminView):
    """GET/PATCH /api/admin/dashboard/widgets — per-admin widget visibility preferences."""

    def get(self, request):
        prefs = get_widget_preferences(request.user)
        return Response(prefs, status=status.HTTP_200_OK)

    def patch(self, request):
        serializer = DashboardPreferenceUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": _first_error(serializer.errors)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        data = serializer.validated_data
        prefs = update_widget_preferences(
            request.user,
            hidden_widgets=data.get("hiddenWidgets"),
            default_report_range=data.get("defaultReportRange"),
        )
        return Response(prefs, status=status.HTTP_200_OK)


class DashboardNotificationsView(ProtectedAdminView):
    """GET /api/admin/dashboard/notifications — operational alerts list."""

    def get(self, request):
        unread_only = request.query_params.get("unread", "").lower() in ("1", "true", "yes")
        try:
            limit = min(100, max(1, int(request.query_params.get("limit", "30"))))
        except ValueError:
            limit = 30
        return Response(
            list_notifications(unread_only=unread_only, limit=limit),
            status=status.HTTP_200_OK,
        )


class DashboardNotificationsMarkReadView(ProtectedAdminView):
    """POST /api/admin/dashboard/notifications/mark-read — marks alerts read & busts cache."""

    def post(self, request):
        serializer = MarkNotificationsReadSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {"error": _first_error(serializer.errors)},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        data = serializer.validated_data
        updated = mark_notifications_read(
            ids=data.get("ids"),
            mark_all=bool(data.get("all", False)),
        )
        return Response({"ok": True, "updated": updated}, status=status.HTTP_200_OK)


class DashboardActivityView(ProtectedAdminView):
    """GET /api/admin/dashboard/activity — audit log entries."""

    def get(self, request):
        category = (request.query_params.get("category") or "").strip()[:32]
        try:
            limit = min(100, max(1, int(request.query_params.get("limit", "50"))))
        except ValueError:
            limit = 50
        return Response(
            list_activity_logs(limit=limit, category=category),
            status=status.HTTP_200_OK,
        )


class DashboardCacheRefreshView(ProtectedAdminView):
    """POST /api/admin/dashboard/cache/refresh — manually invalidates Redis dashboard cache."""

    def post(self, _request):
        version = invalidate_dashboard_cache()
        return Response({"ok": True, "cacheVersion": version}, status=status.HTTP_200_OK)
