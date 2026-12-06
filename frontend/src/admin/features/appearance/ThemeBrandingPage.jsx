import { useState } from 'react';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  getAppearanceConfig,
  resetAppearanceSection,
  updateThemeSettings,
} from '../../services/api/appearance';
import {
  FONT_PRESETS,
  RADIUS_PRESETS,
  safeAssetSrc,
  THEME_PRESETS,
  validateThemeSettings,
} from './appearanceUtils';
import MediaPickerModal from '../media/components/MediaPickerModal';

const NO_PARAMS = null;

function ColorField({ id, label, value, onChange, error }) {
  return (
    <Form.Group controlId={id}>
      <Form.Label className="tw-text-sm tw-font-medium">{label}</Form.Label>
      <div className="tw-flex tw-items-center tw-gap-2">
        <input
          type="color"
          aria-label={`${label} color picker`}
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#17332c'}
          onChange={(event) => onChange(event.target.value)}
          className="tw-h-11 tw-w-11 tw-shrink-0 tw-cursor-pointer tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-page tw-p-1"
        />
        <Form.Control
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={7}
          isInvalid={Boolean(error)}
          className="tw-h-11 tw-bg-page tw-font-mono tw-text-sm tw-text-ink tw-border-field"
        />
      </div>
      {error && <div className="invalid-feedback tw-block">{error}</div>}
    </Form.Group>
  );
}

function ThemeForm({ initialTheme, onSaved }) {
  const [form, setForm] = useState(initialTheme);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [mediaTarget, setMediaTarget] = useState(null);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (notice) setNotice(null);
  };

  const updateColor = (key, value) => {
    setForm((prev) => ({
      ...prev,
      presetId: 'custom',
      colors: { ...prev.colors, [key]: value },
    }));
    if (notice) setNotice(null);
  };

  const updateAnnouncement = (key, value) => {
    setForm((prev) => ({
      ...prev,
      announcement: { ...prev.announcement, [key]: value },
    }));
    if (notice) setNotice(null);
  };

  const applyPreset = (preset) => {
    setForm((prev) => ({
      ...prev,
      presetId: preset.id,
      colors: { ...preset.colors },
      announcement: {
        ...prev.announcement,
        bgColor: preset.announcementBg,
        textColor: preset.announcementInk,
      },
    }));
    if (notice) setNotice(null);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    const nextErrors = validateThemeSettings(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || saving) return;

    setSaving(true);
    setNotice(null);
    try {
      const saved = await updateThemeSettings(form);
      setForm(saved);
      setNotice({ tone: 'success', text: 'Theme and branding settings saved.' });
      onSaved();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'Unable to save theme settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const fresh = await resetAppearanceSection('theme');
      setForm(fresh.theme);
      setErrors({});
      setNotice({ tone: 'success', text: 'Theme settings reset to default.' });
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form onSubmit={handleSave} className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Appearance', to: '/ecommerce/appearance/theme' },
              { label: 'Theme & Branding' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Theme &amp; Branding</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Manage store logo, colors, typography, header behavior, and top announcement strip.
          </p>
        </div>
        <div className="tw-flex tw-items-center tw-gap-2">
          <Button type="button" variant="ghost" onClick={handleReset} disabled={saving}>
            Reset defaults
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </header>

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`tw-rounded-lg tw-p-3 tw-text-sm ${
            notice.tone === 'success'
              ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
              : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
        <Card title="Brand identity">
          <div className="tw-space-y-4">
            <Form.Group controlId="theme-store-name">
              <Form.Label className="tw-text-sm tw-font-medium">Store name</Form.Label>
              <Form.Control
                required
                maxLength={60}
                value={form.storeName}
                isInvalid={Boolean(errors.storeName)}
                onChange={(event) => updateField('storeName', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
              />
              {errors.storeName && <div className="invalid-feedback tw-block">{errors.storeName}</div>}
            </Form.Group>

            <Form.Group controlId="theme-tagline">
              <Form.Label className="tw-text-sm tw-font-medium">Tagline</Form.Label>
              <Form.Control
                maxLength={180}
                value={form.tagline}
                onChange={(event) => updateField('tagline', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-3.5">
                <div className="tw-text-sm tw-font-medium">Store logo</div>
                <div className="tw-mt-3 tw-flex tw-items-center tw-gap-3">
                  <div className="tw-flex tw-h-12 tw-w-16 tw-shrink-0 tw-items-center tw-justify-center tw-overflow-hidden tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-card tw-p-1">
                    {safeAssetSrc(form.logoUrl) ? (
                      <img src={safeAssetSrc(form.logoUrl)} alt={form.logoAlt || form.storeName} className="tw-h-full tw-w-full tw-object-contain" />
                    ) : (
                      <Icon name="image" size={18} className="tw-text-muted" />
                    )}
                  </div>
                  <div className="tw-flex tw-flex-col tw-gap-1 tw-text-sm">
                    <button
                      type="button"
                      onClick={() => setMediaTarget('logo')}
                      className="link-brand tw-w-fit tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-medium hover:tw-underline"
                    >
                      Choose image
                    </button>
                    {form.logoUrl && (
                      <button
                        type="button"
                        onClick={() => updateField('logoUrl', '')}
                        className="tw-w-fit tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-text-xs tw-text-[var(--c-danger-ink)] hover:tw-underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-3.5">
                <div className="tw-text-sm tw-font-medium">Favicon</div>
                <div className="tw-mt-3 tw-flex tw-items-center tw-gap-3">
                  <div className="tw-flex tw-h-12 tw-w-12 tw-shrink-0 tw-items-center tw-justify-center tw-overflow-hidden tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-card">
                    {safeAssetSrc(form.faviconUrl) ? (
                      <img src={safeAssetSrc(form.faviconUrl)} alt="Favicon" className="tw-h-7 tw-w-7 tw-object-contain" />
                    ) : (
                      <Icon name="globe" size={18} className="tw-text-muted" />
                    )}
                  </div>
                  <div className="tw-flex tw-flex-col tw-gap-1 tw-text-sm">
                    <button
                      type="button"
                      onClick={() => setMediaTarget('favicon')}
                      className="link-brand tw-w-fit tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-medium hover:tw-underline"
                    >
                      Choose icon
                    </button>
                    {form.faviconUrl && (
                      <button
                        type="button"
                        onClick={() => updateField('faviconUrl', '')}
                        className="tw-w-fit tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-text-xs tw-text-[var(--c-danger-ink)] hover:tw-underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Card>

        <Card title="Typography & header">
          <div className="tw-space-y-4">
            <Form.Group controlId="theme-font">
              <Form.Label className="tw-text-sm tw-font-medium">Font family</Form.Label>
              <Form.Select
                value={form.fontPreset}
                onChange={(event) => updateField('fontPreset', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
              >
                {FONT_PRESETS.map((font) => (
                  <option key={font.id} value={font.id}>
                    {font.label}
                  </option>
                ))}
              </Form.Select>
            </Form.Group>

            <Form.Group controlId="theme-radius">
              <Form.Label className="tw-text-sm tw-font-medium">Corner style</Form.Label>
              <Form.Select
                value={form.radiusPreset}
                onChange={(event) => updateField('radiusPreset', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
              >
                {RADIUS_PRESETS.map((rad) => (
                  <option key={rad.id} value={rad.id}>
                    {rad.label}
                  </option>
                ))}
              </Form.Select>
            </Form.Group>

            <div className="tw-space-y-2.5 tw-pt-1">
              <Form.Check
                type="switch"
                id="theme-sticky-header"
                label="Keep desktop header sticky while scrolling"
                checked={form.stickyHeader}
                onChange={(event) => updateField('stickyHeader', event.target.checked)}
                className="tw-text-sm"
              />
              <Form.Check
                type="switch"
                id="theme-header-search"
                label="Show quick search input in header"
                checked={form.showHeaderSearch}
                onChange={(event) => updateField('showHeaderSearch', event.target.checked)}
                className="tw-text-sm"
              />
            </div>
          </div>
        </Card>
      </div>

      <Card title="Color palette">
        <div className="tw-mb-4 tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          <span className="tw-mr-1 tw-text-sm tw-text-muted">Presets:</span>
          {THEME_PRESETS.map((preset) => {
            const active = form.presetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`tw-inline-flex tw-h-9 tw-items-center tw-gap-2 tw-rounded-md tw-border tw-border-solid tw-px-3 tw-text-sm tw-transition ${
                  active
                    ? 'tw-border-[var(--c-brand)] tw-bg-[var(--c-brand)]/10 tw-font-medium tw-text-ink'
                    : 'tw-border-field tw-bg-page tw-text-muted hover:tw-text-ink'
                }`}
              >
                <span
                  className="tw-h-3.5 tw-w-3.5 tw-rounded-full tw-border tw-border-solid tw-border-black/15"
                  style={{ background: preset.colors.brand }}
                />
                {preset.name}
              </button>
            );
          })}
        </div>

        <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2 lg:tw-grid-cols-3">
          <ColorField
            id="col-brand"
            label="Primary brand"
            value={form.colors.brand}
            onChange={(val) => updateColor('brand', val)}
            error={errors.brand}
          />
          <ColorField
            id="col-page"
            label="Page background"
            value={form.colors.pageBg}
            onChange={(val) => updateColor('pageBg', val)}
            error={errors.pageBg}
          />
          <ColorField
            id="col-card"
            label="Card & footer surface"
            value={form.colors.cardBg}
            onChange={(val) => updateColor('cardBg', val)}
            error={errors.cardBg}
          />
          <ColorField
            id="col-ink"
            label="Primary text"
            value={form.colors.ink}
            onChange={(val) => updateColor('ink', val)}
            error={errors.ink}
          />
          <ColorField
            id="col-sale-bg"
            label="Sale badge background"
            value={form.colors.saleBg}
            onChange={(val) => updateColor('saleBg', val)}
            error={errors.saleBg}
          />
          <ColorField
            id="col-sale-ink"
            label="Sale badge text"
            value={form.colors.saleInk}
            onChange={(val) => updateColor('saleInk', val)}
            error={errors.saleInk}
          />
        </div>
      </Card>

      <Card title="Announcement bar">
        <div className="tw-space-y-4">
          <Form.Check
            type="switch"
            id="ann-enabled"
            label="Show announcement bar above the storefront header"
            checked={form.announcement.enabled}
            onChange={(event) => updateAnnouncement('enabled', event.target.checked)}
            className="tw-text-sm tw-font-medium"
          />

          <Form.Group controlId="ann-text">
            <Form.Label className="tw-text-sm tw-font-medium">Message</Form.Label>
            <Form.Control
              maxLength={180}
              value={form.announcement.text}
              isInvalid={Boolean(errors.announcementText)}
              onChange={(event) => updateAnnouncement('text', event.target.value)}
              className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
            />
            {errors.announcementText && (
              <div className="invalid-feedback tw-block">{errors.announcementText}</div>
            )}
          </Form.Group>

          <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2 lg:tw-grid-cols-4">
            <Form.Group controlId="ann-cta">
              <Form.Label className="tw-text-sm tw-font-medium">Link label</Form.Label>
              <Form.Control
                placeholder="Shop now"
                value={form.announcement.ctaLabel}
                onChange={(event) => updateAnnouncement('ctaLabel', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="ann-url">
              <Form.Label className="tw-text-sm tw-font-medium">Link URL</Form.Label>
              <Form.Control
                placeholder="/shop"
                value={form.announcement.ctaUrl}
                onChange={(event) => updateAnnouncement('ctaUrl', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>

            <ColorField
              id="ann-bg"
              label="Bar background"
              value={form.announcement.bgColor}
              onChange={(val) => updateAnnouncement('bgColor', val)}
            />

            <ColorField
              id="ann-fg"
              label="Bar text"
              value={form.announcement.textColor}
              onChange={(val) => updateAnnouncement('textColor', val)}
            />
          </div>
        </div>
      </Card>

      {mediaTarget && (
        <MediaPickerModal
          show={Boolean(mediaTarget)}
          title={mediaTarget === 'logo' ? 'Choose store logo' : 'Choose favicon'}
          acceptType="image"
          onSelect={(asset) => {
            if (mediaTarget === 'logo') {
              updateField('logoUrl', asset.url);
              if (asset.alt) updateField('logoAlt', asset.alt);
            } else {
              updateField('faviconUrl', asset.url);
            }
          }}
          onClose={() => setMediaTarget(null)}
        />
      )}
    </Form>
  );
}

export default function ThemeBrandingPage() {
  const { data, error, reload } = useResource(getAppearanceConfig, NO_PARAMS);

  if (error) {
    return <LoadError message="Unable to load theme settings." onRetry={reload} />;
  }
  if (!data) {
    return <LoadingBlock label="Loading theme settings" className="tw-h-64" />;
  }

  return <ThemeForm key="appearance-theme-form" initialTheme={data.theme} onSaved={reload} />;
}
