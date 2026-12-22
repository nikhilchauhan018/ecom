"""Versioned cache helpers for Admin & Public Locations endpoints."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Callable
from typing import Any

from django.core.cache import cache

LOCATIONS_CACHE_VERSION_KEY = "locations:cache:version"
DEFAULT_TTL = 45


def get_locations_cache_version() -> int:
    ver = cache.get(LOCATIONS_CACHE_VERSION_KEY)
    if ver is None:
        cache.set(LOCATIONS_CACHE_VERSION_KEY, 1, timeout=None)
        return 1
    return int(ver)


def invalidate_locations_cache() -> int:
    try:
        return int(cache.incr(LOCATIONS_CACHE_VERSION_KEY))
    except ValueError:
        cache.set(LOCATIONS_CACHE_VERSION_KEY, 2, timeout=None)
        return 2


def build_locations_cache_key(scope: str, params: dict[str, Any] | None = None) -> str:
    version = get_locations_cache_version()
    serialized = json.dumps(params or {}, sort_keys=True, default=str)
    digest = hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:24]
    return f"locations:v{version}:{scope}:{digest}"


def locations_cache_get_or_set(
    scope: str,
    params: dict[str, Any] | None,
    producer: Callable[[], Any],
    *,
    ttl: int = DEFAULT_TTL,
) -> Any:
    key = build_locations_cache_key(scope, params)
    cached = cache.get(key)
    if cached is not None:
        return cached
    value = producer()
    cache.set(key, value, timeout=ttl)
    return value
