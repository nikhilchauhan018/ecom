"""Django management command to idempotently populate India States/UTs & Cities."""

from __future__ import annotations

from django.core.management.base import BaseCommand

from apps.locations.services import seed_india_locations


class Command(BaseCommand):
    help = "Idempotently populate India, all 28 States + 8 UTs, and major cities with PIN codes."

    def handle(self, *args, **options):
        stats = seed_india_locations(admin=None)
        self.stdout.write(
            self.style.SUCCESS(
                "India locations ready: "
                f"+{stats['createdCountries']} country, "
                f"+{stats['createdStates']} states/UTs, "
                f"+{stats['createdCities']} cities "
                f"(totals: {stats['totalStates']} states/UTs, {stats['totalCities']} cities)."
            )
        )
