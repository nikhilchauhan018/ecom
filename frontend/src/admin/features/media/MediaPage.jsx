import { useEffect, useMemo, useRef, useState } from 'react';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import Pill from '../../components/ui/Pill';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  addMediaFromUrl,
  createFolder,
  deleteFolderPermanently,
  deleteMediaPermanently,
  emptyMediaTrash,
  listMedia,
  moveMediaItems,
  renameFolder,
  restoreFolder,
  restoreMediaItems,
  subscribeMedia,
  toggleMediaFavorite,
  trashFolder,
  trashMediaItems,
  updateMediaItem,
  uploadMediaFiles,
} from '../../services/api/media';
import {
  MEDIA_SORT_OPTIONS,
  MEDIA_TYPE_OPTIONS,
  formatFileSize,
  formatMediaDate,
  getFolderPath,
} from './mediaUtils';
import MediaThumbnail from './components/MediaThumbnail';
import MediaInspector from './components/MediaInspector';
import {
  ConfirmMediaModal,
  FolderFormModal,
  MediaLightboxModal,
  MoveItemsModal,
  UrlImportModal,
} from './components/MediaModals';

const EMPTY_LIST = [];

export default function MediaPage() {
  const fileInputRef = useRef(null);

  const [folderId, setFolderId] = useState(null);
  const [viewScope, setViewScope] = useState('library'); // library | recent | favorites | trash
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');
  const [layout, setLayout] = useState('grid'); // grid | list

  const [selectedIds, setSelectedIds] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [draggingOver, setDraggingOver] = useState(false);

  const [folderModal, setFolderModal] = useState(null); // { mode: 'create' | 'rename', folder?: obj }
  const [urlModalOpen, setUrlModalOpen] = useState(false);
  const [moveModalOpen, setMoveModalOpen] = useState(false);
  const [lightboxItem, setLightboxItem] = useState(null);
  const [confirmState, setConfirmState] = useState(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const queryParams = useMemo(
    () => ({ folderId, viewScope, search, type: typeFilter, sortBy }),
    [folderId, viewScope, search, typeFilter, sortBy],
  );

  const { data, loading, error, reload } = useResource(listMedia, queryParams);

  useEffect(() => subscribeMedia(() => reload()), [reload]);

  const folders = data?.folders ?? EMPTY_LIST;
  const items = data?.items ?? EMPTY_LIST;
  const allFolders = data?.allFolders ?? EMPTY_LIST;
  const summary = data?.summary ?? {
    totalFiles: 0,
    totalBytes: 0,
    totalFolders: 0,
    imageCount: 0,
    videoCount: 0,
    documentCount: 0,
    favoriteCount: 0,
    trashCount: 0,
  };

  const folderTrail = useMemo(
    () => getFolderPath(allFolders, folderId),
    [allFolders, folderId],
  );

  const activeItem = useMemo(
    () => items.find((item) => item.id === activeId) || null,
    [items, activeId],
  );

  const switchScope = (nextScope) => {
    setViewScope(nextScope);
    if (nextScope !== 'library') setFolderId(null);
    setSelectedIds([]);
    setActiveId(null);
  };

  const openFolder = (nextFolderId) => {
    setViewScope('library');
    setFolderId(nextFolderId);
    setSelectedIds([]);
    setActiveId(null);
  };

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleSelectAll = (checked) => {
    setSelectedIds(checked ? items.map((item) => item.id) : []);
  };

  const handleUploadFiles = async (fileList) => {
    if (!fileList || !fileList.length || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const targetFolder = viewScope === 'library' ? folderId : null;
      const res = await uploadMediaFiles(fileList, targetFolder);
      if (res.uploaded.length) {
        setActiveId(res.uploaded[0].id);
        setNotice({
          tone: res.errors.length ? 'warning' : 'success',
          text:
            res.errors.length > 0
              ? `Uploaded ${res.uploaded.length} file(s). Skipped: ${res.errors[0]}`
              : `Uploaded ${res.uploaded.length} ${res.uploaded.length === 1 ? 'file' : 'files'} to ${
                  folderTrail[folderTrail.length - 1]?.name || 'All Media'
                }.`,
        });
      } else if (res.errors.length) {
        setNotice({ tone: 'error', text: res.errors[0] });
      }
      reload();
    } catch (uploadError) {
      setNotice({
        tone: 'error',
        text: uploadError?.message || 'Unable to upload files right now.',
      });
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDraggingOver(false);
    if (viewScope === 'trash') return;
    const files = event.dataTransfer?.files;
    if (files?.length) handleUploadFiles(files);
  };

  const handleFolderSubmit = async (name) => {
    setBusy(true);
    try {
      if (folderModal?.mode === 'rename' && folderModal.folder) {
        await renameFolder(folderModal.folder.id, name);
        setNotice({ tone: 'success', text: `Folder renamed to "${name.trim()}".` });
      } else {
        await createFolder({ name, parentId: viewScope === 'library' ? folderId : null });
        setNotice({ tone: 'success', text: `Folder "${name.trim()}" created.` });
      }
      setFolderModal(null);
      reload();
    } finally {
      setBusy(false);
    }
  };

  const handleUrlImport = async (payload) => {
    setBusy(true);
    try {
      const created = await addMediaFromUrl({
        ...payload,
        folderId: viewScope === 'library' ? folderId : null,
      });
      setActiveId(created.id);
      setUrlModalOpen(false);
      setNotice({ tone: 'success', text: `Added "${created.name}" to library.` });
      reload();
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateItem = async (id, patch) => {
    const updated = await updateMediaItem(id, patch);
    reload();
    return updated;
  };

  const handleToggleStar = async (id) => {
    await toggleMediaFavorite(id);
    reload();
  };

  const handleMoveSelected = async (targetFolderId) => {
    if (!selectedIds.length) return;
    setBusy(true);
    try {
      const res = await moveMediaItems(selectedIds, targetFolderId);
      setMoveModalOpen(false);
      setSelectedIds([]);
      setNotice({ tone: 'success', text: `Moved ${res.moved} file(s).` });
      reload();
    } finally {
      setBusy(false);
    }
  };

  const handleTrashItems = async (ids) => {
    if (!ids.length) return;
    const res = await trashMediaItems(ids);
    setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    if (ids.includes(activeId)) setActiveId(null);
    setNotice({ tone: 'success', text: `Moved ${res.trashed} file(s) to Trash.` });
    reload();
  };

  const handleRestoreItems = async (ids) => {
    if (!ids.length) return;
    const res = await restoreMediaItems(ids);
    setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    if (ids.includes(activeId)) setActiveId(null);
    setNotice({ tone: 'success', text: `Restored ${res.restored} file(s).` });
    reload();
  };

  const requestPermanentDelete = (ids) => {
    setConfirmState({
      title: 'Delete permanently?',
      message: `This will permanently remove ${ids.length} ${
        ids.length === 1 ? 'file' : 'files'
      } from your Media Library. This action cannot be undone.`,
      confirmLabel: 'Delete Permanently',
      onConfirm: async () => {
        await deleteMediaPermanently(ids);
        setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
        if (ids.includes(activeId)) setActiveId(null);
        setNotice({ tone: 'success', text: `Permanently deleted ${ids.length} file(s).` });
        reload();
      },
    });
  };

  const requestTrashFolder = (folder) => {
    setConfirmState({
      title: `Move "${folder.name}" to Trash?`,
      message: 'This folder and all files inside it will be moved to Trash. You can restore them anytime.',
      confirmLabel: 'Move to Trash',
      onConfirm: async () => {
        await trashFolder(folder.id);
        setNotice({ tone: 'success', text: `Folder "${folder.name}" moved to Trash.` });
        reload();
      },
    });
  };

  const requestDeleteFolderPermanent = (folder) => {
    setConfirmState({
      title: `Permanently delete "${folder.name}"?`,
      message: 'The folder and any files inside it will be permanently deleted.',
      confirmLabel: 'Delete Permanently',
      onConfirm: async () => {
        await deleteFolderPermanently(folder.id);
        setNotice({ tone: 'success', text: `Folder "${folder.name}" deleted permanently.` });
        reload();
      },
    });
  };

  const requestEmptyTrash = () => {
    setConfirmState({
      title: 'Empty Trash?',
      message: `Permanently delete all ${summary.trashCount} trashed item(s)? This cannot be undone.`,
      confirmLabel: 'Empty Trash',
      onConfirm: async () => {
        await emptyMediaTrash();
        setSelectedIds([]);
        setActiveId(null);
        setNotice({ tone: 'success', text: 'Trash emptied.' });
        reload();
      },
    });
  };

  const handleConfirmProceed = async () => {
    if (!confirmState || busy) return;
    setBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } finally {
      setBusy(false);
    }
  };

  const allSelected = items.length > 0 && selectedIds.length === items.length;

  return (
    <div
      className="tw-relative tw-flex tw-flex-col tw-gap-5"
      onDragOver={(event) => {
        event.preventDefault();
        if (viewScope !== 'trash') setDraggingOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDraggingOver(false);
      }}
      onDrop={handleDrop}
    >
      {draggingOver && (
        <div className="tw-pointer-events-none tw-fixed tw-inset-0 tw-z-50 tw-flex tw-items-center tw-justify-center tw-bg-black/45 tw-backdrop-blur-[2px]">
          <div className="tw-flex tw-flex-col tw-items-center tw-gap-2 tw-rounded-2xl tw-border-2 tw-border-dashed tw-border-[var(--c-brand)] tw-bg-card tw-px-10 tw-py-8 tw-text-center tw-shadow-xl">
            <Icon name="upload" size={34} className="tw-text-[var(--c-brand)]" />
            <div className="tw-text-base tw-font-semibold">Drop files to upload</div>
            <div className="tw-text-xs tw-text-muted">
              Uploading into {folderTrail[folderTrail.length - 1]?.name || 'All Media'} (up to 10 MB per file)
            </div>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,video/*,.pdf,.csv,.txt"
        className="visually-hidden"
        onChange={(event) => handleUploadFiles(event.target.files)}
      />

      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Media Library' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Media Library</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Upload, organize, and reuse product photos, hero sliders, promotional banners, and size guides across your store.
          </p>
        </div>

        <div className="tw-flex tw-flex-wrap tw-gap-2">
          {viewScope !== 'trash' && (
            <>
              <Button
                type="button"
                variant="brandOutline"
                onClick={() => setFolderModal({ mode: 'create' })}
              >
                <Icon name="folderPlus" size={16} /> New Folder
              </Button>
              <Button
                type="button"
                variant="brandOutline"
                onClick={() => setUrlModalOpen(true)}
              >
                <Icon name="link" size={16} /> Add URL
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
              >
                <Icon name="upload" size={16} /> Upload Files
              </Button>
            </>
          )}
          {viewScope === 'trash' && summary.trashCount > 0 && (
            <Button type="button" variant="brandOutline" onClick={requestEmptyTrash}>
              <Icon name="trash" size={16} /> Empty Trash
            </Button>
          )}
        </div>
      </header>

      <section aria-label="Media library overview" className="tw-grid tw-grid-cols-2 tw-gap-3 lg:tw-grid-cols-4">
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">
            Total Assets
          </div>
          <div className="tw-mt-1.5 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.totalFiles}
          </div>
          <div className="tw-mt-0.5 tw-text-xs tw-text-muted">
            Across {summary.totalFolders} folders
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">
            Images &amp; Videos
          </div>
          <div className="tw-mt-1.5 tw-text-2xl tw-font-semibold tw-tabular-nums tw-text-brand">
            {summary.imageCount}
          </div>
          <div className="tw-mt-0.5 tw-text-xs tw-text-muted">
            {summary.videoCount} video · {summary.documentCount} doc
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">
            Storage Used
          </div>
          <div className="tw-mt-1.5 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {formatFileSize(summary.totalBytes)}
          </div>
          <div className="tw-mt-0.5 tw-text-xs tw-text-muted">
            Max 10 MB per file
          </div>
        </Card>
        <Card className="tw-p-4">
          <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">
            Starred &amp; Trash
          </div>
          <div className="tw-mt-1.5 tw-text-2xl tw-font-semibold tw-tabular-nums">
            {summary.favoriteCount}
          </div>
          <div className="tw-mt-0.5 tw-text-xs tw-text-muted">
            {summary.trashCount} in Trash
          </div>
        </Card>
      </section>

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`tw-flex tw-items-center tw-justify-between tw-gap-3 tw-rounded-lg tw-px-4 tw-py-3 tw-text-sm ${
            notice.tone === 'success'
              ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
              : notice.tone === 'warning'
                ? 'tw-bg-[var(--c-warning-bg)] tw-text-[var(--c-warning-ink)]'
                : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            className="tw-border-0 tw-bg-transparent tw-text-inherit"
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      )}

      <div className="tw-grid tw-grid-cols-1 tw-items-start tw-gap-5 xl:tw-grid-cols-12">
        <div className="tw-min-w-0 xl:tw-col-span-8">
          <Card>
            <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-border-0 tw-border-b tw-border-solid tw-border-hair tw-pb-3.5">
              <div className="tw-flex tw-flex-wrap tw-gap-1.5" role="tablist" aria-label="Media views">
                {[
                  { id: 'library', label: 'All Files' },
                  { id: 'recent', label: 'Recent' },
                  { id: 'favorites', label: `Favorites (${summary.favoriteCount})` },
                  { id: 'trash', label: `Trash (${summary.trashCount})` },
                ].map((tab) => {
                  const active = viewScope === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => switchScope(tab.id)}
                      className={`tw-h-9 tw-rounded-md tw-border tw-border-solid tw-px-3 tw-text-xs tw-font-medium tw-transition ${
                        active
                          ? 'tw-border-[var(--c-brand)] tw-bg-[var(--c-brand)] tw-text-[var(--c-brand-contrast)]'
                          : 'tw-border-transparent tw-bg-page tw-text-muted hover:tw-text-ink'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="tw-flex tw-items-center tw-gap-1">
                <button
                  type="button"
                  aria-label="Grid view"
                  aria-pressed={layout === 'grid'}
                  onClick={() => setLayout('grid')}
                  className={`tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid ${
                    layout === 'grid'
                      ? 'tw-border-[var(--c-brand)] tw-bg-[var(--c-brand)]/10 tw-text-[var(--c-brand)]'
                      : 'tw-border-field tw-bg-card tw-text-muted hover:tw-text-ink'
                  }`}
                >
                  <Icon name="grid" size={16} />
                </button>
                <button
                  type="button"
                  aria-label="List view"
                  aria-pressed={layout === 'list'}
                  onClick={() => setLayout('list')}
                  className={`tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid ${
                    layout === 'list'
                      ? 'tw-border-[var(--c-brand)] tw-bg-[var(--c-brand)]/10 tw-text-[var(--c-brand)]'
                      : 'tw-border-field tw-bg-card tw-text-muted hover:tw-text-ink'
                  }`}
                >
                  <Icon name="list" size={16} />
                </button>
              </div>
            </div>

            <div className="tw-mt-4 tw-flex tw-flex-wrap tw-gap-2.5">
              <label className="tw-min-w-[200px] tw-flex-1">
                <span className="visually-hidden">Search media files and folders</span>
                <input
                  type="search"
                  className="form-control tw-h-10"
                  placeholder="Search by file name, alt text, or tag…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>

              <select
                aria-label="Filter by media type"
                className="form-select tw-h-10 tw-w-auto tw-min-w-[130px]"
                value={typeFilter}
                onChange={(event) => setTypeFilter(event.target.value)}
              >
                {MEDIA_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Sort media"
                className="form-select tw-h-10 tw-w-auto tw-min-w-[140px]"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value)}
              >
                {MEDIA_SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {viewScope === 'library' && (
              <nav
                aria-label="Folder path"
                className="tw-mt-3.5 tw-flex tw-flex-wrap tw-items-center tw-gap-1.5 tw-text-xs"
              >
                {folderTrail.map((crumb, index) => {
                  const isCurrent = index === folderTrail.length - 1;
                  return (
                    <span key={crumb.id || 'root'} className="tw-inline-flex tw-items-center tw-gap-1.5">
                      {index > 0 && <span className="tw-text-muted">/</span>}
                      <button
                        type="button"
                        onClick={() => openFolder(crumb.id)}
                        className={`tw-rounded tw-border-0 tw-bg-transparent tw-px-1.5 tw-py-0.5 ${
                          isCurrent
                            ? 'tw-font-semibold tw-text-ink'
                            : 'tw-text-muted hover:tw-bg-page hover:tw-text-ink'
                        }`}
                      >
                        {crumb.name}
                      </button>
                    </span>
                  );
                })}
              </nav>
            )}

            {selectedIds.length > 0 && (
              <div className="tw-mt-3.5 tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-rounded-lg tw-border tw-border-solid tw-border-[var(--c-brand)]/30 tw-bg-[var(--c-brand)]/5 tw-px-3.5 tw-py-2.5">
                <div className="tw-text-xs tw-font-medium">
                  {selectedIds.length} {selectedIds.length === 1 ? 'file' : 'files'} selected
                </div>
                <div className="tw-flex tw-flex-wrap tw-gap-2">
                  {viewScope === 'trash' ? (
                    <>
                      <Button
                        type="button"
                        variant="brandOutline"
                        className="tw-h-8 tw-px-2.5 tw-text-xs"
                        onClick={() => handleRestoreItems(selectedIds)}
                      >
                        Restore Selected
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="tw-h-8 tw-px-2.5 tw-text-xs tw-text-[var(--c-danger-ink)]"
                        onClick={() => requestPermanentDelete(selectedIds)}
                      >
                        Delete Permanently
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="brandOutline"
                        className="tw-h-8 tw-px-2.5 tw-text-xs"
                        onClick={() => setMoveModalOpen(true)}
                      >
                        Move to Folder
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        className="tw-h-8 tw-px-2.5 tw-text-xs tw-text-[var(--c-danger-ink)]"
                        onClick={() => handleTrashItems(selectedIds)}
                      >
                        Move to Trash
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    className="tw-h-8 tw-px-2 tw-text-xs"
                    onClick={() => setSelectedIds([])}
                  >
                    Clear
                  </Button>
                </div>
              </div>
            )}

            {error ? (
              <div className="tw-mt-5">
                <LoadError message="Unable to load media library." onRetry={reload} />
              </div>
            ) : loading && !data ? (
              <LoadingBlock label="Loading media library" className="tw-mt-5 tw-h-52" />
            ) : !folders.length && !items.length ? (
              <div className="tw-mt-5 tw-flex tw-flex-col tw-items-center tw-justify-center tw-rounded-xl tw-border tw-border-dashed tw-border-line tw-bg-page/60 tw-px-6 tw-py-14 tw-text-center">
                <Icon name={viewScope === 'trash' ? 'trash' : 'folder'} size={34} className="tw-text-muted" />
                <h2 className="tw-mt-3 tw-text-base tw-font-semibold">
                  {viewScope === 'trash'
                    ? 'Trash is empty'
                    : search || typeFilter !== 'all'
                      ? 'No matching media found'
                      : 'This folder is empty'}
                </h2>
                <p className="tw-mt-1 tw-max-w-sm tw-text-xs tw-text-muted">
                  {viewScope === 'trash'
                    ? 'Deleted files and folders appear here for easy recovery.'
                    : 'Drag and drop images, videos, or PDFs anywhere here, or click Upload Files.'}
                </p>
                {viewScope !== 'trash' && (
                  <div className="tw-mt-4 tw-flex tw-gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      className="tw-h-9 tw-text-xs"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Icon name="upload" size={14} /> Upload Files
                    </Button>
                    {(search || typeFilter !== 'all') && (
                      <Button
                        type="button"
                        variant="brandOutline"
                        className="tw-h-9 tw-text-xs"
                        onClick={() => {
                          setSearch('');
                          setTypeFilter('all');
                        }}
                      >
                        Clear Filters
                      </Button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="tw-mt-4 tw-flex tw-flex-col tw-gap-5">
                {folders.length > 0 && (
                  <div>
                    <div className="tw-mb-2.5 tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">
                      Folders ({folders.length})
                    </div>
                    <div className="tw-grid tw-grid-cols-1 tw-gap-2.5 sm:tw-grid-cols-2 lg:tw-grid-cols-3">
                      {folders.map((folder) => (
                        <div
                          key={folder.id}
                          className="tw-group tw-flex tw-items-center tw-justify-between tw-gap-2 tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-px-3 tw-py-2.5 tw-transition hover:tw-border-[var(--c-brand)]/50"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (!folder.trashedAt) openFolder(folder.id);
                            }}
                            className="tw-flex tw-min-w-0 tw-flex-1 tw-items-center tw-gap-2.5 tw-border-0 tw-bg-transparent tw-p-0 tw-text-left"
                          >
                            <span className="tw-flex tw-h-9 tw-w-9 tw-shrink-0 tw-items-center tw-justify-center tw-rounded-md tw-bg-[var(--c-brand)]/10 tw-text-[var(--c-brand)]">
                              <Icon name="folder" size={18} />
                            </span>
                            <span className="tw-min-w-0">
                              <span className="tw-block tw-truncate tw-text-sm tw-font-medium tw-text-ink">
                                {folder.name}
                              </span>
                              <span className="tw-block tw-text-[11px] tw-text-muted">
                                {folder.trashedAt ? 'In Trash' : 'Open folder'}
                              </span>
                            </span>
                          </button>

                          <div className="tw-flex tw-shrink-0 tw-items-center tw-gap-1">
                            {folder.trashedAt ? (
                              <>
                                <button
                                  type="button"
                                  title="Restore folder"
                                  aria-label={`Restore ${folder.name}`}
                                  onClick={async () => {
                                    await restoreFolder(folder.id);
                                    setNotice({ tone: 'success', text: `Folder "${folder.name}" restored.` });
                                    reload();
                                  }}
                                  className="tw-inline-flex tw-h-7 tw-w-7 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-muted hover:tw-bg-card hover:tw-text-ink"
                                >
                                  <Icon name="refresh" size={14} />
                                </button>
                                <button
                                  type="button"
                                  title="Delete permanently"
                                  aria-label={`Permanently delete ${folder.name}`}
                                  onClick={() => requestDeleteFolderPermanent(folder)}
                                  className="tw-inline-flex tw-h-7 tw-w-7 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-[var(--c-danger-ink)] hover:tw-bg-card"
                                >
                                  <Icon name="trash" size={14} />
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  title="Rename folder"
                                  aria-label={`Rename ${folder.name}`}
                                  onClick={() => setFolderModal({ mode: 'rename', folder })}
                                  className="tw-inline-flex tw-h-7 tw-w-7 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-muted hover:tw-bg-card hover:tw-text-ink"
                                >
                                  <Icon name="edit" size={14} />
                                </button>
                                <button
                                  type="button"
                                  title="Move folder to Trash"
                                  aria-label={`Trash ${folder.name}`}
                                  onClick={() => requestTrashFolder(folder)}
                                  className="tw-inline-flex tw-h-7 tw-w-7 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-muted hover:tw-bg-card hover:tw-text-[var(--c-danger-ink)]"
                                >
                                  <Icon name="trash" size={14} />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {items.length > 0 && (
                  <div>
                    <div className="tw-mb-2.5 tw-flex tw-items-center tw-justify-between tw-gap-2">
                      <div className="tw-text-xs tw-font-medium tw-uppercase tw-tracking-wide tw-text-muted">
                        Files ({items.length})
                      </div>
                      <label className="tw-inline-flex tw-cursor-pointer tw-items-center tw-gap-1.5 tw-text-xs tw-text-muted">
                        <input
                          type="checkbox"
                          className="form-check-input tw-m-0"
                          checked={allSelected}
                          onChange={(event) => toggleSelectAll(event.target.checked)}
                        />
                        Select all
                      </label>
                    </div>

                    {layout === 'grid' ? (
                      <div className="tw-grid tw-grid-cols-2 tw-gap-3 sm:tw-grid-cols-3">
                        {items.map((item) => {
                          const isSelected = selectedIds.includes(item.id);
                          const isActive = activeId === item.id;
                          return (
                            <div
                              key={item.id}
                              onClick={() => setActiveId(item.id)}
                              className={`tw-group tw-relative tw-cursor-pointer tw-overflow-hidden tw-rounded-xl tw-border tw-border-solid tw-bg-card tw-transition ${
                                isActive
                                  ? 'tw-border-[var(--c-brand)] tw-ring-2 tw-ring-[var(--c-brand)]/25'
                                  : 'tw-border-hair hover:tw-border-field'
                              }`}
                            >
                              <div className="tw-relative tw-aspect-[4/3] tw-w-full tw-overflow-hidden tw-bg-page">
                                <MediaThumbnail item={item} />

                                <label
                                  onClick={(event) => event.stopPropagation()}
                                  className="tw-absolute tw-left-2 tw-top-2 tw-flex tw-h-6 tw-w-6 tw-cursor-pointer tw-items-center tw-justify-center tw-rounded tw-bg-white/90 tw-shadow-sm"
                                >
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${item.name}`}
                                    className="form-check-input tw-m-0"
                                    checked={isSelected}
                                    onChange={() => toggleSelect(item.id)}
                                  />
                                </label>

                                {!item.trashedAt && (
                                  <button
                                    type="button"
                                    aria-label={item.starred ? 'Unstar asset' : 'Star asset'}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      handleToggleStar(item.id);
                                    }}
                                    className={`tw-absolute tw-right-2 tw-top-2 tw-inline-flex tw-h-6 tw-w-6 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-shadow-sm ${
                                      item.starred
                                        ? 'tw-bg-[var(--c-warning-bg)] tw-text-[var(--c-warning-ink)]'
                                        : 'tw-bg-white/90 tw-text-muted tw-opacity-0 group-hover:tw-opacity-100'
                                    }`}
                                  >
                                    <Icon name="star" size={13} />
                                  </button>
                                )}
                              </div>

                              <div className="tw-p-2.5">
                                <div className="tw-truncate tw-text-xs tw-font-medium tw-text-ink" title={item.name}>
                                  {item.name}
                                </div>
                                <div className="tw-mt-1 tw-flex tw-items-center tw-justify-between tw-gap-1 tw-text-[11px] tw-text-muted">
                                  <span>{item.size ? formatFileSize(item.size) : 'URL'}</span>
                                  <span>
                                    {item.width && item.height ? `${item.width}×${item.height}` : item.type}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="tw-overflow-x-auto">
                        <table className="admin-table tw-w-full tw-min-w-[600px]">
                          <caption className="visually-hidden">Media files list</caption>
                          <thead>
                            <tr>
                              <th scope="col" className="tw-w-8">
                                <input
                                  type="checkbox"
                                  aria-label="Select all media files"
                                  className="form-check-input"
                                  checked={allSelected}
                                  onChange={(event) => toggleSelectAll(event.target.checked)}
                                />
                              </th>
                              {['Asset', 'Type', 'Size', 'Uploaded', 'Actions'].map((heading) => (
                                <th
                                  key={heading}
                                  scope="col"
                                  className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted"
                                >
                                  {heading}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {items.map((item) => {
                              const isSelected = selectedIds.includes(item.id);
                              const isActive = activeId === item.id;
                              return (
                                <tr
                                  key={item.id}
                                  onClick={() => setActiveId(item.id)}
                                  className={`tw-cursor-pointer ${isActive ? 'tw-bg-[var(--c-brand)]/5' : ''}`}
                                >
                                  <td onClick={(event) => event.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      aria-label={`Select ${item.name}`}
                                      className="form-check-input"
                                      checked={isSelected}
                                      onChange={() => toggleSelect(item.id)}
                                    />
                                  </td>
                                  <td>
                                    <div className="tw-flex tw-items-center tw-gap-2.5">
                                      <div className="tw-h-10 tw-w-12 tw-shrink-0 tw-overflow-hidden tw-rounded tw-border tw-border-solid tw-border-hair tw-bg-page">
                                        <MediaThumbnail item={item} iconSize={16} />
                                      </div>
                                      <div className="tw-min-w-0">
                                        <div className="tw-truncate tw-text-sm tw-font-medium">
                                          {item.name}
                                        </div>
                                        <div className="tw-truncate tw-text-xs tw-text-muted">
                                          {item.width && item.height ? `${item.width}×${item.height}px` : item.alt || '—'}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td>
                                    <Pill tone="neutral">{item.type}</Pill>
                                  </td>
                                  <td className="tw-whitespace-nowrap tw-text-xs tw-tabular-nums tw-text-muted">
                                    {item.size ? formatFileSize(item.size) : 'External'}
                                  </td>
                                  <td className="tw-whitespace-nowrap tw-text-xs tw-tabular-nums tw-text-muted">
                                    {formatMediaDate(item.createdAt)}
                                  </td>
                                  <td onClick={(event) => event.stopPropagation()}>
                                    <div className="tw-flex tw-items-center tw-gap-1">
                                      <button
                                        type="button"
                                        aria-label={`Preview ${item.name}`}
                                        onClick={() => setLightboxItem(item)}
                                        className="tw-inline-flex tw-h-8 tw-w-8 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-muted hover:tw-bg-page hover:tw-text-ink"
                                      >
                                        <Icon name="eye" size={15} />
                                      </button>
                                      {item.trashedAt ? (
                                        <button
                                          type="button"
                                          aria-label={`Restore ${item.name}`}
                                          onClick={() => handleRestoreItems([item.id])}
                                          className="tw-inline-flex tw-h-8 tw-w-8 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-brand hover:tw-bg-page"
                                        >
                                          <Icon name="refresh" size={15} />
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          aria-label={`Trash ${item.name}`}
                                          onClick={() => handleTrashItems([item.id])}
                                          className="tw-inline-flex tw-h-8 tw-w-8 tw-items-center tw-justify-center tw-rounded tw-border-0 tw-bg-transparent tw-text-muted hover:tw-bg-page hover:tw-text-[var(--c-danger-ink)]"
                                        >
                                          <Icon name="trash" size={15} />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>

        <aside className="tw-min-w-0 xl:tw-sticky xl:tw-top-5 xl:tw-col-span-4">
          <MediaInspector
            item={activeItem}
            allFolders={allFolders}
            onUpdate={handleUpdateItem}
            onToggleStar={handleToggleStar}
            onTrash={handleTrashItems}
            onRestore={handleRestoreItems}
            onDeletePermanent={requestPermanentDelete}
            onPreview={setLightboxItem}
          />
        </aside>
      </div>

      {folderModal && (
        <FolderFormModal
          show={Boolean(folderModal)}
          mode={folderModal.mode}
          initialName={folderModal.folder?.name || ''}
          busy={busy}
          onSubmit={handleFolderSubmit}
          onClose={() => setFolderModal(null)}
        />
      )}

      {urlModalOpen && (
        <UrlImportModal
          show={urlModalOpen}
          busy={busy}
          onSubmit={handleUrlImport}
          onClose={() => setUrlModalOpen(false)}
        />
      )}

      {moveModalOpen && (
        <MoveItemsModal
          show={moveModalOpen}
          count={selectedIds.length}
          folders={allFolders}
          currentFolderId={folderId}
          busy={busy}
          onSubmit={handleMoveSelected}
          onClose={() => setMoveModalOpen(false)}
        />
      )}

      <MediaLightboxModal item={lightboxItem} onClose={() => setLightboxItem(null)} />

      <ConfirmMediaModal
        show={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        busy={busy}
        onConfirm={handleConfirmProceed}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
