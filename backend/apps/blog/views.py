"""DRF API views for Admin Blog management and Public Storefront Journal delivery."""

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

from .models import BlogMedia
from .services import (
    BlogServiceError,
    create_post,
    create_term,
    delete_post,
    delete_term,
    get_post_by_id,
    get_published_post_by_slug,
    list_posts_query,
    list_terms,
    update_post,
    update_term,
    upload_blog_image,
)


def _blog_error_response(exc: BlogServiceError) -> Response:
    payload: dict = {"code": exc.code, "error": exc.message}
    if exc.field_errors:
        payload["fieldErrors"] = exc.field_errors
    return Response(payload, status=exc.status_code)


class ProtectedBlogAPIView(APIView):
    """Base view enforcing Bearer Admin Auth, throttling, and no-store cache headers."""

    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class AdminBlogPostListCreateView(ProtectedBlogAPIView):
    def get(self, request):
        return Response(list_posts_query(request.query_params), status=status.HTTP_200_OK)

    def post(self, request):
        try:
            post = create_post(admin=request.user, payload=request.data)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response(post, status=status.HTTP_201_CREATED)


class AdminBlogPostDetailView(ProtectedBlogAPIView):
    def get(self, _request, post_id: int):
        try:
            post = get_post_by_id(post_id)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response(post, status=status.HTTP_200_OK)

    def patch(self, request, post_id: int):
        try:
            post = update_post(admin=request.user, post_id=post_id, payload=request.data)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response(post, status=status.HTTP_200_OK)

    def delete(self, request, post_id: int):
        try:
            result = delete_post(admin=request.user, post_id=post_id)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class AdminBlogTermListCreateView(ProtectedBlogAPIView):
    def get(self, _request, kind: str):
        try:
            items = list_terms(kind)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response({"items": items}, status=status.HTTP_200_OK)

    def post(self, request, kind: str):
        try:
            term = create_term(admin=request.user, kind=kind, payload=request.data)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response(term, status=status.HTTP_201_CREATED)


class AdminBlogTermDetailView(ProtectedBlogAPIView):
    def patch(self, request, kind: str, term_id: int):
        try:
            term = update_term(admin=request.user, kind=kind, term_id=term_id, payload=request.data)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response(term, status=status.HTTP_200_OK)

    def delete(self, request, kind: str, term_id: int):
        try:
            result = delete_term(admin=request.user, kind=kind, term_id=term_id)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class AdminBlogUploadImageView(ProtectedBlogAPIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded = request.FILES.get("image") or request.FILES.get("file")
        try:
            result = upload_blog_image(admin=request.user, uploaded_file=uploaded)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response(result, status=status.HTTP_201_CREATED)


class PublicBlogPostListView(APIView):
    """GET /api/blog/posts — read-only published storefront articles."""

    authentication_classes = []
    permission_classes = []

    def get(self, request):
        return Response(
            list_posts_query(request.query_params, published_only=True),
            status=status.HTTP_200_OK,
        )


class PublicBlogPostDetailView(APIView):
    """GET /api/blog/posts/<slug> — read-only published article lookup by permalink."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request, slug: str):
        try:
            post = get_published_post_by_slug(slug)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response(post, status=status.HTTP_200_OK)


class PublicBlogTermListView(APIView):
    """GET /api/blog/terms/<kind> — read-only categories & tags for storefront filtering."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request, kind: str):
        try:
            items = list_terms(kind, published_only=True)
        except BlogServiceError as exc:
            return _blog_error_response(exc)
        return Response({"items": items}, status=status.HTTP_200_OK)


class PublicBlogMediaView(APIView):
    """GET /api/blog/media/<uuid> — serves DB-fallback uploaded blog images safely."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request, media_id: str):
        try:
            parsed_id = uuid.UUID(str(media_id))
        except (ValueError, TypeError):
            return Response({"error": "Image not found."}, status=status.HTTP_404_NOT_FOUND)

        media = BlogMedia.objects.filter(id=parsed_id).first()
        if media is None:
            return Response({"error": "Image not found."}, status=status.HTTP_404_NOT_FOUND)

        response = HttpResponse(bytes(media.data), content_type=media.mime_type)
        response["Cache-Control"] = "public, max-age=86400"
        response["X-Content-Type-Options"] = "nosniff"
        return response
