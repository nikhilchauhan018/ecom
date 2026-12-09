"""Admin URL routes for Payments (/api/admin/payments/*)."""

from django.urls import path

from apps.payments.views import (
    PaymentMethodDetailView,
    PaymentMethodListCreateView,
    PaymentMethodSetDefaultView,
    PaymentMethodToggleView,
    TransactionBulkDeleteView,
    TransactionBulkStatusView,
    TransactionDetailView,
    TransactionListCreateView,
    TransactionRefundView,
    TransactionStatusView,
)

urlpatterns = [
    path("transactions", TransactionListCreateView.as_view(), name="payments-transactions-list"),
    path(
        "transactions/bulk-status",
        TransactionBulkStatusView.as_view(),
        name="payments-transactions-bulk-status",
    ),
    path(
        "transactions/bulk-delete",
        TransactionBulkDeleteView.as_view(),
        name="payments-transactions-bulk-delete",
    ),
    path(
        "transactions/<str:txn_ref>",
        TransactionDetailView.as_view(),
        name="payments-transaction-detail",
    ),
    path(
        "transactions/<str:txn_ref>/status",
        TransactionStatusView.as_view(),
        name="payments-transaction-status",
    ),
    path(
        "transactions/<str:txn_ref>/refund",
        TransactionRefundView.as_view(),
        name="payments-transaction-refund",
    ),
    path("methods", PaymentMethodListCreateView.as_view(), name="payments-methods-list"),
    path(
        "methods/<str:method_ref>", PaymentMethodDetailView.as_view(), name="payments-method-detail"
    ),
    path(
        "methods/<str:method_ref>/toggle",
        PaymentMethodToggleView.as_view(),
        name="payments-method-toggle",
    ),
    path(
        "methods/<str:method_ref>/set-default",
        PaymentMethodSetDefaultView.as_view(),
        name="payments-method-set-default",
    ),
]
