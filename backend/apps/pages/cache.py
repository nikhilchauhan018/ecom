"""Versioned Upstash Redis caching helpers for CMS Pages."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from django.core.cache import cache

_PAGES_VERSION_KEY = "pages:cache:version"
_DEFAULT_TTL_SECONDS = 60


def get_pages_cache_version() -> int:
    version = cache.get(_PAGES_VERSION_KEY)
    if isinstance(version, int) and version > 0:
        return version
    cache.set(_PAGES_VERSION_KEY, 1, timeout=None)
    return 1


def invalidate_pages_cache() -> int:
    """Bump pages cache version in O(1) so all admin & storefront caches refresh cleanly."""
    next_version = get_pages_cache_version() + 1
    cache.set(_PAGES_VERSION_KEY, next_version, timeout=None)
    return next_version


def make_pages_cache_key(scope: str, params: dict[str, Any] | None = None) -> str:
    version = get_pages_cache_version()
    serialized = json.dumps(params or {}, sort_keys=True, default=str)
    digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:16]
    return f"pages:v{version}:{scope}:{digest}"


def pages_cache_get_or_set(
    scope: str,
    params: dict[str, Any] | None,
    builder,
    ttl: int = _DEFAULT_TTL_SECONDS,
):
    key = make_pages_cache_key(scope, params)
    cached = cache.get(key)
    if cached is not None:
        return cached
    value = builder()
    cache.set(key, value, timeout=ttl)
    return value
