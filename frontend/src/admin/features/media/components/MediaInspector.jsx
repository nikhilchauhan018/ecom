import { useState } from 'react';
import Card from '../../../components/ui/Card';
import Button from '../../../components/ui/Button';
import Icon from '../../../components/ui/Icon';
import Pill from '../../../components/ui/Pill';
import MediaThumbnail from './MediaThumbnail';
import { formatFileSize, formatMediaDate } from '../mediaUtils';
import { safeLinkHref } from '../../appearance/appearanceUtils';

function InspectorEditor({ item, allFolders, onUpdate }) {
  const [name, setName] = useState(item.name || '');
  const [alt, setAlt] = useState(item.alt || '');
  const [tags, setTags] = useState((item.tags || []).join(', '));
  const [folderId, setFolderId] = useState(item.folderId || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      await onUpdate(item.id, {
        name,
        alt,
        tags,
        folderId: folderId || null,
      });
      setFeedback({ tone: 'success', text: 'Asset details saved.' });
    } catch (err) {
      setFeedback({ tone: 'error', text: err.message || 'Unable to save details.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="tw-mt-4 tw-flex tw-flex-col tw-gap-3">
      <div>
        <label htmlFor="media-edit-name" className="form-label tw-mb-1 tw-text-xs tw-font-medium">
          File name
        </label>
        <input
          id="media-edit-name"
          className="form-control tw-h-9 tw-text-sm"
          value={name}
          onChange={(event) => setName(event.target.value)}
          disabled={Boolean(item.trashedAt)}
        />
      </div>

      <div>
        <label htmlFor="media-edit-alt" className="form-label tw-mb-1 tw-text-xs tw-font-medium">
          Alt text (SEO &amp; Accessibility)
        </label>
        <textarea
          id="media-edit-alt"
          rows={2}
          className="form-control tw-text-sm"
          placeholder="Describe this asset for storefront SEO and screen readers"
          value={alt}
          onChange={(event) => setAlt(event.target.value)}
          disabled={Boolean(item.trashedAt)}
        />
      </div>

      <div>
        <label htmlFor="media-edit-folder" className="form-label tw-mb-1 tw-text-xs tw-font-medium">
          Folder
        </label>
        <select
          id="media-edit-folder"
          className="form-select tw-h-9 tw-text-sm"
          value={folderId}
          onChange={(event) => setFolderId(event.target.value)}
          disabled={Boolean(item.trashedAt)}
        >
          <option value="">All Media (Root)</option>
          {allFolders.map((folder) => (
            <option key={folder.id} value={folder.id}>
              {folder.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="media-edit-tags" className="form-label tw-mb-1 tw-text-xs tw-font-medium">
          Tags (comma-separated)
        </label>
        <input
          id="media-edit-tags"
          className="form-control tw-h-9 tw-text-sm"
          placeholder="hero, linen, festive"
          value={tags}
          onChange={(event) => setTags(event.target.value)}
          disabled={Boolean(item.trashedAt)}
        />
      </div>

      {feedback && (
        <div
          role={feedback.tone === 'success' ? 'status' : 'alert'}
          className={`tw-rounded-md tw-px-2.5 tw-py-2 tw-text-xs ${
            feedback.tone === 'success'
              ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
              : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!item.trashedAt && (
        <Button type="submit" variant="primary" disabled={saving} className="tw-h-9 tw-w-full">
          <Icon name="check" size={15} /> {saving ? 'Saving…' : 'Save Details'}
        </Button>
      )}
    </form>
  );
}

export default function MediaInspector({
  item,
  allFolders = [],
  onUpdate,
  onToggleStar,
  onTrash,
  onRestore,
  onDeletePermanent,
  onPreview,
}) {
  const [copied, setCopied] = useState(false);

  if (!item) {
    return (
      <Card className="tw-flex tw-flex-col tw-items-center tw-justify-center tw-py-12 tw-text-center">
        <div className="tw-flex tw-h-12 tw-w-12 tw-items-center tw-justify-center tw-rounded-xl tw-bg-page tw-text-muted">
          <Icon name="image" size={24} />
        </div>
        <h3 className="tw-mt-3 tw-text-sm tw-font-semibold">No asset selected</h3>
        <p className="tw-mt-1 tw-max-w-[220px] tw-text-xs tw-text-muted">
          Click any file to inspect its dimensions, edit SEO alt text, copy its URL, or move folders.
        </p>
      </Card>
    );
  }

  const handleCopyUrl = async () => {
    if (!item.url) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(item.url);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card className="tw-flex tw-flex-col">
      <div className="tw-flex tw-items-center tw-justify-between tw-gap-2">
        <h2 className="tw-m-0 tw-text-sm tw-font-semibold">Asset Inspector</h2>
        <Pill tone={item.trashedAt ? 'danger' : 'neutral'}>{item.type}</Pill>
      </div>

      <div className="tw-relative tw-mt-3 tw-aspect-[4/3] tw-w-full tw-overflow-hidden tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page">
        <MediaThumbnail item={item} iconSize={34} />
        <button
          type="button"
          onClick={() => onPreview(item)}
          className="tw-absolute tw-bottom-2 tw-right-2 tw-inline-flex tw-items-center tw-gap-1 tw-rounded-md tw-border-0 tw-bg-black/70 tw-px-2.5 tw-py-1.5 tw-text-xs tw-font-medium tw-text-white hover:tw-bg-black/85"
        >
          <Icon name="eye" size={14} /> Preview
        </button>
      </div>

      <div className="tw-mt-3 tw-flex tw-flex-wrap tw-gap-2">
        <Button
          type="button"
          variant="brandOutline"
          className="tw-h-9 tw-flex-1 tw-px-2.5 tw-text-xs"
          onClick={handleCopyUrl}
          disabled={!item.url}
        >
          <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'URL Copied' : 'Copy URL'}
        </Button>

        {safeLinkHref(item.url) && (
          <a
            href={safeLinkHref(item.url)}
            download={item.name}
            rel="noopener noreferrer"
            className="tw-inline-flex tw-h-9 tw-items-center tw-justify-center tw-gap-1.5 tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-card tw-px-3 tw-text-xs tw-font-medium tw-text-ink hover:tw-bg-page"
          >
            <Icon name="download" size={14} /> Download
          </a>
        )}

        {!item.trashedAt && (
          <button
            type="button"
            aria-label={item.starred ? 'Remove from favorites' : 'Add to favorites'}
            onClick={() => onToggleStar(item.id)}
            className={`tw-inline-flex tw-h-9 tw-w-9 tw-items-center tw-justify-center tw-rounded-md tw-border tw-border-solid ${
              item.starred
                ? 'tw-border-[var(--c-warning-ink)]/40 tw-bg-[var(--c-warning-bg)] tw-text-[var(--c-warning-ink)]'
                : 'tw-border-field tw-bg-card tw-text-muted hover:tw-text-ink'
            }`}
          >
            <Icon name="star" size={15} />
          </button>
        )}
      </div>

      <dl className="tw-mt-4 tw-mb-0 tw-grid tw-grid-cols-2 tw-gap-x-3 tw-gap-y-2 tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-3 tw-text-xs">
        <div>
          <dt className="tw-text-muted">Size</dt>
          <dd className="tw-m-0 tw-mt-0.5 tw-font-medium tw-tabular-nums">
            {item.size ? formatFileSize(item.size) : 'External URL'}
          </dd>
        </div>
        <div>
          <dt className="tw-text-muted">Dimensions</dt>
          <dd className="tw-m-0 tw-mt-0.5 tw-font-medium tw-tabular-nums">
            {item.width && item.height ? `${item.width} × ${item.height}` : '—'}
          </dd>
        </div>
        <div>
          <dt className="tw-text-muted">Format</dt>
          <dd className="tw-m-0 tw-mt-0.5 tw-truncate tw-font-medium">{item.mimeType || item.type}</dd>
        </div>
        <div>
          <dt className="tw-text-muted">Uploaded</dt>
          <dd className="tw-m-0 tw-mt-0.5 tw-font-medium">{formatMediaDate(item.createdAt)}</dd>
        </div>
      </dl>

      <InspectorEditor
        key={`${item.id}-${item.folderId || 'root'}-${item.name}`}
        item={item}
        allFolders={allFolders}
        onUpdate={onUpdate}
      />

      <div className="tw-mt-4 tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-3">
        {item.trashedAt ? (
          <div className="tw-flex tw-gap-2">
            <Button
              type="button"
              variant="brandOutline"
              className="tw-h-9 tw-flex-1 tw-text-xs"
              onClick={() => onRestore([item.id])}
            >
              <Icon name="refresh" size={14} /> Restore
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="tw-h-9 tw-px-3 tw-text-xs tw-text-[var(--c-danger-ink)]"
              onClick={() => onDeletePermanent([item.id])}
            >
              <Icon name="trash" size={14} /> Delete
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="tw-h-9 tw-w-full tw-text-xs tw-text-[var(--c-danger-ink)]"
            onClick={() => onTrash([item.id])}
          >
            <Icon name="trash" size={14} /> Move to Trash
          </Button>
        )}
      </div>
    </Card>
  );
}
