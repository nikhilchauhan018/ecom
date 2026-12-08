"""PostgreSQL aggregation & Redis-cached analytics services for Admin Dashboard."""

from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.core.cache import cache
from django.db.models import Count, Sum
from django.db.models.functions import Coalesce, TruncDate
from django.utils import timezone

from apps.admin_auth.models import AdminRole, AdminStatus, AdminUser

from .cache import (
    REPORT_CACHE_TTL_SEC,
    SUMMARY_CACHE_TTL_SEC,
    invalidate_dashboard_cache,
    report_cache_key,
    summary_cache_key,
)
from .models import (
    ActivityActorType,
    AdminActivityLog,
    AdminDashboardPreference,
    AdminNotification,
    NotificationCategory,
    OrderMetricStatus,
    SalesMetricEntry,
)

EXCLUDED_REVENUE_STATUSES = (OrderMetricStatus.CANCELLED, OrderMetricStatus.RETURNED)

STATUS_DISPLAY = {
    OrderMetricStatus.PENDING: ("Pending", "wait"),
    OrderMetricStatus.CONFIRMED: ("Confirmed", "wait"),
    OrderMetricStatus.PACKED: ("Packing", "wait"),
    OrderMetricStatus.SHIPPED: ("Shipped", "ok"),
    OrderMetricStatus.OUT_FOR_DELIVERY: ("Out for delivery", "ok"),
    OrderMetricStatus.DELIVERED: ("Delivered", "ok"),
    OrderMetricStatus.CANCELLED: ("Cancelled", "bad"),
    OrderMetricStatus.RETURNED: ("Return requested", "bad"),
}

RANGE_DAYS_MAP = {"7d": 7, "30d": 30, "90d": 90}

PLATFORM_MODULES = [
    [
        "Catalog",
        "Variants by size and colour, bulk CSV import, collections, size charts, SEO fields.",
    ],
    [
        "Orders",
        "Status flow, invoices and GST bills, partial refunds, COD handling, order notes.",
    ],
    [
        "Owner mode",
        "Protected owner login, invite-only staff onboarding, daily to-do queue and mobile view.",
    ],
    [
        "Customers",
        "Profiles, order history, segments, wishlists, blocklist, saved addresses.",
    ],
    [
        "Marketing",
        "Coupons, flash sales, bundle offers, abandoned-cart reminders, email campaigns.",
    ],
    [
        "Fulfilment",
        "Courier rates, label printing, live tracking, returns and exchanges, pincode checks.",
    ],
    [
        "Finance",
        "Payouts, tax reports, expenses, profit by product, refund ledger, CSV export.",
    ],
    [
        "Storefront",
        "Homepage banners, menus, lookbooks, pages, reviews moderation, announcement bar.",
    ],
]


def format_inr_compact(amount: int) -> str:
    """Format INR amounts compactly (e.g. ₹8.4L, ₹24.5K, ₹1,299)."""
    if amount >= 10_000_000:
        return f"₹{amount / 10_000_000:.1f}Cr"
    if amount >= 100_000:
        return f"₹{amount / 100_000:.1f}L"
    if amount >= 10_000:
        return f"₹{amount / 1_000:.1f}K"
    return f"₹{amount:,}"


def format_delta(current: int, previous: int) -> tuple[str, str]:
    """Compute signed percentage change and trend direction ('up' or 'down')."""
    if previous <= 0:
        return ("+100%" if current > 0 else "0%", "up")
    pct = ((current - previous) / previous) * 100
    sign = "+" if pct >= 0 else ""
    rounded = f"{pct:.1f}".rstrip("0").rstrip(".")
    return (f"{sign}{rounded}%", "up" if pct >= 0 else "down")


def format_relative_time(dt, now=None) -> str:
    if dt is None:
        return "Just now"
    current = now or timezone.now()
    seconds = max(0, int((current - dt).total_seconds()))
    if seconds < 60:
        return f"{seconds} seconds ago" if seconds > 5 else "Just now"
    minutes = seconds // 60
    if minutes < 60:
        return f"{minutes} min ago" if minutes > 1 else "1 min ago"
    hours = minutes // 60
    if hours < 24:
        return f"{hours} hrs ago" if hours > 1 else "1 hr ago"
    days = hours // 24
    if days == 1:
        return "Yesterday"
    return f"{days} days ago"


def record_admin_activity(
    *,
    action_text: str,
    actor_type: str = ActivityActorType.SYSTEM,
    actor_admin: AdminUser | None = None,
    reference_code: str = "",
    amount_inr: int | None = None,
    category: str = "general",
) -> AdminActivityLog:
    """Persist an audit log entry and invalidate Dashboard Redis cache."""
    entry = AdminActivityLog.objects.create(
        actor_type=actor_type,
        actor_admin=actor_admin,
        action_text=action_text[:180],
        reference_code=reference_code[:40],
        amount_inr=amount_inr,
        category=category[:32],
    )
    invalidate_dashboard_cache()
    return entry


def _build_security_overview(now) -> dict:
    owner_active = AdminUser.objects.filter(
        role=AdminRole.OWNER,
        status=AdminStatus.ACTIVE,
    ).exists()
    idle_minutes = getattr(settings, "ADMIN_SESSION_IDLE_MINUTES", 30)
    max_attempts = getattr(settings, "ADMIN_MAX_FAILED_ATTEMPTS", 5)

    audit_rows = AdminActivityLog.objects.all()[:3]
    audit_items = [
        {
            "label": (
                f"{row.action_text} · {row.reference_code}"
                if row.reference_code
                else row.action_text
            ),
            "meta": f"{row.actor_type.capitalize()} · {format_relative_time(row.created_at, now)}",
        }
        for row in audit_rows
    ]

    return {
        "access": [
            {"label": "Invite-only staff onboarding", "kind": "switch"},
            {
                "label": "Single owner account",
                "kind": "pill",
                "value": "Active" if owner_active else "Unclaimed",
            },
            {
                "label": "Auto sign-out after idle",
                "kind": "pill",
                "value": f"{idle_minutes} min",
            },
        ],
        "protection": [
            {"label": f"Login lockout ({max_attempts} tries)", "kind": "switch"},
            {"label": "Argon2 hashed credentials", "kind": "switch"},
            {"label": "Redis burst & payload shield", "kind": "switch"},
        ],
        "audit": audit_items,
    }


def _compute_dashboard_summary() -> dict:
    now = timezone.now()
    day_30_start = now - timedelta(days=30)
    day_60_start = now - timedelta(days=60)
    day_7_start = now - timedelta(days=7)
    day_14_start = now - timedelta(days=14)

    valid_orders = SalesMetricEntry.objects.exclude(status__in=EXCLUDED_REVENUE_STATUSES)

    # 1. KPI Tiles
    rev_current = valid_orders.filter(occurred_at__gte=day_30_start).aggregate(
        total=Coalesce(Sum("total_inr"), 0)
    )["total"]
    rev_prev = valid_orders.filter(
        occurred_at__gte=day_60_start,
        occurred_at__lt=day_30_start,
    ).aggregate(total=Coalesce(Sum("total_inr"), 0))["total"]
    rev_delta, rev_trend = format_delta(rev_current, rev_prev)

    orders_current = SalesMetricEntry.objects.filter(occurred_at__gte=day_7_start).count()
    orders_prev = SalesMetricEntry.objects.filter(
        occurred_at__gte=day_14_start,
        occurred_at__lt=day_7_start,
    ).count()
    orders_delta, orders_trend = format_delta(orders_current, orders_prev)

    active_buyers = (
        valid_orders.filter(occurred_at__gte=day_30_start)
        .values("customer_email")
        .distinct()
        .count()
    )
    prev_buyers = (
        valid_orders.filter(occurred_at__gte=day_60_start, occurred_at__lt=day_30_start)
        .values("customer_email")
        .distinct()
        .count()
    )
    buyers_delta, buyers_trend = format_delta(active_buyers, prev_buyers)

    pending_reviews = AdminNotification.objects.filter(
        category=NotificationCategory.REVIEW,
        is_read=False,
    ).count()

    tiles = [
        {
            "label": "Gross revenue",
            "value": format_inr_compact(rev_current),
            "delta": rev_delta,
            "trend": rev_trend,
            "subtitle": "vs last 30 days",
            "color": "#1f7a62",
        },
        {
            "label": "Orders",
            "value": orders_current,
            "delta": orders_delta,
            "trend": orders_trend,
            "subtitle": "this week",
            "color": "#0f4c3d",
        },
        {
            "label": "Returning buyers",
            "value": active_buyers,
            "delta": buyers_delta,
            "trend": buyers_trend,
            "subtitle": "active customers",
            "color": "#9a4d1a",
        },
        {
            "label": "Pending reviews",
            "value": pending_reviews,
            "delta": "0%",
            "trend": "down" if pending_reviews == 0 else "up",
            "subtitle": "needs action",
            "color": "#2c3a6b",
        },
    ]

    # 2. Sales by weekday (last 7 days normalized 0-100)
    day_totals: dict[str, int] = {
        "Mon": 0,
        "Tue": 0,
        "Wed": 0,
        "Thu": 0,
        "Fri": 0,
        "Sat": 0,
        "Sun": 0,
    }
    weekday_rows = (
        valid_orders.filter(occurred_at__gte=day_7_start)
        .annotate(day=TruncDate("occurred_at"))
        .values("day")
        .annotate(total=Coalesce(Sum("total_inr"), 0))
    )
    for row in weekday_rows:
        if row["day"]:
            label = row["day"].strftime("%a")
            if label in day_totals:
                day_totals[label] += int(row["total"] or 0)

    peak = max(day_totals.values()) if day_totals else 0
    sales_by_day = [
        {"day": day, "pct": round((val / peak) * 100) if peak > 0 else 0}
        for day, val in day_totals.items()
    ]

    # 3. Operational To-Do Queue
    to_pack = SalesMetricEntry.objects.filter(
        status__in=(OrderMetricStatus.PENDING, OrderMetricStatus.CONFIRMED)
    ).count()
    cod_confirm = SalesMetricEntry.objects.filter(
        payment_method__iexact="COD",
        status=OrderMetricStatus.PENDING,
    ).count()
    returns_review = SalesMetricEntry.objects.filter(return_requested=True).count()
    todo = [
        {"label": "Orders to pack", "count": to_pack},
        {"label": "COD orders to confirm", "count": cod_confirm},
        {"label": "Returns to review", "count": returns_review},
        {"label": "Reviews to approve", "count": pending_reviews},
    ]

    # 4. Recent Orders
    recent_orders = []
    for entry in SalesMetricEntry.objects.all()[:5]:
        status_label, tone = STATUS_DISPLAY.get(entry.status, ("Pending", "wait"))
        if entry.return_requested and entry.status != OrderMetricStatus.RETURNED:
            status_label, tone = ("Return requested", "bad")
        recent_orders.append(
            {
                "id": entry.order_number,
                "customer": entry.customer_name,
                "items": entry.items_count,
                "total": entry.total_inr,
                "payment": entry.payment_method,
                "status": status_label,
                "tone": tone,
            }
        )

    # 5. Activity Logs
    activity = []
    for log in AdminActivityLog.objects.select_related("actor_admin").all()[:6]:
        actor_name = log.actor_admin.name if log.actor_admin else (
            "System" if log.actor_type == ActivityActorType.SYSTEM else log.actor_type.capitalize()
        )
        item: dict = {
            "actor": log.actor_type,
            "actorName": actor_name,
            "text": log.action_text,
            "when": format_relative_time(log.created_at, now),
        }
        if log.reference_code:
            item["ref"] = log.reference_code
        if log.amount_inr is not None:
            item["amount"] = log.amount_inr
        activity.append(item)

    # 6. Notifications
    notifications = []
    for alert in AdminNotification.objects.all()[:6]:
        n_item: dict = {
            "id": str(alert.id),
            "text": alert.text,
            "when": format_relative_time(alert.created_at, now),
            "isRead": alert.is_read,
        }
        if alert.amount_inr is not None:
            n_item["amount"] = alert.amount_inr
        notifications.append(n_item)

    # 7. Top Categories by revenue share (%)
    cat_rows = list(
        valid_orders.values("primary_category")
        .annotate(revenue=Coalesce(Sum("total_inr"), 0))
        .order_by("-revenue")[:5]
    )
    total_cat_rev = sum(int(r["revenue"] or 0) for r in cat_rows)
    top_categories = [
        {
            "name": row["primary_category"],
            "pct": round((int(row["revenue"]) / total_cat_rev) * 100) if total_cat_rev > 0 else 0,
        }
        for row in cat_rows
    ]

    return {
        "tiles": tiles,
        "salesByDay": sales_by_day,
        "todo": todo,
        "recentOrders": recent_orders,
        "activity": activity,
        "notifications": notifications,
        "topCategories": top_categories,
        "modules": PLATFORM_MODULES,
        "security": _build_security_overview(now),
    }


def get_dashboard_summary(*, bypass_cache: bool = False) -> dict:
    """Return Redis-cached Dashboard summary (60s TTL, auto-invalidated on mutations)."""
    key = summary_cache_key()
    if not bypass_cache:
        cached = cache.get(key)
        if isinstance(cached, dict):
            return cached

    payload = _compute_dashboard_summary()
    cache.set(key, payload, timeout=SUMMARY_CACHE_TTL_SEC)
    return payload


def _compute_sales_report(range_key: str) -> dict:
    now = timezone.now()
    range_days = RANGE_DAYS_MAP.get(range_key)

    base_qs = SalesMetricEntry.objects.all()
    if range_days is not None:
        start_dt = now - timedelta(days=range_days - 1)
        scoped_qs = base_qs.filter(occurred_at__gte=start_dt, occurred_at__lte=now)
    else:
        earliest = base_qs.order_by("occurred_at").values_list("occurred_at", flat=True).first()
        start_dt = earliest or now
        scoped_qs = base_qs

    valid_qs = scoped_qs.exclude(status__in=EXCLUDED_REVENUE_STATUSES)

    agg = valid_qs.aggregate(
        revenue=Coalesce(Sum("total_inr"), 0),
        discounts=Coalesce(Sum("discount_inr"), 0),
        items=Coalesce(Sum("items_count"), 0),
        valid_count=Count("id"),
    )
    total_orders = scoped_qs.count()
    revenue = int(agg["revenue"] or 0)
    valid_count = int(agg["valid_count"] or 0)
    avg_order_value = round(revenue / valid_count) if valid_count > 0 else 0

    # Daily sales series
    daily_map: dict = {}
    daily_rows = (
        valid_qs.annotate(day=TruncDate("occurred_at"))
        .values("day")
        .annotate(total=Coalesce(Sum("total_inr"), 0))
    )
    for row in daily_rows:
        if row["day"]:
            daily_map[row["day"]] = int(row["total"] or 0)

    total_days = range_days or max(1, (now.date() - start_dt.date()).days + 1)
    # Cap 'all' daily points cleanly at 90 days if span is huge
    total_days = min(total_days, 90)
    series_start_date = now.date() - timedelta(days=total_days - 1)
    daily_sales = []
    for offset in range(total_days):
        d = series_start_date + timedelta(days=offset)
        daily_sales.append(
            {
                "label": d.strftime("%-d %b"),
                "value": daily_map.get(d, 0),
            }
        )

    # Status distribution
    status_counts_raw = scoped_qs.values("status").annotate(count=Count("id"))
    status_lookup = {row["status"]: int(row["count"]) for row in status_counts_raw}
    status_counts = [
        {
            "key": key,
            "label": STATUS_DISPLAY[key][0],
            "count": status_lookup[key],
        }
        for key in STATUS_DISPLAY
        if status_lookup.get(key, 0) > 0
    ]

    # Payment method breakdown
    payment_counts = [
        {"label": row["payment_method"], "count": int(row["count"])}
        for row in scoped_qs.values("payment_method")
        .annotate(count=Count("id"))
        .order_by("-count")
    ]

    # Top 5 products by revenue
    top_products = [
        {
            "name": row["primary_product_name"],
            "units": int(row["units"] or 0),
            "revenue": int(row["revenue"] or 0),
        }
        for row in valid_qs.values("primary_product_name")
        .annotate(
            units=Coalesce(Sum("items_count"), 0),
            revenue=Coalesce(Sum("total_inr"), 0),
        )
        .order_by("-revenue")[:5]
    ]

    # Top 5 categories by revenue
    categories = [
        {
            "label": row["primary_category"],
            "value": int(row["revenue"] or 0),
        }
        for row in valid_qs.values("primary_category")
        .annotate(revenue=Coalesce(Sum("total_inr"), 0))
        .order_by("-revenue")[:5]
    ]

    return {
        "range": range_key,
        "startDate": start_dt.isoformat(),
        "endDate": now.isoformat(),
        "summary": {
            "revenue": revenue,
            "orders": total_orders,
            "averageOrderValue": avg_order_value,
            "items": int(agg["items"] or 0),
            "discounts": int(agg["discounts"] or 0),
        },
        "dailySales": daily_sales,
        "statusCounts": status_counts,
        "paymentCounts": payment_counts,
        "topProducts": top_products,
        "categories": categories,
    }


def get_sales_report(range_key: str = "30d", *, bypass_cache: bool = False) -> dict:
    """Return Redis-cached Sales Report (120s TTL per range)."""
    key = report_cache_key(range_key)
    if not bypass_cache:
        cached = cache.get(key)
        if isinstance(cached, dict):
            return cached

    payload = _compute_sales_report(range_key)
    cache.set(key, payload, timeout=REPORT_CACHE_TTL_SEC)
    return payload


def get_widget_preferences(admin: AdminUser) -> dict:
    pref, _ = AdminDashboardPreference.objects.get_or_create(admin_user=admin)
    return {
        "hiddenWidgets": list(pref.hidden_widgets or []),
        "defaultReportRange": pref.default_report_range,
    }


def update_widget_preferences(
    admin: AdminUser,
    *,
    hidden_widgets: list[str] | None = None,
    default_report_range: str | None = None,
) -> dict:
    pref, _ = AdminDashboardPreference.objects.get_or_create(admin_user=admin)
    update_fields = ["updated_at"]
    if hidden_widgets is not None:
        pref.hidden_widgets = hidden_widgets
        update_fields.append("hidden_widgets")
    if default_report_range is not None:
        pref.default_report_range = default_report_range
        update_fields.append("default_report_range")
    pref.save(update_fields=update_fields)
    return {
        "hiddenWidgets": list(pref.hidden_widgets or []),
        "defaultReportRange": pref.default_report_range,
    }


def list_notifications(*, unread_only: bool = False, limit: int = 30) -> dict:
    now = timezone.now()
    qs = AdminNotification.objects.all()
    unread_count = qs.filter(is_read=False).count()
    if unread_only:
        qs = qs.filter(is_read=False)

    items = [
        {
            "id": str(item.id),
            "text": item.text,
            "category": item.category,
            "severity": item.severity,
            "amount": item.amount_inr,
            "ref": item.reference_code,
            "isRead": item.is_read,
            "when": format_relative_time(item.created_at, now),
            "createdAt": item.created_at.isoformat(),
        }
        for item in qs[:limit]
    ]
    return {"unreadCount": unread_count, "items": items}


def mark_notifications_read(*, ids: list | None = None, mark_all: bool = False) -> int:
    now = timezone.now()
    qs = AdminNotification.objects.filter(is_read=False)
    if mark_all:
        updated = qs.update(is_read=True, read_at=now)
    elif ids:
        updated = qs.filter(id__in=ids).update(is_read=True, read_at=now)
    else:
        updated = 0

    if updated > 0:
        invalidate_dashboard_cache()
    return updated


def list_activity_logs(*, limit: int = 50, category: str = "") -> dict:
    now = timezone.now()
    qs = AdminActivityLog.objects.all()
    if category:
        qs = qs.filter(category=category)

    items = [
        {
            "id": str(log.id),
            "actor": log.actor_type,
            "text": log.action_text,
            "ref": log.reference_code,
            "amount": log.amount_inr,
            "category": log.category,
            "when": format_relative_time(log.created_at, now),
            "createdAt": log.created_at.isoformat(),
        }
        for log in qs[:limit]
    ]
    return {"total": qs.count(), "items": items}
