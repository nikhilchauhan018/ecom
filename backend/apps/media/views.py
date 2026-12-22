"""DRF views for Admin Media Library management and safe public file serving."""

from __future__ import annotations

import uuid

from django.http import HttpResponse
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.admin_auth.authentication import AdminBearerAuthentication
from apps.admin_auth.permissions import IsAuthenticatedAdmin
from apps.common.throttling import AdminAuthenticatedThrottle
from apps.media.cache import media_cache_get_or_set
from apps.media.models import MediaAsset, MediaBinary
from apps.media.serializers import (
    FolderCreateSerializer,
    FolderRenameSerializer,
    MediaIdsSerializer,
    MediaItemUpdateSerializer,
    MediaMoveSerializer,
    MediaUrlImportSerializer,
)
from apps.media.services import (
    INLINE_SAFE_IMAGE_MIMES,
    INLINE_SAFE_VIDEO_MIMES,
    MediaServiceError,
    add_media_from_url,
    create_folder,
    delete_folder_permanently,
    delete_media_permanently,
    empty_media_trash,
    list_media,
    move_media_items,
    rename_folder,
    restore_folder,
    restore_media_items,
    sanitize_filename,
    toggle_media_favorite,
    trash_folder,
    trash_media_items,
    update_media_item,
    upload_media_file,
)


def _error_response(exc: MediaServiceError) -> Response:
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


class ProtectedMediaAPIView(APIView):
    authentication_classes = [AdminBearerAuthentication]
    permission_classes = [IsAuthenticatedAdmin]
    throttle_classes = [AdminAuthenticatedThrottle]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class AdminMediaListView(ProtectedMediaAPIView):
    def get(self, request):
        qp = request.query_params
        params = {
            "folderId": (qp.get("folderId") or "").strip(),
            "viewScope": (qp.get("viewScope") or "library").strip(),
            "search": (qp.get("search") or "").strip(),
            "type": (qp.get("type") or "all").strip(),
            "sortBy": (qp.get("sortBy") or "newest").strip(),
        }
        payload = media_cache_get_or_set(
            "admin:list",
            params,
            lambda: list_media(
                folder_id=params["folderId"] or None,
                view_scope=params["viewScope"],
                search=params["search"],
                media_type=params["type"],
                sort_by=params["sortBy"],
            ),
        )
        return Response(payload, status=status.HTTP_200_OK)


class AdminFolderCreateView(ProtectedMediaAPIView):
    def post(self, request):
        serializer = FolderCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            folder = create_folder(
                admin=request.user,
                name=serializer.validated_data["name"],
                parent_id=serializer.validated_data.get("parentId"),
            )
        except MediaServiceError as exc:
            return _error_response(exc)
        return Response(folder, status=status.HTTP_201_CREATED)


class AdminFolderDetailView(ProtectedMediaAPIView):
    def patch(self, request, folder_ref: str):
        serializer = FolderRenameSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            folder = rename_folder(
                admin=request.user,
                folder_ref=folder_ref,
                name=serializer.validated_data["name"],
            )
        except MediaServiceError as exc:
            return _error_response(exc)
        return Response(folder, status=status.HTTP_200_OK)

    def delete(self, request, folder_ref: str):
        try:
            outcome = delete_folder_permanently(admin=request.user, folder_ref=folder_ref)
        except MediaServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminFolderTrashView(ProtectedMediaAPIView):
    def post(self, request, folder_ref: str):
        try:
            outcome = trash_folder(admin=request.user, folder_ref=folder_ref)
        except MediaServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminFolderRestoreView(ProtectedMediaAPIView):
    def post(self, request, folder_ref: str):
        try:
            folder = restore_folder(admin=request.user, folder_ref=folder_ref)
        except MediaServiceError as exc:
            return _error_response(exc)
        return Response(folder, status=status.HTTP_200_OK)


class AdminMediaUploadView(ProtectedMediaAPIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        folder_id = (request.data.get("folderId") or "").strip() or None
        files = request.FILES.getlist("files") or request.FILES.getlist("file")
        if not files:
            single = request.FILES.get("image")
            if single is not None:
                files = [single]

        if not files:
            return Response(
                {"error": "Please select at least one file to upload.", "code": "no_file"},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        uploaded = []
        errors = []
        for f in files[:25]:
            try:
                uploaded.append(
                    upload_media_file(admin=request.user, uploaded_file=f, folder_id=folder_id)
                )
            except MediaServiceError as exc:
                errors.append(f"{getattr(f, 'name', 'file')}: {exc.message}")

        http_status = status.HTTP_201_CREATED if uploaded else status.HTTP_422_UNPROCESSABLE_ENTITY
        return Response({"uploaded": uploaded, "errors": errors}, status=http_status)


class AdminMediaUrlImportView(ProtectedMediaAPIView):
    def post(self, request):
        serializer = MediaUrlImportSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            asset = add_media_from_url(admin=request.user, data=serializer.validated_data)
        except MediaServiceError as exc:
            return _error_response(exc)
        return Response(asset, status=status.HTTP_201_CREATED)


class AdminMediaItemDetailView(ProtectedMediaAPIView):
    def patch(self, request, asset_ref: str):
        serializer = MediaItemUpdateSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            updated = update_media_item(
                admin=request.user,
                asset_ref=asset_ref,
                data=serializer.validated_data,
            )
        except MediaServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class AdminMediaToggleFavoriteView(ProtectedMediaAPIView):
    def post(self, request, asset_ref: str):
        try:
            updated = toggle_media_favorite(admin=request.user, asset_ref=asset_ref)
        except MediaServiceError as exc:
            return _error_response(exc)
        return Response(updated, status=status.HTTP_200_OK)


class AdminMediaMoveView(ProtectedMediaAPIView):
    def post(self, request):
        serializer = MediaMoveSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        try:
            outcome = move_media_items(
                ids=serializer.validated_data["ids"],
                folder_id=serializer.validated_data.get("folderId"),
            )
        except MediaServiceError as exc:
            return _error_response(exc)
        return Response(outcome, status=status.HTTP_200_OK)


class AdminMediaTrashView(ProtectedMediaAPIView):
    def post(self, request):
        serializer = MediaIdsSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = trash_media_items(admin=request.user, ids=serializer.validated_data["ids"])
        return Response(outcome, status=status.HTTP_200_OK)


class AdminMediaRestoreView(ProtectedMediaAPIView):
    def post(self, request):
        serializer = MediaIdsSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = restore_media_items(admin=request.user, ids=serializer.validated_data["ids"])
        return Response(outcome, status=status.HTTP_200_OK)


class AdminMediaDeletePermanentView(ProtectedMediaAPIView):
    def post(self, request):
        serializer = MediaIdsSerializer(data=request.data)
        if not serializer.is_valid():
            return _validation_error_response(serializer.errors)
        outcome = delete_media_permanently(
            admin=request.user,
            ids=serializer.validated_data["ids"],
        )
        return Response(outcome, status=status.HTTP_200_OK)


class AdminMediaEmptyTrashView(ProtectedMediaAPIView):
    def post(self, request):
        outcome = empty_media_trash(admin=request.user)
        return Response(outcome, status=status.HTTP_200_OK)


class PublicMediaFileView(APIView):
    """GET /api/media/files/<uuid> — serves non-trashed DB-fallback media with strict headers."""

    authentication_classes = []
    permission_classes = []

    def get(self, _request, binary_id: str):
        try:
            parsed_id = uuid.UUID(str(binary_id))
        except (ValueError, TypeError):
            return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)

        binary = MediaBinary.objects.filter(id=parsed_id).first()
        if binary is None:
            return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)

        # Do not serve trashed assets publicly
        linked_asset = MediaAsset.objects.filter(binary=binary).only("trashed_at").first()
        if linked_asset is not None and linked_asset.trashed_at is not None:
            return Response({"error": "File not found."}, status=status.HTTP_404_NOT_FOUND)

        response = HttpResponse(bytes(binary.data), content_type=binary.mime_type)
        response["X-Content-Type-Options"] = "nosniff"
        response["Content-Security-Policy"] = "default-src 'none'; sandbox"
        response["Cache-Control"] = "public, max-age=86400"

        is_safe_inline = binary.is_inline_safe and (
            binary.mime_type in INLINE_SAFE_IMAGE_MIMES
            or binary.mime_type in INLINE_SAFE_VIDEO_MIMES
        )
        if not is_safe_inline:
            safe_dl = sanitize_filename(binary.file_name, fallback="download")
            response["Content-Disposition"] = f'attachment; filename="{safe_dl}"'
        return response
