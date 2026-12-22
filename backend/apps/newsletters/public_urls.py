"""Public storefront Newsletters API URL routing (/api/newsletters/*)."""

from django.urls import path

from apps.newsletters.views import (
    PublicNewsletterConfigView,
    PublicNewsletterSubscribeView,
    PublicNewsletterUnsubscribeView,
)

urlpatterns = [
    path("config", PublicNewsletterConfigView.as_view(), name="public-nl-config"),
    path("subscribe", PublicNewsletterSubscribeView.as_view(), name="public-nl-subscribe"),
    path("unsubscribe", PublicNewsletterUnsubscribeView.as_view(), name="public-nl-unsubscribe"),
]
