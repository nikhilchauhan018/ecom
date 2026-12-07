"""Initial PostgreSQL migration for Section 2 Dashboard & Analytics models."""

import uuid

import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        ("admin_auth", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="AdminNotification",
            fields=[
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                ("text", models.CharField(max_length=200)),
                (
                    "category",
                    models.CharField(
                        choices=[
                            ("order", "Order"),
                            ("payment", "Payment"),
                            ("return", "Return"),
                            ("review", "Review"),
                            ("security", "Security"),
                        ],
                        db_index=True,
                        default="order",
                        max_length=24,
                    ),
                ),
                (
                    "severity",
                    models.CharField(
                        choices=[
                            ("info", "Info"),
                            ("warning", "Warning"),
                            ("critical", "Critical"),
                        ],
                        default="info",
                        max_length=16,
                    ),
                ),
                ("amount_inr", models.PositiveIntegerField(blank=True, null=True)),
                ("reference_code", models.CharField(blank=True, default="", max_length=40)),
                ("is_read", models.BooleanField(db_index=True, default=False)),
                ("read_at", models.DateTimeField(blank=True, null=True)),
            ],
            options={
                "db_table": "admin_notifications",
                "ordering": ["-created_at"],
            },
        ),
        migrations.CreateModel(
            name="AdminActivityLog",
            fields=[
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                (
                    "actor_type",
                    models.CharField(
                        choices=[("owner", "Owner"), ("staff", "Staff"), ("system", "System")],
                        db_index=True,
                        default="system",
                        max_length=16,
                    ),
                ),
                ("action_text", models.CharField(max_length=180)),
                ("reference_code", models.CharField(blank=True, default="", max_length=40)),
                ("amount_inr", models.PositiveIntegerField(blank=True, null=True)),
                ("category", models.CharField(db_index=True, default="general", max_length=32)),
                (
                    "actor_admin",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="activity_logs",
                        to="admin_auth.adminuser",
                    ),
                ),
            ],
            options={
                "db_table": "admin_activity_logs",
                "ordering": ["-created_at"],
            },
        ),
        migrations.CreateModel(
            name="AdminDashboardPreference",
            fields=[
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                ("hidden_widgets", models.JSONField(blank=True, default=list)),
                ("default_report_range", models.CharField(default="30d", max_length=8)),
                (
                    "admin_user",
                    models.OneToOneField(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="dashboard_preference",
                        to="admin_auth.adminuser",
                    ),
                ),
            ],
            options={
                "db_table": "admin_dashboard_preferences",
            },
        ),
        migrations.CreateModel(
            name="SalesMetricEntry",
            fields=[
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                (
                    "id",
                    models.UUIDField(
                        default=uuid.uuid4,
                        editable=False,
                        primary_key=True,
                        serialize=False,
                    ),
                ),
                ("order_number", models.PositiveIntegerField(db_index=True, unique=True)),
                ("customer_name", models.CharField(max_length=100)),
                ("customer_email", models.EmailField(db_index=True, max_length=140)),
                ("primary_product_name", models.CharField(max_length=140)),
                ("primary_category", models.CharField(db_index=True, max_length=60)),
                ("items_count", models.PositiveIntegerField(default=1)),
                ("subtotal_inr", models.PositiveIntegerField(default=0)),
                ("discount_inr", models.PositiveIntegerField(default=0)),
                ("total_inr", models.PositiveIntegerField(default=0)),
                ("payment_method", models.CharField(db_index=True, default="UPI", max_length=32)),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("pending", "Pending"),
                            ("confirmed", "Confirmed"),
                            ("packed", "Packed"),
                            ("shipped", "Shipped"),
                            ("out_for_delivery", "Out for delivery"),
                            ("delivered", "Delivered"),
                            ("cancelled", "Cancelled"),
                            ("returned", "Returned"),
                        ],
                        db_index=True,
                        default="pending",
                        max_length=24,
                    ),
                ),
                ("return_requested", models.BooleanField(db_index=True, default=False)),
                ("occurred_at", models.DateTimeField(db_index=True, default=django.utils.timezone.now)),
            ],
            options={
                "db_table": "dashboard_sales_metrics",
                "ordering": ["-occurred_at"],
                "indexes": [
                    models.Index(
                        fields=["occurred_at", "status"],
                        name="idx_sales_occurred_status",
                    ),
                    models.Index(
                        fields=["primary_category", "occurred_at"],
                        name="idx_sales_cat_occurred",
                    ),
                ],
            },
        ),
    ]
