"""Public storefront Contact API URL routing (/api/contact/*)."""

from django.urls import path

from apps.contact.views import PublicContactSettingsView, PublicContactSubmitView

urlpatterns = [
    path("messages", PublicContactSubmitView.as_view(), name="public-contact-submit"),
    path("settings", PublicContactSettingsView.as_view(), name="public-contact-settings"),
]
