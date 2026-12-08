"""Shared primitives, pagination, RBAC base view, and audit helpers for Ecommerce sections."""

from __future__ import annotations

import math
import re
from typing import Any

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.models import AdminRole
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.common.throttling import AdminAuthenticatedThrottle

_SLUG_CLEAN_RE = re.compile(r"[^a-z0-9]+")


class EcommerceServiceError(Exception):
    """Domain error with explicit HTTP status and optional machine-readable error code."""

    def __init__(self, message: str, status_code: int = 400, code: str = ""):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class ProtectedEcommerceAPIView(APIView):
    """Base DRF APIView enforcing Bearer Admin Auth, throttling, and no-store cache header."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


def error_response(exc: EcommerceServiceError) -> Response:
    payload: dict[str, Any] = {"error": exc.message}
    if exc.code:
        payload["code"] = exc.code
    return Response(payload, status=exc.status_code)


def first_serializer_error(errors: dict) -> str:
    for value in errors.values():
        if isinstance(value, list) and value:
            return str(value[0])
        if isinstance(value, dict):
            nested = first_serializer_error(value)
            if nested:
                return nested
        if isinstance(value, str):
            return value
    return "Invalid input provided."


def slugify_clean(value: str, fallback: str = "item") -> str:
    slug = _SLUG_CLEAN_RE.sub("-", (value or "").strip().lower()).strip("-")
    return slug[:120] or fallback


def parse_pagination(query_params, *, default_page_size: int = 20, max_page_size: int = 100):
    try:
        page = max(1, int(query_params.get("page", 1)))
    except (TypeError, ValueError):
        page = 1
    try:
        page_size = min(max_page_size, max(1, int(query_params.get("pageSize", default_page_size))))
    except (TypeError, ValueError):
        page_size = default_page_size
    return page, page_size


def paginate_items(items: list, *, page: int, page_size: int) -> dict:
    total = len(items)
    total_pages = math.ceil(total / page_size) if total > 0 else 0
    start = (page - 1) * page_size
    return {
        "data": items[start : start + page_size],
        "meta": {
            "page": page,
            "pageSize": page_size,
            "total": total,
            "totalPages": total_pages,
        },
    }


def log_ecommerce_activity(
    *,
    admin,
    action_text: str,
    category: str = "ecommerce",
    reference_code: str = "",
    amount_inr: int | None = None,
) -> None:
    from apps.dashboard.models import ActivityActorType
    from apps.dashboard.services import record_admin_activity

    if admin is None:
        actor_type = ActivityActorType.SYSTEM
    elif getattr(admin, "role", "") == AdminRole.OWNER:
        actor_type = ActivityActorType.OWNER
    else:
        actor_type = ActivityActorType.STAFF

    record_admin_activity(
        action_text=action_text,
        actor_type=actor_type,
        actor_admin=admin,
        reference_code=reference_code,
        amount_inr=amount_inr,
        category=category,
    )


def create_ecommerce_notification(
    *,
    text: str,
    category: str = "order",
    severity: str = "info",
    reference_code: str = "",
    amount_inr: int | None = None,
) -> None:
    from apps.dashboard.models import AdminNotification

    AdminNotification.objects.create(
        text=text[:200],
        category=category,
        severity=severity,
        reference_code=reference_code[:40],
        amount_inr=amount_inr,
    )


def validation_error_response(errors: dict) -> Response:
    return Response(
        {"error": first_serializer_error(errors)},
        status=status.HTTP_422_UNPROCESSABLE_ENTITY,
    )
