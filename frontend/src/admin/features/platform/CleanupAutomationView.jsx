import { useState } from 'react';
import Form from 'react-bootstrap/Form';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { LoadError, LoadingBlock } from '../../components/ui/AsyncState';
import { useResource } from '../../hooks/useResource';
import {
  getAutomationConfig,
  runCleanupTask,
  updateAutomationConfig,
} from '../../services/api/platform';
import { emptyMediaTrash } from '../../services/api/media';
import { formatBytes, formatDateTime } from './platformUtils';

function AutomationForm({ initialConfig, onSaved }) {
  const [form, setForm] = useState(initialConfig);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setNotice(null);
    try {
      const saved = await updateAutomationConfig(form);
      setForm(saved);
      setNotice({ tone: 'success', text: 'Automation & retention rules saved.' });
      onSaved();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to save automation rules.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Scheduled Housekeeping Policies">
      <Form onSubmit={handleSubmit} className="tw-flex tw-flex-col tw-gap-4">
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

        <div className="tw-flex tw-flex-col tw-gap-3">
          <Form.Check
            type="switch"
            id="auto-abandoned-cart"
            label="Send abandoned cart reminder emails automatically"
            checked={Boolean(form.abandonedCartReminder)}
            onChange={(e) => setForm((prev) => ({ ...prev, abandonedCartReminder: e.target.checked }))}
            className="tw-text-sm"
          />

          <Form.Check
            type="switch"
            id="auto-low-stock"
            label="Send daily low-stock inventory digest to store admins"
            checked={Boolean(form.dailyLowStockDigest)}
            onChange={(e) => setForm((prev) => ({ ...prev, dailyLowStockDigest: e.target.checked }))}
            className="tw-text-sm"
          />
        </div>

        <div className="tw-grid tw-grid-cols-1 tw-gap-4 md:tw-grid-cols-3">
          <Form.Group controlId="abandoned-hours">
            <Form.Label className="tw-text-sm tw-font-medium">Cart reminder delay (hours)</Form.Label>
            <Form.Control
              type="number"
              min={1}
              max={72}
              value={form.abandonedCartHours}
              onChange={(e) => setForm((prev) => ({ ...prev, abandonedCartHours: e.target.value }))}
              className="tw-h-11 tw-bg-page tw-text-sm tw-tabular-nums tw-text-ink tw-border-field"
            />
          </Form.Group>

          <Form.Group controlId="purge-logs-days">
            <Form.Label className="tw-text-sm tw-font-medium">Keep activity logs (days)</Form.Label>
            <Form.Control
              type="number"
              min={7}
              max={365}
              value={form.autoPurgeLogsDays}
              onChange={(e) => setForm((prev) => ({ ...prev, autoPurgeLogsDays: e.target.value }))}
              className="tw-h-11 tw-bg-page tw-text-sm tw-tabular-nums tw-text-ink tw-border-field"
            />
          </Form.Group>

          <Form.Group controlId="empty-trash-days">
            <Form.Label className="tw-text-sm tw-font-medium">Auto-empty media trash (days)</Form.Label>
            <Form.Control
              type="number"
              min={7}
              max={90}
              value={form.autoEmptyMediaTrashDays}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, autoEmptyMediaTrashDays: e.target.value }))
              }
              className="tw-h-11 tw-bg-page tw-text-sm tw-tabular-nums tw-text-ink tw-border-field"
            />
          </Form.Group>
        </div>

        <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2 tw-pt-1">
          <span className="tw-text-xs tw-tabular-nums tw-text-muted">
            Last manual cleanup: {formatDateTime(form.lastCleanupAt)}
          </span>
          <Button type="submit" variant="primary" loading={saving}>
            Save policies
          </Button>
        </div>
      </Form>
    </Card>
  );
}

export default function CleanupAutomationView() {
  const { data, error, reload } = useResource(getAutomationConfig, null);
  const [confirmTask, setConfirmTask] = useState('');
  const [busyTask, setBusyTask] = useState('');
  const [notice, setNotice] = useState(null);

  const executeTask = async (task) => {
    if (busyTask) return;
    setBusyTask(task);
    setNotice(null);
    try {
      if (task === 'media-trash') {
        await emptyMediaTrash();
        setNotice({ tone: 'success', text: 'Media library trash emptied.' });
      } else {
        const result = await runCleanupTask(task);
        setNotice({ tone: 'success', text: result.message });
      }
      setConfirmTask('');
      reload();
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Cleanup task failed.' });
    } finally {
      setBusyTask('');
    }
  };

  if (error) return <LoadError message="Unable to load cleanup settings." onRetry={reload} />;
  if (!data) return <LoadingBlock label="Loading cleanup tools" className="tw-h-56" />;

  const tasks = [
    {
      id: 'media-trash',
      title: 'Empty Media Library Trash',
      description: 'Permanently delete trashed media files and revoke unused object URLs.',
      meta: 'Reclaims local storage',
      destructive: true,
    },
    {
      id: 'logs',
      title: 'Purge Activity Logs',
      description: 'Remove all stored audit trail entries from browser storage.',
      meta: `${data.activityLogCount} recorded entries`,
      destructive: true,
    },
    {
      id: 'session',
      title: 'Clear Temporary Session State',
      description: 'Clear temporary session storage used by filters and draft views.',
      meta: `Local storage: ${formatBytes(data.storage.totalBytes)}`,
      destructive: false,
    },
  ];

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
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

      <Card title="Manual Cleanup Tasks">
        <div className="tw-divide-y tw-divide-[var(--c-hair)]">
          {tasks.map((task) => (
            <div
              key={task.id}
              className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-py-4 first:tw-pt-0 last:tw-pb-0"
            >
              <div className="tw-min-w-0 tw-flex-1">
                <div className="tw-text-sm tw-font-semibold tw-text-ink">{task.title}</div>
                <p className="tw-m-0 tw-mt-0.5 tw-text-sm tw-text-muted">{task.description}</p>
                <div className="tw-mt-1 tw-text-xs tw-tabular-nums tw-text-muted">{task.meta}</div>
              </div>

              <div className="tw-flex tw-items-center tw-gap-2">
                {confirmTask === task.id ? (
                  <>
                    <Button
                      type="button"
                      variant={task.destructive ? 'danger' : 'primary'}
                      loading={busyTask === task.id}
                      onClick={() => executeTask(task.id)}
                    >
                      Confirm run
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={Boolean(busyTask)}
                      onClick={() => setConfirmTask('')}
                    >
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="brandOutline"
                    disabled={Boolean(busyTask)}
                    onClick={() => setConfirmTask(task.id)}
                  >
                    Run cleanup
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <AutomationForm
        key={data.automation.lastCleanupAt || 'default'}
        initialConfig={data.automation}
        onSaved={reload}
      />
    </div>
  );
}
