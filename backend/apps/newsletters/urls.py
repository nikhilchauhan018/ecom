"""Admin Newsletters API URL routing (/api/admin/newsletters/*)."""

from django.urls import path

from apps.newsletters.views import (
    AdminCampaignContextView,
    AdminCampaignDetailView,
    AdminCampaignDuplicateView,
    AdminCampaignListCreateView,
    AdminCampaignSendView,
    AdminNewsletterSettingsView,
    AdminSubscriberBulkDeleteView,
    AdminSubscriberBulkStatusView,
    AdminSubscriberDetailView,
    AdminSubscriberListCreateView,
    AdminSubscriberToggleView,
)

urlpatterns = [
    path("subscribers", AdminSubscriberListCreateView.as_view(), name="admin-nl-subscribers-list"),
    path(
        "subscribers/bulk-status",
        AdminSubscriberBulkStatusView.as_view(),
        name="admin-nl-subscribers-bulk-status",
    ),
    path(
        "subscribers/bulk-delete",
        AdminSubscriberBulkDeleteView.as_view(),
        name="admin-nl-subscribers-bulk-delete",
    ),
    path(
        "subscribers/<str:sub_ref>",
        AdminSubscriberDetailView.as_view(),
        name="admin-nl-subscribers-detail",
    ),
    path(
        "subscribers/<str:sub_ref>/toggle",
        AdminSubscriberToggleView.as_view(),
        name="admin-nl-subscribers-toggle",
    ),
    path("campaigns", AdminCampaignListCreateView.as_view(), name="admin-nl-campaigns-list"),
    path(
        "campaigns/context", AdminCampaignContextView.as_view(), name="admin-nl-campaigns-context"
    ),
    path(
        "campaigns/<str:camp_ref>",
        AdminCampaignDetailView.as_view(),
        name="admin-nl-campaigns-detail",
    ),
    path(
        "campaigns/<str:camp_ref>/send",
        AdminCampaignSendView.as_view(),
        name="admin-nl-campaigns-send",
    ),
    path(
        "campaigns/<str:camp_ref>/duplicate",
        AdminCampaignDuplicateView.as_view(),
        name="admin-nl-campaigns-duplicate",
    ),
    path("settings", AdminNewsletterSettingsView.as_view(), name="admin-nl-settings"),
]
