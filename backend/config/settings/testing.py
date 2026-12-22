"""Isolated fast settings for automated unit tests."""

from .base import *  # noqa: F403

DEBUG = False
SECRET_KEY = "test-suite-secret-key-not-used-in-production-32-chars"  # noqa: S105
ALLOWED_HOSTS = ["localhost", "127.0.0.1", "testserver"]

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": ":memory:",
    }
}

CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "cloth-ceiling-test-cache",
    }
}

# Fast PBKDF2 in tests while production uses Argon2
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

# Keep automated test databases clean; India seed logic is tested explicitly
SKIP_LOCATION_SEED_MIGRATION = True
