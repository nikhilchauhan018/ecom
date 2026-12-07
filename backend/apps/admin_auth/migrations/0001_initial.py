"""Initial migration for admin_auth PostgreSQL tables."""

import uuid

import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="AdminUser",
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
                ("name", models.CharField(max_length=80)),
                ("email", models.EmailField(db_index=True, max_length=140, unique=True)),
                (
                    "role",
                    models.CharField(
                        choices=[
                            ("owner", "Store Owner"),
                            ("manager", "Store Manager"),
                            ("fulfillment", "Fulfillment Staff"),
                            ("catalog", "Catalog Editor"),
                        ],
                        db_index=True,
                        default="manager",
                        max_length=20,
                    ),
                ),
                (
                    "status",
                    models.CharField(
                        choices=[("active", "Active"), ("suspended", "Suspended")],
                        db_index=True,
                        default="active",
                        max_length=20,
                    ),
                ),
                ("password_hash", models.CharField(max_length=255)),
                ("last_login_at", models.DateTimeField(blank=True, null=True)),
            ],
            options={
                "db_table": "admin_users",
                "ordering": ["created_at"],
            },
        ),
        migrations.AddConstraint(
            model_name="adminuser",
            constraint=models.UniqueConstraint(
                condition=models.Q(("role", "owner"), ("status", "active")),
                fields=("role",),
                name="unique_active_store_owner",
            ),
        ),
        migrations.CreateModel(
            name="AdminSession",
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
                ("token_hash", models.CharField(db_index=True, max_length=64, unique=True)),
                ("last_seen_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("expires_at", models.DateTimeField(db_index=True)),
                ("revoked_at", models.DateTimeField(blank=True, null=True)),
                ("ip_address", models.CharField(blank=True, default="", max_length=64)),
                ("user_agent", models.CharField(blank=True, default="", max_length=255)),
                (
                    "admin_user",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="sessions",
                        to="admin_auth.adminuser",
                    ),
                ),
            ],
            options={
                "db_table": "admin_sessions",
                "ordering": ["-created_at"],
            },
        ),
        migrations.CreateModel(
            name="AdminInvite",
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
                ("email", models.EmailField(db_index=True, max_length=140)),
                (
                    "role",
                    models.CharField(
                        choices=[
                            ("manager", "Store Manager"),
                            ("fulfillment", "Fulfillment Staff"),
                            ("catalog", "Catalog Editor"),
                        ],
                        default="manager",
                        max_length=20,
                    ),
                ),
                ("code_hash", models.CharField(db_index=True, max_length=64, unique=True)),
                ("expires_at", models.DateTimeField(db_index=True)),
                ("used_at", models.DateTimeField(blank=True, null=True)),
                ("used_by_email", models.EmailField(blank=True, max_length=140, null=True)),
                ("revoked_at", models.DateTimeField(blank=True, null=True)),
                (
                    "created_by",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="issued_invites",
                        to="admin_auth.adminuser",
                    ),
                ),
            ],
            options={
                "db_table": "admin_invites",
                "ordering": ["-created_at"],
            },
        ),
    ]
