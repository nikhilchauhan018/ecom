import { useState } from 'react';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  getAppearanceConfig,
  resetAppearanceSection,
  updateCustomCode,
} from '../../services/api/appearance';

const NO_PARAMS = null;

function CustomCodeEditor({ initialCode, onSaved }) {
  const [tab, setTab] = useState('css');
  const [form, setForm] = useState(initialCode);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const update = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (notice) setNotice(null);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const saved = await updateCustomCode(form);
      setForm(saved);
      setNotice({ tone: 'success', text: 'Custom code saved.' });
      onSaved();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'Unable to save custom code.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const fresh = await resetAppearanceSection('customCode');
      setForm(fresh.customCode);
      setNotice({ tone: 'success', text: 'Custom code cleared.' });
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
              { label: 'Custom Code' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Custom Code</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Add custom CSS, HTML, or JavaScript for storefront design tweaks. Never affects the admin panel.
          </p>
        </div>
        <div className="tw-flex tw-items-center tw-gap-2">
          <Button type="button" variant="ghost" onClick={handleReset} disabled={saving}>
            Clear all
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save code'}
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

      <Card>
        <div
          role="tablist"
          aria-label="Custom code tabs"
          className="tw-flex tw-gap-6 tw-border-0 tw-border-b tw-border-solid tw-border-hair"
        >
          {[
            { id: 'css', label: 'CSS' },
            { id: 'html', label: 'HTML' },
            { id: 'js', label: 'JavaScript' },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`tw-relative tw-border-0 tw-bg-transparent tw-pb-3 tw-text-sm tw-font-medium tw-transition ${
                  active ? 'tw-text-[var(--c-brand)]' : 'tw-text-muted hover:tw-text-ink'
                }`}
              >
                {item.label}
                {active && (
                  <span className="tw-absolute tw-bottom-0 tw-left-0 tw-right-0 tw-h-0.5 tw-bg-[var(--c-brand)]" />
                )}
              </button>
            );
          })}
        </div>

        {tab === 'css' && (
          <div className="tw-mt-5 tw-space-y-4">
            <Form.Check
              type="switch"
              id="enable-custom-css"
              label="Enable custom CSS on storefront"
              checked={form.enableCss}
              onChange={(event) => update('enableCss', event.target.checked)}
              className="tw-text-sm tw-font-medium"
            />

            <Form.Group controlId="custom-css-editor">
              <Form.Label className="tw-text-sm tw-font-medium">Storefront CSS</Form.Label>
              <Form.Control
                as="textarea"
                rows={13}
                spellCheck={false}
                value={form.css}
                onChange={(event) => update('css', event.target.value)}
                placeholder={`.storefront-root {\n  --brand: #17332c;\n  --c-page: #ffffff;\n}`}
                className="tw-bg-page tw-font-mono tw-text-sm tw-leading-relaxed tw-text-ink tw-border-field"
              />
              <Form.Text className="tw-text-xs tw-text-muted">
                Available tokens: --brand, --brand-contrast, --c-page, --c-card, --c-ink, --hero-radius.
              </Form.Text>
            </Form.Group>
          </div>
        )}

        {tab === 'html' && (
          <div className="tw-mt-5 tw-space-y-4">
            <Form.Check
              type="switch"
              id="enable-custom-html"
              label="Enable custom HTML blocks on storefront"
              checked={form.enableHtml}
              onChange={(event) => update('enableHtml', event.target.checked)}
              className="tw-text-sm tw-font-medium"
            />

            <Form.Group controlId="custom-header-html">
              <Form.Label className="tw-text-sm tw-font-medium">Header HTML (above navigation)</Form.Label>
              <Form.Control
                as="textarea"
                rows={6}
                spellCheck={false}
                value={form.headerHtml}
                onChange={(event) => update('headerHtml', event.target.value)}
                placeholder="<div>Optional banner or announcement markup</div>"
                className="tw-bg-page tw-font-mono tw-text-sm tw-leading-relaxed tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="custom-footer-html">
              <Form.Label className="tw-text-sm tw-font-medium">Footer HTML (above footer)</Form.Label>
              <Form.Control
                as="textarea"
                rows={6}
                spellCheck={false}
                value={form.footerHtml}
                onChange={(event) => update('footerHtml', event.target.value)}
                placeholder="<div>Optional trust strip or promo markup</div>"
                className="tw-bg-page tw-font-mono tw-text-sm tw-leading-relaxed tw-text-ink tw-border-field"
              />
              <Form.Text className="tw-text-xs tw-text-muted">
                Script tags and inline event attributes are automatically stripped.
              </Form.Text>
            </Form.Group>
          </div>
        )}

        {tab === 'js' && (
          <div className="tw-mt-5 tw-space-y-4">
            <Form.Check
              type="switch"
              id="enable-custom-js"
              label="Enable custom JavaScript on storefront"
              checked={form.enableJs}
              onChange={(event) => update('enableJs', event.target.checked)}
              className="tw-text-sm tw-font-medium"
            />

            <Form.Group controlId="custom-js-editor">
              <Form.Label className="tw-text-sm tw-font-medium">Storefront JavaScript</Form.Label>
              <Form.Control
                as="textarea"
                rows={13}
                spellCheck={false}
                value={form.footerJs}
                onChange={(event) => update('footerJs', event.target.value)}
                placeholder="// Runs on storefront pages inside an error guard"
                className="tw-bg-page tw-font-mono tw-text-sm tw-leading-relaxed tw-text-ink tw-border-field"
              />
              <Form.Text className="tw-text-xs tw-text-muted">
                Runs only on storefront routes inside a try/catch guard. Paste only scripts you trust.
              </Form.Text>
            </Form.Group>
          </div>
        )}
      </Card>
    </Form>
  );
}

export default function CustomCodePage() {
  const { data, error, reload } = useResource(getAppearanceConfig, NO_PARAMS);

  if (error) {
    return <LoadError message="Unable to load custom code." onRetry={reload} />;
  }
  if (!data) {
    return <LoadingBlock label="Loading custom code" className="tw-h-64" />;
  }

  return (
    <CustomCodeEditor
      key="appearance-custom-code-form"
      initialCode={data.customCode}
      onSaved={reload}
    />
  );
}
