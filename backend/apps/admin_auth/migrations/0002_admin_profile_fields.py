"""Add profile, avatar, username, and preferences fields to AdminUser."""

from __future__ import annotations

from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("admin_auth", "0001_initial"),
    ]

    operations = [
        migrations.AddField(
            model_name="adminuser",
            name="first_name",
            field=models.CharField(blank=True, default="", max_length=40),
        ),
        migrations.AddField(
            model_name="adminuser",
            name="last_name",
            field=models.CharField(blank=True, default="", max_length=40),
        ),
        migrations.AddField(
            model_name="adminuser",
            name="username",
            field=models.CharField(
                blank=True,
                db_index=True,
                max_length=40,
                null=True,
                unique=True,
            ),
        ),
        migrations.AddField(
            model_name="adminuser",
            name="avatar_url",
            field=models.TextField(blank=True, default=""),
        ),
        migrations.AddField(
            model_name="adminuser",
            name="avatar_public_id",
            field=models.CharField(blank=True, default="", max_length=255),
        ),
        migrations.AddField(
            model_name="adminuser",
            name="preferences",
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
