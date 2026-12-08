"""Ecommerce Section: Shipping Zones & Delivery Methods (CRUD & carrier rates)."""

from __future__ import annotations

import uuid

from django.db import IntegrityError, models
from rest_framework import serializers, status
from rest_framework.response import Response

from apps.common.models import UUIDTimeStampedModel
from apps.ecommerce.cache import cache_get_or_set, invalidate_ecommerce_cache
from apps.ecommerce.common import (
    EcommerceServiceError,
    ProtectedEcommerceAPIView,
    error_response,
    log_ecommerce_activity,
    slugify_clean,
    validation_error_response,
)


class ShippingMethodStatus(models.TextChoices):
    ACTIVE = "active", "Active"
    DRAFT = "draft", "Draft"


class ShippingZone(UUIDTimeStampedModel):
    """Geographic delivery zone containing a list of covered regions."""

    slug = models.SlugField(max_length=64, unique=True, db_index=True)
    name = models.CharField(max_length=80)
    regions = models.JSONField(default=list, blank=True)

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_shipping_zones"
        ordering = ["name"]

    def __str__(self) -> str:
        return self.name


class ShippingMethod(UUIDTimeStampedModel):
    """Carrier shipping option attached to a ShippingZone."""

    name = models.CharField(max_length=100)
    zone = models.ForeignKey(
        ShippingZone,
        on_delete=models.PROTECT,
        related_name="methods",
    )
    carrier = models.CharField(max_length=80)
    delivery_time = models.CharField(max_length=80)
    price = models.PositiveIntegerField(default=0)
    status = models.CharField(
        max_length=16,
        choices=ShippingMethodStatus.choices,
        default=ShippingMethodStatus.ACTIVE,
        db_index=True,
    )

    class Meta:
        app_label = "ecommerce"
        db_table = "ecom_shipping_methods"
        ordering = ["price", "name"]


def serialize_zone(zone: ShippingZone) -> dict:
    return {
        "id": str(zone.id),
        "slug": zone.slug,
        "name": zone.name,
        "regions": zone.regions if isinstance(zone.regions, list) else [],
    }


def serialize_shipping_method(method: ShippingMethod) -> dict:
    return {
        "id": str(method.id),
        "name": method.name,
        "zoneId": str(method.zone_id),
        "zoneName": method.zone.name,
        "carrier": method.carrier,
        "deliveryTime": method.delivery_time,
        "price": method.price,
        "status": method.status,
    }


class ShippingZoneInputSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=80, trim_whitespace=True)
    slug = serializers.CharField(required=False, allow_blank=True, max_length=64)
    regions = serializers.ListField(
        child=serializers.CharField(max_length=80),
        required=False,
        default=list,
    )


class ShippingMethodInputSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=100, trim_whitespace=True)
    zoneId = serializers.UUIDField()
    carrier = serializers.CharField(min_length=2, max_length=80, trim_whitespace=True)
    deliveryTime = serializers.CharField(min_length=2, max_length=80, trim_whitespace=True)
    price = serializers.IntegerField(min_value=0, max_value=1_000_000)
    status = serializers.ChoiceField(
        choices=ShippingMethodStatus.values,
        required=False,
        default=ShippingMethodStatus.ACTIVE,
    )


class ShippingMetadataView(ProtectedEcommerceAPIView):
    """GET/POST /api/admin/ecommerce/shipping/zones"""

    def get(self, _request):
        def _build():
            zones = [serialize_zone(z) for z in ShippingZone.objects.all()]
            return {"zones": zones, "statuses": list(ShippingMethodStatus.values)}

        return Response(
            cache_get_or_set("shipping:metadata", None, _build),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = ShippingZoneInputSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        slug = slugify_clean(data.get("slug") or data["name"], fallback="zone")[:64]
        try:
            zone = ShippingZone.objects.create(
                name=data["name"],
                slug=slug,
                regions=data.get("regions", []),
            )
        except IntegrityError:
            return error_response(
                EcommerceServiceError(
                    "A shipping zone with this slug already exists.", status_code=409
                )
            )
        invalidate_ecommerce_cache(include_dashboard=False)
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"created shipping zone {zone.name}",
            category="shipping",
        )
        return Response(serialize_zone(zone), status=status.HTTP_201_CREATED)


class ShippingMethodListCreateView(ProtectedEcommerceAPIView):
    """GET/POST /api/admin/ecommerce/shipping/methods"""

    def get(self, request):
        search = (request.query_params.get("search") or "").strip().lower()
        zone_id = (request.query_params.get("zoneId") or "").strip()
        status_f = (request.query_params.get("status") or "").strip()

        def _build():
            qs = ShippingMethod.objects.select_related("zone").all()
            if zone_id:
                try:
                    qs = qs.filter(zone_id=uuid.UUID(zone_id))
                except ValueError:
                    return {"data": [], "meta": {"total": 0}}
            if status_f:
                qs = qs.filter(status=status_f)
            rows = [
                serialize_shipping_method(m)
                for m in qs
                if not search or search in f"{m.name} {m.carrier} {m.zone.name}".lower()
            ]
            return {"data": rows, "meta": {"total": len(rows)}}

        return Response(
            cache_get_or_set(
                "shipping:methods",
                {"search": search, "zoneId": zone_id, "status": status_f},
                _build,
            ),
            status=status.HTTP_200_OK,
        )

    def post(self, request):
        serializer = ShippingMethodInputSerializer(data=request.data)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        zone = ShippingZone.objects.filter(id=data["zoneId"]).first()
        if zone is None:
            return error_response(
                EcommerceServiceError("Shipping zone not found.", status_code=404)
            )
        method = ShippingMethod.objects.create(
            name=data["name"],
            zone=zone,
            carrier=data["carrier"],
            delivery_time=data["deliveryTime"],
            price=data["price"],
            status=data.get("status", ShippingMethodStatus.ACTIVE),
        )
        invalidate_ecommerce_cache(include_dashboard=False)
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"created shipping method {method.name}",
            category="shipping",
        )
        return Response(serialize_shipping_method(method), status=status.HTTP_201_CREATED)


class ShippingMethodDetailView(ProtectedEcommerceAPIView):
    """GET/PATCH/DELETE /api/admin/ecommerce/shipping/methods/<id>"""

    def get(self, _request, method_id):
        method = ShippingMethod.objects.select_related("zone").filter(id=method_id).first()
        if method is None:
            return Response(
                {"error": "Shipping method not found."}, status=status.HTTP_404_NOT_FOUND
            )
        return Response(serialize_shipping_method(method), status=status.HTTP_200_OK)

    def patch(self, request, method_id):
        method = ShippingMethod.objects.select_related("zone").filter(id=method_id).first()
        if method is None:
            return Response(
                {"error": "Shipping method not found."}, status=status.HTTP_404_NOT_FOUND
            )
        serializer = ShippingMethodInputSerializer(data=request.data, partial=True)
        if not serializer.is_valid():
            return validation_error_response(serializer.errors)
        data = serializer.validated_data
        if "zoneId" in data:
            zone = ShippingZone.objects.filter(id=data["zoneId"]).first()
            if zone is None:
                return error_response(
                    EcommerceServiceError("Shipping zone not found.", status_code=404)
                )
            method.zone = zone
        if "name" in data:
            method.name = data["name"]
        if "carrier" in data:
            method.carrier = data["carrier"]
        if "deliveryTime" in data:
            method.delivery_time = data["deliveryTime"]
        if "price" in data:
            method.price = data["price"]
        if "status" in data:
            method.status = data["status"]
        method.save()
        invalidate_ecommerce_cache(include_dashboard=False)
        return Response(serialize_shipping_method(method), status=status.HTTP_200_OK)

    def delete(self, request, method_id):
        method = ShippingMethod.objects.filter(id=method_id).first()
        if method is None:
            return Response({"deleted": False}, status=status.HTTP_200_OK)
        name = method.name
        method.delete()
        invalidate_ecommerce_cache(include_dashboard=False)
        log_ecommerce_activity(
            admin=request.user,
            action_text=f"deleted shipping method {name}",
            category="shipping",
        )
        return Response({"deleted": True}, status=status.HTTP_200_OK)
