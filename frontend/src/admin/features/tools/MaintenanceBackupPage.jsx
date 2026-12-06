import { useRef, useState } from 'react';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  applyStoreBackup,
  buildStoreBackupObject,
  clearStoreCache,
  getMaintenanceConfig,
  updateMaintenanceConfig,
} from '../../services/api/tools';
import { MAX_BACKUP_BYTES, downloadTextFile, validateBackupPayload } from './toolsUtils';

const NO_PARAMS = null;

function MaintenanceForm({ initialConfig, onSaved }) {
  const [form, setForm] = useState(initialConfig);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);
  const [pendingBackup, setPendingBackup] = useState(null);
  const [backupFileName, setBackupFileName] = useState('');
  const [restoring, setRestoring] = useState(false);
  const fileRef = useRef(null);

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
      const saved = await updateMaintenanceConfig(form);
      setForm(saved);
      setNotice({
        tone: 'success',
        text: saved.enabled
          ? 'Maintenance mode is now ON. Customers will see the notice below.'
          : 'Maintenance mode is OFF. Your store is open to customers.',
      });
      onSaved();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to save maintenance settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = () => {
    try {
      const backup = buildStoreBackupObject();
      const stamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        `store-backup-${stamp}.json`,
        JSON.stringify(backup, null, 2),
        'application/json;charset=utf-8',
      );
      setNotice({ tone: 'success', text: 'Store backup downloaded.' });
    } catch {
      setNotice({ tone: 'error', text: 'Could not create backup file.' });
    }
  };

  const handleBackupFile = async (event) => {
    const file = event.target.files?.[0];
    setPendingBackup(null);
    setNotice(null);
    if (!file) {
      setBackupFileName('');
      return;
    }
    if (file.size > MAX_BACKUP_BYTES) {
      setBackupFileName('');
      setNotice({ tone: 'error', text: 'Backup file is too large (maximum 2 MB).' });
      return;
    }
    try {
      const text = await file.text();
      const checked = validateBackupPayload(text);
      if (!checked.ok) {
        setBackupFileName('');
        setNotice({ tone: 'error', text: checked.error });
        return;
      }
      setBackupFileName(file.name);
      setPendingBackup(checked);
    } catch {
      setBackupFileName('');
      setNotice({ tone: 'error', text: 'Unable to read that backup file.' });
    }
  };

  const handleRestore = async () => {
    if (!pendingBackup || restoring) return;
    setRestoring(true);
    setNotice(null);
    try {
      const res = await applyStoreBackup(pendingBackup.data);
      setPendingBackup(null);
      setBackupFileName('');
      if (fileRef.current) fileRef.current.value = '';
      setNotice({
        tone: 'success',
        text: `Restored ${res.restored} configuration module(s) from backup.`,
      });
      onSaved();
    } catch {
      setNotice({ tone: 'error', text: 'Restore failed. Please try a valid backup file.' });
    } finally {
      setRestoring(false);
    }
  };

  const handleClearCache = async () => {
    await clearStoreCache();
    setNotice({ tone: 'success', text: 'Temporary storefront cache cleared.' });
  };

  return (
    <Form onSubmit={handleSave} className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Tools', to: '/ecommerce/tools/import-export' },
              { label: 'Maintenance & Backup' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Maintenance &amp; Backup</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Temporarily pause the public storefront for updates, or download and restore store backups.
          </p>
        </div>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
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
        <Card title="Storefront maintenance mode">
          <div className="tw-space-y-4">
            <Form.Check
              type="switch"
              id="tools-maint-toggle"
              label="Enable maintenance mode on storefront"
              checked={Boolean(form.enabled)}
              onChange={(event) => update('enabled', event.target.checked)}
              className="tw-text-sm tw-font-medium"
            />
            <p className="tw-m-0 tw-text-sm tw-text-muted">
              When turned on, shoppers see the notice below. Your Admin Panel stays fully accessible.
            </p>

            <Form.Group controlId="tools-maint-headline">
              <Form.Label className="tw-text-sm tw-font-medium">Headline</Form.Label>
              <Form.Control
                value={form.headline}
                maxLength={100}
                onChange={(event) => update('headline', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="tools-maint-message">
              <Form.Label className="tw-text-sm tw-font-medium">Message for shoppers</Form.Label>
              <Form.Control
                as="textarea"
                rows={3}
                maxLength={320}
                value={form.message}
                onChange={(event) => update('message', event.target.value)}
                className="tw-bg-page tw-text-sm tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="tools-maint-return">
              <Form.Label className="tw-text-sm tw-font-medium">Expected return time (optional)</Form.Label>
              <Form.Control
                placeholder="e.g. Today at 6:00 PM IST"
                value={form.expectedReturn}
                maxLength={80}
                onChange={(event) => update('expectedReturn', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-sm tw-text-ink tw-border-field"
              />
            </Form.Group>
          </div>
        </Card>

        <Card title="Backup & cache">
          <div className="tw-space-y-5">
            <div className="tw-space-y-2.5">
              <div className="tw-text-sm tw-font-medium tw-text-ink">Download store backup</div>
              <p className="tw-m-0 tw-text-sm tw-text-muted">
                Save a copy of your pages, menus, theme, locations, and store settings to your computer.
              </p>
              <Button type="button" variant="brandOutline" onClick={handleDownloadBackup}>
                <Icon name="download" size={15} /> Download backup (.json)
              </Button>
            </div>

            <div className="tw-space-y-2.5 tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-4">
              <Form.Group controlId="tools-backup-restore">
                <Form.Label className="tw-text-sm tw-font-medium">Restore from backup</Form.Label>
                <Form.Control
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleBackupFile}
                  className="tw-bg-page tw-text-sm tw-text-ink tw-border-field"
                />
              </Form.Group>

              {pendingBackup && (
                <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-3 tw-text-sm">
                  <span>
                    Ready to restore {pendingBackup.restoredKeys} module(s) from {backupFileName}.
                  </span>
                  <Button
                    type="button"
                    variant="primary"
                    disabled={restoring}
                    onClick={handleRestore}
                  >
                    {restoring ? 'Restoring…' : 'Restore now'}
                  </Button>
                </div>
              )}
            </div>

            <div className="tw-space-y-2.5 tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-4">
              <div className="tw-text-sm tw-font-medium tw-text-ink">Clear temporary cache</div>
              <p className="tw-m-0 tw-text-sm tw-text-muted">
                Clears temporary browser session data without deleting products, orders, or pages.
              </p>
              <Button type="button" variant="ghost" onClick={handleClearCache}>
                Clear cache
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </Form>
  );
}

export default function MaintenanceBackupPage() {
  const { data, error, reload } = useResource(getMaintenanceConfig, NO_PARAMS);

  if (error) {
    return <LoadError message="Unable to load maintenance settings." onRetry={reload} />;
  }
  if (!data) {
    return <LoadingBlock label="Loading maintenance settings" className="tw-h-64" />;
  }

  return (
    <MaintenanceForm
      key={data.updatedAt || 'maintenance-form'}
      initialConfig={data}
      onSaved={reload}
    />
  );
}
