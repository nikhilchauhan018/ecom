"""PostgreSQL models for Countries, States, Cities & Delivery Rules, Settings, and Waitlist."""

from __future__ import annotations

from django.db import models
from django.utils import timezone

from apps.common.models import UUIDTimeStampedModel


class LocationStatus(models.TextChoices):
    ACTIVE = "active", "Serviceable"
    COMING_SOON = "coming_soon", "Coming Soon"


class WaitlistStatus(models.TextChoices):
    WAITING = "waiting", "Waiting"
    LAUNCHED = "launched", "Launched"


class LocationCountry(UUIDTimeStampedModel):
    """Top-level country entry controlling regional delivery availability."""

    name = models.CharField(max_length=80)
    code = models.CharField(max_length=4, unique=True, db_index=True)
    phone_code = models.CharField(max_length=12, default="+91")
    currency = models.CharField(max_length=6, default="INR")
    status = models.CharField(
        max_length=20,
        choices=LocationStatus.choices,
        default=LocationStatus.ACTIVE,
        db_index=True,
    )

    class Meta:
        db_table = "location_countries"
        ordering = ["name", "created_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.code})"


class LocationState(UUIDTimeStampedModel):
    """State or region belonging to a Country."""

    country = models.ForeignKey(
        LocationCountry,
        on_delete=models.PROTECT,
        related_name="states",
    )
    name = models.CharField(max_length=80)
    code = models.CharField(max_length=8, db_index=True)
    status = models.CharField(
        max_length=20,
        choices=LocationStatus.choices,
        default=LocationStatus.ACTIVE,
        db_index=True,
    )

    class Meta:
        db_table = "location_states"
        ordering = ["name", "created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["country", "code"],
                name="uniq_location_state_country_code",
            )
        ]

    def __str__(self) -> str:
        return f"{self.name}, {self.country.code}"


class LocationCity(UUIDTimeStampedModel):
    """Deliverable city with PIN/ZIP pattern matching, delivery ETA, fee, and COD rules."""

    country = models.ForeignKey(
        LocationCountry,
        on_delete=models.PROTECT,
        related_name="cities",
    )
    state = models.ForeignKey(
        LocationState,
        on_delete=models.PROTECT,
        related_name="cities",
    )
    name = models.CharField(max_length=80, db_index=True)
    pin_patterns = models.JSONField(default=list, blank=True)
    delivery_days = models.CharField(max_length=60, default="3-5 business days")
    shipping_fee = models.PositiveIntegerField(default=0)
    cod_available = models.BooleanField(default=True)
    status = models.CharField(
        max_length=20,
        choices=LocationStatus.choices,
        default=LocationStatus.ACTIVE,
        db_index=True,
    )

    class Meta:
        db_table = "location_cities"
        ordering = ["name", "created_at"]

    def __str__(self) -> str:
        return f"{self.name}, {self.state.name}"


class LocationSettings(UUIDTimeStampedModel):
    """Singleton storefront delivery serviceability and Coming Soon rule configuration."""

    singleton_key = models.CharField(max_length=32, unique=True, default="default")
    enforce_serviceability = models.BooleanField(default=True)
    show_product_checker = models.BooleanField(default=True)
    block_checkout_outside_area = models.BooleanField(default=True)
    enforce_city_cod_rule = models.BooleanField(default=True)
    coming_soon_title = models.CharField(
        max_length=160,
        default="We're Coming Soon to {city}!",
    )
    coming_soon_message = models.TextField(
        max_length=600,
        default=(
            "We currently don't deliver to {location} yet. Leave your email or phone "
            "and we'll notify you as soon as we launch in your area."
        ),
    )
    collect_waitlist = models.BooleanField(default=True)
    waitlist_cta_label = models.CharField(max_length=60, default="Notify Me When Available")

    class Meta:
        db_table = "location_settings"

    def __str__(self) -> str:
        return f"LocationSettings (enforce={self.enforce_serviceability})"


class LocationWaitlistEntry(UUIDTimeStampedModel):
    """Customer demand request captured for non-serviceable / Coming Soon locations."""

    contact = models.CharField(max_length=160)
    country = models.CharField(max_length=80, blank=True, default="")
    country_code = models.CharField(max_length=4, blank=True, default="")
    state = models.CharField(max_length=80, blank=True, default="")
    city = models.CharField(max_length=80, blank=True, default="")
    postal_code = models.CharField(max_length=24, blank=True, default="")
    product_name = models.CharField(max_length=160, blank=True, default="")
    status = models.CharField(
        max_length=20,
        choices=WaitlistStatus.choices,
        default=WaitlistStatus.WAITING,
        db_index=True,
    )
    requested_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "location_waitlist"
        ordering = ["-requested_at", "-created_at"]

    def __str__(self) -> str:
        return f"{self.contact} -> {self.city or self.postal_code or self.country}"
