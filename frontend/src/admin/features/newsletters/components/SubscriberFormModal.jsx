import { useState } from 'react';
import { Modal } from 'react-bootstrap';
import Button from '../../../components/ui/Button';
import {
  normalizeTags,
  SUBSCRIBER_SOURCES,
  SUBSCRIBER_STATUS_LABELS,
  validateSubscriberForm,
} from '../newsletterUtils';

function SubscriberInnerForm({ initial, busy, serverError, onSave, onCancel }) {
  const isEditing = Boolean(initial?.id);
  const [email, setEmail] = useState(initial?.email ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [status, setStatus] = useState(initial?.status ?? 'subscribed');
  const [source, setSource] = useState(initial?.source ?? 'manual_import');
  const [tagsInput, setTagsInput] = useState((initial?.tags ?? []).join(', '));
  const [errors, setErrors] = useState({});

  const handleSubmit = (event) => {
    event.preventDefault();
    const payload = {
      email: email.trim().toLowerCase(),
      name: name.trim(),
      status,
      source,
      tags: normalizeTags(tagsInput),
    };
    const nextErrors = validateSubscriberForm(payload);
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    onSave(payload);
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <Modal.Header closeButton={!busy} className="tw-border-b tw-border-solid tw-border-hair">
        <Modal.Title className="tw-text-base tw-font-semibold">
          {isEditing ? 'Edit Subscriber' : 'Add Subscriber'}
        </Modal.Title>
      </Modal.Header>

      <Modal.Body className="tw-flex tw-flex-col tw-gap-4">
        {serverError && (
          <div
            role="alert"
            className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]"
          >
            {serverError}
          </div>
        )}

        <div>
          <label htmlFor="sub-email" className="form-label tw-text-sm tw-font-medium">
            Email address <span className="tw-text-[var(--c-danger-ink)]">*</span>
          </label>
          <input
            id="sub-email"
            type="email"
            className={`form-control tw-h-11 ${errors.email ? 'is-invalid' : ''}`}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (errors.email) setErrors((prev) => ({ ...prev, email: undefined }));
            }}
            placeholder="customer@example.com"
          />
          {errors.email && <div className="invalid-feedback">{errors.email}</div>}
        </div>

        <div>
          <label htmlFor="sub-name" className="form-label tw-text-sm tw-font-medium">
            Full name
          </label>
          <input
            id="sub-name"
            className={`form-control tw-h-11 ${errors.name ? 'is-invalid' : ''}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder="Optional subscriber name"
            maxLength={80}
          />
          {errors.name && <div className="invalid-feedback">{errors.name}</div>}
        </div>

        <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
          <div>
            <label htmlFor="sub-status" className="form-label tw-text-sm tw-font-medium">
              Status
            </label>
            <select
              id="sub-status"
              className="form-select tw-h-11"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              {Object.entries(SUBSCRIBER_STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sub-source" className="form-label tw-text-sm tw-font-medium">
              Signup source
            </label>
            <select
              id="sub-source"
              className="form-select tw-h-11"
              value={source}
              onChange={(event) => setSource(event.target.value)}
            >
              {SUBSCRIBER_SOURCES.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="sub-tags" className="form-label tw-text-sm tw-font-medium">
            Segment tags
          </label>
          <input
            id="sub-tags"
            className="form-control tw-h-11"
            value={tagsInput}
            onChange={(event) => setTagsInput(event.target.value)}
            placeholder="vip, repeat, winter-drop"
          />
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            Separate tags with commas (up to 6). Use <span className="tw-font-mono">vip</span> or{' '}
            <span className="tw-font-mono">repeat</span> to match VIP campaigns.
          </div>
        </div>
      </Modal.Body>

      <Modal.Footer className="tw-border-t tw-border-solid tw-border-hair">
        <Button variant="ghost" type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : isEditing ? 'Save Changes' : 'Add Subscriber'}
        </Button>
      </Modal.Footer>
    </form>
  );
}

export default function SubscriberFormModal({
  show,
  subscriber,
  busy = false,
  serverError = '',
  onSave,
  onCancel,
}) {
  return (
    <Modal show={show} onHide={busy ? undefined : onCancel} centered>
      {show && (
        <SubscriberInnerForm
          key={subscriber?.id || 'new-sub'}
          initial={subscriber}
          busy={busy}
          serverError={serverError}
          onSave={onSave}
          onCancel={onCancel}
        />
      )}
    </Modal>
  );
}
