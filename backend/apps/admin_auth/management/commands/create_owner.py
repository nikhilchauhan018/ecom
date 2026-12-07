"""Secure CLI command to bootstrap the single Store Owner without opening web registration."""

from __future__ import annotations

import getpass

from django.core.management.base import BaseCommand, CommandError
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.admin_auth.models import AdminRole, AdminStatus, AdminUser
from apps.admin_auth.services import (
    invalidate_owner_status_cache,
    owner_exists,
    validate_password_strength,
)


class Command(BaseCommand):
    help = "Create the single Store Owner account securely via CLI (locks public web setup)."

    def add_arguments(self, parser) -> None:
        parser.add_argument("--name", required=True, help="Full name of the Store Owner")
        parser.add_argument("--email", required=True, help="Email address of the Store Owner")

    def handle(self, *args, **options) -> None:
        name = options["name"].strip()
        email = options["email"].strip().lower()

        if len(name) < 2:
            raise CommandError("Name must be at least 2 characters.")
        if "@" not in email:
            raise CommandError("Please provide a valid email address.")
        if owner_exists(bypass_cache=True):
            raise CommandError("A Store Owner account already exists.")

        password = getpass.getpass("Owner password (min 10 chars, upper/lower/number): ")
        confirm = getpass.getpass("Confirm password: ")
        if password != confirm:
            raise CommandError("Passwords do not match.")

        pw_error = validate_password_strength(password)
        if pw_error:
            raise CommandError(pw_error)

        try:
            with transaction.atomic():
                owner = AdminUser(
                    name=name,
                    email=email,
                    role=AdminRole.OWNER,
                    status=AdminStatus.ACTIVE,
                    last_login_at=timezone.now(),
                )
                owner.set_password(password)
                owner.save()
        except IntegrityError as exc:
            raise CommandError("Store Owner account already exists or email is taken.") from exc

        invalidate_owner_status_cache()
        self.stdout.write(
            self.style.SUCCESS(f"Store Owner '{email}' created. Public web setup is now locked.")
        )
