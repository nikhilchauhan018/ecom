"""Versioned Redis cache layer for Dashboard summary and Sales Reports."""

from __future__ import annotations

from django.core.cache import cache

_VERSION_KEY = "dashboard:cache_version"
SUMMARY_CACHE_TTL_SEC = 60
REPORT_CACHE_TTL_SEC = 120


def get_cache_version() -> int:
    version = cache.get(_VERSION_KEY)
    if isinstance(version, int) and version > 0:
        return version
    cache.set(_VERSION_KEY, 1, timeout=None)
    return 1


def invalidate_dashboard_cache() -> int:
    """Bump cache version so all Dashboard summary & report keys refresh cleanly."""
    next_version = get_cache_version() + 1
    cache.set(_VERSION_KEY, next_version, timeout=None)
    return next_version


def summary_cache_key() -> str:
    return f"dashboard:v{get_cache_version()}:summary"


def report_cache_key(range_key: str) -> str:
    return f"dashboard:v{get_cache_version()}:report:{range_key}"
