"""DRF views for Admin Ads management and Public Storefront banner delivery/tracking."""

from __future__ import annotations

import uuid

from django.http import HttpResponse
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.ads.cache import ads_cache_get_or_set
from apps.ads.models import AdMedia
from apps.ads.serializers import (
    AdBulkDeleteSerializer,
    AdBulkStatusSerializer,
    AdCreateSerializer,
    AdUpdateSerializer,
)
from apps.ads.services import (
    AdsServiceError,
    bulk_delete_ads,
    bulk_update_ad_status,
    create_ad,
    delete_ad,
    duplicate_ad,
    get_ad,
    list_ads,
    list_published_ads_by_placement,
    record_ad_engagement,
    toggle_ad_status,
    update_ad,
    upload_ad_image,
)
from apps.common.throttling import AdminAuthenticatedThrottle


def _error_response(exc: AdsServiceError) -> Response:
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


class PublicAdTrackingThrottle(SimpleRateThrottle):
    """Per-IP rate limiter for public impression/click tracking endpoints."""

    scope = "ads_tracking"
    rate = "120/min"

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class ProtectedAdsAPIView(APIView):
    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


# ---------------------------------------------------------------------------
# Admin Views (/api/admin/ads/*)
# ---------------------------------------------------------------------------


class AdminAdListCreateView(ProtectedAdsAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "placement": (qp.get("placement") or "").strip(),
            "status": (qp.get("status") or "").strip(),
            "sort": (qp.get("sort") or "updatedAt").strip(),
            "order": (qp.get("order") or "desc").strip().lower(),
            "page": int(qp.get("page") or 1) if str(qp.get("page") or "1").isdigit() else 1,
            "pageSize": (
                int(qp.get("pageSize") or 10) if str(qp.get("pageSize") or "10").isdigit() else 10
            ),
        }

        def _build():
            return list_ads(
                search=params["search"],
                placement=params["placement"],
                status_filter=params["status"],
                sort_field=params["sort"],
                sort_order=params["order"],
                page=params["page"],
                page_size=params["pageSize"],
            )

        return Response(
            ads_cache_get_or_set("admin:list", params, _build),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = AdCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = create_ad(admin=request.user, data=serializer.validated_data)
        except AdsServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class AdminAdDetailView(ProtectedAdsAPIView):
    def get(self, _request, ad_ref: str):
        item = get_ad(ad_ref)
        if item is None:
            return Response({"error": "Ad campaign not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(item, status=status.HTTP_200_OK)

    def patch(self, request, ad_ref: str):
        serializer = AdUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_ad(admin=request.user, ad_ref=ad_ref, data=serializer.validated_data)
        except AdsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, ad_ref: str):
        outcome = delete_ad(admin=request.user, ad_ref=ad_ref)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminAdToggleView(ProtectedAdsAPIView):
    def post(self, request, ad_ref: str):
        try:
            updated = toggle_ad_status(admin=request.user, ad_ref=ad_ref)
        except AdsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class AdminAdDuplicateView(ProtectedAdsAPIView):
    def post(self, request, ad_ref: str):
        try:
            copy = duplicate_ad(admin=request.user, ad_ref=ad_ref)
        except AdsServiceError as exc:
            return _error_response(exc)
        return Response(copy, status=status.HTTP_201_CREATED)


class AdminAdBulkStatusView(ProtectedAdsAPIView):
    def post(self, request):
        serializer = AdBulkStatusSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = bulk_update_ad_status(
            admin=request.user,
            refs=serializer.validated_data["ids"],
            target_status=serializer.validated_data["status"],
        )
        return Response(outcome, status=status.HTTP_200_OK)


class AdminAdBulkDeleteView(ProtectedAdsAPIView):
    def post(self, request):
        serializer = AdBulkDeleteSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = bulk_delete_ads(
            admin=request.user,
            refs=serializer.validated_data["ids"],
        )
        return Response(outcome, status=status.HTTP_200_OK)


class AdminAdUploadImageView(ProtectedAdsAPIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        uploaded = request.FILES.get("image") or request.FILES.get("file")
        try:
            result = upload_ad_image(admin=request.user, uploaded_file=uploaded)
        except AdsServiceError as exc:
            return _error_response(exc)
        return Response(result, status=status.HTTP_201_CREATED)


# ---------------------------------------------------------------------------
# Public Storefront Views (/api/ads/*)
# ---------------------------------------------------------------------------


class PublicAdsByPlacementView(APIView):
    """GET /api/ads/placements?placement=... — active published storefront banners."""

    authentication_classes = []
    permission_classes = []

    def get(self, request):
        placement = (request.query_params.get("placement") or "").strip()
        payload = ads_cache_get_or_set(
            "public:placements",
            {"placement": placement},
            lambda: {"data": list_published_ads_by_placement(placement)},
            ttl=60,
        )
        return Response(payload, status=status.HTTP_200_OK)


class PublicAdImpressionView(APIView):
    """POST /api/ads/<ad_ref>/impression — records one ad impression atomically."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [PublicAdTrackingThrottle]

    def post(self, _request, ad_ref: str):
        result = record_ad_engagement(ad_ref, metric="impressions")
        if result is None:
            return Response({"recorded": False}, status=status.HTTP_200_OK)
        return Response({"recorded": True, **result}, status=status.HTTP_200_OK)


class PublicAdClickView(APIView):
    """POST /api/ads/<ad_ref>/click — records one ad click atomically."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [PublicAdTrackingThrottle]

    def post(self, _request, ad_ref: str):
        result = record_ad_engagement(ad_ref, metric="clicks")
        if result is None:
            return Response({"recorded": False}, status=status.HTTP_200_OK)
        return Response({"recorded": True, **result}, status=status.HTTP_200_OK)


class PublicAdMediaView(APIView):
    """GET /api/ads/media/<uuid> — serves DB-fallback uploaded ad banners safely."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request, media_id: str):
        try:
            parsed_id = uuid.UUID(str(media_id))
        except (ValueError, TypeError):
            return Response({"error": "Image not found."}, status=status.HTTP_404_NOT_FOUND)

        media = AdMedia.objects.filter(id=parsed_id).first()
        if media is None:
            return Response({"error": "Image not found."}, status=status.HTTP_404_NOT_FOUND)

        response = HttpResponse(bytes(media.data), content_type=media.mime_type)
        response["Cache-Control"] = "public, max-age=86400"
        response["X-Content-Type-Options"] = "nosniff"
        return response
