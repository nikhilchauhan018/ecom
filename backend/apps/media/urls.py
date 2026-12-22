"""Admin Media Library URL routing (/api/admin/media/*)."""

from django.urls import path

from apps.media.views import (
    AdminFolderCreateView,
    AdminFolderDetailView,
    AdminFolderRestoreView,
    AdminFolderTrashView,
    AdminMediaDeletePermanentView,
    AdminMediaEmptyTrashView,
    AdminMediaItemDetailView,
    AdminMediaListView,
    AdminMediaMoveView,
    AdminMediaRestoreView,
    AdminMediaToggleFavoriteView,
    AdminMediaTrashView,
    AdminMediaUploadView,
    AdminMediaUrlImportView,
)

urlpatterns = [
    path("", AdminMediaListView.as_view(), name="admin-media-list"),
    path("folders", AdminFolderCreateView.as_view(), name="admin-media-folders-create"),
    path("folders/<str:folder_ref>", AdminFolderDetailView.as_view(), name="admin-media-folder"),
    path(
        "folders/<str:folder_ref>/trash",
        AdminFolderTrashView.as_view(),
        name="admin-media-folder-trash",
    ),
    path(
        "folders/<str:folder_ref>/restore",
        AdminFolderRestoreView.as_view(),
        name="admin-media-folder-restore",
    ),
    path("items/upload", AdminMediaUploadView.as_view(), name="admin-media-upload"),
    path("items/from-url", AdminMediaUrlImportView.as_view(), name="admin-media-from-url"),
    path("items/move", AdminMediaMoveView.as_view(), name="admin-media-move"),
    path("items/trash", AdminMediaTrashView.as_view(), name="admin-media-trash"),
    path("items/restore", AdminMediaRestoreView.as_view(), name="admin-media-restore"),
    path(
        "items/delete",
        AdminMediaDeletePermanentView.as_view(),
        name="admin-media-delete-permanent",
    ),
    path("items/<str:asset_ref>", AdminMediaItemDetailView.as_view(), name="admin-media-item"),
    path(
        "items/<str:asset_ref>/favorite",
        AdminMediaToggleFavoriteView.as_view(),
        name="admin-media-item-favorite",
    ),
    path("trash/empty", AdminMediaEmptyTrashView.as_view(), name="admin-media-empty-trash"),
]
