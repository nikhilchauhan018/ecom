"""DRF views for Admin FAQs management and Public Storefront Help Center APIs."""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.common.throttling import AdminAuthenticatedThrottle
from apps.faqs.cache import faqs_cache_get_or_set
from apps.faqs.serializers import (
    FaqBulkDeleteSerializer,
    FaqBulkStatusSerializer,
    FaqCategoryUpsertSerializer,
    FaqReorderSerializer,
    FaqUpsertSerializer,
    PublicFaqVoteSerializer,
)
from apps.faqs.services import (
    FaqsServiceError,
    bulk_delete_faqs,
    bulk_update_faq_status,
    create_faq,
    create_faq_category,
    delete_faq,
    delete_faq_category,
    get_faq,
    list_faq_categories,
    list_faqs,
    list_published_faqs,
    reorder_faq,
    reorder_faq_category,
    toggle_faq_category_status,
    toggle_faq_status,
    update_faq,
    update_faq_category,
    vote_faq_helpful,
)


def _error_response(exc: FaqsServiceError) -> Response:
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


class PublicFaqVoteThrottle(SimpleRateThrottle):
    """Per-IP rate limiter for public FAQ helpfulness voting."""

    scope = "faq_vote"
    rate = "30/min"

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class ProtectedFaqsAPIView(APIView):
    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


# ---------------------------------------------------------------------------
# Admin FAQ Category Views (/api/admin/faqs/categories*)
# ---------------------------------------------------------------------------


class AdminFaqCategoryListCreateView(ProtectedFaqsAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "status": (qp.get("status") or "").strip(),
        }
        payload = faqs_cache_get_or_set(
            "admin:categories",
            params,
            lambda: list_faq_categories(search=params["search"], status_filter=params["status"]),
        )
        return Response(payload, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = FaqCategoryUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = create_faq_category(admin=request.user, data=serializer.validated_data)
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class AdminFaqCategoryDetailView(ProtectedFaqsAPIView):
    def patch(self, request, category_ref: str):
        serializer = FaqCategoryUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_faq_category(
                admin=request.user,
                category_ref=category_ref,
                data=serializer.validated_data,
            )
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, category_ref: str):
        try:
            outcome = delete_faq_category(admin=request.user, category_ref=category_ref)
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminFaqCategoryToggleView(ProtectedFaqsAPIView):
    def post(self, request, category_ref: str):
        try:
            updated = toggle_faq_category_status(admin=request.user, category_ref=category_ref)
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class AdminFaqCategoryReorderView(ProtectedFaqsAPIView):
    def post(self, request, category_ref: str):
        serializer = FaqReorderSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            ordered = reorder_faq_category(
                admin=request.user,
                category_ref=category_ref,
                direction=serializer.validated_data["direction"],
            )
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response({"data": ordered}, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Admin FAQs Views (/api/admin/faqs/*)
# ---------------------------------------------------------------------------


class AdminFaqListCreateView(ProtectedFaqsAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "categoryId": (qp.get("categoryId") or "").strip(),
            "status": (qp.get("status") or "").strip(),
            "placement": (qp.get("placement") or "").strip(),
            "sort": (qp.get("sort") or "order").strip(),
            "dir": (qp.get("dir") or "asc").strip().lower(),
            "page": int(qp.get("page") or 1) if str(qp.get("page") or "1").isdigit() else 1,
            "perPage": (
                int(qp.get("perPage") or 10) if str(qp.get("perPage") or "10").isdigit() else 10
            ),
        }

        def _build():
            return list_faqs(
                search=params["search"],
                category_id=params["categoryId"],
                status_filter=params["status"],
                placement=params["placement"],
                sort_field=params["sort"],
                sort_dir=params["dir"],
                page=params["page"],
                per_page=params["perPage"],
            )

        return Response(
            faqs_cache_get_or_set("admin:list", params, _build),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = FaqUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = create_faq(admin=request.user, data=serializer.validated_data)
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class AdminFaqBulkStatusView(ProtectedFaqsAPIView):
    def post(self, request):
        serializer = FaqBulkStatusSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            outcome = bulk_update_faq_status(
                admin=request.user,
                ids=serializer.validated_data["ids"],
                target_status=serializer.validated_data["status"],
            )
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminFaqBulkDeleteView(ProtectedFaqsAPIView):
    def post(self, request):
        serializer = FaqBulkDeleteSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = bulk_delete_faqs(admin=request.user, ids=serializer.validated_data["ids"])
        return Response(outcome, status=status.HTTP_200_OK)


class AdminFaqDetailView(ProtectedFaqsAPIView):
    def get(self, _request, faq_ref: str):
        item = get_faq(faq_ref)
        if item is None:
            return Response({"error": "FAQ not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(item, status=status.HTTP_200_OK)

    def patch(self, request, faq_ref: str):
        serializer = FaqUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_faq(
                admin=request.user,
                faq_ref=faq_ref,
                data=serializer.validated_data,
            )
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, faq_ref: str):
        try:
            outcome = delete_faq(admin=request.user, faq_ref=faq_ref)
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminFaqToggleView(ProtectedFaqsAPIView):
    def post(self, request, faq_ref: str):
        try:
            updated = toggle_faq_status(admin=request.user, faq_ref=faq_ref)
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class AdminFaqReorderView(ProtectedFaqsAPIView):
    def post(self, request, faq_ref: str):
        serializer = FaqReorderSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            ordered = reorder_faq(
                admin=request.user,
                faq_ref=faq_ref,
                direction=serializer.validated_data["direction"],
            )
        except FaqsServiceError as exc:
            return _error_response(exc)
        return Response({"data": ordered}, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Public Storefront Views (/api/faqs/*)
# ---------------------------------------------------------------------------


class PublicFaqListView(APIView):
    """GET /api/faqs/ — published storefront Help Center FAQs & categories."""

    authentication_classes = []
    permission_classes = []

    def get(self, request):
        qp = request.query_params
        params = {
            "placement": (qp.get("placement") or "").strip(),
            "categoryId": (qp.get("categoryId") or "").strip(),
            "search": (qp.get("search") or "").strip(),
        }
        payload = faqs_cache_get_or_set(
            "public:list",
            params,
            lambda: list_published_faqs(
                placement=params["placement"],
                category_id=params["categoryId"],
                search=params["search"],
            ),
            ttl=60,
        )
        return Response(payload, status=status.HTTP_200_OK)


class PublicFaqVoteView(APIView):
    """POST /api/faqs/<faq_ref>/vote — records helpfulness feedback atomically."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [PublicFaqVoteThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def post(self, request, faq_ref: str):
        serializer = PublicFaqVoteSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        updated = vote_faq_helpful(
            faq_ref=faq_ref,
            helpful=serializer.validated_data.get("helpful", True),
        )
        if updated is None:
            return Response({"error": "FAQ not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(updated, status=status.HTTP_200_OK)
