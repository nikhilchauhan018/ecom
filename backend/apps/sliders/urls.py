"""Admin Sliders API URL routing (/api/admin/sliders/*)."""

from django.urls import path

from apps.sliders.views import (
    AdminSlideCreateView,
    AdminSlideDetailView,
    AdminSliderDetailView,
    AdminSlideReorderView,
    AdminSliderListCreateView,
    AdminSliderToggleView,
    AdminSliderUploadImageView,
    AdminSlideToggleView,
)

urlpatterns = [
    path("", AdminSliderListCreateView.as_view(), name="admin-sliders-list-create"),
    path("upload-image", AdminSliderUploadImageView.as_view(), name="admin-sliders-upload-image"),
    path("<str:slider_ref>", AdminSliderDetailView.as_view(), name="admin-sliders-detail"),
    path("<str:slider_ref>/toggle", AdminSliderToggleView.as_view(), name="admin-sliders-toggle"),
    path("<str:slider_ref>/slides", AdminSlideCreateView.as_view(), name="admin-slides-create"),
    path(
        "<str:slider_ref>/slides/reorder",
        AdminSlideReorderView.as_view(),
        name="admin-slides-reorder",
    ),
    path(
        "<str:slider_ref>/slides/<str:slide_id>",
        AdminSlideDetailView.as_view(),
        name="admin-slides-detail",
    ),
    path(
        "<str:slider_ref>/slides/<str:slide_id>/toggle",
        AdminSlideToggleView.as_view(),
        name="admin-slides-toggle",
    ),
]
