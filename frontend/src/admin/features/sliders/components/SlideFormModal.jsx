import { useRef, useState } from 'react';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';
import Button from '../../../components/ui/Button';
import Icon from '../../../components/ui/Icon';
import {
  SLIDE_BACKDROP_SWATCHES,
  SLIDE_ROUTE_PRESETS,
  validateSlideForm,
} from '../sliderUtils';
import MediaPickerModal from '../../media/components/MediaPickerModal';
import { safeAssetSrc } from '../../appearance/appearanceUtils';
import { resolveSliderImageUrl, uploadSliderImage } from '../../../services/api/sliders';

function buildInitialSlide(slide) {
  if (!slide) {
    return {
      eyebrow: 'New arrivals',
      title: '',
      subtitle: '',
      ctaLabel: 'Shop now',
      ctaUrl: '/shop',
      openInNewTab: false,
      imageUrl: '',
      mobileImageUrl: '',
      imageAlt: '',
      backdropColor: '#cbd5cf',
      active: true,
    };
  }
  return {
    eyebrow: slide.eyebrow ?? '',
    title: slide.title ?? '',
    subtitle: slide.subtitle ?? '',
    ctaLabel: slide.ctaLabel ?? '',
    ctaUrl: slide.ctaUrl ?? '/shop',
    openInNewTab: Boolean(slide.openInNewTab),
    imageUrl: slide.imageUrl ?? '',
    mobileImageUrl: slide.mobileImageUrl ?? '',
    imageAlt: slide.imageAlt ?? '',
    backdropColor: slide.backdropColor ?? '#cbd5cf',
    active: slide.active !== false,
  };
}

function SlideImageField({ label, hint, value, onChange, onSelectAsset }) {
  const inputRef = useRef(null);
  const [showUrl, setShowUrl] = useState(false);
  const [showMedia, setShowMedia] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const safePreview = safeAssetSrc(resolveSliderImageUrl(value));

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadError('');
    const lowerName = String(file.name || '').toLowerCase();
    const lowerType = String(file.type || '').toLowerCase();
    if (!lowerType.startsWith('image/') || lowerType.includes('svg') || lowerName.endsWith('.svg')) {
      setUploadError('Upload a PNG, JPG, or WebP image (SVG is blocked for security).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Image exceeds the 5 MB upload limit.');
      return;
    }
    setUploading(true);
    try {
      const uploadedUrl = await uploadSliderImage(file);
      onChange(uploadedUrl);
    } catch (err) {
      setUploadError(err?.message || 'Unable to upload slide image.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-3">
      <div className="tw-text-sm tw-font-medium">{label}</div>
      <div className="tw-text-xs tw-text-muted">{hint}</div>
      {uploadError && <div role="alert" className="tw-mt-1.5 tw-text-xs tw-text-[var(--c-danger-ink)]">{uploadError}</div>}
      <div className="tw-mt-2.5 tw-flex tw-items-center tw-gap-3">
        <div className="tw-flex tw-h-14 tw-w-20 tw-shrink-0 tw-items-center tw-justify-center tw-overflow-hidden tw-rounded tw-border tw-border-solid tw-border-field tw-bg-card">
          {safePreview ? (
            <img src={safePreview} alt={label} className="tw-h-full tw-w-full tw-object-cover" />
          ) : (
            <Icon name="image" size={20} className="tw-text-muted" />
          )}
        </div>
        <div className="tw-flex tw-flex-col tw-gap-1 tw-text-xs">
          <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" onChange={handleFile} />
          <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-1.5">
            <button
              type="button"
              disabled={uploading}
              onClick={() => setShowMedia(true)}
              className="link-brand tw-w-fit tw-border-0 tw-bg-transparent tw-p-0 tw-font-medium hover:tw-underline disabled:tw-opacity-50"
            >
              Media Library
            </button>
            <span className="tw-text-muted">·</span>
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="link-brand tw-w-fit tw-border-0 tw-bg-transparent tw-p-0 tw-font-medium hover:tw-underline disabled:tw-opacity-50"
            >
              {uploading ? 'Uploading…' : 'Upload'}
            </button>
          </div>
          <div className="tw-flex tw-items-center tw-gap-1.5 tw-text-muted">
            <span>or</span>
            <button
              type="button"
              onClick={() => setShowUrl((prev) => !prev)}
              className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-font-medium hover:tw-underline"
            >
              Add from URL
            </button>
            {value && (
              <>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => onChange('')}
                  className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-[var(--c-danger-ink)] hover:tw-underline"
                >
                  Remove
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      {showUrl && (
        <Form.Control
          type="url"
          placeholder="https://example.com/hero-slide.jpg"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="tw-mt-2 tw-h-9 tw-bg-card tw-text-xs tw-text-ink tw-border-field"
        />
      )}
      {showMedia && (
        <MediaPickerModal
          show={showMedia}
          title={`Select ${label}`}
          acceptType="image"
          defaultFolderId="fld-sliders"
          onSelect={(asset) => {
            onChange(asset.url);
            if (onSelectAsset) onSelectAsset(asset);
          }}
          onClose={() => setShowMedia(false)}
        />
      )}
    </div>
  );
}

export default function SlideFormModal({ show, slide, busy = false, onSave, onClose }) {
  const isEdit = Boolean(slide);
  const [form, setForm] = useState(() => buildInitialSlide(slide));
  const [error, setError] = useState('');

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (error) setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationError = validateSlideForm(form);
    if (validationError) {
      setError(validationError);
      return;
    }
    try {
      await onSave(form);
    } catch (saveError) {
      setError(saveError.message || 'Unable to save slide.');
    }
  };

  return (
    <Modal
      show={show}
      onHide={busy ? undefined : onClose}
      size="lg"
      centered
      contentClassName="tw-bg-card tw-text-ink tw-border tw-border-solid tw-border-line"
    >
      <Form onSubmit={handleSubmit}>
        <Modal.Header closeButton={!busy} className="tw-border-hair">
          <Modal.Title className="tw-text-base tw-font-semibold">
            {isEdit ? 'Edit slide' : 'Add slide'}
          </Modal.Title>
        </Modal.Header>

        <Modal.Body className="tw-space-y-4">
          <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
            <Form.Group controlId="slide-eyebrow">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Eyebrow badge</Form.Label>
              <Form.Control
                placeholder="e.g. New arrivals, Festive edit"
                value={form.eyebrow}
                onChange={(event) => update('eyebrow', event.target.value)}
                className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="slide-cta-label">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">CTA button label</Form.Label>
              <Form.Control
                placeholder="e.g. Shop now"
                value={form.ctaLabel}
                onChange={(event) => update('ctaLabel', event.target.value)}
                className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>
          </div>

          <Form.Group controlId="slide-title">
            <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Headline title</Form.Label>
            <Form.Control
              as="textarea"
              rows={2}
              required
              placeholder={'Fresh styles\nfor the new season'}
              value={form.title}
              onChange={(event) => update('title', event.target.value)}
              className="tw-bg-page tw-text-ink tw-border-field"
            />
          </Form.Group>

          <Form.Group controlId="slide-subtitle">
            <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Subtitle (optional)</Form.Label>
            <Form.Control
              placeholder="Short supporting line under the headline"
              value={form.subtitle}
              onChange={(event) => update('subtitle', event.target.value)}
              className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
            />
          </Form.Group>

          <Form.Group controlId="slide-url">
            <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Target URL</Form.Label>
            <Form.Control
              placeholder="/shop or https://..."
              value={form.ctaUrl}
              onChange={(event) => update('ctaUrl', event.target.value)}
              className="tw-h-10 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
            />
            <div className="tw-mt-2 tw-flex tw-flex-wrap tw-gap-1.5">
              {SLIDE_ROUTE_PRESETS.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => update('ctaUrl', preset.url)}
                  className="tw-rounded tw-border tw-border-solid tw-border-field tw-bg-page tw-px-2 tw-py-1 tw-text-xs tw-text-ink hover:tw-border-brand"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </Form.Group>

          <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
            <SlideImageField
              label="Desktop slide image"
              hint="Recommended 1440 × 640 px"
              value={form.imageUrl}
              onChange={(url) => update('imageUrl', url)}
              onSelectAsset={(asset) => {
                if (!form.imageAlt && asset.alt) update('imageAlt', asset.alt);
              }}
            />
            <SlideImageField
              label="Mobile slide image (optional)"
              hint="Mobile-first 780 × 800 px"
              value={form.mobileImageUrl}
              onChange={(url) => update('mobileImageUrl', url)}
            />
          </div>

          <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
            <Form.Group controlId="slide-alt">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Image alt text</Form.Label>
              <Form.Control
                placeholder="Accessible slide description"
                value={form.imageAlt}
                onChange={(event) => update('imageAlt', event.target.value)}
                className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="slide-color">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Backdrop color</Form.Label>
              <div className="tw-flex tw-items-center tw-gap-2">
                <input
                  id="slide-color"
                  type="color"
                  value={form.backdropColor}
                  onChange={(event) => update('backdropColor', event.target.value)}
                  className="tw-h-10 tw-w-11 tw-cursor-pointer tw-rounded tw-border tw-border-solid tw-border-field tw-bg-page tw-p-1"
                />
                <div className="tw-flex tw-flex-wrap tw-gap-1.5">
                  {SLIDE_BACKDROP_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.value}
                      type="button"
                      title={swatch.label}
                      aria-label={swatch.label}
                      onClick={() => update('backdropColor', swatch.value)}
                      className={`tw-h-6 tw-w-6 tw-rounded-full tw-border tw-border-solid ${
                        form.backdropColor.toLowerCase() === swatch.value.toLowerCase()
                          ? 'tw-border-brand tw-ring-2 tw-ring-brand/40'
                          : 'tw-border-black/20'
                      }`}
                      style={{ backgroundColor: swatch.value }}
                    />
                  ))}
                </div>
              </div>
            </Form.Group>
          </div>

          <div className="tw-flex tw-flex-wrap tw-gap-5">
            <Form.Check
              type="switch"
              id="slide-active"
              label="Active in slider"
              checked={form.active}
              onChange={(event) => update('active', event.target.checked)}
            />
            <Form.Check
              type="switch"
              id="slide-newtab"
              label="Open link in new tab"
              checked={form.openInNewTab}
              onChange={(event) => update('openInNewTab', event.target.checked)}
            />
          </div>

          {error && (
            <div role="alert" className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]">
              {error}
            </div>
          )}
        </Modal.Body>

        <Modal.Footer className="tw-border-hair">
          <Button variant="brandOutline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>
            {isEdit ? 'Save slide' : 'Add slide'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}
