import { useState } from 'react';
import Modal from 'react-bootstrap/Modal';
import Form from 'react-bootstrap/Form';
import Button from '../../../components/ui/Button';

const DASHBOARD_WIDGET_OPTIONS = [
  { key: 'tiles', label: 'KPI Stat Tiles', desc: 'Gross revenue, orders, returning buyers, pending reviews' },
  { key: 'salesByDay', label: 'Sales by Day', desc: '7-day revenue bar chart' },
  { key: 'todo', label: 'To-Do Queue', desc: 'Orders to pack, COD confirmations, returns, reviews' },
  { key: 'recentOrders', label: 'Recent Orders', desc: 'Latest 5 orders table' },
  { key: 'activity', label: 'Activity Logs', desc: 'Recent admin & system audit entries' },
  { key: 'notifications', label: 'Notifications', desc: 'Operational store alerts' },
  { key: 'topCategories', label: 'Top Categories', desc: 'Revenue share by product category' },
  { key: 'modules', label: 'Admin Modules Guide', desc: 'Overview cards for platform sections' },
  { key: 'security', label: 'Security Overview', desc: 'Access controls, protection status & audit feed' },
];

export default function ManageWidgetsModal({
  show,
  hiddenWidgets,
  saving,
  error,
  onClose,
  onSave,
}) {
  const [draftHidden, setDraftHidden] = useState(hiddenWidgets || []);

  const handleEnter = () => {
    setDraftHidden(hiddenWidgets || []);
  };

  const toggleWidget = (key) => {
    setDraftHidden((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleSave = () => {
    onSave(draftHidden);
  };

  return (
    <Modal show={show} onHide={onClose} onEnter={handleEnter} centered>
      <Modal.Header closeButton>
        <Modal.Title className="tw-text-base tw-font-semibold tw-text-ink">
          Manage dashboard widgets
        </Modal.Title>
      </Modal.Header>
      <Modal.Body className="tw-space-y-2">
        <p className="tw-m-0 tw-mb-3 tw-text-xs tw-text-muted">
          Choose which sections appear on your dashboard. Preferences are saved per admin account.
        </p>

        {error && (
          <div
            role="alert"
            className="tw-mb-3 tw-rounded-lg tw-border tw-border-solid tw-border-[#f5c2c0] tw-bg-[#fef2f2] tw-px-3 tw-py-2 tw-text-xs tw-text-[#991b1b]"
          >
            {error}
          </div>
        )}

        <div className="tw-divide-y tw-divide-hair">
          {DASHBOARD_WIDGET_OPTIONS.map((widget) => {
            const visible = !draftHidden.includes(widget.key);
            return (
              <label
                key={widget.key}
                htmlFor={`widget-toggle-${widget.key}`}
                className="tw-flex tw-cursor-pointer tw-items-center tw-justify-between tw-gap-3 tw-py-2.5"
              >
                <span className="tw-min-w-0">
                  <span className="tw-block tw-text-sm tw-font-medium tw-text-ink">
                    {widget.label}
                  </span>
                  <span className="tw-block tw-text-xs tw-text-muted">{widget.desc}</span>
                </span>
                <Form.Check
                  id={`widget-toggle-${widget.key}`}
                  type="switch"
                  checked={visible}
                  onChange={() => toggleWidget(widget.key)}
                  aria-label={`Toggle ${widget.label}`}
                />
              </label>
            );
          })}
        </div>
      </Modal.Body>
      <Modal.Footer className="tw-flex tw-items-center tw-justify-between">
        <button
          type="button"
          onClick={() => setDraftHidden([])}
          disabled={saving || draftHidden.length === 0}
          className="tw-cursor-pointer tw-border-0 tw-bg-transparent tw-text-xs tw-font-medium tw-text-muted hover:tw-text-ink disabled:tw-opacity-40"
        >
          Show all
        </button>
        <div className="tw-flex tw-items-center tw-gap-2">
          <Button variant="brandOutline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save layout'}
          </Button>
        </div>
      </Modal.Footer>
    </Modal>
  );
}
