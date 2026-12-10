import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import {
  createAd,
  getAd,
  resolveAdImageUrl,
  updateAd,
  uploadAdImage,
} from '../../services/api/ads';
import {
  AD_PLACEMENTS,
  AD_STATUS_LABELS,
  formatCtr,
  getPlacementMeta,
  normalizeAdKey,
  STOREFRONT_BACKDROP_SWATCHES,
  STOREFRONT_ROUTE_PRESETS,
  validateAdForm,
} from './adUtils';
import AdLivePreview from './components/AdLivePreview';
import MediaPickerModal from '../media/components/MediaPickerModal';
import { safeAssetSrc } from '../appearance/appearanceUtils';

const EMPTY_FORM = {
  name: '',
  key: '',
  placement: 'home_after_categories',
  eyebrow: 'Limited offer',
  title: '',
  subtitle: '',
  ctaLabel: 'Shop now',
  ctaUrl: '/shop',
  openInNewTab: false,
  imageUrl: '',
  mobileImageUrl: '',
  imageAlt: '',
  backdropColor: '#f5dfd5',
  status: 'published',
  priority: '1',
  startsAt: '',
  endsAt: '',
};

function CreativePicker({ label, hint, value, onChange, onSelectAsset }) {
  const fileRef = useRef(null);
  const [showUrl, setShowUrl] = useState(false);
  const [showMedia, setShowMedia] = useState(false);

  const [uploadError, setUploadError] = useState('');
  const [uploading, setUploading] = useState(false);
  const safePreview = safeAssetSrc(resolveAdImageUrl(value));

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadError('');
    const lowerName = String(file.name || '').toLowerCase();
    const lowerType = String(file.type || '').toLowerCase();
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(lowerType) || lowerName.endsWith('.svg')) {
      setUploadError('Upload a PNG, JPG, or WebP image (SVG is blocked for security).');
      event.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Image exceeds the 5 MB upload limit.');
      event.target.value = '';
      return;
    }
    setUploading(true);
    try {
      const uploadedUrl = await uploadAdImage(file);
      onChange(uploadedUrl);
    } catch (err) {
      setUploadError(err.message || 'Unable to upload banner image.');
    } finally {
      setUploading(false);
      event.target.value = '';
    }
  };

  return (
    <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-3.5">
      <div className="tw-text-sm tw-font-medium">{label}</div>
      <div className="tw-text-xs tw-text-muted">{hint}</div>
      {uploadError && <div role="alert" className="tw-mt-2 tw-text-xs tw-text-[var(--c-danger-ink)]">{uploadError}</div>}
      <div className="tw-mt-3 tw-flex tw-flex-wrap tw-items-center tw-gap-3">
        <div className="tw-flex tw-h-16 tw-w-24 tw-items-center tw-justify-center tw-overflow-hidden tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-card">
          {safePreview ? (
            <img src={safePreview} alt={label} className="tw-h-full tw-w-full tw-object-cover" />
          ) : (
            <Icon name="image" size={22} className="tw-text-muted" />
          )}
        </div>
        <div className="tw-flex tw-flex-col tw-gap-1 tw-text-sm">
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" onChange={handleFile} />
          <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => setShowMedia(true)}
              className="link-brand tw-w-fit tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-medium hover:tw-underline disabled:tw-opacity-50"
            >
              Media Library
            </button>
            <span className="tw-text-xs tw-text-muted">·</span>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="link-brand tw-w-fit tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-text-xs tw-font-medium hover:tw-underline disabled:tw-opacity-50"
            >
              {uploading ? 'Uploading...' : 'Upload file'}
            </button>
          </div>
          <div className="tw-flex tw-items-center tw-gap-1.5 tw-text-xs tw-text-muted">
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
          placeholder="https://example.com/banner.jpg"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="tw-mt-2.5 tw-h-10 tw-bg-card tw-text-sm tw-text-ink tw-border-field"
        />
      )}
      {showMedia && (
        <MediaPickerModal
          show={showMedia}
          title={`Select ${label}`}
          acceptType="image"
          defaultFolderId="fld-banners"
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

export default function AdFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [form, setForm] = useState(EMPTY_FORM);
  const [stats, setStats] = useState({ impressions: 0, clicks: 0 });
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!isEdit) return undefined;
    let active = true;
    getAd(id)
      .then((ad) => {
        if (!active) return;
        if (!ad) {
          setLoadError('Ad campaign not found.');
          return;
        }
        setForm({
          name: ad.name,
          key: ad.key,
          placement: ad.placement,
          eyebrow: ad.eyebrow,
          title: ad.title,
          subtitle: ad.subtitle,
          ctaLabel: ad.ctaLabel,
          ctaUrl: ad.ctaUrl,
          openInNewTab: ad.openInNewTab,
          imageUrl: ad.imageUrl,
          mobileImageUrl: ad.mobileImageUrl,
          imageAlt: ad.imageAlt,
          backdropColor: ad.backdropColor,
          status: ad.status,
          priority: String(ad.priority),
          startsAt: ad.startsAt,
          endsAt: ad.endsAt,
        });
        setStats({ impressions: ad.impressions, clicks: ad.clicks });
      })
      .catch((fetchError) => {
        if (active) setLoadError(fetchError.message || 'Unable to load ad.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id, isEdit]);

  const placementMeta = getPlacementMeta(form.placement);

  const updateField = (key, value) => {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'placement' && !isEdit) {
        next.backdropColor = getPlacementMeta(value).defaultColor;
      }
      return next;
    });
    if (error) setError('');
  };

  const submitForm = async (exitAfter = false) => {
    const validationError = validateAdForm(form);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        ...form,
        key: normalizeAdKey(form.key || form.name),
        priority: Math.max(1, Number(form.priority) || 1),
      };
      if (isEdit) {
        const updated = await updateAd(id, payload);
        if (exitAfter) {
          navigate('/ecommerce/ads');
          return;
        }
        setForm((current) => ({ ...current, key: updated.key }));
        setNotice('Ad campaign updated.');
      } else {
        const created = await createAd(payload);
        if (exitAfter) {
          navigate('/ecommerce/ads');
          return;
        }
        navigate(`/ecommerce/ads/${created.id}/edit`, { replace: true });
      }
    } catch (saveError) {
      setError(saveError.message || 'Unable to save ad campaign.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <div role="status" aria-label="Loading ad" className="tw-h-60 tw-animate-pulse tw-rounded tw-bg-page" />
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card className="tw-space-y-3">
        <p role="alert" className="tw-text-[var(--c-danger-ink)]">{loadError}</p>
        <Link to="/ecommerce/ads" className="link-brand tw-inline-block">Back to Ads</Link>
      </Card>
    );
  }

  return (
    <Form
      onSubmit={(event) => {
        event.preventDefault();
        submitForm(false);
      }}
      className="tw-flex tw-flex-col tw-gap-5"
    >
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Ads', to: '/ecommerce/ads' },
            { label: isEdit ? form.name || 'Edit Ad' : 'Create Ad' },
          ]} />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">
            {isEdit ? `Edit ${form.name || 'Ad'}` : 'Create Ad'}
          </h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">{placementMeta.description}</p>
        </div>
        <div className="tw-flex tw-flex-wrap tw-gap-2">
          <Button variant="brandOutline" onClick={() => navigate('/ecommerce/ads')} disabled={saving}>
            Cancel
          </Button>
          <Button variant="brandOutline" loading={saving} onClick={() => submitForm(true)}>
            Save & Exit
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            {isEdit ? 'Update Ad' : 'Save Ad'}
          </Button>
        </div>
      </header>

      {error && (
        <div role="alert" className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="tw-rounded-lg tw-bg-[var(--c-success-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-success-ink)]">
          {notice}
        </div>
      )}

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-3">
        <div className="tw-flex tw-flex-col tw-gap-5 lg:tw-col-span-2">
          <Card>
            <AdLivePreview ad={form} />
          </Card>

          <Card title="Campaign content & target link">
            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="ad-name">
                <Form.Label className="tw-text-sm tw-font-medium">Campaign name</Form.Label>
                <Form.Control
                  required
                  placeholder="e.g. Festive Hero Campaign"
                  value={form.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="ad-key">
                <Form.Label className="tw-text-sm tw-font-medium">Shortcode / Key</Form.Label>
                <Form.Control
                  placeholder={normalizeAdKey(form.name || 'HOME-AD')}
                  value={form.key}
                  onChange={(event) => updateField('key', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="ad-placement" className="sm:tw-col-span-2">
                <Form.Label className="tw-text-sm tw-font-medium">Storefront placement</Form.Label>
                <Form.Select
                  value={form.placement}
                  onChange={(event) => updateField('placement', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                >
                  {AD_PLACEMENTS.map((slot) => (
                    <option key={slot.code} value={slot.code}>
                      {slot.label} ({slot.desktopSize})
                    </option>
                  ))}
                </Form.Select>
                <Form.Text className="tw-text-xs tw-text-muted">{placementMeta.description}</Form.Text>
              </Form.Group>

              <Form.Group controlId="ad-eyebrow">
                <Form.Label className="tw-text-sm tw-font-medium">Eyebrow badge</Form.Label>
                <Form.Control
                  placeholder="e.g. New arrivals, Limited offer"
                  value={form.eyebrow}
                  onChange={(event) => updateField('eyebrow', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="ad-cta-label">
                <Form.Label className="tw-text-sm tw-font-medium">CTA button label</Form.Label>
                <Form.Control
                  placeholder="e.g. Shop now"
                  value={form.ctaLabel}
                  onChange={(event) => updateField('ctaLabel', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="ad-title" className="sm:tw-col-span-2">
                <Form.Label className="tw-text-sm tw-font-medium">Headline title</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  required
                  placeholder={'Fresh styles\nfor the new season'}
                  value={form.title}
                  onChange={(event) => updateField('title', event.target.value)}
                  className="tw-bg-page tw-text-ink tw-border-field"
                />
                <Form.Text className="tw-text-xs tw-text-muted">
                  Line breaks are preserved on the Home Hero Banner.
                </Form.Text>
              </Form.Group>

              <Form.Group controlId="ad-subtitle" className="sm:tw-col-span-2">
                <Form.Label className="tw-text-sm tw-font-medium">Supporting copy (optional)</Form.Label>
                <Form.Control
                  placeholder="Short offer details or promo code note"
                  value={form.subtitle}
                  onChange={(event) => updateField('subtitle', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="ad-url" className="sm:tw-col-span-2">
                <Form.Label className="tw-text-sm tw-font-medium">Target URL</Form.Label>
                <Form.Control
                  placeholder="/shop or https://..."
                  value={form.ctaUrl}
                  onChange={(event) => updateField('ctaUrl', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
                />
                <div className="tw-mt-2 tw-flex tw-flex-wrap tw-gap-1.5">
                  {STOREFRONT_ROUTE_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => updateField('ctaUrl', preset.url)}
                      className="tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-page tw-px-2.5 tw-py-1 tw-text-xs tw-text-ink hover:tw-border-brand"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </Form.Group>

              <div className="sm:tw-col-span-2">
                <Form.Check
                  type="switch"
                  id="ad-new-tab"
                  label="Open target link in a new browser tab"
                  checked={form.openInNewTab}
                  onChange={(event) => updateField('openInNewTab', event.target.checked)}
                />
              </div>
            </div>
          </Card>

          <Card title="Banner creatives & backdrop">
            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <CreativePicker
                label="Desktop banner image"
                hint={`Recommended ${placementMeta.desktopSize}`}
                value={form.imageUrl}
                onChange={(url) => updateField('imageUrl', url)}
                onSelectAsset={(asset) => {
                  if (!form.imageAlt && asset.alt) updateField('imageAlt', asset.alt);
                }}
              />
              <CreativePicker
                label="Mobile banner image (optional)"
                hint={`Mobile-first ${placementMeta.mobileSize}`}
                value={form.mobileImageUrl}
                onChange={(url) => updateField('mobileImageUrl', url)}
              />
            </div>

            <div className="tw-mt-4 tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="ad-alt">
                <Form.Label className="tw-text-sm tw-font-medium">Image alt text</Form.Label>
                <Form.Control
                  placeholder="Accessible image description"
                  value={form.imageAlt}
                  onChange={(event) => updateField('imageAlt', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="ad-backdrop">
                <Form.Label className="tw-text-sm tw-font-medium">Fallback backdrop color</Form.Label>
                <div className="tw-flex tw-items-center tw-gap-2">
                  <input
                    id="ad-backdrop"
                    type="color"
                    value={form.backdropColor}
                    onChange={(event) => updateField('backdropColor', event.target.value)}
                    className="tw-h-11 tw-w-12 tw-cursor-pointer tw-rounded tw-border tw-border-solid tw-border-field tw-bg-page tw-p-1"
                  />
                  <Form.Control
                    value={form.backdropColor}
                    onChange={(event) => updateField('backdropColor', event.target.value)}
                    className="tw-h-11 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
                  />
                </div>
                <div className="tw-mt-2 tw-flex tw-flex-wrap tw-gap-1.5">
                  {STOREFRONT_BACKDROP_SWATCHES.map((swatch) => (
                    <button
                      key={swatch.value}
                      type="button"
                      title={swatch.label}
                      aria-label={swatch.label}
                      onClick={() => updateField('backdropColor', swatch.value)}
                      className={`tw-h-6 tw-w-6 tw-rounded-full tw-border tw-border-solid ${
                        form.backdropColor.toLowerCase() === swatch.value.toLowerCase()
                          ? 'tw-border-brand tw-ring-2 tw-ring-brand/40'
                          : 'tw-border-black/20'
                      }`}
                      style={{ backgroundColor: swatch.value }}
                    />
                  ))}
                </div>
              </Form.Group>
            </div>
          </Card>
        </div>

        <div className="tw-flex tw-flex-col tw-gap-5">
          <Card title="Publish & schedule">
            <div className="tw-space-y-4">
              <Form.Group controlId="ad-status">
                <Form.Label className="tw-text-sm tw-font-medium">Status</Form.Label>
                <Form.Select
                  value={form.status}
                  onChange={(event) => updateField('status', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                >
                  {Object.entries(AD_STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Form.Select>
              </Form.Group>

              <Form.Group controlId="ad-priority">
                <Form.Label className="tw-text-sm tw-font-medium">Display order (priority)</Form.Label>
                <Form.Control
                  type="number"
                  min="1"
                  step="1"
                  value={form.priority}
                  onChange={(event) => updateField('priority', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
                <Form.Text className="tw-text-xs tw-text-muted">
                  Lower number shows first when multiple ads share a placement.
                </Form.Text>
              </Form.Group>

              <Form.Group controlId="ad-start">
                <Form.Label className="tw-text-sm tw-font-medium">Start date</Form.Label>
                <Form.Control
                  type="date"
                  value={form.startsAt}
                  onChange={(event) => updateField('startsAt', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="ad-end">
                <Form.Label className="tw-text-sm tw-font-medium">End date (optional)</Form.Label>
                <Form.Control
                  type="date"
                  value={form.endsAt}
                  onChange={(event) => updateField('endsAt', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>
            </div>
          </Card>

          {isEdit && (
            <Card title="Campaign performance">
              <div className="tw-space-y-2.5 tw-text-sm">
                <div className="tw-flex tw-justify-between">
                  <span className="tw-text-muted">Impressions</span>
                  <span className="tw-font-semibold">{stats.impressions.toLocaleString()}</span>
                </div>
                <div className="tw-flex tw-justify-between">
                  <span className="tw-text-muted">Clicks</span>
                  <span className="tw-font-semibold">{stats.clicks.toLocaleString()}</span>
                </div>
                <div className="tw-flex tw-justify-between tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-2.5">
                  <span className="tw-text-muted">Click-through rate</span>
                  <span className="tw-font-semibold tw-text-brand">{formatCtr(stats.clicks, stats.impressions)}</span>
                </div>
              </div>
            </Card>
          )}
        </div>
      </div>
    </Form>
  );
}
