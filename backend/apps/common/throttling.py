"""Redis-backed DRF throttles protecting API endpoints from fake requests & load spikes."""

from __future__ import annotations

from rest_framework.throttling import SimpleRateThrottle

from .rate_limit import get_client_ip


class _ClientIPThrottle(SimpleRateThrottle):
    """Base IP-keyed throttle safe behind Render & Cloudflare proxies."""

    def get_cache_key(self, request, view):
        ip = get_client_ip(request)
        return self.cache_format % {"scope": self.scope, "ident": ip}


class HealthCheckThrottle(_ClientIPThrottle):
    scope = "health"


class AdminStatusThrottle(_ClientIPThrottle):
    scope = "admin_status"


class AdminAuthBurstThrottle(_ClientIPThrottle):
    """Limits login/setup/register bursts per IP before CPU-heavy Argon2 runs."""

    scope = "admin_auth_burst"


class AdminAuthenticatedThrottle(SimpleRateThrottle):
    """Limits authenticated admin API volume per admin user."""

    scope = "admin_authenticated"

    def get_cache_key(self, request, view):
        user = getattr(request, "user", None)
        ident = str(getattr(user, "id", "")) or get_client_ip(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}
