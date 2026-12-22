"""Public Media Library file-serving URL routing (/api/media/*)."""

from django.urls import path

from apps.media.views import PublicMediaFileView

urlpatterns = [
    path("files/<str:binary_id>", PublicMediaFileView.as_view(), name="public-media-file"),
]
