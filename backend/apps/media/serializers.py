"""DRF serializers for Admin Media Library management."""

from __future__ import annotations

from rest_framework import serializers


class FolderCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=60, allow_blank=False, trim_whitespace=True)
    parentId = serializers.CharField(max_length=64, allow_blank=True, allow_null=True, default=None)


class FolderRenameSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=60, allow_blank=False, trim_whitespace=True)


class MediaUrlImportSerializer(serializers.Serializer):
    url = serializers.CharField(max_length=1000, allow_blank=False, trim_whitespace=True)
    name = serializers.CharField(max_length=160, allow_blank=True, default="")
    alt = serializers.CharField(max_length=240, allow_blank=True, default="")
    folderId = serializers.CharField(max_length=64, allow_blank=True, allow_null=True, default=None)
    width = serializers.IntegerField(min_value=1, max_value=20000, allow_null=True, default=None)
    height = serializers.IntegerField(min_value=1, max_value=20000, allow_null=True, default=None)


class MediaItemUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160, required=False, allow_blank=False)
    alt = serializers.CharField(max_length=240, required=False, allow_blank=True)
    folderId = serializers.CharField(
        max_length=64, required=False, allow_blank=True, allow_null=True
    )
    starred = serializers.BooleanField(required=False)
    tags = serializers.JSONField(required=False)


class MediaIdsSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        allow_empty=False,
        max_length=200,
    )


class MediaMoveSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        allow_empty=False,
        max_length=200,
    )
    folderId = serializers.CharField(max_length=64, allow_blank=True, allow_null=True, default=None)
