"""Base Django settings shared across development, testing, and production."""

from __future__ import annotations

import os
from pathlib import Path

import dj_database_url
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent.parent
load_dotenv(BASE_DIR / ".env")


def env_list(name: str, default: str = "") -> list[str]:
    raw = os.environ.get(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


def env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or not raw.strip():
        return default
    try:
        return int(raw)
    except ValueError:
        return default


SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
DEBUG = os.environ.get("DJANGO_DEBUG", "false").lower() == "true"

ALLOWED_HOSTS = env_list("ALLOWED_HOSTS", "localhost,127.0.0.1")

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third-party
    "corsheaders",
    "rest_framework",
    "cloudinary_storage",
    "cloudinary",
    # Local modular domain apps
    "apps.common",
    "apps.admin_auth",
    "apps.dashboard",
    "apps.ecommerce",
    "apps.pages",
    "apps.blog",
    "apps.payments",
    "apps.ads",
    "apps.contact",
    "apps.sliders",
    "apps.faqs",
    "apps.newsletters",
    "apps.locations",
    "apps.media",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "apps.common.middleware.RequestShieldMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.debug",
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

# Database — Neon / Supabase PostgreSQL via DATABASE_URL, SQLite fallback for local dev
def _normalize_database_url(raw: str) -> str:
    cleaned = raw.strip().strip('"').strip("'")
    for scheme in ("postgresql://", "postgres://"):
        if scheme in cleaned:
            return cleaned[cleaned.index(scheme) :].split()[0].strip('"').strip("'")
    return cleaned


DATABASE_URL = _normalize_database_url(os.environ.get("DATABASE_URL", ""))
if DATABASE_URL:
    is_pooled = "-pooler." in DATABASE_URL or "pooler.supabase.com" in DATABASE_URL
    db_config = dj_database_url.parse(
        DATABASE_URL,
        conn_max_age=0 if is_pooled else 60,
        conn_health_checks=True,
        ssl_require=True,
    )
    if is_pooled:
        db_config["DISABLE_SERVER_SIDE_CURSORS"] = True
    db_options = dict(db_config.get("OPTIONS") or {})
    db_options.setdefault("connect_timeout", 15)
    db_options.setdefault("keepalives", 1)
    db_options.setdefault("keepalives_idle", 30)
    db_options.setdefault("keepalives_interval", 10)
    db_options.setdefault("keepalives_count", 5)
    db_config["OPTIONS"] = db_options
    DATABASES = {"default": db_config}
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }

# Cache — Upstash Redis via REDIS_URL (must be TCP redis:// or rediss://, NOT https:// REST URL)
def _normalize_redis_url(raw: str) -> str:
    cleaned = raw.strip().strip('"').strip("'")
    if "rediss://" in cleaned:
        return cleaned[cleaned.index("rediss://") :].split()[0].strip('"').strip("'")
    if "redis://" in cleaned:
        return cleaned[cleaned.index("redis://") :].split()[0].strip('"').strip("'")
    if cleaned.startswith("unix://"):
        return cleaned
    return ""


REDIS_URL = _normalize_redis_url(os.environ.get("REDIS_URL", ""))
if REDIS_URL:
    CACHES = {
        "default": {
            "BACKEND": "django_redis.cache.RedisCache",
            "LOCATION": REDIS_URL,
            "OPTIONS": {
                "CLIENT_CLASS": "django_redis.client.DefaultClient",
                "SOCKET_CONNECT_TIMEOUT": 5,
                "SOCKET_TIMEOUT": 5,
                "IGNORE_EXCEPTIONS": True,
            },
            "KEY_PREFIX": "cloth_ceiling",
        }
    }
else:
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
            "LOCATION": "cloth-ceiling-local-cache",
        }
    }

# Strong password hashing (Argon2 primary)
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
    "django.contrib.auth.hashers.ScryptPasswordHasher",
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "UTC"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# Cloudinary free-tier media storage (ephemeral disk safe on Render)
CLOUDINARY_STORAGE = {
    "CLOUD_NAME": os.environ.get("CLOUDINARY_CLOUD_NAME", ""),
    "API_KEY": os.environ.get("CLOUDINARY_API_KEY", ""),
    "API_SECRET": os.environ.get("CLOUDINARY_API_SECRET", ""),
}
MEDIA_URL = "/media/"
if CLOUDINARY_STORAGE["CLOUD_NAME"]:
    STORAGES = {
        "default": {
            "BACKEND": "cloudinary_storage.storage.MediaCloudinaryStorage",
        },
        "staticfiles": {
            "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
        },
    }
else:
    STORAGES = {
        "default": {
            "BACKEND": "django.core.files.storage.FileSystemStorage",
        },
        "staticfiles": {
            "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
        },
    }

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS & CSRF for Cloudflare Pages frontend
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "http://localhost:3000")
CORS_ALLOW_CREDENTIALS = False
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS", "http://localhost:3000")

# Django REST Framework
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": [],
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "health": "60/min",
        "admin_status": "30/min",
        "admin_auth_burst": "15/min",
        "admin_authenticated": "120/min",
    },
    "EXCEPTION_HANDLER": "apps.common.exceptions.custom_exception_handler",
    "UNAUTHENTICATED_USER": None,
}

# Request body size shields (prevents memory exhaustion on 512MB free-tier hosts)
MAX_AUTH_BODY_BYTES = 32 * 1024
MAX_API_BODY_BYTES = 2 * 1024 * 1024

# Protected Admin Auth policy settings
ADMIN_SETUP_SECRET = os.environ.get("ADMIN_SETUP_SECRET", "").strip()
ADMIN_SESSION_IDLE_MINUTES = env_int("ADMIN_SESSION_IDLE_MINUTES", 30)
ADMIN_SESSION_ABSOLUTE_HOURS = env_int("ADMIN_SESSION_ABSOLUTE_HOURS", 12)
ADMIN_INVITE_TTL_HOURS = env_int("ADMIN_INVITE_TTL_HOURS", 24)
ADMIN_MAX_FAILED_ATTEMPTS = env_int("ADMIN_MAX_FAILED_ATTEMPTS", 5)
ADMIN_LOCKOUT_MINUTES = env_int("ADMIN_LOCKOUT_MINUTES", 15)
