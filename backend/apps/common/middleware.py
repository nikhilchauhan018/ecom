"""Anti-abuse & load-protection middleware for Render free-tier stability."""

from __future__ import annotations

from django.conf import settings
from django.http import JsonResponse


class RequestShieldMiddleware:
    """Blocks oversized payloads and non-JSON API abuse before view/DB execution."""

    def __init__(self, get_response):
        self.get_response = get_response
        self.max_auth_bytes = getattr(settings, "MAX_AUTH_BODY_BYTES", 32 * 1024)
        self.max_api_bytes = getattr(settings, "MAX_API_BODY_BYTES", 2 * 1024 * 1024)
        self.max_upload_bytes = getattr(settings, "MAX_UPLOAD_BODY_BYTES", 6 * 1024 * 1024)

    def __call__(self, request):
        path = request.path

        if path.startswith("/api/"):
            clean_path = path.rstrip("/")
            is_avatar_upload = clean_path == "/api/admin/auth/profile/avatar"
            is_media_upload = clean_path in (
                "/api/admin/pages/upload-image",
                "/api/admin/blog/upload-image",
                "/api/admin/ads/upload-image",
            )
            is_auth_path = path.startswith("/api/admin/auth/") and not is_avatar_upload
            if is_auth_path:
                limit = self.max_auth_bytes
            elif is_media_upload:
                limit = self.max_upload_bytes
            else:
                limit = self.max_api_bytes

            # Check declared Content-Length header first (avoids reading huge streams)
            content_length = request.META.get("CONTENT_LENGTH")
            if content_length:
                try:
                    if int(content_length) > limit:
                        return JsonResponse(
                            {"error": "Request payload is too large."},
                            status=413,
                        )
                except ValueError:
                    return JsonResponse({"error": "Invalid Content-Length header."}, status=400)

            # Enforce JSON content type for mutating auth requests with a body
            # (avatar endpoint accepts multipart/form-data image uploads)
            if (
                is_auth_path
                and request.method in ("POST", "PUT", "PATCH")
                and content_length
                and int(content_length) > 0
            ):
                content_type = (request.META.get("CONTENT_TYPE") or "").lower()
                if "application/json" not in content_type:
                    return JsonResponse(
                        {"error": "Content-Type must be application/json."},
                        status=415,
                    )

            # Guard against chunked/undeclared oversized request bodies
            if request.method in ("POST", "PUT", "PATCH") and len(request.body) > limit:
                return JsonResponse(
                    {"error": "Request payload is too large."},
                    status=413,
                )

        response = self.get_response(request)

        # Baseline defensive headers on every response
        response.setdefault("X-Content-Type-Options", "nosniff")
        response.setdefault("Referrer-Policy", "same-origin")
        response.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        return response
