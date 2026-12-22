"""Data migration to pre-populate India + all 36 States/UTs + 160+ major cities."""

from __future__ import annotations

from django.conf import settings
from django.db import migrations


def seed_india_forward(apps, _schema_editor):
    if getattr(settings, "SKIP_LOCATION_SEED_MIGRATION", False):
        return

    from apps.locations.india_catalog import INDIA_COUNTRY, INDIA_STATES_AND_CITIES

    LocationCountry = apps.get_model("locations", "LocationCountry")
    LocationState = apps.get_model("locations", "LocationState")
    LocationCity = apps.get_model("locations", "LocationCity")
    LocationSettings = apps.get_model("locations", "LocationSettings")

    country, _ = LocationCountry.objects.get_or_create(
        code=INDIA_COUNTRY["code"],
        defaults={
            "name": INDIA_COUNTRY["name"],
            "phone_code": INDIA_COUNTRY["phone_code"],
            "currency": INDIA_COUNTRY["currency"],
            "status": INDIA_COUNTRY["status"],
        },
    )

    existing_states = {
        s.code.upper(): s for s in LocationState.objects.filter(country=country)
    }
    existing_city_keys = {
        (str(ct.state_id), ct.name.strip().lower())
        for ct in LocationCity.objects.filter(country=country).only("state_id", "name")
    }

    cities_to_create = []
    for state_spec in INDIA_STATES_AND_CITIES:
        s_code = state_spec["code"].upper()
        state_obj = existing_states.get(s_code)
        if state_obj is None:
            state_obj = LocationState.objects.create(
                country=country,
                code=s_code,
                name=state_spec["name"],
                status=state_spec["status"],
            )
            existing_states[s_code] = state_obj

        state_id_str = str(state_obj.id)
        for city_name, pins, delivery_days, shipping_fee, cod_avail, city_status in state_spec[
            "cities"
        ]:
            key = (state_id_str, city_name.strip().lower())
            if key in existing_city_keys:
                continue
            existing_city_keys.add(key)
            cities_to_create.append(
                LocationCity(
                    country=country,
                    state=state_obj,
                    name=city_name,
                    pin_patterns=list(pins),
                    delivery_days=delivery_days,
                    shipping_fee=shipping_fee,
                    cod_available=cod_avail,
                    status=city_status,
                )
            )

    if cities_to_create:
        LocationCity.objects.bulk_create(cities_to_create)

    LocationSettings.objects.get_or_create(singleton_key="default")


def noop_reverse(_apps, _schema_editor):
    pass


class Migration(migrations.Migration):
    dependencies = [
        ("locations", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(seed_india_forward, noop_reverse),
    ]
