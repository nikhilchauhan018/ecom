import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  getSettingSection,
  resetSettingSection,
  updateSettingSection,
} from '../../services/api/settings';
import { findSettingMeta } from './settingsUtils';
import SettingSectionForms from './SettingSectionForms';

function SettingEditor({ sectionId, meta, initialData, onSaved }) {
  const [form, setForm] = useState(initialData);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const handleFieldChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (notice) setNotice(null);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const updated = await updateSettingSection(sectionId, form);
      setForm(updated);
      setNotice({ tone: 'success', text: `${meta.title} settings saved.` });
      onSaved();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const fresh = await resetSettingSection(sectionId);
      setForm(fresh);
      setNotice({ tone: 'success', text: `${meta.title} reset to defaults.` });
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
              { label: 'Settings', to: '/ecommerce/settings' },
              { label: meta.title },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">{meta.title}</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">{meta.description}</p>
        </div>

        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          <Link to="/ecommerce/settings">
            <Button type="button" variant="brandOutline">
              <Icon name="arrowLeft" size={15} /> All Settings
            </Button>
          </Link>
          <Button type="button" variant="brandOutline" onClick={handleReset} disabled={saving}>
            Reset defaults
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Save settings
          </Button>
        </div>
      </header>

      {notice && (
        <div
          role={notice.tone === 'success' ? 'status' : 'alert'}
          className={`tw-rounded-lg tw-p-3 tw-text-sm ${
            notice.tone === 'success'
              ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
              : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <SettingSectionForms
        sectionId={sectionId}
        value={form}
        onChange={handleFieldChange}
      />
    </Form>
  );
}

export default function SettingDetailPage() {
  const { section = '' } = useParams();
  const meta = findSettingMeta(section);
  const { data, error, reload } = useResource(getSettingSection, section);

  if (!meta) {
    return (
      <Card>
        <div className="tw-space-y-3 tw-py-6 tw-text-center">
          <p className="tw-text-sm tw-text-muted">This settings section does not exist.</p>
          <Link to="/ecommerce/settings">
            <Button type="button" variant="primary">Back to Settings</Button>
          </Link>
        </div>
      </Card>
    );
  }

  if (error) {
    return <LoadError message={`Unable to load ${meta.title} settings.`} onRetry={reload} />;
  }

  if (!data) {
    return <LoadingBlock label={`Loading ${meta.title}`} className="tw-h-64" />;
  }

  return (
    <SettingEditor
      key={section}
      sectionId={section}
      meta={meta}
      initialData={data}
      onSaved={reload}
    />
  );
}
