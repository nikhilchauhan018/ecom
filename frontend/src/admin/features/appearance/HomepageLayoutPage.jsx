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
  updateHomepageSections,
} from '../../services/api/appearance';

const NO_PARAMS = null;

function LayoutEditor({ initialSections, onSaved }) {
  const [sections, setSections] = useState(initialSections);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const move = (index, delta) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= sections.length) return;
    const copy = [...sections];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, item);
    setSections(copy);
    if (notice) setNotice(null);
  };

  const toggle = (id) => {
    setSections((prev) =>
      prev.map((sec) => (sec.id === id ? { ...sec, enabled: !sec.enabled } : sec)),
    );
    if (notice) setNotice(null);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const saved = await updateHomepageSections(sections);
      setSections(saved);
      setNotice({ tone: 'success', text: 'Homepage layout saved.' });
      onSaved();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message || 'Unable to save homepage layout.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const fresh = await resetAppearanceSection('homepageSections');
      setSections(fresh.homepageSections);
      setNotice({ tone: 'success', text: 'Homepage layout reset to default order.' });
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
              { label: 'Homepage Layout' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Homepage Layout</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Control which sections appear on the storefront home page and in what order.
          </p>
        </div>
        <div className="tw-flex tw-items-center tw-gap-2">
          <Button type="button" variant="ghost" onClick={handleReset} disabled={saving}>
            Reset order
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save layout'}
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

      <Card title="Home page sections">
        <div className="tw-divide-y tw-divide-[var(--c-hair)]">
          {sections.map((section, idx) => (
            <div
              key={section.id}
              className={`tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-4 tw-py-3.5 first:tw-pt-0 last:tw-pb-0 ${
                section.enabled ? '' : 'tw-opacity-55'
              }`}
            >
              <div className="tw-flex tw-min-w-0 tw-flex-1 tw-items-center tw-gap-3">
                <div className="tw-flex tw-items-center tw-gap-1">
                  <button
                    type="button"
                    aria-label={`Move ${section.title} up`}
                    disabled={idx === 0}
                    onClick={() => move(idx, -1)}
                    className="tw-inline-flex tw-h-8 tw-w-8 tw-items-center tw-justify-center tw-rounded tw-border tw-border-solid tw-border-field tw-bg-page tw-text-muted disabled:tw-opacity-35"
                  >
                    <Icon name="arrowUp" size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${section.title} down`}
                    disabled={idx === sections.length - 1}
                    onClick={() => move(idx, 1)}
                    className="tw-inline-flex tw-h-8 tw-w-8 tw-items-center tw-justify-center tw-rounded tw-border tw-border-solid tw-border-field tw-bg-page tw-text-muted disabled:tw-opacity-35"
                  >
                    <Icon name="arrowDown" size={14} />
                  </button>
                </div>

                <div className="tw-min-w-0">
                  <div className="tw-text-sm tw-font-medium tw-text-ink">{section.title}</div>
                  <div className="tw-text-xs tw-text-muted">{section.description}</div>
                </div>
              </div>

              <Form.Check
                type="switch"
                id={`sec-toggle-${section.id}`}
                label={section.enabled ? 'Visible' : 'Hidden'}
                checked={section.enabled}
                onChange={() => toggle(section.id)}
                className="tw-m-0 tw-text-sm"
              />
            </div>
          ))}
        </div>
      </Card>
    </Form>
  );
}

export default function HomepageLayoutPage() {
  const { data, error, reload } = useResource(getAppearanceConfig, NO_PARAMS);

  if (error) {
    return <LoadError message="Unable to load homepage layout." onRetry={reload} />;
  }
  if (!data) {
    return <LoadingBlock label="Loading homepage layout" className="tw-h-64" />;
  }

  return (
    <LayoutEditor
      key="appearance-layout-form"
      initialSections={data.homepageSections}
      onSaved={reload}
    />
  );
}
