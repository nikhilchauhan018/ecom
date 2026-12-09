"""Versioned Upstash Redis caching helpers for Blog APIs."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from django.core.cache import cache

_BLOG_VERSION_KEY = "blog:cache:version"
_DEFAULT_TTL_SECONDS = 60


def get_blog_cache_version() -> int:
    version = cache.get(_BLOG_VERSION_KEY)
    if isinstance(version, int) and version > 0:
        return version
    cache.set(_BLOG_VERSION_KEY, 1, timeout=None)
    return 1


def invalidate_blog_cache() -> int:
    """Bump blog cache version in O(1) so all admin & storefront caches refresh cleanly."""
    next_version = get_blog_cache_version() + 1
    cache.set(_BLOG_VERSION_KEY, next_version, timeout=None)
    return next_version


def make_blog_cache_key(scope: str, params: dict[str, Any] | None = None) -> str:
    version = get_blog_cache_version()
    serialized = json.dumps(params or {}, sort_keys=True, default=str)
    digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:16]
    return f"blog:v{version}:{scope}:{digest}"


def blog_cache_get_or_set(
    scope: str,
    params: dict[str, Any] | None,
    builder,
    ttl: int = _DEFAULT_TTL_SECONDS,
):
    key = make_blog_cache_key(scope, params)
    cached = cache.get(key)
    if cached is not None:
        return cached
    value = builder()
    cache.set(key, value, timeout=ttl)
    return value
