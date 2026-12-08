"""Admin URL routes for CMS Pages (/api/admin/pages/*)."""

from django.urls import path

from .views import (
    AdminPageBulkDeleteView,
    AdminPageBulkStatusView,
    AdminPageDetailView,
    AdminPageListCreateView,
    AdminPageRestoreRevisionView,
    AdminPageRevisionsView,
    AdminPageUploadImageView,
)

urlpatterns = [
    path("", AdminPageListCreateView.as_view(), name="admin-pages-list-create"),
    path("bulk-status", AdminPageBulkStatusView.as_view(), name="admin-pages-bulk-status"),
    path("bulk-delete", AdminPageBulkDeleteView.as_view(), name="admin-pages-bulk-delete"),
    path("upload-image", AdminPageUploadImageView.as_view(), name="admin-pages-upload-image"),
    path("<int:page_id>", AdminPageDetailView.as_view(), name="admin-pages-detail"),
    path(
        "<int:page_id>/revisions",
        AdminPageRevisionsView.as_view(),
        name="admin-pages-revisions",
    ),
    path(
        "<int:page_id>/revisions/<str:revision_id>/restore",
        AdminPageRestoreRevisionView.as_view(),
        name="admin-pages-revision-restore",
    ),
]
