"""Root URL configuration for Cloth Ceiling backend API."""

from django.urls import include, path

urlpatterns = [
    path("api/", include("apps.common.urls")),
    path("api/admin/auth/", include("apps.admin_auth.urls")),
    path("api/admin/dashboard/", include("apps.dashboard.urls")),
    path("api/admin/ecommerce/", include("apps.ecommerce.urls")),
    path("api/ecommerce/", include("apps.ecommerce.public_urls")),
    path("api/admin/pages/", include("apps.pages.urls")),
    path("api/pages/", include("apps.pages.public_urls")),
    path("api/admin/blog/", include("apps.blog.urls")),
    path("api/blog/", include("apps.blog.public_urls")),
    path("api/admin/payments/", include("apps.payments.urls")),
    path("api/payments/", include("apps.payments.public_urls")),
    path("api/admin/ads/", include("apps.ads.urls")),
    path("api/ads/", include("apps.ads.public_urls")),
    path("api/admin/contacts/", include("apps.contact.urls")),
    path("api/contact/", include("apps.contact.public_urls")),
    path("api/admin/sliders/", include("apps.sliders.urls")),
    path("api/sliders/", include("apps.sliders.public_urls")),
    path("api/admin/faqs/", include("apps.faqs.urls")),
    path("api/faqs/", include("apps.faqs.public_urls")),
    path("api/admin/newsletters/", include("apps.newsletters.urls")),
    path("api/newsletters/", include("apps.newsletters.public_urls")),
    path("api/admin/locations/", include("apps.locations.urls")),
    path("api/locations/", include("apps.locations.public_urls")),
    path("api/admin/media/", include("apps.media.urls")),
    path("api/media/", include("apps.media.public_urls")),
]
