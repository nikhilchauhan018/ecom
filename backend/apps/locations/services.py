"""Domain services for Locations hierarchy, serviceability, GPS geocode, and waitlist."""

from __future__ import annotations

import json
import logging
import re
import urllib.error
import urllib.parse
import urllib.request
import uuid
from typing import Any

from django.db import transaction
from django.utils import timezone

from apps.admin_auth.models import AdminRole
from apps.dashboard.models import ActivityActorType
from apps.dashboard.services import record_admin_activity
from apps.locations.cache import invalidate_locations_cache
from apps.locations.models import (
    LocationCity,
    LocationCountry,
    LocationSettings,
    LocationState,
    LocationStatus,
    LocationWaitlistEntry,
    WaitlistStatus,
)
from apps.locations.serializers import normalize_code, parse_pin_patterns

logger = logging.getLogger(__name__)

NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"


class LocationsServiceError(Exception):
    """Domain error with explicit HTTP status code and machine-readable code."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "locations_error"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


def _actor_type(admin) -> str:
    return ActivityActorType.OWNER if admin.role == AdminRole.OWNER else ActivityActorType.STAFF


def _log_location_activity(*, admin, action_text: str, reference_code: str = "") -> None:
    record_admin_activity(
        actor_type=_actor_type(admin),
        actor_admin=admin,
        action_text=action_text[:180],
        reference_code=reference_code[:40],
        category="locations",
    )


def _parse_uuid(raw: str) -> uuid.UUID | None:
    cleaned = str(raw or "").strip()
    if not cleaned:
        return None
    try:
        return uuid.UUID(cleaned)
    except ValueError:
        return None


def _resolve_country(ref: str) -> LocationCountry | None:
    uid = _parse_uuid(ref)
    if uid is not None:
        return LocationCountry.objects.filter(id=uid).first()
    cleaned = normalize_code(ref, 2)
    if len(cleaned) == 2:
        return LocationCountry.objects.filter(code__iexact=cleaned).first()
    return None


def _resolve_state(ref: str) -> LocationState | None:
    uid = _parse_uuid(ref)
    if uid is not None:
        return LocationState.objects.select_related("country").filter(id=uid).first()
    return None


def _resolve_city(ref: str) -> LocationCity | None:
    uid = _parse_uuid(ref)
    if uid is not None:
        return LocationCity.objects.select_related("country", "state").filter(id=uid).first()
    return None


def _resolve_waitlist(ref: str) -> LocationWaitlistEntry | None:
    uid = _parse_uuid(ref)
    if uid is not None:
        return LocationWaitlistEntry.objects.filter(id=uid).first()
    return None


def get_or_create_location_settings() -> LocationSettings:
    cfg, _ = LocationSettings.objects.get_or_create(singleton_key="default")
    return cfg


# ---------------------------------------------------------------------------
# Serializers (Model -> API JSON shape)
# ---------------------------------------------------------------------------


def serialize_country(country: LocationCountry) -> dict[str, Any]:
    return {
        "id": str(country.id),
        "name": country.name,
        "code": country.code,
        "phoneCode": country.phone_code,
        "currency": country.currency,
        "status": country.status,
        "updatedAt": country.updated_at.isoformat(),
    }


def serialize_state(state: LocationState) -> dict[str, Any]:
    return {
        "id": str(state.id),
        "countryId": str(state.country_id),
        "name": state.name,
        "code": state.code,
        "status": state.status,
        "updatedAt": state.updated_at.isoformat(),
    }


def serialize_city(city: LocationCity) -> dict[str, Any]:
    return {
        "id": str(city.id),
        "countryId": str(city.country_id),
        "stateId": str(city.state_id),
        "name": city.name,
        "pinPatterns": list(city.pin_patterns or []),
        "deliveryDays": city.delivery_days,
        "shippingFee": int(city.shipping_fee),
        "codAvailable": bool(city.cod_available),
        "status": city.status,
        "updatedAt": city.updated_at.isoformat(),
    }


def serialize_location_settings(cfg: LocationSettings) -> dict[str, Any]:
    return {
        "enforceServiceability": bool(cfg.enforce_serviceability),
        "showProductChecker": bool(cfg.show_product_checker),
        "blockCheckoutOutsideArea": bool(cfg.block_checkout_outside_area),
        "enforceCityCodRule": bool(cfg.enforce_city_cod_rule),
        "comingSoonTitle": cfg.coming_soon_title,
        "comingSoonMessage": cfg.coming_soon_message,
        "collectWaitlist": bool(cfg.collect_waitlist),
        "waitlistCtaLabel": cfg.waitlist_cta_label,
    }


def serialize_waitlist_entry(entry: LocationWaitlistEntry) -> dict[str, Any]:
    return {
        "id": str(entry.id),
        "contact": entry.contact,
        "country": entry.country,
        "countryCode": entry.country_code,
        "state": entry.state,
        "city": entry.city,
        "postalCode": entry.postal_code,
        "productName": entry.product_name,
        "status": entry.status,
        "requestedAt": entry.requested_at.isoformat() if entry.requested_at else "",
    }


def build_public_location_config() -> dict[str, Any]:
    """Safe public config payload (countries, states, cities, rules — NEVER waitlist PII)."""
    countries = [serialize_country(c) for c in LocationCountry.objects.all()]
    states = [serialize_state(s) for s in LocationState.objects.all()]
    cities = [serialize_city(ct) for ct in LocationCity.objects.all()]
    settings_data = serialize_location_settings(get_or_create_location_settings())
    return {
        "countries": countries,
        "states": states,
        "cities": cities,
        "settings": settings_data,
    }


def summarize_locations_data(
    countries: list[dict[str, Any]],
    states: list[dict[str, Any]],
    cities: list[dict[str, Any]],
    waitlist: list[dict[str, Any]],
) -> dict[str, int]:
    active_countries = [c for c in countries if c["status"] == LocationStatus.ACTIVE]
    active_country_ids = {c["id"] for c in active_countries}
    active_states = [
        s
        for s in states
        if s["status"] == LocationStatus.ACTIVE and s["countryId"] in active_country_ids
    ]
    active_state_ids = {s["id"] for s in active_states}
    active_cities = [
        ct
        for ct in cities
        if ct["status"] == LocationStatus.ACTIVE
        and ct["countryId"] in active_country_ids
        and ct["stateId"] in active_state_ids
    ]
    cod_cities = [ct for ct in active_cities if ct.get("codAvailable")]
    pending_waitlist = [w for w in waitlist if w["status"] == WaitlistStatus.WAITING]
    return {
        "totalCountries": len(countries),
        "activeCountries": len(active_countries),
        "totalStates": len(states),
        "activeStates": len(active_states),
        "totalCities": len(cities),
        "activeCities": len(active_cities),
        "codCities": len(cod_cities),
        "pendingWaitlist": len(pending_waitlist),
        "totalWaitlist": len(waitlist),
    }


# ---------------------------------------------------------------------------
# Serviceability Evaluation Engine (Shared by Public Check + Checkout Guard)
# ---------------------------------------------------------------------------


def matches_pin_pattern(postal_code: str, patterns: list[str]) -> bool:
    clean_input = re.sub(r"\s+", "", str(postal_code or "").strip().upper())
    if not clean_input or not patterns:
        return False

    for raw_pattern in patterns:
        pattern = re.sub(r"\s+", "", str(raw_pattern or "").strip().upper())
        if not pattern:
            continue

        if "-" in pattern:
            parts = pattern.split("-", 1)
            if (
                len(parts) == 2
                and parts[0].isdigit()
                and parts[1].isdigit()
                and clean_input.isdigit()
            ):
                start_num = int(parts[0])
                end_num = int(parts[1])
                input_num = int(clean_input)
                if start_num <= input_num <= end_num:
                    return True

        clean_prefix = pattern[:-1] if pattern.endswith("*") else pattern
        if clean_prefix and clean_input.startswith(clean_prefix):
            return True
    return False


def interpolate_coming_soon(template: str, vars_map: dict[str, str]) -> str:
    city = vars_map.get("city") or ""
    state = vars_map.get("state") or ""
    country = vars_map.get("country") or ""
    postal = vars_map.get("postalCode") or ""
    fallback_place = ", ".join(p for p in [city, state, country] if p) or postal or "your location"

    out = str(template or "")
    out = re.sub(r"\{city\}", city or postal or country or "your area", out, flags=re.IGNORECASE)
    out = re.sub(r"\{state\}", state, out, flags=re.IGNORECASE)
    out = re.sub(r"\{country\}", country or "your country", out, flags=re.IGNORECASE)
    out = re.sub(r"\{postalCode\}|\{pin\}", postal, out, flags=re.IGNORECASE)
    out = re.sub(r"\{location\}", fallback_place, out, flags=re.IGNORECASE)
    out = re.sub(r"\s+,", ",", out)
    out = re.sub(r",\s*,", ",", out)
    out = re.sub(r"\s{2,}", " ", out)
    return out.strip()


def _norm_text(val: str) -> str:
    return str(val or "").strip().lower()


def evaluate_location_serviceability(
    query: dict[str, Any],
    *,
    config: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Server-side authoritative serviceability check matching frontend locationUtils."""
    cfg = config if config is not None else build_public_location_config()
    countries = cfg.get("countries") or []
    states = cfg.get("states") or []
    cities = cfg.get("cities") or []
    settings = cfg.get("settings") or {}

    has_configured = len(countries) > 0
    active_countries = [c for c in countries if c["status"] == LocationStatus.ACTIVE]
    active_country_ids = {c["id"] for c in active_countries}
    active_states = [
        s
        for s in states
        if s["status"] == LocationStatus.ACTIVE and s["countryId"] in active_country_ids
    ]
    active_state_ids = {s["id"] for s in active_states}
    active_cities = [
        ct
        for ct in cities
        if ct["status"] == LocationStatus.ACTIVE
        and ct["countryId"] in active_country_ids
        and ct["stateId"] in active_state_ids
    ]

    raw_country = str(query.get("country") or "").strip()
    raw_state = str(query.get("state") or "").strip()
    raw_city = str(query.get("city") or "").strip()
    raw_postal = str(query.get("postalCode") or "").strip()

    matched_country = next(
        (
            c
            for c in countries
            if _norm_text(c["code"]) == _norm_text(raw_country)
            or _norm_text(c["name"]) == _norm_text(raw_country)
            or c["id"] == raw_country
        ),
        None,
    )
    country_label = matched_country["name"] if matched_country else raw_country

    country_by_id = {c["id"]: c for c in countries}
    available_cities_summary = [
        {
            "id": ct["id"],
            "name": ct["name"],
            "countryCode": (country_by_id.get(ct["countryId"]) or {}).get("code", ""),
            "countryName": (country_by_id.get(ct["countryId"]) or {}).get("name", ""),
        }
        for ct in active_cities[:8]
    ]
    available_countries_summary = [
        {"id": c["id"], "code": c["code"], "name": c["name"]} for c in active_countries
    ]

    def _coming_soon(reason: str, matched_state=None, matched_city=None):
        vars_map = {
            "city": (matched_city or {}).get("name") or raw_city,
            "state": (matched_state or {}).get("name") or raw_state,
            "country": country_label,
            "postalCode": raw_postal,
        }
        return {
            "serviceable": False,
            "reason": reason,
            "enforced": bool(settings.get("enforceServiceability", True)),
            "hasConfiguredLocations": has_configured,
            "country": matched_country,
            "state": matched_state,
            "city": matched_city,
            "codAvailable": False,
            "deliveryDays": "",
            "shippingFee": None,
            "comingSoonTitle": interpolate_coming_soon(
                settings.get("comingSoonTitle") or "We're Coming Soon to {city}!",
                vars_map,
            ),
            "comingSoonMessage": interpolate_coming_soon(
                settings.get("comingSoonMessage")
                or (
                    "We currently don't deliver to {location} yet. Leave your email or phone "
                    "and we'll notify you as soon as we launch in your area."
                ),
                vars_map,
            ),
            "collectWaitlist": settings.get("collectWaitlist", True) is not False,
            "waitlistCtaLabel": settings.get("waitlistCtaLabel") or "Notify Me When Available",
            "availableCountries": available_countries_summary,
            "availableCities": available_cities_summary,
        }

    if settings.get("enforceServiceability") is False:
        return {
            "serviceable": True,
            "reason": "gate_disabled",
            "enforced": False,
            "hasConfiguredLocations": has_configured,
            "country": matched_country,
            "state": None,
            "city": None,
            "codAvailable": True,
            "deliveryDays": "3-6 business days",
            "shippingFee": 0,
            "comingSoonTitle": "",
            "comingSoonMessage": "",
            "collectWaitlist": False,
            "waitlistCtaLabel": "",
            "availableCountries": available_countries_summary,
            "availableCities": available_cities_summary,
        }

    if not matched_country and raw_postal:
        pin_city = next(
            (
                ct
                for ct in active_cities
                if matches_pin_pattern(raw_postal, ct.get("pinPatterns") or [])
            ),
            None,
        )
        if pin_city is not None:
            c_obj = country_by_id.get(pin_city["countryId"])
            s_obj = next((s for s in states if s["id"] == pin_city["stateId"]), None)
            return {
                "serviceable": True,
                "reason": "pin_matched",
                "enforced": True,
                "hasConfiguredLocations": has_configured,
                "country": c_obj,
                "state": s_obj,
                "city": pin_city,
                "codAvailable": bool(pin_city.get("codAvailable")),
                "deliveryDays": pin_city.get("deliveryDays") or "3-5 business days",
                "shippingFee": int(pin_city.get("shippingFee") or 0),
                "comingSoonTitle": "",
                "comingSoonMessage": "",
                "collectWaitlist": False,
                "waitlistCtaLabel": "",
                "availableCountries": available_countries_summary,
                "availableCities": available_cities_summary,
            }
        return _coming_soon("postal_unavailable")

    if not matched_country or matched_country["status"] != LocationStatus.ACTIVE:
        return _coming_soon("country_unavailable")

    country_states = [s for s in states if s["countryId"] == matched_country["id"]]
    country_cities = [ct for ct in cities if ct["countryId"] == matched_country["id"]]

    matched_city = None
    if raw_postal:
        matched_city = next(
            (
                ct
                for ct in country_cities
                if matches_pin_pattern(raw_postal, ct.get("pinPatterns") or [])
            ),
            None,
        )
    if not matched_city and raw_city:
        q_city = _norm_text(raw_city)
        matched_city = next((ct for ct in country_cities if _norm_text(ct["name"]) == q_city), None)

    matched_state = (
        next((s for s in country_states if s["id"] == matched_city["stateId"]), None)
        if matched_city
        else None
    )
    if not matched_state and raw_state:
        q_state = _norm_text(raw_state)
        matched_state = next(
            (
                s
                for s in country_states
                if _norm_text(s["name"]) == q_state or _norm_text(s["code"]) == q_state
            ),
            None,
        )

    if matched_state and matched_state["status"] != LocationStatus.ACTIVE:
        return _coming_soon("state_unavailable", matched_state, matched_city)
    if not matched_city:
        return _coming_soon("city_unavailable", matched_state, None)
    if matched_city["status"] != LocationStatus.ACTIVE:
        return _coming_soon("city_coming_soon", matched_state, matched_city)

    return {
        "serviceable": True,
        "reason": "serviceable",
        "enforced": True,
        "hasConfiguredLocations": has_configured,
        "country": matched_country,
        "state": matched_state,
        "city": matched_city,
        "codAvailable": bool(matched_city.get("codAvailable")),
        "deliveryDays": matched_city.get("deliveryDays") or "3-5 business days",
        "shippingFee": int(matched_city.get("shippingFee") or 0),
        "comingSoonTitle": "",
        "comingSoonMessage": "",
        "collectWaitlist": False,
        "waitlistCtaLabel": "",
        "availableCountries": available_countries_summary,
        "availableCities": available_cities_summary,
    }


# ---------------------------------------------------------------------------
# GPS Reverse Geocoding (SSRF-Safe Hardcoded Nominatim Endpoint)
# ---------------------------------------------------------------------------


def _fetch_nominatim_reverse(*, lat: float, lng: float) -> dict[str, Any]:
    params = urllib.parse.urlencode(
        {
            "format": "jsonv2",
            "lat": f"{lat:.6f}",
            "lon": f"{lng:.6f}",
            "addressdetails": "1",
        }
    )
    url = f"{NOMINATIM_REVERSE_URL}?{params}"
    req = urllib.request.Request(  # noqa: S310 - hardcoded HTTPS Nominatim URL
        url,
        headers={
            "User-Agent": "AtelierStorefrontLocation/1.0 (delivery-serviceability)",
            "Accept": "application/json",
            "Accept-Language": "en",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=6) as resp:  # noqa: S310 - hardcoded HTTPS URL
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw)
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        logger.warning("Reverse geocode upstream failed: %s", exc)
        raise LocationsServiceError(
            "Unable to detect your address right now. Please enter your city or PIN code manually.",
            status_code=503,
            code="geocode_unavailable",
        ) from exc


def reverse_geocode_coordinates(*, lat: float, lng: float) -> dict[str, Any]:
    payload = _fetch_nominatim_reverse(lat=lat, lng=lng)
    addr = payload.get("address") if isinstance(payload, dict) else {}
    if not isinstance(addr, dict):
        addr = {}

    country_code = normalize_code(str(addr.get("country_code") or ""), 2)
    country = str(addr.get("country") or "").strip()[:80]
    state = str(addr.get("state") or addr.get("region") or "").strip()[:80]
    city = str(
        addr.get("city")
        or addr.get("town")
        or addr.get("village")
        or addr.get("municipality")
        or addr.get("city_district")
        or addr.get("state_district")
        or addr.get("county")
        or ""
    ).strip()[:80]
    postal_code = str(addr.get("postcode") or "").strip()[:24]

    label_parts = [p for p in [city, state, postal_code] if p]
    display_name = ", ".join(label_parts) or country or "Detected location"

    location_data = {
        "country": country_code or country,
        "countryName": country,
        "countryCode": country_code,
        "state": state,
        "city": city,
        "postalCode": postal_code,
        "displayName": display_name,
        "lat": round(lat, 6),
        "lng": round(lng, 6),
    }

    verdict = evaluate_location_serviceability(
        {
            "country": country_code or country,
            "state": state,
            "city": city,
            "postalCode": postal_code,
        }
    )
    return {"location": location_data, "verdict": verdict}


# ---------------------------------------------------------------------------
# Admin CRUD: Countries
# ---------------------------------------------------------------------------


def list_countries(*, search: str = "", status_filter: str = "") -> dict[str, Any]:
    all_countries = [serialize_country(c) for c in LocationCountry.objects.all()]
    all_states = [serialize_state(s) for s in LocationState.objects.all()]
    all_cities = [serialize_city(ct) for ct in LocationCity.objects.all()]
    all_waitlist = [serialize_waitlist_entry(w) for w in LocationWaitlistEntry.objects.all()]

    rows = []
    for c in all_countries:
        c_states = [s for s in all_states if s["countryId"] == c["id"]]
        c_cities = [ct for ct in all_cities if ct["countryId"] == c["id"]]
        rows.append(
            {
                **c,
                "statesCount": len(c_states),
                "totalCitiesCount": len(c_cities),
                "activeCitiesCount": sum(
                    1 for ct in c_cities if ct["status"] == LocationStatus.ACTIVE
                ),
            }
        )

    if status_filter:
        rows = [r for r in rows if r["status"] == status_filter]
    if search:
        q = search.lower()
        rows = [
            r
            for r in rows
            if q in r["name"].lower() or q in r["code"].lower() or q in r["phoneCode"].lower()
        ]

    return {
        "data": rows,
        "summary": summarize_locations_data(all_countries, all_states, all_cities, all_waitlist),
    }


def save_country(*, admin, data: dict[str, Any], country_ref: str = "") -> dict[str, Any]:
    code = data["code"]
    with transaction.atomic():
        if country_ref:
            country = _resolve_country(country_ref)
            if country is None:
                raise LocationsServiceError("Country not found.", status_code=404, code="not_found")
            if LocationCountry.objects.filter(code__iexact=code).exclude(id=country.id).exists():
                raise LocationsServiceError(
                    f'Country with ISO code "{code}" already exists.',
                    status_code=422,
                    code="duplicate_code",
                )
            country.name = data["name"]
            country.code = code
            country.phone_code = data["phoneCode"]
            country.currency = data.get("currency", "INR")
            country.status = data.get("status", LocationStatus.ACTIVE)
            country.save()
            _log_location_activity(
                admin=admin,
                action_text=f"Updated country {country.name} ({country.code})",
                reference_code=country.code,
            )
        else:
            if LocationCountry.objects.filter(code__iexact=code).exists():
                raise LocationsServiceError(
                    f'Country with ISO code "{code}" already exists.',
                    status_code=422,
                    code="duplicate_code",
                )
            country = LocationCountry.objects.create(
                name=data["name"],
                code=code,
                phone_code=data["phoneCode"],
                currency=data.get("currency", "INR"),
                status=data.get("status", LocationStatus.ACTIVE),
            )
            _log_location_activity(
                admin=admin,
                action_text=f"Added country {country.name} ({country.code})",
                reference_code=country.code,
            )
    invalidate_locations_cache()
    return serialize_country(country)


def toggle_country_status(*, admin, country_ref: str) -> dict[str, Any]:
    with transaction.atomic():
        country = _resolve_country(country_ref)
        if country is None:
            raise LocationsServiceError("Country not found.", status_code=404, code="not_found")
        country.status = (
            LocationStatus.COMING_SOON
            if country.status == LocationStatus.ACTIVE
            else LocationStatus.ACTIVE
        )
        country.save(update_fields=["status", "updated_at"])
        _log_location_activity(
            admin=admin,
            action_text=f"Set country {country.name} to {country.status}",
            reference_code=country.code,
        )
    invalidate_locations_cache()
    return serialize_country(country)


def delete_country(*, admin, country_ref: str) -> dict[str, str]:
    with transaction.atomic():
        country = _resolve_country(country_ref)
        if country is None:
            raise LocationsServiceError("Country not found.", status_code=404, code="not_found")
        linked_states = country.states.count()
        if linked_states > 0:
            raise LocationsServiceError(
                f'Cannot delete "{country.name}" while {linked_states} '
                f"state{'' if linked_states == 1 else 's'} belong to it. Remove its states first.",
                status_code=422,
                code="country_in_use",
            )
        deleted_id = str(country.id)
        name = country.name
        code = country.code
        country.delete()
        _log_location_activity(
            admin=admin,
            action_text=f"Deleted country {name} ({code})",
            reference_code=code,
        )
    invalidate_locations_cache()
    return {"deleted": deleted_id}


# ---------------------------------------------------------------------------
# Admin CRUD: States
# ---------------------------------------------------------------------------


def list_states(
    *,
    search: str = "",
    country_id: str = "",
    status_filter: str = "",
) -> dict[str, Any]:
    all_countries = [serialize_country(c) for c in LocationCountry.objects.all()]
    all_states = [serialize_state(s) for s in LocationState.objects.all()]
    all_cities = [serialize_city(ct) for ct in LocationCity.objects.all()]
    all_waitlist = [serialize_waitlist_entry(w) for w in LocationWaitlistEntry.objects.all()]

    country_by_id = {c["id"]: c for c in all_countries}
    rows = []
    for st in all_states:
        country = country_by_id.get(st["countryId"])
        st_cities = [ct for ct in all_cities if ct["stateId"] == st["id"]]
        rows.append(
            {
                **st,
                "countryName": country["name"] if country else "Unknown",
                "countryCode": country["code"] if country else "",
                "countryStatus": country["status"] if country else LocationStatus.COMING_SOON,
                "totalCitiesCount": len(st_cities),
                "activeCitiesCount": sum(
                    1 for ct in st_cities if ct["status"] == LocationStatus.ACTIVE
                ),
            }
        )

    if country_id:
        rows = [r for r in rows if r["countryId"] == country_id]
    if status_filter:
        rows = [r for r in rows if r["status"] == status_filter]
    if search:
        q = search.lower()
        rows = [
            r
            for r in rows
            if q in r["name"].lower() or q in r["code"].lower() or q in r["countryName"].lower()
        ]

    return {
        "data": rows,
        "countries": all_countries,
        "summary": summarize_locations_data(all_countries, all_states, all_cities, all_waitlist),
    }


def save_state(*, admin, data: dict[str, Any], state_ref: str = "") -> dict[str, Any]:
    country = _resolve_country(data["countryId"])
    if country is None:
        raise LocationsServiceError(
            "Select a valid country.", status_code=422, code="invalid_country"
        )

    code = data["code"]
    with transaction.atomic():
        if state_ref:
            state = _resolve_state(state_ref)
            if state is None:
                raise LocationsServiceError("State not found.", status_code=404, code="not_found")
            if (
                LocationState.objects.filter(country=country, code__iexact=code)
                .exclude(id=state.id)
                .exists()
            ):
                raise LocationsServiceError(
                    f'State code "{code}" already exists in {country.name}.',
                    status_code=422,
                    code="duplicate_code",
                )
            state.country = country
            state.name = data["name"]
            state.code = code
            state.status = data.get("status", LocationStatus.ACTIVE)
            state.save()
            _log_location_activity(
                admin=admin,
                action_text=f"Updated state {state.name} ({country.code})",
                reference_code=state.code,
            )
        else:
            if LocationState.objects.filter(country=country, code__iexact=code).exists():
                raise LocationsServiceError(
                    f'State code "{code}" already exists in {country.name}.',
                    status_code=422,
                    code="duplicate_code",
                )
            state = LocationState.objects.create(
                country=country,
                name=data["name"],
                code=code,
                status=data.get("status", LocationStatus.ACTIVE),
            )
            _log_location_activity(
                admin=admin,
                action_text=f"Added state {state.name} ({country.code})",
                reference_code=state.code,
            )
    invalidate_locations_cache()
    return serialize_state(state)


def toggle_state_status(*, admin, state_ref: str) -> dict[str, Any]:
    with transaction.atomic():
        state = _resolve_state(state_ref)
        if state is None:
            raise LocationsServiceError("State not found.", status_code=404, code="not_found")
        state.status = (
            LocationStatus.COMING_SOON
            if state.status == LocationStatus.ACTIVE
            else LocationStatus.ACTIVE
        )
        state.save(update_fields=["status", "updated_at"])
        _log_location_activity(
            admin=admin,
            action_text=f"Set state {state.name} to {state.status}",
            reference_code=state.code,
        )
    invalidate_locations_cache()
    return serialize_state(state)


def delete_state(*, admin, state_ref: str) -> dict[str, str]:
    with transaction.atomic():
        state = _resolve_state(state_ref)
        if state is None:
            raise LocationsServiceError("State not found.", status_code=404, code="not_found")
        linked_cities = state.cities.count()
        if linked_cities > 0:
            raise LocationsServiceError(
                f'Cannot delete "{state.name}" while {linked_cities} '
                f"cit{'y belongs' if linked_cities == 1 else 'ies belong'} to it.",
                status_code=422,
                code="state_in_use",
            )
        deleted_id = str(state.id)
        name = state.name
        code = state.code
        state.delete()
        _log_location_activity(
            admin=admin,
            action_text=f"Deleted state {name}",
            reference_code=code,
        )
    invalidate_locations_cache()
    return {"deleted": deleted_id}


# ---------------------------------------------------------------------------
# Admin CRUD: Cities & Delivery Rules
# ---------------------------------------------------------------------------


def list_cities(
    *,
    search: str = "",
    country_id: str = "",
    state_id: str = "",
    status_filter: str = "",
    cod_filter: str = "",
) -> dict[str, Any]:
    config = build_public_location_config()
    all_countries = config["countries"]
    all_states = config["states"]
    all_cities = config["cities"]
    all_waitlist = [serialize_waitlist_entry(w) for w in LocationWaitlistEntry.objects.all()]

    country_by_id = {c["id"]: c for c in all_countries}
    state_by_id = {s["id"]: s for s in all_states}

    rows = []
    for ct in all_cities:
        country = country_by_id.get(ct["countryId"])
        state = state_by_id.get(ct["stateId"])
        effectively_live = (
            ct["status"] == LocationStatus.ACTIVE
            and (country or {}).get("status") == LocationStatus.ACTIVE
            and (state or {}).get("status") == LocationStatus.ACTIVE
        )
        rows.append(
            {
                **ct,
                "countryName": country["name"] if country else "Unknown",
                "countryCode": country["code"] if country else "",
                "countryStatus": country["status"] if country else LocationStatus.COMING_SOON,
                "stateName": state["name"] if state else "Unknown",
                "stateStatus": state["status"] if state else LocationStatus.COMING_SOON,
                "effectivelyLive": effectively_live,
            }
        )

    if country_id:
        rows = [r for r in rows if r["countryId"] == country_id]
    if state_id:
        rows = [r for r in rows if r["stateId"] == state_id]
    if status_filter:
        rows = [r for r in rows if r["status"] == status_filter]
    if cod_filter == "yes":
        rows = [r for r in rows if r["codAvailable"]]
    elif cod_filter == "no":
        rows = [r for r in rows if not r["codAvailable"]]
    if search:
        q = search.lower()
        rows = [
            r
            for r in rows
            if q in r["name"].lower()
            or q in r["stateName"].lower()
            or q in r["countryName"].lower()
            or any(q in pat.lower() for pat in r["pinPatterns"])
        ]

    return {
        "data": rows,
        "countries": all_countries,
        "states": all_states,
        "config": config,
        "summary": summarize_locations_data(all_countries, all_states, all_cities, all_waitlist),
    }


def save_city(*, admin, data: dict[str, Any], city_ref: str = "") -> dict[str, Any]:
    country = _resolve_country(data["countryId"])
    if country is None:
        raise LocationsServiceError(
            "Select a valid country.", status_code=422, code="invalid_country"
        )
    state = _resolve_state(data["stateId"])
    if state is None or state.country_id != country.id:
        raise LocationsServiceError(
            "Select a valid state belonging to the chosen country.",
            status_code=422,
            code="invalid_state",
        )

    with transaction.atomic():
        if city_ref:
            city = _resolve_city(city_ref)
            if city is None:
                raise LocationsServiceError("City not found.", status_code=404, code="not_found")
            city.country = country
            city.state = state
            city.name = data["name"]
            city.pin_patterns = data.get("pinPatterns", [])
            city.delivery_days = data.get("deliveryDays", "3-5 business days")
            city.shipping_fee = int(data.get("shippingFee", 0))
            city.cod_available = bool(data.get("codAvailable", True))
            city.status = data.get("status", LocationStatus.ACTIVE)
            city.save()
            _log_location_activity(
                admin=admin,
                action_text=f"Updated city delivery rules for {city.name}",
                reference_code=country.code,
            )
        else:
            city = LocationCity.objects.create(
                country=country,
                state=state,
                name=data["name"],
                pin_patterns=data.get("pinPatterns", []),
                delivery_days=data.get("deliveryDays", "3-5 business days"),
                shipping_fee=int(data.get("shippingFee", 0)),
                cod_available=bool(data.get("codAvailable", True)),
                status=data.get("status", LocationStatus.ACTIVE),
            )
            _log_location_activity(
                admin=admin,
                action_text=f"Added city {city.name} ({state.code}, {country.code})",
                reference_code=country.code,
            )
    invalidate_locations_cache()
    return serialize_city(city)


def toggle_city_status(*, admin, city_ref: str) -> dict[str, Any]:
    with transaction.atomic():
        city = _resolve_city(city_ref)
        if city is None:
            raise LocationsServiceError("City not found.", status_code=404, code="not_found")
        city.status = (
            LocationStatus.COMING_SOON
            if city.status == LocationStatus.ACTIVE
            else LocationStatus.ACTIVE
        )
        city.save(update_fields=["status", "updated_at"])
        _log_location_activity(
            admin=admin,
            action_text=f"Set city {city.name} to {city.status}",
            reference_code=city.country.code,
        )
    invalidate_locations_cache()
    return serialize_city(city)


def bulk_update_cities(*, admin, ids: list[str], patch: dict[str, Any]) -> dict[str, int]:
    parsed_ids = [uid for raw in ids if (uid := _parse_uuid(raw)) is not None]
    with transaction.atomic():
        updated_count = (
            LocationCity.objects.filter(id__in=parsed_ids).update(
                **patch,
                updated_at=timezone.now(),
            )
            if parsed_ids
            else 0
        )
        if updated_count:
            _log_location_activity(
                admin=admin,
                action_text=f"Bulk updated {updated_count} city delivery rule(s)",
                reference_code="CITY-BULK",
            )
    invalidate_locations_cache()
    return {"updatedCount": int(updated_count)}


def delete_city(*, admin, city_ref: str) -> dict[str, str]:
    with transaction.atomic():
        city = _resolve_city(city_ref)
        if city is None:
            raise LocationsServiceError("City not found.", status_code=404, code="not_found")
        deleted_id = str(city.id)
        name = city.name
        city.delete()
        _log_location_activity(
            admin=admin,
            action_text=f"Deleted city {name}",
            reference_code="CITY-DEL",
        )
    invalidate_locations_cache()
    return {"deleted": deleted_id}


# ---------------------------------------------------------------------------
# Admin Rules & Waitlist (Including 1-Click Launch)
# ---------------------------------------------------------------------------


def get_location_rules_and_waitlist() -> dict[str, Any]:
    config = build_public_location_config()
    waitlist = [serialize_waitlist_entry(w) for w in LocationWaitlistEntry.objects.all()]
    return {
        "settings": config["settings"],
        "waitlist": waitlist,
        "config": config,
        "summary": summarize_locations_data(
            config["countries"],
            config["states"],
            config["cities"],
            waitlist,
        ),
    }


def update_location_settings(*, admin, data: dict[str, Any]) -> dict[str, Any]:
    with transaction.atomic():
        cfg = get_or_create_location_settings()
        cfg.enforce_serviceability = bool(data.get("enforceServiceability", True))
        cfg.show_product_checker = bool(data.get("showProductChecker", True))
        cfg.block_checkout_outside_area = bool(data.get("blockCheckoutOutsideArea", True))
        cfg.enforce_city_cod_rule = bool(data.get("enforceCityCodRule", True))
        cfg.coming_soon_title = data["comingSoonTitle"]
        cfg.coming_soon_message = data["comingSoonMessage"]
        cfg.collect_waitlist = bool(data.get("collectWaitlist", True))
        cfg.waitlist_cta_label = (
            str(data.get("waitlistCtaLabel") or "").strip() or "Notify Me When Available"
        )
        cfg.save()
        _log_location_activity(
            admin=admin,
            action_text="Updated storefront location serviceability rules",
            reference_code="LOC-RULES",
        )
    invalidate_locations_cache()
    return serialize_location_settings(cfg)


def add_location_waitlist_request(*, data: dict[str, Any]) -> dict[str, Any]:
    if str(data.get("website") or "").strip():
        return {"queued": True, "id": ""}

    entry = LocationWaitlistEntry.objects.create(
        contact=data["contact"],
        country=str(data.get("country") or "").strip()[:80],
        country_code=normalize_code(data.get("countryCode") or "", 2),
        state=str(data.get("state") or "").strip()[:80],
        city=str(data.get("city") or "").strip()[:80],
        postal_code=str(data.get("postalCode") or "").strip()[:24],
        product_name=str(data.get("productName") or "").strip()[:160],
        status=WaitlistStatus.WAITING,
        requested_at=timezone.now(),
    )
    invalidate_locations_cache()
    return serialize_waitlist_entry(entry)


def launch_city_from_waitlist(*, admin, waitlist_ref: str) -> dict[str, Any]:
    """1-click launch: activate/create Country->State->City and mark waitlist launched."""
    with transaction.atomic():
        req = _resolve_waitlist(waitlist_ref)
        if req is None:
            raise LocationsServiceError(
                "Waitlist request not found.", status_code=404, code="not_found"
            )

        # 1. Country
        country = None
        if req.country_code:
            country = LocationCountry.objects.filter(code__iexact=req.country_code).first()
        if country is None and req.country:
            country = LocationCountry.objects.filter(name__iexact=req.country).first()

        if country is None:
            raw_code = normalize_code(req.country_code or (req.country or "IN")[:2], 2)
            code = raw_code if len(raw_code) == 2 else "IN"
            # Avoid code collision if a country already holds fallback code
            existing_by_code = LocationCountry.objects.filter(code__iexact=code).first()
            if existing_by_code is not None:
                country = existing_by_code
            else:
                country = LocationCountry.objects.create(
                    name=req.country or "India",
                    code=code,
                    phone_code="+91" if code == "IN" else "+1",
                    currency="INR" if code == "IN" else "USD",
                    status=LocationStatus.ACTIVE,
                )
        if country.status != LocationStatus.ACTIVE:
            country.status = LocationStatus.ACTIVE
            country.save(update_fields=["status", "updated_at"])

        # 2. State
        state_name = (req.state or req.city or "General Region").strip()[:80]
        state = LocationState.objects.filter(country=country, name__iexact=state_name).first()
        if state is None:
            base_code = normalize_code(state_name[:3], 4) or "REG"
            candidate_code = base_code
            suffix = 1
            while LocationState.objects.filter(
                country=country, code__iexact=candidate_code
            ).exists():
                candidate_code = f"{base_code[:4]}{suffix}"
                suffix += 1
            state = LocationState.objects.create(
                country=country,
                name=state_name,
                code=candidate_code,
                status=LocationStatus.ACTIVE,
            )
        elif state.status != LocationStatus.ACTIVE:
            state.status = LocationStatus.ACTIVE
            state.save(update_fields=["status", "updated_at"])

        # 3. City
        city_name = (req.city or state_name).strip()[:80]
        city = LocationCity.objects.filter(country=country, name__iexact=city_name).first()
        pin_seed = f"{req.postal_code[:3]}*" if len(req.postal_code) >= 3 else req.postal_code
        if city is None:
            city = LocationCity.objects.create(
                country=country,
                state=state,
                name=city_name,
                pin_patterns=parse_pin_patterns([pin_seed]) if pin_seed else [],
                delivery_days="3-5 business days",
                shipping_fee=0,
                cod_available=True,
                status=LocationStatus.ACTIVE,
            )
        else:
            merged_pins = (
                parse_pin_patterns([*(city.pin_patterns or []), req.postal_code])
                if req.postal_code
                else list(city.pin_patterns or [])
            )
            city.state = state
            city.status = LocationStatus.ACTIVE
            city.pin_patterns = merged_pins
            city.save(update_fields=["state", "status", "pin_patterns", "updated_at"])

        # 4. Mark this & matching city/country waitlist entries as launched
        req.status = WaitlistStatus.LAUNCHED
        req.save(update_fields=["status", "updated_at"])
        if req.city:
            LocationWaitlistEntry.objects.filter(
                city__iexact=city_name,
                country__iexact=country.name,
                status=WaitlistStatus.WAITING,
            ).update(status=WaitlistStatus.LAUNCHED, updated_at=timezone.now())

        _log_location_activity(
            admin=admin,
            action_text=f"Launched delivery to {city.name}, {country.name} from waitlist",
            reference_code=country.code,
        )

    invalidate_locations_cache()
    return {
        "country": serialize_country(country),
        "state": serialize_state(state),
        "city": serialize_city(city),
    }


def delete_waitlist_entry(*, admin, waitlist_ref: str) -> dict[str, str]:
    with transaction.atomic():
        entry = _resolve_waitlist(waitlist_ref)
        if entry is None:
            raise LocationsServiceError(
                "Waitlist request not found.", status_code=404, code="not_found"
            )
        deleted_id = str(entry.id)
        entry.delete()
        _log_location_activity(
            admin=admin,
            action_text="Removed location waitlist entry",
            reference_code="WL-DEL",
        )
    invalidate_locations_cache()
    return {"deleted": deleted_id}


def seed_india_locations(*, admin=None) -> dict[str, int]:
    """Idempotently populate India, all 28 States + 8 UTs, and major cities with PIN codes."""
    from apps.locations.india_catalog import INDIA_COUNTRY, INDIA_STATES_AND_CITIES

    created_countries = 0
    created_states = 0
    created_cities = 0

    with transaction.atomic():
        country, c_created = LocationCountry.objects.get_or_create(
            code=INDIA_COUNTRY["code"],
            defaults={
                "name": INDIA_COUNTRY["name"],
                "phone_code": INDIA_COUNTRY["phone_code"],
                "currency": INDIA_COUNTRY["currency"],
                "status": INDIA_COUNTRY["status"],
            },
        )
        if c_created:
            created_countries += 1

        existing_states = {s.code.upper(): s for s in LocationState.objects.filter(country=country)}
        existing_city_keys = {
            (str(ct.state_id), ct.name.strip().lower())
            for ct in LocationCity.objects.filter(country=country).only("state_id", "name")
        }

        cities_to_create: list[LocationCity] = []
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
                created_states += 1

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
                        pin_patterns=parse_pin_patterns(pins),
                        delivery_days=delivery_days,
                        shipping_fee=shipping_fee,
                        cod_available=cod_avail,
                        status=city_status,
                    )
                )

        if cities_to_create:
            LocationCity.objects.bulk_create(cities_to_create)
            created_cities = len(cities_to_create)

        get_or_create_location_settings()

        if admin is not None:
            _log_location_activity(
                admin=admin,
                action_text=(
                    f"Seeded India locations (+{created_states} states, +{created_cities} cities)"
                ),
                reference_code="IN-SEED",
            )

    invalidate_locations_cache()
    return {
        "createdCountries": created_countries,
        "createdStates": created_states,
        "createdCities": created_cities,
        "totalCountries": LocationCountry.objects.count(),
        "totalStates": LocationState.objects.filter(country=country).count(),
        "totalCities": LocationCity.objects.filter(country=country).count(),
    }
