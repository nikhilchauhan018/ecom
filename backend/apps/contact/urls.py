"""Admin Contact API URL routing (/api/admin/contacts/*)."""

from django.urls import path

from apps.contact.views import (
    AdminContactBulkDeleteView,
    AdminContactBulkStatusView,
    AdminContactDetailView,
    AdminContactListView,
    AdminContactNoteView,
    AdminContactReplyView,
    AdminContactSettingsView,
    AdminContactUnreadCountView,
)

urlpatterns = [
    path("", AdminContactListView.as_view(), name="admin-contacts-list"),
    path("unread-count", AdminContactUnreadCountView.as_view(), name="admin-contacts-unread-count"),
    path("settings", AdminContactSettingsView.as_view(), name="admin-contacts-settings"),
    path("bulk-status", AdminContactBulkStatusView.as_view(), name="admin-contacts-bulk-status"),
    path("bulk-delete", AdminContactBulkDeleteView.as_view(), name="admin-contacts-bulk-delete"),
    path("<str:contact_ref>", AdminContactDetailView.as_view(), name="admin-contacts-detail"),
    path("<str:contact_ref>/reply", AdminContactReplyView.as_view(), name="admin-contacts-reply"),
    path("<str:contact_ref>/notes", AdminContactNoteView.as_view(), name="admin-contacts-notes"),
]
