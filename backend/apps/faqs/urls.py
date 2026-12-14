"""Admin FAQs API URL routing (/api/admin/faqs/*)."""

from django.urls import path

from apps.faqs.views import (
    AdminFaqBulkDeleteView,
    AdminFaqBulkStatusView,
    AdminFaqCategoryDetailView,
    AdminFaqCategoryListCreateView,
    AdminFaqCategoryReorderView,
    AdminFaqCategoryToggleView,
    AdminFaqDetailView,
    AdminFaqListCreateView,
    AdminFaqReorderView,
    AdminFaqToggleView,
)

urlpatterns = [
    path("categories", AdminFaqCategoryListCreateView.as_view(), name="admin-faq-categories-list"),
    path(
        "categories/<str:category_ref>",
        AdminFaqCategoryDetailView.as_view(),
        name="admin-faq-categories-detail",
    ),
    path(
        "categories/<str:category_ref>/toggle",
        AdminFaqCategoryToggleView.as_view(),
        name="admin-faq-categories-toggle",
    ),
    path(
        "categories/<str:category_ref>/reorder",
        AdminFaqCategoryReorderView.as_view(),
        name="admin-faq-categories-reorder",
    ),
    path("", AdminFaqListCreateView.as_view(), name="admin-faqs-list-create"),
    path("bulk-status", AdminFaqBulkStatusView.as_view(), name="admin-faqs-bulk-status"),
    path("bulk-delete", AdminFaqBulkDeleteView.as_view(), name="admin-faqs-bulk-delete"),
    path("<str:faq_ref>", AdminFaqDetailView.as_view(), name="admin-faqs-detail"),
    path("<str:faq_ref>/toggle", AdminFaqToggleView.as_view(), name="admin-faqs-toggle"),
    path("<str:faq_ref>/reorder", AdminFaqReorderView.as_view(), name="admin-faqs-reorder"),
]
