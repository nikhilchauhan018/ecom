# Cloth Ceiling — Django + PostgreSQL + Redis Backend

Modular Django REST Framework backend designed for **free-tier cloud hosting**:
- **Frontend**: Cloudflare Pages (`public/_redirects` included for React Router SPA fallback, set `VITE_API_URL` to your Render API URL)
- **Backend API**: Render Free Web Service (`render.yaml` & `Dockerfile` included)
- **PostgreSQL**: Neon or Supabase Free Tier (`DATABASE_URL`)
- **Redis Cache & Rate Limiting**: Upstash Free Tier (`REDIS_URL`)
- **Media Storage**: Cloudinary Free Tier (`CLOUDINARY_*`)

## Folder Architecture

```text
backend/
├── manage.py
├── pyproject.toml              # Ruff linter & formatting rules
├── requirements.txt            # Production dependencies
├── requirements-dev.txt        # Dev & lint tools (ruff)
├── render.yaml                 # Render Blueprint
├── Dockerfile                  # Portable Docker build (Render / Koyeb / VPS)
├── .env.example                # Environment variable template
├── config/
│   ├── urls.py                 # Root API router
│   ├── wsgi.py / asgi.py
│   └── settings/
│       ├── base.py             # Postgres, Redis, Cloudinary, Argon2, DRF, CORS
│       ├── development.py      # Local dev overrides
│       ├── production.py       # Render TLS proxy & strict security headers
│       └── testing.py          # Fast isolated test settings
└── apps/
    ├── common/                 # Shared base models, Redis rate limiter, shield middleware, /api/health/
    ├── admin_auth/             # Section 1: Protected Admin Register, Login, Sessions & Owner Invites
    │   ├── models.py           # AdminUser, AdminSession, AdminInvite
    │   ├── authentication.py   # Bearer token hash auth with idle + absolute TTL
    │   ├── permissions.py      # IsAuthenticatedAdmin, IsStoreOwner RBAC
    │   ├── serializers.py      # Strict input validation & safe projections
    │   ├── services.py         # Atomic business rules & timing-safe login
    │   ├── views.py            # Thin DRF views (Cache-Control: no-store)
    │   ├── urls.py             # /api/admin/auth/*
    │   ├── migrations/
    │   └── tests/              # Modular unit test suite
    └── dashboard/              # Section 2: Admin Dashboard, Sales Reports, Alerts & Widget Prefs
        ├── models.py           # SalesMetricEntry, AdminActivityLog, AdminNotification, AdminDashboardPreference
        ├── cache.py            # Versioned Redis cache keys & instant invalidation
        ├── serializers.py      # Strict report range, widget key, and alert read validators
        ├── services.py         # PostgreSQL ORM aggregations & Redis-cached analytics
        ├── views.py            # Protected admin views (Bearer + throttle + no-store)
        ├── urls.py             # /api/admin/dashboard/*
        ├── migrations/
        └── tests/              # Summary, Reports, Widgets, Alerts & Audit unit tests
```

## Local Setup, Unit Tests & Lint

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt

# Run migrations
python manage.py migrate

# Run all unit tests (Section 1 + Section 2)
python manage.py test apps.common apps.admin_auth apps.dashboard --settings=config.settings.testing -v 2

# Run Ruff lint & security checks
ruff check .
```
