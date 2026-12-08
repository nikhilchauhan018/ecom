"""Public Storefront URL routes for published CMS Pages (/api/pages/*)."""

from django.urls import path

from .views import PublicPageDetailView, PublicPageListView, PublicPageMediaView

urlpatterns = [
    path("", PublicPageListView.as_view(), name="public-pages-list"),
    path("media/<str:media_id>", PublicPageMediaView.as_view(), name="public-pages-media"),
    path("<slug:slug>", PublicPageDetailView.as_view(), name="public-pages-detail"),
]
