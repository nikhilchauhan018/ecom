"""Admin URL routes for Blog (/api/admin/blog/*)."""

from django.urls import path

from .views import (
    AdminBlogPostDetailView,
    AdminBlogPostListCreateView,
    AdminBlogTermDetailView,
    AdminBlogTermListCreateView,
    AdminBlogUploadImageView,
)

urlpatterns = [
    path("posts", AdminBlogPostListCreateView.as_view(), name="admin-blog-posts-list-create"),
    path("posts/<int:post_id>", AdminBlogPostDetailView.as_view(), name="admin-blog-posts-detail"),
    path(
        "terms/<str:kind>",
        AdminBlogTermListCreateView.as_view(),
        name="admin-blog-terms-list-create",
    ),
    path(
        "terms/<str:kind>/<int:term_id>",
        AdminBlogTermDetailView.as_view(),
        name="admin-blog-terms-detail",
    ),
    path("upload-image", AdminBlogUploadImageView.as_view(), name="admin-blog-upload-image"),
]
