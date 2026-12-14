"""DRF views for Admin Sliders management and Public Storefront Hero/Promo carousel delivery."""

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
from apps.sliders.cache import sliders_cache_get_or_set
from apps.sliders.models import SliderMedia
from apps.sliders.serializers import (
    SliderCreateSerializer,
    SlideReorderSerializer,
    SliderUpdateSerializer,
    SlideUpsertSerializer,
)
from apps.sliders.services import (
    SlidersServiceError,
    add_slide,
    create_slider,
    delete_slide,
    delete_slider,
    get_published_slider_by_placement,
    get_slider,
    list_sliders,
    reorder_slide,
    toggle_slide_status,
    toggle_slider_status,
    update_slide,
    update_slider,
    upload_slider_image,
)


def _error_response(exc: SlidersServiceError) -> Response:
    return Response({"error": exc.message, "code": exc.code}, status=exc.status_code)


def _validation_error_response(errors: dict) -> Response:
    first_message = "Please check the submitted fields."
    for value in errors.values():
        if isinstance(value, list) and value:
            first_message = str(value[0])
            break
    return Response(
        {"error": first_message, "details": errors},
        status=status.HTTP_422_UNPROCESSABLE_ENTITY,
    )


class ProtectedSlidersAPIView(APIView):
    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


# ---------------------------------------------------------------------------
# Admin Views (/api/admin/sliders/*)
# ---------------------------------------------------------------------------


class AdminSliderListCreateView(ProtectedSlidersAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "status": (qp.get("status") or "").strip(),
            "placement": (qp.get("placement") or "").strip(),
        }

        def _build():
            return list_sliders(
                search=params["search"],
                status_filter=params["status"],
                placement_filter=params["placement"],
            )

        return Response(
            sliders_cache_get_or_set("admin:list", params, _build),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = SliderCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = create_slider(admin=request.user, data=serializer.validated_data)
        except SlidersServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class AdminSliderUploadImageView(ProtectedSlidersAPIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded = request.FILES.get("image") or request.FILES.get("file")
        try:
            result = upload_slider_image(admin=request.user, uploaded_file=uploaded)
        except SlidersServiceError as exc:
            return _error_response(exc)
        return Response(result, status=status.HTTP_201_CREATED)


class AdminSliderDetailView(ProtectedSlidersAPIView):
    def get(self, _request, slider_ref: str):
        item = get_slider(slider_ref)
        if item is None:
            return Response({"error": "Slider not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(item, status=status.HTTP_200_OK)

    def patch(self, request, slider_ref: str):
        serializer = SliderUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_slider(
                admin=request.user,
                slider_ref=slider_ref,
                data=serializer.validated_data,
            )
        except SlidersServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, slider_ref: str):
        outcome = delete_slider(admin=request.user, slider_ref=slider_ref)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminSliderToggleView(ProtectedSlidersAPIView):
    def post(self, request, slider_ref: str):
        try:
            updated = toggle_slider_status(admin=request.user, slider_ref=slider_ref)
        except SlidersServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class AdminSlideCreateView(ProtectedSlidersAPIView):
    def post(self, request, slider_ref: str):
        serializer = SlideUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated_slider = add_slide(
                admin=request.user,
                slider_ref=slider_ref,
                data=serializer.validated_data,
            )
        except SlidersServiceError as exc:
            return _error_response(exc)
        return Response(updated_slider, status=status.HTTP_201_CREATED)


class AdminSlideReorderView(ProtectedSlidersAPIView):
    def post(self, request, slider_ref: str):
        serializer = SlideReorderSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated_slider = reorder_slide(
                admin=request.user,
                slider_ref=slider_ref,
                index=serializer.validated_data["index"],
                direction=serializer.validated_data["direction"],
            )
        except SlidersServiceError as exc:
            return _error_response(exc)
        return Response(updated_slider, status=status.HTTP_200_OK)


class AdminSlideDetailView(ProtectedSlidersAPIView):
    def patch(self, request, slider_ref: str, slide_id: str):
        serializer = SlideUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated_slider = update_slide(
                admin=request.user,
                slider_ref=slider_ref,
                slide_id=slide_id,
                data=serializer.validated_data,
            )
        except SlidersServiceError as exc:
            return _error_response(exc)
        return Response(updated_slider, status=status.HTTP_200_OK)

    def delete(self, request, slider_ref: str, slide_id: str):
        try:
            updated_slider = delete_slide(
                admin=request.user,
                slider_ref=slider_ref,
                slide_id=slide_id,
            )
        except SlidersServiceError as exc:
            return _error_response(exc)
        return Response(updated_slider, status=status.HTTP_200_OK)


class AdminSlideToggleView(ProtectedSlidersAPIView):
    def post(self, request, slider_ref: str, slide_id: str):
        try:
            updated_slider = toggle_slide_status(
                admin=request.user,
                slider_ref=slider_ref,
                slide_id=slide_id,
            )
        except SlidersServiceError as exc:
            return _error_response(exc)
        return Response(updated_slider, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Public Storefront Views (/api/sliders/*)
# ---------------------------------------------------------------------------


class PublicSliderByPlacementView(APIView):
    """GET /api/sliders/placement?placement=home_hero_slider — active published carousel."""

    authentication_classes = []
    permission_classes = []

    def get(self, request):
        placement = (request.query_params.get("placement") or "").strip()
        payload = sliders_cache_get_or_set(
            "public:placement",
            {"placement": placement},
            lambda: {"slider": get_published_slider_by_placement(placement)},
            ttl=60,
        )
        return Response(payload, status=status.HTTP_200_OK)


class PublicSliderMediaView(APIView):
    """GET /api/sliders/media/<uuid> — serves DB-fallback uploaded slide images safely."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request, media_id: str):
        try:
            parsed_id = uuid.UUID(str(media_id))
        except (ValueError, TypeError):
            return Response({"error": "Image not found."}, status=status.HTTP_404_NOT_FOUND)

        media = SliderMedia.objects.filter(id=parsed_id).first()
        if media is None:
            return Response({"error": "Image not found."}, status=status.HTTP_404_NOT_FOUND)

        response = HttpResponse(bytes(media.data), content_type=media.mime_type)
        response["Cache-Control"] = "public, max-age=86400"
        response["X-Content-Type-Options"] = "nosniff"
        return response
