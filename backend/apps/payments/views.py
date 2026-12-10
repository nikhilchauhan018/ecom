"""DRF views for Admin Payments and Public Storefront Checkout Methods."""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.common.throttling import AdminAuthenticatedThrottle
from apps.payments.cache import payments_cache_get_or_set
from apps.payments.checkout import (
    initiate_storefront_checkout,
    verify_paypal_checkout,
    verify_razorpay_payment,
    verify_stripe_checkout,
)
from apps.payments.serializers import (
    PaymentMethodCreateSerializer,
    PaymentMethodUpdateSerializer,
    PayPalVerifySerializer,
    RazorpayVerifySerializer,
    StorefrontCheckoutInitiateSerializer,
    StripeVerifySerializer,
    TransactionBulkDeleteSerializer,
    TransactionBulkStatusSerializer,
    TransactionCreateSerializer,
    TransactionRefundSerializer,
    TransactionStatusUpdateSerializer,
)
from apps.payments.services import (
    PaymentsServiceError,
    bulk_delete_transactions,
    bulk_update_transaction_status,
    create_payment_method,
    create_transaction,
    delete_payment_method,
    delete_transaction,
    get_transaction,
    list_payment_methods,
    list_public_payment_methods,
    list_transactions,
    refund_transaction,
    set_default_payment_method,
    toggle_payment_method,
    update_payment_method,
    update_transaction_status,
)


def _error_response(exc: PaymentsServiceError) -> Response:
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


class ProtectedPaymentsAPIView(APIView):
    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


# ---------------------------------------------------------------------------
# Transactions (Admin)
# ---------------------------------------------------------------------------


class TransactionListCreateView(ProtectedPaymentsAPIView):
    """GET/POST /api/admin/payments/transactions"""

    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "status": (qp.get("status") or "").strip(),
            "method": (qp.get("method") or "").strip(),
            "dateFrom": (qp.get("dateFrom") or "").strip(),
            "dateTo": (qp.get("dateTo") or "").strip(),
            "amountMin": (qp.get("amountMin") or "").strip(),
            "amountMax": (qp.get("amountMax") or "").strip(),
            "sort": (qp.get("sort") or "createdAt").strip(),
            "order": (qp.get("order") or "desc").strip().lower(),
            "page": int(qp.get("page") or 1) if str(qp.get("page") or "1").isdigit() else 1,
            "pageSize": int(qp.get("pageSize") or 10)
            if str(qp.get("pageSize") or "10").isdigit()
            else 10,
        }

        def _build():
            return list_transactions(
                search=params["search"],
                status_filter=params["status"],
                method_filter=params["method"],
                date_from=params["dateFrom"],
                date_to=params["dateTo"],
                amount_min=params["amountMin"],
                amount_max=params["amountMax"],
                sort_field=params["sort"],
                sort_order=params["order"],
                page=params["page"],
                page_size=params["pageSize"],
            )

        return Response(
            payments_cache_get_or_set("transactions:list", params, _build),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = TransactionCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = create_transaction(admin=request.user, data=serializer.validated_data)
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class TransactionDetailView(ProtectedPaymentsAPIView):
    """GET/DELETE /api/admin/payments/transactions/<txn_ref>"""

    def get(self, _request, txn_ref: str):
        item = get_transaction(txn_ref)
        if item is None:
            return Response({"error": "Transaction not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(item, status=status.HTTP_200_OK)

    def delete(self, request, txn_ref: str):
        outcome = delete_transaction(admin=request.user, txn_ref=txn_ref)
        return Response(outcome, status=status.HTTP_200_OK)


class TransactionStatusView(ProtectedPaymentsAPIView):
    """POST /api/admin/payments/transactions/<txn_ref>/status"""

    def post(self, request, txn_ref: str):
        serializer = TransactionStatusUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_transaction_status(
                admin=request.user,
                txn_ref=txn_ref,
                target_status=serializer.validated_data["status"],
                note=serializer.validated_data.get("note", ""),
            )
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class TransactionRefundView(ProtectedPaymentsAPIView):
    """POST /api/admin/payments/transactions/<txn_ref>/refund"""

    def post(self, request, txn_ref: str):
        serializer = TransactionRefundSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = refund_transaction(
                admin=request.user,
                txn_ref=txn_ref,
                amount=serializer.validated_data["amount"],
                reason=serializer.validated_data.get("reason", ""),
            )
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class TransactionBulkStatusView(ProtectedPaymentsAPIView):
    """POST /api/admin/payments/transactions/bulk-status"""

    def post(self, request):
        serializer = TransactionBulkStatusSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = bulk_update_transaction_status(
            admin=request.user,
            refs=serializer.validated_data["ids"],
            target_status=serializer.validated_data["status"],
        )
        return Response(outcome, status=status.HTTP_200_OK)


class TransactionBulkDeleteView(ProtectedPaymentsAPIView):
    """POST /api/admin/payments/transactions/bulk-delete"""

    def post(self, request):
        serializer = TransactionBulkDeleteSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = bulk_delete_transactions(
            admin=request.user,
            refs=serializer.validated_data["ids"],
        )
        return Response(outcome, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Payment Methods (Admin)
# ---------------------------------------------------------------------------


class PaymentMethodListCreateView(ProtectedPaymentsAPIView):
    """GET/POST /api/admin/payments/methods"""

    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "type": (qp.get("type") or "").strip(),
            "status": (qp.get("status") or "").strip(),
        }

        def _build():
            return list_payment_methods(
                search=params["search"],
                method_type=params["type"],
                status_filter=params["status"],
            )

        return Response(
            payments_cache_get_or_set("methods:list", params, _build),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = PaymentMethodCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = create_payment_method(admin=request.user, data=serializer.validated_data)
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class PaymentMethodDetailView(ProtectedPaymentsAPIView):
    """PATCH/DELETE /api/admin/payments/methods/<method_ref>"""

    def patch(self, request, method_ref: str):
        serializer = PaymentMethodUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_payment_method(
                admin=request.user,
                method_ref=method_ref,
                data=serializer.validated_data,
            )
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, method_ref: str):
        try:
            outcome = delete_payment_method(admin=request.user, method_ref=method_ref)
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class PaymentMethodToggleView(ProtectedPaymentsAPIView):
    """POST /api/admin/payments/methods/<method_ref>/toggle"""

    def post(self, request, method_ref: str):
        try:
            updated = toggle_payment_method(admin=request.user, method_ref=method_ref)
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class PaymentMethodSetDefaultView(ProtectedPaymentsAPIView):
    """POST /api/admin/payments/methods/<method_ref>/set-default"""

    def post(self, request, method_ref: str):
        try:
            updated = set_default_payment_method(admin=request.user, method_ref=method_ref)
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Public Storefront Checkout Methods
# ---------------------------------------------------------------------------


class PublicCheckoutThrottle(SimpleRateThrottle):
    """Per-IP rate limiter for public storefront checkout and payment verification."""

    scope = "storefront_checkout"
    rate = "30/min"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class PublicPaymentMethodListView(APIView):
    """GET /api/payments/methods — Public read-only list of enabled checkout methods."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request):
        data = payments_cache_get_or_set(
            "public:methods:list",
            None,
            lambda: {"data": list_public_payment_methods()},
            ttl=60,
        )
        return Response(data, status=status.HTTP_200_OK)


class PublicCheckoutAPIView(APIView):
    authentication_classes = []
    permission_classes = []
    throttle_classes = [PublicCheckoutThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class PublicCheckoutInitiateView(PublicCheckoutAPIView):
    """POST /api/payments/checkout/initiate — Creates order & starts chosen payment flow."""

    def post(self, request):
        serializer = StorefrontCheckoutInitiateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        origin = request.headers.get("Origin") or ""
        try:
            result = initiate_storefront_checkout(
                data=serializer.validated_data,
                request_origin=origin,
            )
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(result, status=status.HTTP_201_CREATED)


class PublicRazorpayVerifyView(PublicCheckoutAPIView):
    """POST /api/payments/checkout/razorpay/verify — Verifies Razorpay HMAC signature."""

    def post(self, request):
        serializer = RazorpayVerifySerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        data = serializer.validated_data
        try:
            result = verify_razorpay_payment(
                order_ref=data["orderId"],
                razorpay_order_id=data["razorpay_order_id"],
                razorpay_payment_id=data["razorpay_payment_id"],
                razorpay_signature=data["razorpay_signature"],
            )
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class PublicStripeVerifyView(PublicCheckoutAPIView):
    """POST /api/payments/checkout/stripe/verify — Verifies Stripe Checkout Session status."""

    def post(self, request):
        serializer = StripeVerifySerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        data = serializer.validated_data
        try:
            result = verify_stripe_checkout(
                order_ref=data["orderId"],
                session_id=data["sessionId"],
            )
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class PublicPayPalVerifyView(PublicCheckoutAPIView):
    """POST /api/payments/checkout/paypal/verify — Captures & verifies PayPal order."""

    def post(self, request):
        serializer = PayPalVerifySerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        data = serializer.validated_data
        try:
            result = verify_paypal_checkout(
                order_ref=data["orderId"],
                paypal_order_id=data["paypalOrderId"],
            )
        except PaymentsServiceError as exc:
            return _error_response(exc)
        return Response(result, status=status.HTTP_200_OK)
