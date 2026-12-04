import { useState } from 'react';
import { Modal } from 'react-bootstrap';
import Button from '../../../components/ui/Button';
import {
  LOCATION_STATUS_LABELS,
  normalizeCode,
  validateStateForm,
} from '../locationUtils';

function StateInnerForm({ initial, countries, defaultCountryId, busy, serverError, onSave, onCancel }) {
  const isEditing = Boolean(initial?.id);
  const [countryId, setCountryId] = useState(
    initial?.countryId ?? defaultCountryId ?? countries[0]?.id ?? '',
  );
  const [name, setName] = useState(initial?.name ?? '');
  const [code, setCode] = useState(initial?.code ?? '');
  const [status, setStatus] = useState(initial?.status ?? 'active');
  const [errors, setErrors] = useState({});

  const handleSubmit = (event) => {
    event.preventDefault();
    const payload = {
      countryId,
      name: name.trim(),
      code: normalizeCode(code, 6),
      status,
    };
    const nextErrors = validateStateForm(payload);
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
          {isEditing ? `Edit ${initial.name}` : 'Add State / Region'}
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
          <label htmlFor="loc-state-country" className="form-label tw-text-sm tw-font-medium">
            Country <span className="tw-text-[var(--c-danger-ink)]">*</span>
          </label>
          <select
            id="loc-state-country"
            className={`form-select tw-h-11 ${errors.countryId ? 'is-invalid' : ''}`}
            value={countryId}
            onChange={(event) => {
              setCountryId(event.target.value);
              if (errors.countryId) setErrors((prev) => ({ ...prev, countryId: undefined }));
            }}
          >
            <option value="">Select country…</option>
            {countries.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.code})
              </option>
            ))}
          </select>
          {errors.countryId && <div className="invalid-feedback">{errors.countryId}</div>}
        </div>

        <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-3">
          <div className="sm:tw-col-span-2">
            <label htmlFor="loc-state-name" className="form-label tw-text-sm tw-font-medium">
              State / Province name <span className="tw-text-[var(--c-danger-ink)]">*</span>
            </label>
            <input
              id="loc-state-name"
              className={`form-control tw-h-11 ${errors.name ? 'is-invalid' : ''}`}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder="e.g., Maharashtra, Gujarat, California"
            />
            {errors.name && <div className="invalid-feedback">{errors.name}</div>}
          </div>

          <div>
            <label htmlFor="loc-state-code" className="form-label tw-text-sm tw-font-medium">
              Code <span className="tw-text-[var(--c-danger-ink)]">*</span>
            </label>
            <input
              id="loc-state-code"
              className={`form-control tw-h-11 tw-font-mono tw-uppercase ${errors.code ? 'is-invalid' : ''}`}
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                if (errors.code) setErrors((prev) => ({ ...prev, code: undefined }));
              }}
              placeholder="MH"
              maxLength={6}
            />
            {errors.code && <div className="invalid-feedback">{errors.code}</div>}
          </div>
        </div>

        <div>
          <label htmlFor="loc-state-status" className="form-label tw-text-sm tw-font-medium">
            Delivery availability
          </label>
          <select
            id="loc-state-status"
            className="form-select tw-h-11"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            {Object.entries(LOCATION_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </Modal.Body>

      <Modal.Footer className="tw-border-t tw-border-solid tw-border-hair">
        <Button variant="ghost" type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : isEditing ? 'Save Changes' : 'Add State'}
        </Button>
      </Modal.Footer>
    </form>
  );
}

export default function StateFormModal({
  show,
  stateItem,
  countries = [],
  defaultCountryId = '',
  busy = false,
  serverError = '',
  onSave,
  onCancel,
}) {
  return (
    <Modal show={show} onHide={busy ? undefined : onCancel} centered>
      {show && (
        <StateInnerForm
          key={stateItem?.id || 'new-state'}
          initial={stateItem}
          countries={countries}
          defaultCountryId={defaultCountryId}
          busy={busy}
          serverError={serverError}
          onSave={onSave}
          onCancel={onCancel}
        />
      )}
    </Modal>
  );
}
