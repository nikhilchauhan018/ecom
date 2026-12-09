"""Public Storefront URL routes for Blog (/api/blog/*)."""

from django.urls import path

from .views import (
    PublicBlogMediaView,
    PublicBlogPostDetailView,
    PublicBlogPostListView,
    PublicBlogTermListView,
)

urlpatterns = [
    path("posts", PublicBlogPostListView.as_view(), name="public-blog-posts-list"),
    path("posts/<slug:slug>", PublicBlogPostDetailView.as_view(), name="public-blog-posts-detail"),
    path("terms/<str:kind>", PublicBlogTermListView.as_view(), name="public-blog-terms-list"),
    path("media/<str:media_id>", PublicBlogMediaView.as_view(), name="public-blog-media"),
]
