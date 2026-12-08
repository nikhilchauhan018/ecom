"""Versioned Upstash Redis caching helpers for Ecommerce APIs."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from django.core.cache import cache

from apps.dashboard.cache import invalidate_dashboard_cache

_ECOM_VERSION_KEY = "ecommerce:cache:version"
_DEFAULT_TTL_SECONDS = 45


def get_ecommerce_cache_version() -> int:
    version = cache.get(_ECOM_VERSION_KEY)
    if isinstance(version, int) and version > 0:
        return version
    cache.set(_ECOM_VERSION_KEY, 1, timeout=None)
    return 1


def invalidate_ecommerce_cache(*, include_dashboard: bool = True) -> int:
    """Bump ecommerce cache version (O(1)) and optionally invalidate dashboard cache."""
    next_version = get_ecommerce_cache_version() + 1
    cache.set(_ECOM_VERSION_KEY, next_version, timeout=None)
    if include_dashboard:
        invalidate_dashboard_cache()
    return next_version


def make_cache_key(section: str, params: dict[str, Any] | None = None) -> str:
    version = get_ecommerce_cache_version()
    serialized = json.dumps(params or {}, sort_keys=True, default=str)
    digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:16]
    return f"ecommerce:v{version}:{section}:{digest}"


def cache_get_or_set(
    section: str, params: dict[str, Any] | None, builder, ttl: int = _DEFAULT_TTL_SECONDS
):
    key = make_cache_key(section, params)
    cached = cache.get(key)
    if cached is not None:
        return cached
    value = builder()
    cache.set(key, value, timeout=ttl)
    return value
