"""Versioned cache helpers for Admin & Public Newsletters endpoints."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Callable
from typing import Any

from django.core.cache import cache

NEWSLETTERS_CACHE_VERSION_KEY = "newsletters:cache:version"
DEFAULT_TTL = 45


def get_newsletters_cache_version() -> int:
    ver = cache.get(NEWSLETTERS_CACHE_VERSION_KEY)
    if ver is None:
        cache.set(NEWSLETTERS_CACHE_VERSION_KEY, 1, timeout=None)
        return 1
    return int(ver)


def invalidate_newsletters_cache() -> int:
    try:
        return int(cache.incr(NEWSLETTERS_CACHE_VERSION_KEY))
    except ValueError:
        cache.set(NEWSLETTERS_CACHE_VERSION_KEY, 2, timeout=None)
        return 2


def build_newsletters_cache_key(scope: str, params: dict[str, Any] | None = None) -> str:
    version = get_newsletters_cache_version()
    serialized = json.dumps(params or {}, sort_keys=True, default=str)
    digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:24]
    return f"newsletters:v{version}:{scope}:{digest}"


def newsletters_cache_get_or_set(
    scope: str,
    params: dict[str, Any] | None,
    producer: Callable[[], Any],
    *,
    ttl: int = DEFAULT_TTL,
) -> Any:
    key = build_newsletters_cache_key(scope, params)
    cached = cache.get(key)
    if cached is not None:
        return cached
    value = producer()
    cache.set(key, value, timeout=ttl)
    return value
