"""DRF API views for Admin CMS Pages management and Public Storefront page delivery."""

from __future__ import annotations

import uuid

from django.http import HttpResponse
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.common.throttling import AdminAuthenticatedThrottle

from .models import CmsPageMedia
from .services import (
    PageServiceError,
    bulk_delete_pages,
    bulk_set_status,
    create_page,
    delete_page,
    get_page_by_id,
    get_published_page_by_slug,
    list_pages_query,
    list_published_pages,
    list_revisions,
    restore_revision,
    update_page,
    upload_page_image,
)


def _page_error_response(exc: PageServiceError) -> Response:
    payload: dict = {"code": exc.code, "error": exc.message}
    if exc.field_errors:
        payload["fieldErrors"] = exc.field_errors
    return Response(payload, status=exc.status_code)


class ProtectedPagesAPIView(APIView):
    """Base view enforcing Bearer Admin Auth, throttling, and no-store cache headers."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class AdminPageListCreateView(ProtectedPagesAPIView):
    def get(self, request):
        return Response(list_pages_query(request.query_params), status=status.HTTP_200_OK)

    def post(self, request):
        try:
            page = create_page(admin=request.user, payload=request.data)
        except PageServiceError as exc:
            return _page_error_response(exc)
        return Response(page, status=status.HTTP_201_CREATED)


class AdminPageDetailView(ProtectedPagesAPIView):
    def get(self, _request, page_id: int):
        try:
            page = get_page_by_id(page_id)
        except PageServiceError as exc:
            return _page_error_response(exc)
        return Response(page, status=status.HTTP_200_OK)

    def patch(self, request, page_id: int):
        note = "Page updated"
        if isinstance(request.data, dict) and isinstance(request.data.get("_note"), str):
            candidate = request.data.get("_note", "").strip()
            if candidate:
                note = candidate[:200]
        try:
            page = update_page(admin=request.user, page_id=page_id, payload=request.data, note=note)
        except PageServiceError as exc:
            return _page_error_response(exc)
        return Response(page, status=status.HTTP_200_OK)

    def delete(self, request, page_id: int):
        try:
            result = delete_page(admin=request.user, page_id=page_id)
        except PageServiceError as exc:
            return _page_error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class AdminPageBulkStatusView(ProtectedPagesAPIView):
    def post(self, request):
        ids = request.data.get("ids") if isinstance(request.data, dict) else None
        next_status = request.data.get("status") if isinstance(request.data, dict) else None
        try:
            result = bulk_set_status(admin=request.user, ids=ids, next_status=next_status)
        except PageServiceError as exc:
            return _page_error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class AdminPageBulkDeleteView(ProtectedPagesAPIView):
    def post(self, request):
        ids = request.data.get("ids") if isinstance(request.data, dict) else None
        try:
            result = bulk_delete_pages(admin=request.user, ids=ids)
        except PageServiceError as exc:
            return _page_error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class AdminPageRevisionsView(ProtectedPagesAPIView):
    def get(self, _request, page_id: int):
        try:
            revs = list_revisions(page_id)
        except PageServiceError as exc:
            return _page_error_response(exc)
        return Response({"items": revs}, status=status.HTTP_200_OK)


class AdminPageRestoreRevisionView(ProtectedPagesAPIView):
    def post(self, request, page_id: int, revision_id: str):
        try:
            page = restore_revision(admin=request.user, page_id=page_id, revision_id=revision_id)
        except PageServiceError as exc:
            return _page_error_response(exc)
        return Response(page, status=status.HTTP_200_OK)


class AdminPageUploadImageView(ProtectedPagesAPIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded = request.FILES.get("image") or request.FILES.get("file")
        try:
            result = upload_page_image(admin=request.user, uploaded_file=uploaded)
        except PageServiceError as exc:
            return _page_error_response(exc)
        return Response(result, status=status.HTTP_201_CREATED)


class PublicPageListView(APIView):
    """GET /api/pages — read-only published storefront pages."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request):
        return Response({"items": list_published_pages()}, status=status.HTTP_200_OK)


class PublicPageDetailView(APIView):
    """GET /api/pages/<slug> — read-only published page lookup by permalink."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request, slug: str):
        page = get_published_page_by_slug(slug)
        if page is None:
            return Response(
                {"code": "NOT_FOUND", "error": "Page not found."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(page, status=status.HTTP_200_OK)


class PublicPageMediaView(APIView):
    """GET /api/pages/media/<uuid> — serves DB-fallback uploaded page images safely."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request, media_id: str):
        try:
            parsed_id = uuid.UUID(str(media_id))
        except (ValueError, TypeError):
            return Response({"error": "Image not found."}, status=status.HTTP_404_NOT_FOUND)

        media = CmsPageMedia.objects.filter(id=parsed_id).first()
        if media is None:
            return Response({"error": "Image not found."}, status=status.HTTP_404_NOT_FOUND)

        response = HttpResponse(bytes(media.data), content_type=media.mime_type)
        response["Cache-Control"] = "public, max-age=86400"
        response["X-Content-Type-Options"] = "nosniff"
        return response
