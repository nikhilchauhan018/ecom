"""DRF views for Admin Contact Management and Public Storefront Contact endpoints."""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.common.throttling import AdminAuthenticatedThrottle
from apps.contact.cache import contact_cache_get_or_set
from apps.contact.serializers import (
    ContactBulkDeleteSerializer,
    ContactBulkStatusSerializer,
    ContactNoteSerializer,
    ContactReplySerializer,
    ContactSettingsUpdateSerializer,
    ContactUpdateSerializer,
    PublicContactSubmitSerializer,
)
from apps.contact.services import (
    ContactServiceError,
    add_contact_note,
    bulk_delete_contacts,
    bulk_update_contact_status,
    delete_contact,
    get_contact,
    get_contact_settings,
    get_public_contact_settings,
    get_unread_contact_count,
    list_contacts,
    reply_to_contact,
    submit_public_contact_inquiry,
    update_contact,
    update_contact_settings,
)


def _error_response(exc: ContactServiceError) -> Response:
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


def _client_ip(request) -> str:
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return str(request.META.get("REMOTE_ADDR", "")).strip()[:64]


class PublicContactSubmitThrottle(SimpleRateThrottle):
    """Per-IP rate limiter for public storefront contact form submissions."""

    scope = "contact_submit"
    rate = "10/min"

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class ProtectedContactAPIView(APIView):
    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


# ---------------------------------------------------------------------------
# Admin Contact Views (/api/admin/contacts/*)
# ---------------------------------------------------------------------------


class AdminContactListView(ProtectedContactAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "status": (qp.get("status") or "").strip(),
            "topic": (qp.get("topic") or "").strip(),
            "priority": (qp.get("priority") or "").strip(),
            "sort": (qp.get("sort") or "createdAt").strip(),
            "order": (qp.get("order") or "desc").strip().lower(),
            "page": int(qp.get("page") or 1) if str(qp.get("page") or "1").isdigit() else 1,
            "pageSize": (
                int(qp.get("pageSize") or 10) if str(qp.get("pageSize") or "10").isdigit() else 10
            ),
        }

        def _build():
            return list_contacts(
                search=params["search"],
                status_filter=params["status"],
                topic_filter=params["topic"],
                priority_filter=params["priority"],
                sort_field=params["sort"],
                sort_order=params["order"],
                page=params["page"],
                page_size=params["pageSize"],
            )

        return Response(
            contact_cache_get_or_set("admin:list", params, _build),
            status=status.HTTP_200_OK,
        )


class AdminContactUnreadCountView(ProtectedContactAPIView):
    def get(self, _request):
        payload = contact_cache_get_or_set(
            "admin:unread_count",
            {},
            get_unread_contact_count,
            ttl=30,
        )
        return Response(payload, status=status.HTTP_200_OK)


class AdminContactSettingsView(ProtectedContactAPIView):
    def get(self, _request):
        payload = contact_cache_get_or_set(
            "admin:settings",
            {},
            get_contact_settings,
            ttl=60,
        )
        return Response(payload, status=status.HTTP_200_OK)

    def patch(self, request):
        serializer = ContactSettingsUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        updated = update_contact_settings(admin=request.user, data=serializer.validated_data)
        return Response(updated, status=status.HTTP_200_OK)


class AdminContactBulkStatusView(ProtectedContactAPIView):
    def post(self, request):
        serializer = ContactBulkStatusSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            outcome = bulk_update_contact_status(
                admin=request.user,
                refs=serializer.validated_data["ids"],
                target_status=serializer.validated_data["status"],
            )
        except ContactServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminContactBulkDeleteView(ProtectedContactAPIView):
    def post(self, request):
        serializer = ContactBulkDeleteSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = bulk_delete_contacts(
            admin=request.user,
            refs=serializer.validated_data["ids"],
        )
        return Response(outcome, status=status.HTTP_200_OK)


class AdminContactDetailView(ProtectedContactAPIView):
    def get(self, _request, contact_ref: str):
        item = get_contact(contact_ref)
        if item is None:
            return Response({"error": "Message not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(item, status=status.HTTP_200_OK)

    def patch(self, request, contact_ref: str):
        serializer = ContactUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_contact(
                admin=request.user,
                contact_ref=contact_ref,
                data=serializer.validated_data,
            )
        except ContactServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, contact_ref: str):
        outcome = delete_contact(admin=request.user, contact_ref=contact_ref)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminContactReplyView(ProtectedContactAPIView):
    def post(self, request, contact_ref: str):
        serializer = ContactReplySerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = reply_to_contact(
                admin=request.user,
                contact_ref=contact_ref,
                message=serializer.validated_data["message"],
                mark_resolved=serializer.validated_data.get("markResolved", False),
            )
        except ContactServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class AdminContactNoteView(ProtectedContactAPIView):
    def post(self, request, contact_ref: str):
        serializer = ContactNoteSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = add_contact_note(
                admin=request.user,
                contact_ref=contact_ref,
                text=serializer.validated_data["text"],
            )
        except ContactServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Public Storefront Views (/api/contact/*)
# ---------------------------------------------------------------------------


class PublicContactSubmitView(APIView):
    """POST /api/contact/messages — storefront customer inquiry submission."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [PublicContactSubmitThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def post(self, request):
        serializer = PublicContactSubmitSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            outcome = submit_public_contact_inquiry(
                data=serializer.validated_data,
                source_ip=_client_ip(request),
            )
        except ContactServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_201_CREATED)


class PublicContactSettingsView(APIView):
    """GET /api/contact/settings — public store support channels and hours."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request):
        payload = contact_cache_get_or_set(
            "public:settings",
            {},
            get_public_contact_settings,
            ttl=60,
        )
        return Response(payload, status=status.HTTP_200_OK)
