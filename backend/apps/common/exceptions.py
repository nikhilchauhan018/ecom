"""Consistent, leak-free JSON error responses for DRF views."""

from __future__ import annotations

import logging

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

logger = logging.getLogger(__name__)


def _extract_first_error(data) -> str:
    if isinstance(data, str):
        return data
    if isinstance(data, list) and data:
        return _extract_first_error(data[0])
    if isinstance(data, dict):
        if "error" in data:
            return _extract_first_error(data["error"])
        if "detail" in data:
            return _extract_first_error(data["detail"])
        for value in data.values():
            return _extract_first_error(value)
    return "Request could not be completed."


def custom_exception_handler(exc, context):
    """Normalize DRF exceptions into `{ "error": "..." }` without internal stack traces."""
    response = drf_exception_handler(exc, context)
    if response is None:
        request = context.get("request")
        path = getattr(request, "path", "unknown")
        logger.exception("Unhandled API exception on %s", path, exc_info=exc)
        return Response(
            {"error": "An unexpected server error occurred. Please try again."},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    message = _extract_first_error(response.data)
    payload = {"error": message}
    if isinstance(response.data, dict) and "retryAfterSec" in response.data:
        payload["retryAfterSec"] = response.data["retryAfterSec"]

    response.data = payload
    return response
