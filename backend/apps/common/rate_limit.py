"""Redis-backed brute-force & request rate-limit utilities."""

from __future__ import annotations

import hashlib
import math
import time
from dataclasses import dataclass

from django.core.cache import cache


@dataclass(frozen=True)
class RateLimitState:
    blocked: bool
    retry_after_sec: int = 0
    attempts: int = 0


def _cache_key(bucket: str) -> str:
    digest = hashlib.sha256(bucket.encode("utf-8")).hexdigest()[:32]
    return f"rl:{digest}"


def get_client_ip(request) -> str:
    """Extract the originating client IP safely behind Render's reverse proxy."""
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        first = forwarded.split(",")[0].strip()
        if first:
            return first[:64]
    return str(request.META.get("REMOTE_ADDR", "unknown"))[:64]


def check_rate_limit(bucket: str) -> RateLimitState:
    """Return whether a rate-limit bucket is currently locked out."""
    key = _cache_key(bucket)
    record = cache.get(key)
    if not isinstance(record, dict):
        return RateLimitState(blocked=False)

    now = time.time()
    locked_until = float(record.get("locked_until", 0.0))
    if locked_until > now:
        retry = max(1, math.ceil(locked_until - now))
        return RateLimitState(
            blocked=True,
            retry_after_sec=retry,
            attempts=int(record.get("count", 0)),
        )

    if locked_until > 0 and locked_until <= now:
        cache.delete(key)

    return RateLimitState(blocked=False, attempts=int(record.get("count", 0)))


def record_failure(
    bucket: str,
    *,
    max_attempts: int = 5,
    lockout_seconds: int = 900,
) -> RateLimitState:
    """Increment failure count in Redis and lock bucket once threshold is reached."""
    key = _cache_key(bucket)
    now = time.time()
    record = cache.get(key)
    count = int(record.get("count", 0)) if isinstance(record, dict) else 0
    count += 1

    if count >= max_attempts:
        locked_until = now + lockout_seconds
        cache.set(
            key,
            {"count": count, "locked_until": locked_until},
            timeout=lockout_seconds + 30,
        )
        return RateLimitState(
            blocked=True,
            retry_after_sec=lockout_seconds,
            attempts=count,
        )

    cache.set(
        key,
        {"count": count, "locked_until": 0.0},
        timeout=lockout_seconds,
    )
    return RateLimitState(blocked=False, retry_after_sec=0, attempts=count)


def clear_failures(bucket: str) -> None:
    """Clear stored failure attempts after successful authentication."""
    cache.delete(_cache_key(bucket))
