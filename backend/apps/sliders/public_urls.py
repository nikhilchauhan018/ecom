"""Public storefront Sliders API URL routing (/api/sliders/*)."""

from django.urls import path

from apps.sliders.views import PublicSliderByPlacementView, PublicSliderMediaView

urlpatterns = [
    path("placement", PublicSliderByPlacementView.as_view(), name="public-sliders-placement"),
    path("media/<str:media_id>", PublicSliderMediaView.as_view(), name="public-sliders-media"),
]
