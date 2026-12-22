"""DRF views for Admin Newsletters management and Public Storefront Subscription APIs."""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.common.throttling import AdminAuthenticatedThrottle
from apps.newsletters.cache import newsletters_cache_get_or_set
from apps.newsletters.serializers import (
    CampaignUpsertSerializer,
    NewsletterSettingsSerializer,
    PublicSubscribeSerializer,
    PublicUnsubscribeSerializer,
    SubscriberBulkDeleteSerializer,
    SubscriberBulkStatusSerializer,
    SubscriberUpsertSerializer,
)
from apps.newsletters.services import (
    NewslettersServiceError,
    bulk_delete_subscribers,
    bulk_update_subscriber_status,
    create_campaign,
    create_subscriber,
    delete_campaign,
    delete_subscriber,
    duplicate_campaign,
    get_campaign_form_context,
    get_newsletter_settings,
    get_public_newsletter_config,
    list_campaigns,
    list_subscribers,
    send_campaign_now,
    subscribe_storefront_newsletter,
    toggle_subscriber_status,
    unsubscribe_storefront_newsletter,
    update_campaign,
    update_newsletter_settings,
    update_subscriber,
)


def _error_response(exc: NewslettersServiceError) -> Response:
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


class PublicNewsletterThrottle(SimpleRateThrottle):
    """Per-IP rate limiter for public newsletter subscribe/unsubscribe requests."""

    scope = "newsletter_public"
    rate = "15/min"

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class ProtectedNewslettersAPIView(APIView):
    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


# ---------------------------------------------------------------------------
# Admin Subscribers Views (/api/admin/newsletters/subscribers*)
# ---------------------------------------------------------------------------


class AdminSubscriberListCreateView(ProtectedNewslettersAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "status": (qp.get("status") or "").strip(),
            "source": (qp.get("source") or "").strip(),
            "sort": (qp.get("sort") or "subscribedAt").strip(),
            "dir": (qp.get("dir") or "desc").strip().lower(),
            "page": int(qp.get("page") or 1) if str(qp.get("page") or "1").isdigit() else 1,
            "perPage": (
                int(qp.get("perPage") or 10) if str(qp.get("perPage") or "10").isdigit() else 10
            ),
        }

        def _build():
            return list_subscribers(
                search=params["search"],
                status_filter=params["status"],
                source_filter=params["source"],
                sort_field=params["sort"],
                sort_dir=params["dir"],
                page=params["page"],
                per_page=params["perPage"],
            )

        return Response(
            newsletters_cache_get_or_set("admin:subscribers", params, _build),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = SubscriberUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = create_subscriber(admin=request.user, data=serializer.validated_data)
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class AdminSubscriberBulkStatusView(ProtectedNewslettersAPIView):
    def post(self, request):
        serializer = SubscriberBulkStatusSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = bulk_update_subscriber_status(
            admin=request.user,
            ids=serializer.validated_data["ids"],
            target_status=serializer.validated_data["status"],
        )
        return Response(outcome, status=status.HTTP_200_OK)


class AdminSubscriberBulkDeleteView(ProtectedNewslettersAPIView):
    def post(self, request):
        serializer = SubscriberBulkDeleteSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = bulk_delete_subscribers(admin=request.user, ids=serializer.validated_data["ids"])
        return Response(outcome, status=status.HTTP_200_OK)


class AdminSubscriberDetailView(ProtectedNewslettersAPIView):
    def patch(self, request, sub_ref: str):
        serializer = SubscriberUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_subscriber(
                admin=request.user,
                sub_ref=sub_ref,
                data=serializer.validated_data,
            )
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, sub_ref: str):
        try:
            outcome = delete_subscriber(admin=request.user, sub_ref=sub_ref)
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminSubscriberToggleView(ProtectedNewslettersAPIView):
    def post(self, request, sub_ref: str):
        try:
            updated = toggle_subscriber_status(admin=request.user, sub_ref=sub_ref)
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Admin Campaigns Views (/api/admin/newsletters/campaigns*)
# ---------------------------------------------------------------------------


class AdminCampaignListCreateView(ProtectedNewslettersAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "status": (qp.get("status") or "").strip(),
        }
        payload = newsletters_cache_get_or_set(
            "admin:campaigns",
            params,
            lambda: list_campaigns(search=params["search"], status_filter=params["status"]),
        )
        return Response(payload, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = CampaignUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = create_campaign(admin=request.user, data=serializer.validated_data)
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class AdminCampaignContextView(ProtectedNewslettersAPIView):
    def get(self, request):
        camp_ref = (request.query_params.get("id") or "").strip()
        try:
            payload = get_campaign_form_context(camp_ref=camp_ref)
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(payload, status=status.HTTP_200_OK)


class AdminCampaignDetailView(ProtectedNewslettersAPIView):
    def get(self, _request, camp_ref: str):
        try:
            payload = get_campaign_form_context(camp_ref=camp_ref)
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(payload, status=status.HTTP_200_OK)

    def patch(self, request, camp_ref: str):
        serializer = CampaignUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_campaign(
                admin=request.user,
                camp_ref=camp_ref,
                data=serializer.validated_data,
            )
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, camp_ref: str):
        try:
            outcome = delete_campaign(admin=request.user, camp_ref=camp_ref)
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminCampaignSendView(ProtectedNewslettersAPIView):
    def post(self, request, camp_ref: str):
        try:
            sent = send_campaign_now(admin=request.user, camp_ref=camp_ref)
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(sent, status=status.HTTP_200_OK)


class AdminCampaignDuplicateView(ProtectedNewslettersAPIView):
    def post(self, request, camp_ref: str):
        try:
            copy = duplicate_campaign(admin=request.user, camp_ref=camp_ref)
        except NewslettersServiceError as exc:
            return _error_response(exc)
        return Response(copy, status=status.HTTP_201_CREATED)


# ---------------------------------------------------------------------------
# Admin Settings View (/api/admin/newsletters/settings)
# ---------------------------------------------------------------------------


class AdminNewsletterSettingsView(ProtectedNewslettersAPIView):
    def get(self, _request):
        payload = newsletters_cache_get_or_set(
            "admin:settings",
            {},
            get_newsletter_settings,
        )
        return Response(payload, status=status.HTTP_200_OK)

    def patch(self, request):
        serializer = NewsletterSettingsSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        updated = update_newsletter_settings(admin=request.user, data=serializer.validated_data)
        return Response(updated, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Public Storefront Views (/api/newsletters/*)
# ---------------------------------------------------------------------------


class PublicNewsletterConfigView(APIView):
    """GET /api/newsletters/config — safe storefront newsletter signup config."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request):
        payload = newsletters_cache_get_or_set(
            "public:config",
            {},
            get_public_newsletter_config,
            ttl=60,
        )
        return Response(payload, status=status.HTTP_200_OK)


class PublicNewsletterSubscribeView(APIView):
    """POST /api/newsletters/subscribe — rate-limited storefront opt-in."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [PublicNewsletterThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def post(self, request):
        serializer = PublicSubscribeSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        result = subscribe_storefront_newsletter(data=serializer.validated_data)
        return Response(result, status=status.HTTP_200_OK)


class PublicNewsletterUnsubscribeView(APIView):
    """POST /api/newsletters/unsubscribe — rate-limited public opt-out."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [PublicNewsletterThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def post(self, request):
        serializer = PublicUnsubscribeSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        result = unsubscribe_storefront_newsletter(email=serializer.validated_data["email"])
        return Response(result, status=status.HTTP_200_OK)
