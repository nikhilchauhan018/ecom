import { useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Button from '../../../components/ui/Button';
import Icon from '../../../components/ui/Icon';
import MediaThumbnail from './MediaThumbnail';
import { formatFileSize, formatMediaDate } from '../mediaUtils';
import { safeAssetSrc } from '../../appearance/appearanceUtils';

export function FolderFormModal({ show, initialName = '', mode = 'create', busy = false, onSubmit, onClose }) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await onSubmit(name);
    } catch (err) {
      setError(err.message || 'Unable to save folder.');
    }
  };

  return (
    <Modal show={show} onHide={onClose} centered contentClassName="tw-bg-card tw-text-ink tw-border tw-border-line">
      <form onSubmit={handleSubmit}>
        <Modal.Header closeButton className="tw-border-hair">
          <Modal.Title className="tw-text-base tw-font-semibold">
            {mode === 'rename' ? 'Rename folder' : 'Create new folder'}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <label htmlFor="media-folder-name" className="form-label tw-text-sm tw-font-medium">
            Folder name
          </label>
          <input
            id="media-folder-name"
            autoFocus
            className={`form-control ${error ? 'is-invalid' : ''}`}
            placeholder="e.g., Festive Lookbook, Winter 2026"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
          />
          {error && <div className="invalid-feedback tw-block">{error}</div>}
        </Modal.Body>
        <Modal.Footer className="tw-border-hair">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? 'Saving…' : mode === 'rename' ? 'Rename' : 'Create Folder'}
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  );
}

export function UrlImportModal({ show, busy = false, onSubmit, onClose }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [alt, setAlt] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      await onSubmit({ url, name, alt });
    } catch (err) {
      setError(err.message || 'Unable to import asset from URL.');
    }
  };

  return (
    <Modal show={show} onHide={onClose} centered contentClassName="tw-bg-card tw-text-ink tw-border tw-border-line">
      <form onSubmit={handleSubmit}>
        <Modal.Header closeButton className="tw-border-hair">
          <Modal.Title className="tw-text-base tw-font-semibold">Add media from URL</Modal.Title>
        </Modal.Header>
        <Modal.Body className="tw-flex tw-flex-col tw-gap-3">
          <div>
            <label htmlFor="media-url-input" className="form-label tw-text-sm tw-font-medium">
              Asset URL <span className="tw-text-danger">*</span>
            </label>
            <input
              id="media-url-input"
              autoFocus
              className="form-control"
              placeholder="https://cdn.yourstore.com/banners/festive.webp"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="media-url-name" className="form-label tw-text-sm tw-font-medium">
              File name (optional)
            </label>
            <input
              id="media-url-name"
              className="form-control"
              placeholder="festive-banner.webp"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="media-url-alt" className="form-label tw-text-sm tw-font-medium">
              SEO alt text (optional)
            </label>
            <input
              id="media-url-alt"
              className="form-control"
              placeholder="Festive silk collection homepage banner"
              value={alt}
              onChange={(event) => setAlt(event.target.value)}
            />
          </div>
          {error && (
            <div role="alert" className="tw-rounded-md tw-bg-[var(--c-danger-bg)] tw-p-2.5 tw-text-xs tw-text-[var(--c-danger-ink)]">
              {error}
            </div>
          )}
        </Modal.Body>
        <Modal.Footer className="tw-border-hair">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            <Icon name="link" size={15} /> {busy ? 'Adding…' : 'Add to Library'}
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  );
}

export function MoveItemsModal({ show, count = 0, folders = [], currentFolderId = null, busy = false, onSubmit, onClose }) {
  const [targetFolderId, setTargetFolderId] = useState(currentFolderId || '');

  const handleSubmit = async (event) => {
    event.preventDefault();
    await onSubmit(targetFolderId || null);
  };

  return (
    <Modal show={show} onHide={onClose} centered contentClassName="tw-bg-card tw-text-ink tw-border tw-border-line">
      <form onSubmit={handleSubmit}>
        <Modal.Header closeButton className="tw-border-hair">
          <Modal.Title className="tw-text-base tw-font-semibold">
            Move {count} {count === 1 ? 'file' : 'files'}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <label htmlFor="media-move-select" className="form-label tw-text-sm tw-font-medium">
            Destination folder
          </label>
          <select
            id="media-move-select"
            className="form-select"
            value={targetFolderId}
            onChange={(event) => setTargetFolderId(event.target.value)}
          >
            <option value="">All Media (Root)</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
        </Modal.Body>
        <Modal.Footer className="tw-border-hair">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={busy}>
            {busy ? 'Moving…' : 'Move Here'}
          </Button>
        </Modal.Footer>
      </form>
    </Modal>
  );
}

export function MediaLightboxModal({ item, onClose }) {
  const [copied, setCopied] = useState(false);

  if (!item) return null;

  const handleCopy = async () => {
    if (!item.url) return;
    try {
      if (navigator?.clipboard?.writeText) await navigator.clipboard.writeText(item.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal show={Boolean(item)} onHide={onClose} size="lg" centered contentClassName="tw-bg-card tw-text-ink tw-border tw-border-line">
      <Modal.Header closeButton className="tw-border-hair">
        <Modal.Title className="tw-truncate tw-text-base tw-font-semibold">{item.name}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <div className="tw-flex tw-max-h-[65vh] tw-min-h-[260px] tw-items-center tw-justify-center tw-overflow-hidden tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page">
          {item.type === 'image' && safeAssetSrc(item.url) ? (
            <img
              src={safeAssetSrc(item.url)}
              alt={item.alt || item.name}
              className="tw-max-h-[65vh] tw-w-auto tw-max-w-full tw-object-contain"
            />
          ) : (
            <div className="tw-p-10">
              <MediaThumbnail item={item} iconSize={44} />
            </div>
          )}
        </div>
        <div className="tw-mt-3 tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-text-xs tw-text-muted">
          <div>
            {item.width && item.height ? `${item.width} × ${item.height}px · ` : ''}
            {item.size ? formatFileSize(item.size) : 'External asset'} · Uploaded {formatMediaDate(item.createdAt)}
          </div>
          <div className="tw-flex tw-gap-2">
            <Button type="button" variant="brandOutline" className="tw-h-8 tw-px-2.5 tw-text-xs" onClick={handleCopy}>
              <Icon name={copied ? 'check' : 'copy'} size={13} /> {copied ? 'Copied' : 'Copy URL'}
            </Button>
          </div>
        </div>
      </Modal.Body>
    </Modal>
  );
}

export function ConfirmMediaModal({
  show,
  title,
  message,
  confirmLabel = 'Confirm',
  busy = false,
  onConfirm,
  onCancel,
}) {
  return (
    <Modal show={show} onHide={onCancel} centered contentClassName="tw-bg-card tw-text-ink tw-border tw-border-line">
      <Modal.Header closeButton className="tw-border-hair">
        <Modal.Title className="tw-text-base tw-font-semibold">{title}</Modal.Title>
      </Modal.Header>
      <Modal.Body className="tw-text-sm tw-text-muted">{message}</Modal.Body>
      <Modal.Footer className="tw-border-hair">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="button" variant="primary" onClick={onConfirm} disabled={busy}>
          {busy ? 'Working…' : confirmLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
