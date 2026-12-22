"""DRF views for Admin Locations management and Public Storefront Delivery Serviceability APIs."""

from __future__ import annotations

from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.common.throttling import AdminAuthenticatedThrottle
from apps.locations.cache import locations_cache_get_or_set
from apps.locations.serializers import (
    CityBulkUpdateSerializer,
    CityUpsertSerializer,
    CountryUpsertSerializer,
    LocationSettingsSerializer,
    PublicLocationCheckSerializer,
    PublicReverseGeocodeSerializer,
    PublicWaitlistSerializer,
    StateUpsertSerializer,
)
from apps.locations.services import (
    LocationsServiceError,
    add_location_waitlist_request,
    build_public_location_config,
    bulk_update_cities,
    delete_city,
    delete_country,
    delete_state,
    delete_waitlist_entry,
    evaluate_location_serviceability,
    get_location_rules_and_waitlist,
    launch_city_from_waitlist,
    list_cities,
    list_countries,
    list_states,
    reverse_geocode_coordinates,
    save_city,
    save_country,
    save_state,
    seed_india_locations,
    toggle_city_status,
    toggle_country_status,
    toggle_state_status,
    update_location_settings,
)


def _error_response(exc: LocationsServiceError) -> Response:
    return Response({"error": exc.message, "code": exc.code}, status=exc.status_code)


def _validation_error_response(errors: dict) -> Response:
    first_message = "Please check the submitted fields."
    for value in errors.values():
        if isinstance(value, list) and value:
            first_message = str(value[0])
            break
    return Response(
        {"error": first_message, "details": errors},
        status=status.HTTP_422_UNPROCESSABLE_ENTITY,
    )


class PublicLocationActionThrottle(SimpleRateThrottle):
    """Per-IP rate limiter for public reverse-geocoding and waitlist submissions."""

    scope = "location_public"
    rate = "20/min"

    def get_cache_key(self, request, view):
        ident = self.get_ident(request)
        return self.cache_format % {"scope": self.scope, "ident": ident}


class ProtectedLocationsAPIView(APIView):
    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


# ---------------------------------------------------------------------------
# Admin Countries (/api/admin/locations/countries*)
# ---------------------------------------------------------------------------


class AdminCountryListCreateView(ProtectedLocationsAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "status": (qp.get("status") or "").strip(),
        }
        payload = locations_cache_get_or_set(
            "admin:countries",
            params,
            lambda: list_countries(search=params["search"], status_filter=params["status"]),
        )
        return Response(payload, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = CountryUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = save_country(admin=request.user, data=serializer.validated_data)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class AdminCountryDetailView(ProtectedLocationsAPIView):
    def patch(self, request, country_ref: str):
        serializer = CountryUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = save_country(
                admin=request.user,
                data=serializer.validated_data,
                country_ref=country_ref,
            )
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, country_ref: str):
        try:
            outcome = delete_country(admin=request.user, country_ref=country_ref)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminCountryToggleView(ProtectedLocationsAPIView):
    def post(self, request, country_ref: str):
        try:
            updated = toggle_country_status(admin=request.user, country_ref=country_ref)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Admin States (/api/admin/locations/states*)
# ---------------------------------------------------------------------------


class AdminStateListCreateView(ProtectedLocationsAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "countryId": (qp.get("countryId") or "").strip(),
            "status": (qp.get("status") or "").strip(),
        }
        payload = locations_cache_get_or_set(
            "admin:states",
            params,
            lambda: list_states(
                search=params["search"],
                country_id=params["countryId"],
                status_filter=params["status"],
            ),
        )
        return Response(payload, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = StateUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = save_state(admin=request.user, data=serializer.validated_data)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class AdminStateDetailView(ProtectedLocationsAPIView):
    def patch(self, request, state_ref: str):
        serializer = StateUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = save_state(
                admin=request.user,
                data=serializer.validated_data,
                state_ref=state_ref,
            )
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, state_ref: str):
        try:
            outcome = delete_state(admin=request.user, state_ref=state_ref)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminStateToggleView(ProtectedLocationsAPIView):
    def post(self, request, state_ref: str):
        try:
            updated = toggle_state_status(admin=request.user, state_ref=state_ref)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Admin Cities (/api/admin/locations/cities*)
# ---------------------------------------------------------------------------


class AdminCityListCreateView(ProtectedLocationsAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "search": (qp.get("search") or "").strip(),
            "countryId": (qp.get("countryId") or "").strip(),
            "stateId": (qp.get("stateId") or "").strip(),
            "status": (qp.get("status") or "").strip(),
            "cod": (qp.get("cod") or "").strip(),
        }
        payload = locations_cache_get_or_set(
            "admin:cities",
            params,
            lambda: list_cities(
                search=params["search"],
                country_id=params["countryId"],
                state_id=params["stateId"],
                status_filter=params["status"],
                cod_filter=params["cod"],
            ),
        )
        return Response(payload, status=status.HTTP_200_OK)

    def post(self, request):
        serializer = CityUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            created = save_city(admin=request.user, data=serializer.validated_data)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(created, status=status.HTTP_201_CREATED)


class AdminCityBulkUpdateView(ProtectedLocationsAPIView):
    def post(self, request):
        serializer = CityBulkUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = bulk_update_cities(
            admin=request.user,
            ids=serializer.validated_data["ids"],
            patch=serializer.validated_data["patch"],
        )
        return Response(outcome, status=status.HTTP_200_OK)


class AdminCityDetailView(ProtectedLocationsAPIView):
    def patch(self, request, city_ref: str):
        serializer = CityUpsertSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = save_city(
                admin=request.user,
                data=serializer.validated_data,
                city_ref=city_ref,
            )
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)

    def delete(self, request, city_ref: str):
        try:
            outcome = delete_city(admin=request.user, city_ref=city_ref)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminCityToggleView(ProtectedLocationsAPIView):
    def post(self, request, city_ref: str):
        try:
            updated = toggle_city_status(admin=request.user, city_ref=city_ref)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Admin Rules & Waitlist (/api/admin/locations/rules*, /waitlist*)
# ---------------------------------------------------------------------------


class AdminLocationRulesView(ProtectedLocationsAPIView):
    def get(self, _request):
        payload = locations_cache_get_or_set(
            "admin:rules",
            {},
            get_location_rules_and_waitlist,
        )
        return Response(payload, status=status.HTTP_200_OK)

    def patch(self, request):
        serializer = LocationSettingsSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        updated = update_location_settings(admin=request.user, data=serializer.validated_data)
        return Response(updated, status=status.HTTP_200_OK)


class AdminWaitlistLaunchView(ProtectedLocationsAPIView):
    def post(self, request, waitlist_ref: str):
        try:
            result = launch_city_from_waitlist(admin=request.user, waitlist_ref=waitlist_ref)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class AdminWaitlistDetailView(ProtectedLocationsAPIView):
    def delete(self, request, waitlist_ref: str):
        try:
            outcome = delete_waitlist_entry(admin=request.user, waitlist_ref=waitlist_ref)
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminSeedIndiaLocationsView(ProtectedLocationsAPIView):
    """POST /api/admin/locations/seed-india — idempotently fills India states & cities."""

    def post(self, request):
        outcome = seed_india_locations(admin=request.user)
        return Response(outcome, status=status.HTTP_200_OK)


# ---------------------------------------------------------------------------
# Public Storefront Views (/api/locations/*)
# ---------------------------------------------------------------------------


class PublicLocationConfigView(APIView):
    """GET /api/locations/config — public locations and rules (zero waitlist PII)."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request):
        payload = locations_cache_get_or_set(
            "public:config",
            {},
            build_public_location_config,
            ttl=60,
        )
        return Response(payload, status=status.HTTP_200_OK)


class PublicLocationCheckView(APIView):
    """POST /api/locations/check — evaluates storefront delivery availability."""

    authentication_classes = []
    permission_classes = []

    def post(self, request):
        serializer = PublicLocationCheckSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        verdict = evaluate_location_serviceability(serializer.validated_data)
        return Response(verdict, status=status.HTTP_200_OK)


class PublicReverseGeocodeView(APIView):
    """POST /api/locations/reverse-geocode — resolves real GPS coordinates to City/PIN + verdict."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [PublicLocationActionThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def post(self, request):
        serializer = PublicReverseGeocodeSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            result = reverse_geocode_coordinates(
                lat=serializer.validated_data["lat"],
                lng=serializer.validated_data["lng"],
            )
        except LocationsServiceError as exc:
            return _error_response(exc)
        return Response(result, status=status.HTTP_200_OK)


class PublicWaitlistCreateView(APIView):
    """POST /api/locations/waitlist — records Notify Me request for non-serviceable area."""

    authentication_classes = []
    permission_classes = []
    throttle_classes = [PublicLocationActionThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def post(self, request):
        serializer = PublicWaitlistSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        entry = add_location_waitlist_request(data=serializer.validated_data)
        return Response(entry, status=status.HTTP_201_CREATED)
