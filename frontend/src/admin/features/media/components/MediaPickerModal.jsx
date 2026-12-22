import { useEffect, useMemo, useRef, useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Button from '../../../components/ui/Button';
import Icon from '../../../components/ui/Icon';
import { LoadingBlock } from '../../../components/ui/AsyncState';
import { useResource } from '../../../hooks/useResource';
import { listMedia, subscribeMedia, uploadMediaFiles } from '../../../services/api/media';
import { formatFileSize, getFolderPath } from '../mediaUtils';
import MediaThumbnail from './MediaThumbnail';

const EMPTY_LIST = [];

export default function MediaPickerModal(props) {
  if (!props.show) return null;
  return <MediaPickerDialog {...props} />;
}

function MediaPickerDialog({
  show,
  title = 'Choose from Media Library',
  multiple = false,
  maxSelect = 10,
  acceptType = 'image',
  defaultFolderId = null,
  onSelect,
  onClose,
}) {
  const fileInputRef = useRef(null);
  const [folderId, setFolderId] = useState(defaultFolderId);
  const [search, setSearch] = useState('');
  const [selectedMap, setSelectedMap] = useState({});
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const queryParams = useMemo(
    () => ({
      folderId,
      viewScope: 'library',
      search,
      type: acceptType || 'all',
      sortBy: 'newest',
    }),
    [folderId, search, acceptType],
  );

  const { data, loading, reload } = useResource(listMedia, queryParams);

  useEffect(() => subscribeMedia(() => reload()), [reload]);

  const folders = data?.folders ?? EMPTY_LIST;
  const items = data?.items ?? EMPTY_LIST;
  const allFolders = data?.allFolders ?? EMPTY_LIST;
  const folderTrail = useMemo(
    () => getFolderPath(allFolders, folderId),
    [allFolders, folderId],
  );

  const selectedItems = Object.values(selectedMap);

  const toggleItem = (item) => {
    if (!multiple) {
      setSelectedMap({ [item.id]: item });
      return;
    }
    setSelectedMap((prev) => {
      if (prev[item.id]) {
        const next = { ...prev };
        delete next[item.id];
        return next;
      }
      if (Object.keys(prev).length >= maxSelect) return prev;
      return { ...prev, [item.id]: item };
    });
  };

  const handleUpload = async (event) => {
    const files = event.target.files;
    if (!files?.length || uploading) return;
    setUploading(true);
    setUploadError('');
    try {
      const res = await uploadMediaFiles(files, folderId);
      if (res.errors.length) setUploadError(res.errors[0]);
      if (res.uploaded.length) {
        if (!multiple) {
          setSelectedMap({ [res.uploaded[0].id]: res.uploaded[0] });
        } else {
          setSelectedMap((prev) => {
            const next = { ...prev };
            for (const item of res.uploaded) {
              if (Object.keys(next).length >= maxSelect) break;
              next[item.id] = item;
            }
            return next;
          });
        }
        reload();
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleInsert = () => {
    if (!selectedItems.length) return;
    onSelect(multiple ? selectedItems : selectedItems[0]);
    setSelectedMap({});
    onClose();
  };

  const handleHide = () => {
    setSelectedMap({});
    setUploadError('');
    onClose();
  };

  return (
    <Modal
      show={show}
      onHide={handleHide}
      size="lg"
      centered
      contentClassName="tw-bg-card tw-text-ink tw-border tw-border-line"
    >
      <Modal.Header closeButton className="tw-border-hair">
        <Modal.Title className="tw-text-base tw-font-semibold">{title}</Modal.Title>
      </Modal.Header>

      <Modal.Body className="tw-flex tw-flex-col tw-gap-3.5">
        <input
          ref={fileInputRef}
          type="file"
          multiple={multiple}
          accept={acceptType === 'image' ? 'image/*' : 'image/*,video/*,.pdf'}
          className="visually-hidden"
          onChange={handleUpload}
        />

        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          <input
            type="search"
            aria-label="Search media library"
            className="form-control tw-h-9 tw-min-w-[200px] tw-flex-1 tw-text-sm"
            placeholder="Search images by name, alt text, or tag…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <Button
            type="button"
            variant="brandOutline"
            className="tw-h-9 tw-px-3 tw-text-xs"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
          >
            <Icon name="upload" size={14} /> {uploading ? 'Uploading…' : 'Upload New'}
          </Button>
        </div>

        <nav aria-label="Picker folder path" className="tw-flex tw-flex-wrap tw-items-center tw-gap-1 tw-text-xs">
          {folderTrail.map((crumb, index) => (
            <span key={crumb.id || 'root'} className="tw-inline-flex tw-items-center tw-gap-1">
              {index > 0 && <span className="tw-text-muted">/</span>}
              <button
                type="button"
                onClick={() => setFolderId(crumb.id)}
                className={`tw-rounded tw-border-0 tw-bg-transparent tw-px-1.5 tw-py-0.5 ${
                  index === folderTrail.length - 1
                    ? 'tw-font-semibold tw-text-ink'
                    : 'tw-text-muted hover:tw-bg-page hover:tw-text-ink'
                }`}
              >
                {crumb.name}
              </button>
            </span>
          ))}
        </nav>

        {uploadError && (
          <div role="alert" className="tw-rounded-md tw-bg-[var(--c-danger-bg)] tw-px-3 tw-py-2 tw-text-xs tw-text-[var(--c-danger-ink)]">
            {uploadError}
          </div>
        )}

        <div className="tw-max-h-[420px] tw-overflow-y-auto tw-pr-1">
          {loading && !data ? (
            <LoadingBlock label="Loading media" className="tw-h-40" />
          ) : (
            <div className="tw-flex tw-flex-col tw-gap-3">
              {folders.length > 0 && (
                <div className="tw-grid tw-grid-cols-2 tw-gap-2 sm:tw-grid-cols-3">
                  {folders.map((folder) => (
                    <button
                      key={folder.id}
                      type="button"
                      onClick={() => setFolderId(folder.id)}
                      className="tw-flex tw-items-center tw-gap-2 tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-px-3 tw-py-2 tw-text-left tw-text-xs tw-font-medium tw-text-ink hover:tw-border-[var(--c-brand)]/50"
                    >
                      <Icon name="folder" size={16} className="tw-shrink-0 tw-text-[var(--c-brand)]" />
                      <span className="tw-truncate">{folder.name}</span>
                    </button>
                  ))}
                </div>
              )}

              {!items.length && !folders.length ? (
                <div className="tw-rounded-lg tw-border tw-border-dashed tw-border-line tw-py-10 tw-text-center tw-text-xs tw-text-muted">
                  No matching assets here. Upload a new file or browse another folder.
                </div>
              ) : (
                <div className="tw-grid tw-grid-cols-2 tw-gap-2.5 sm:tw-grid-cols-3 md:tw-grid-cols-4">
                  {items.map((item) => {
                    const checked = Boolean(selectedMap[item.id]);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleItem(item)}
                        onDoubleClick={() => {
                          if (!multiple) {
                            onSelect(item);
                            setSelectedMap({});
                            onClose();
                          }
                        }}
                        className={`tw-group tw-relative tw-overflow-hidden tw-rounded-lg tw-border tw-border-solid tw-bg-card tw-p-0 tw-text-left tw-transition ${
                          checked
                            ? 'tw-border-[var(--c-brand)] tw-ring-2 tw-ring-[var(--c-brand)]/30'
                            : 'tw-border-hair hover:tw-border-field'
                        }`}
                      >
                        <div className="tw-relative tw-aspect-[4/3] tw-w-full tw-overflow-hidden tw-bg-page">
                          <MediaThumbnail item={item} iconSize={20} />
                          {checked && (
                            <span className="tw-absolute tw-right-1.5 tw-top-1.5 tw-flex tw-h-5 tw-w-5 tw-items-center tw-justify-center tw-rounded-full tw-bg-[var(--c-brand)] tw-text-white">
                              <Icon name="check" size={12} />
                            </span>
                          )}
                        </div>
                        <div className="tw-p-2">
                          <div className="tw-truncate tw-text-[11px] tw-font-medium tw-text-ink" title={item.name}>
                            {item.name}
                          </div>
                          <div className="tw-mt-0.5 tw-text-[10px] tw-text-muted">
                            {item.width && item.height
                              ? `${item.width}×${item.height}`
                              : item.size
                                ? formatFileSize(item.size)
                                : item.type}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </Modal.Body>

      <Modal.Footer className="tw-flex tw-items-center tw-justify-between tw-border-hair">
        <div className="tw-text-xs tw-text-muted">
          {selectedItems.length
            ? `${selectedItems.length} selected${multiple ? ` (max ${maxSelect})` : ''}`
            : 'Click an asset to select it'}
        </div>
        <div className="tw-flex tw-gap-2">
          <Button type="button" variant="ghost" onClick={handleHide}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!selectedItems.length}
            onClick={handleInsert}
          >
            <Icon name="check" size={15} /> Insert {selectedItems.length > 1 ? `(${selectedItems.length})` : ''}
          </Button>
        </div>
      </Modal.Footer>
    </Modal>
  );
}
