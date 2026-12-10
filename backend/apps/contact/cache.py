"""Versioned Upstash Redis caching helpers for Contact APIs."""

from __future__ import annotations

import hashlib
import json
from typing import Any

from django.core.cache import cache

_CONTACT_VERSION_KEY = "contact:cache:version"
_DEFAULT_TTL_SECONDS = 60


def get_contact_cache_version() -> int:
    version = cache.get(_CONTACT_VERSION_KEY)
    if isinstance(version, int) and version > 0:
        return version
    cache.set(_CONTACT_VERSION_KEY, 1, timeout=None)
    return 1


def invalidate_contact_cache() -> int:
    """Bump contact cache version in O(1) so admin & storefront caches refresh."""
    next_version = get_contact_cache_version() + 1
    cache.set(_CONTACT_VERSION_KEY, next_version, timeout=None)
    return next_version


def make_contact_cache_key(scope: str, params: dict[str, Any] | None = None) -> str:
    version = get_contact_cache_version()
    serialized = json.dumps(params or {}, sort_keys=True, default=str)
    digest = hashlib.sha256(serialized.encode()).hexdigest()[:16]
    return f"contact:v{version}:{scope}:{digest}"


def contact_cache_get_or_set(
    scope: str,
    params: dict[str, Any] | None,
    builder,
    ttl: int = _DEFAULT_TTL_SECONDS,
):
    key = make_contact_cache_key(scope, params)
    cached = cache.get(key)
    if cached is not None:
        return cached
    value = builder()
    cache.set(key, value, timeout=ttl)
    return value
