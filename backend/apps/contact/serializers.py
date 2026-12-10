"""DRF serializers for Admin Contact Management and Public Storefront Inquiry submission."""

from __future__ import annotations

from rest_framework import serializers

from apps.contact.models import ContactPriority, ContactStatus, ContactTopic


class ContactUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ContactStatus.choices, required=False)
    priority = serializers.ChoiceField(choices=ContactPriority.choices, required=False)
    topic = serializers.ChoiceField(choices=ContactTopic.choices, required=False)


class ContactReplySerializer(serializers.Serializer):
    message = serializers.CharField(min_length=1, max_length=2500)
    markResolved = serializers.BooleanField(required=False, default=False)


class ContactNoteSerializer(serializers.Serializer):
    text = serializers.CharField(min_length=1, max_length=1500)


class ContactBulkStatusSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        min_length=1,
        max_length=200,
    )
    status = serializers.ChoiceField(choices=ContactStatus.choices)


class ContactBulkDeleteSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        min_length=1,
        max_length=200,
    )


class ContactSettingsUpdateSerializer(serializers.Serializer):
    supportEmail = serializers.EmailField(max_length=140)
    phone = serializers.CharField(min_length=3, max_length=40)
    whatsapp = serializers.CharField(required=False, allow_blank=True, max_length=40)
    businessHours = serializers.CharField(required=False, allow_blank=True, max_length=160)
    responseSla = serializers.CharField(required=False, allow_blank=True, max_length=120)
    address = serializers.CharField(required=False, allow_blank=True, max_length=500)
    autoReplyEnabled = serializers.BooleanField(required=False, default=True)
    autoReplyMessage = serializers.CharField(required=False, allow_blank=True, max_length=1200)


class PublicContactSubmitSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=100)
    email = serializers.EmailField(max_length=140)
    phone = serializers.CharField(required=False, allow_blank=True, max_length=32, default="")
    topic = serializers.CharField(
        required=False, allow_blank=True, max_length=32, default="general"
    )
    orderNumber = serializers.CharField(required=False, allow_blank=True, max_length=40, default="")
    subject = serializers.CharField(min_length=3, max_length=160)
    message = serializers.CharField(min_length=8, max_length=2000)
    website = serializers.CharField(required=False, allow_blank=True, max_length=200, default="")
