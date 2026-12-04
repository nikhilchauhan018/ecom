import { useState } from 'react';
import { Modal } from 'react-bootstrap';
import Button from '../../../components/ui/Button';
import {
  LOCATION_STATUS_LABELS,
  normalizeCode,
  validateCountryForm,
} from '../locationUtils';

function CountryInnerForm({ initial, busy, serverError, onSave, onCancel }) {
  const isEditing = Boolean(initial?.id);
  const [name, setName] = useState(initial?.name ?? '');
  const [code, setCode] = useState(initial?.code ?? '');
  const [phoneCode, setPhoneCode] = useState(initial?.phoneCode ?? '+');
  const [currency, setCurrency] = useState(initial?.currency ?? 'INR');
  const [status, setStatus] = useState(initial?.status ?? 'active');
  const [errors, setErrors] = useState({});

  const handleSubmit = (event) => {
    event.preventDefault();
    const payload = {
      name: name.trim(),
      code: normalizeCode(code, 2),
      phoneCode: phoneCode.trim(),
      currency: normalizeCode(currency, 4),
      status,
    };
    const nextErrors = validateCountryForm(payload);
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
          {isEditing ? `Edit ${initial.name}` : 'Add Country'}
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
          <label htmlFor="loc-country-name" className="form-label tw-text-sm tw-font-medium">
            Country name <span className="tw-text-[var(--c-danger-ink)]">*</span>
          </label>
          <input
            id="loc-country-name"
            className={`form-control tw-h-11 ${errors.name ? 'is-invalid' : ''}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder="e.g., India, Singapore, Canada"
          />
          {errors.name && <div className="invalid-feedback">{errors.name}</div>}
        </div>

        <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-3">
          <div>
            <label htmlFor="loc-country-code" className="form-label tw-text-sm tw-font-medium">
              ISO code <span className="tw-text-[var(--c-danger-ink)]">*</span>
            </label>
            <input
              id="loc-country-code"
              className={`form-control tw-h-11 tw-font-mono tw-uppercase ${errors.code ? 'is-invalid' : ''}`}
              value={code}
              onChange={(event) => {
                setCode(event.target.value);
                if (errors.code) setErrors((prev) => ({ ...prev, code: undefined }));
              }}
              placeholder="IN"
              maxLength={2}
            />
            {errors.code && <div className="invalid-feedback">{errors.code}</div>}
          </div>

          <div>
            <label htmlFor="loc-country-phone" className="form-label tw-text-sm tw-font-medium">
              Dial code <span className="tw-text-[var(--c-danger-ink)]">*</span>
            </label>
            <input
              id="loc-country-phone"
              className={`form-control tw-h-11 tw-font-mono ${errors.phoneCode ? 'is-invalid' : ''}`}
              value={phoneCode}
              onChange={(event) => {
                setPhoneCode(event.target.value);
                if (errors.phoneCode) setErrors((prev) => ({ ...prev, phoneCode: undefined }));
              }}
              placeholder="+91"
              maxLength={8}
            />
            {errors.phoneCode && <div className="invalid-feedback">{errors.phoneCode}</div>}
          </div>

          <div>
            <label htmlFor="loc-country-currency" className="form-label tw-text-sm tw-font-medium">
              Currency
            </label>
            <input
              id="loc-country-currency"
              className="form-control tw-h-11 tw-font-mono tw-uppercase"
              value={currency}
              onChange={(event) => setCurrency(event.target.value)}
              placeholder="INR"
              maxLength={4}
            />
          </div>
        </div>

        <div>
          <label htmlFor="loc-country-status" className="form-label tw-text-sm tw-font-medium">
            Delivery availability
          </label>
          <select
            id="loc-country-status"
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
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            Setting a country to &ldquo;Coming Soon&rdquo; immediately shows the Coming Soon banner for shoppers in that country.
          </div>
        </div>
      </Modal.Body>

      <Modal.Footer className="tw-border-t tw-border-solid tw-border-hair">
        <Button variant="ghost" type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : isEditing ? 'Save Changes' : 'Add Country'}
        </Button>
      </Modal.Footer>
    </form>
  );
}

export default function CountryFormModal({
  show,
  country,
  busy = false,
  serverError = '',
  onSave,
  onCancel,
}) {
  return (
    <Modal show={show} onHide={busy ? undefined : onCancel} centered>
      {show && (
        <CountryInnerForm
          key={country?.id || 'new-country'}
          initial={country}
          busy={busy}
          serverError={serverError}
          onSave={onSave}
          onCancel={onCancel}
        />
      )}
    </Modal>
  );
}
