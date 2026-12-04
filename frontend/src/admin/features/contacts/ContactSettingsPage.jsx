import { useEffect, useState } from 'react';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import { getContactSettings, updateContactSettings } from '../../services/api/contacts';
import { validateContactSettings } from './contactUtils';

export default function ContactSettingsPage() {
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    let active = true;
    getContactSettings()
      .then((data) => {
        if (active) setForm(data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (notice) setNotice(null);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form || saving) return;
    const validationError = validateContactSettings(form);
    if (validationError) {
      setNotice({ tone: 'error', text: validationError });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const updated = await updateContactSettings(form);
      setForm(updated);
      setNotice({ tone: 'success', text: 'Store contact details and auto-reply settings saved.' });
    } catch (saveError) {
      setNotice({ tone: 'error', text: saveError.message || 'Unable to save settings.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading || !form) {
    return (
      <Card>
        <div role="status" aria-label="Loading contact settings" className="tw-h-56 tw-animate-pulse tw-rounded tw-bg-page" />
      </Card>
    );
  }

  return (
    <Form onSubmit={handleSubmit} className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb items={[
            { label: 'Dashboard', to: '/ecommerce' },
            { label: 'Contact', to: '/ecommerce/contacts' },
            { label: 'Contact Settings' },
          ]} />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Contact Settings</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Configure your single-vendor store support channels, business hours, and automatic acknowledgement reply.
          </p>
        </div>
        <Button type="submit" variant="primary" loading={saving}>Save settings</Button>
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

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
        <Card title="Public support channels">
          <div className="tw-space-y-4">
            <Form.Group controlId="cs-email">
              <Form.Label className="tw-text-sm tw-font-medium">Support email</Form.Label>
              <Form.Control
                type="email"
                required
                value={form.supportEmail}
                onChange={(event) => update('supportEmail', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="cs-phone">
                <Form.Label className="tw-text-sm tw-font-medium">Support phone</Form.Label>
                <Form.Control
                  required
                  value={form.phone}
                  onChange={(event) => update('phone', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="cs-whatsapp">
                <Form.Label className="tw-text-sm tw-font-medium">WhatsApp number (optional)</Form.Label>
                <Form.Control
                  value={form.whatsapp}
                  onChange={(event) => update('whatsapp', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>
            </div>

            <div className="tw-grid tw-grid-cols-1 tw-gap-4 sm:tw-grid-cols-2">
              <Form.Group controlId="cs-hours">
                <Form.Label className="tw-text-sm tw-font-medium">Business hours</Form.Label>
                <Form.Control
                  value={form.businessHours}
                  onChange={(event) => update('businessHours', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId="cs-sla">
                <Form.Label className="tw-text-sm tw-font-medium">Expected response time</Form.Label>
                <Form.Control
                  value={form.responseSla}
                  onChange={(event) => update('responseSla', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
                />
              </Form.Group>
            </div>

            <Form.Group controlId="cs-address">
              <Form.Label className="tw-text-sm tw-font-medium">Store / Return address</Form.Label>
              <Form.Control
                as="textarea"
                rows={2}
                value={form.address}
                onChange={(event) => update('address', event.target.value)}
                className="tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>
          </div>
        </Card>

        <Card title="Auto-reply acknowledgement">
          <div className="tw-space-y-4">
            <Form.Check
              type="switch"
              id="cs-autoreply"
              label="Send automatic confirmation email when a customer submits the Contact Us form"
              checked={form.autoReplyEnabled}
              onChange={(event) => update('autoReplyEnabled', event.target.checked)}
            />

            <Form.Group controlId="cs-autoreply-msg">
              <Form.Label className="tw-text-sm tw-font-medium">Auto-reply message</Form.Label>
              <Form.Control
                as="textarea"
                rows={5}
                disabled={!form.autoReplyEnabled}
                value={form.autoReplyMessage}
                onChange={(event) => update('autoReplyMessage', event.target.value)}
                className="tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>
          </div>
        </Card>
      </div>
    </Form>
  );
}
