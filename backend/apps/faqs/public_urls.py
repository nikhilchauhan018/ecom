"""Public storefront FAQs API URL routing (/api/faqs/*)."""

from django.urls import path

from apps.faqs.views import PublicFaqListView, PublicFaqVoteView

urlpatterns = [
    path("", PublicFaqListView.as_view(), name="public-faqs-list"),
    path("<str:faq_ref>/vote", PublicFaqVoteView.as_view(), name="public-faqs-vote"),
]
