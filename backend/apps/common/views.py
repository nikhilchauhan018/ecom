"""Lightweight service health check for Render & uptime probes."""

from __future__ import annotations

from django.core.cache import cache
from django.db import connection
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from .throttling import HealthCheckThrottle


class HealthCheckView(APIView):
    """Verifies database and cache availability without exposing internals."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [HealthCheckThrottle]

    def get(self, _request):
        db_ok = True
        cache_ok = True

        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except Exception:
            db_ok = False

        try:
            cache.set("health:ping", "1", timeout=10)
            cache_ok = cache.get("health:ping") == "1"
        except Exception:
            cache_ok = False

        healthy = db_ok and cache_ok
        return Response(
            {
                "status": "ok" if healthy else "degraded",
                "database": "up" if db_ok else "down",
                "cache": "up" if cache_ok else "down",
            },
            status=status.HTTP_200_OK if healthy else status.HTTP_503_SERVICE_UNAVAILABLE,
        )
