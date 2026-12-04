import { useState } from 'react';
import { Modal } from 'react-bootstrap';
import Button from '../../../components/ui/Button';
import {
  LOCATION_STATUS_LABELS,
  parsePinPatterns,
  validateCityForm,
} from '../locationUtils';

function CityInnerForm({
  initial,
  countries,
  states,
  defaultCountryId,
  defaultStateId,
  busy,
  serverError,
  onSave,
  onCancel,
}) {
  const isEditing = Boolean(initial?.id);
  const initialCountryId = initial?.countryId ?? defaultCountryId ?? countries[0]?.id ?? '';
  const [countryId, setCountryId] = useState(initialCountryId);

  const statesForCountry = states.filter((s) => s.countryId === countryId);
  const [stateId, setStateId] = useState(
    initial?.stateId ?? defaultStateId ?? statesForCountry[0]?.id ?? '',
  );
  const [name, setName] = useState(initial?.name ?? '');
  const [pinInput, setPinInput] = useState((initial?.pinPatterns ?? []).join(', '));
  const [deliveryDays, setDeliveryDays] = useState(initial?.deliveryDays ?? '2-4 business days');
  const [shippingFee, setShippingFee] = useState(initial?.shippingFee ?? 0);
  const [codAvailable, setCodAvailable] = useState(
    initial ? Boolean(initial.codAvailable) : true,
  );
  const [status, setStatus] = useState(initial?.status ?? 'active');
  const [errors, setErrors] = useState({});

  const handleCountryChange = (nextCountryId) => {
    setCountryId(nextCountryId);
    const matching = states.filter((s) => s.countryId === nextCountryId);
    setStateId(matching[0]?.id || '');
    if (errors.countryId) setErrors((prev) => ({ ...prev, countryId: undefined }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    const payload = {
      countryId,
      stateId,
      name: name.trim(),
      pinPatterns: parsePinPatterns(pinInput),
      deliveryDays: deliveryDays.trim(),
      shippingFee: Number(shippingFee),
      codAvailable,
      status,
    };
    const nextErrors = validateCityForm(payload);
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
          {isEditing ? `Edit ${initial.name}` : 'Add Deliverable City'}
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

        <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
          <div>
            <label htmlFor="loc-city-country" className="form-label tw-text-sm tw-font-medium">
              Country <span className="tw-text-[var(--c-danger-ink)]">*</span>
            </label>
            <select
              id="loc-city-country"
              className={`form-select tw-h-11 ${errors.countryId ? 'is-invalid' : ''}`}
              value={countryId}
              onChange={(event) => handleCountryChange(event.target.value)}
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

          <div>
            <label htmlFor="loc-city-state" className="form-label tw-text-sm tw-font-medium">
              State / Region <span className="tw-text-[var(--c-danger-ink)]">*</span>
            </label>
            <select
              id="loc-city-state"
              className={`form-select tw-h-11 ${errors.stateId ? 'is-invalid' : ''}`}
              value={stateId}
              onChange={(event) => {
                setStateId(event.target.value);
                if (errors.stateId) setErrors((prev) => ({ ...prev, stateId: undefined }));
              }}
            >
              <option value="">Select state…</option>
              {statesForCountry.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {errors.stateId && <div className="invalid-feedback">{errors.stateId}</div>}
          </div>
        </div>

        <div>
          <label htmlFor="loc-city-name" className="form-label tw-text-sm tw-font-medium">
            City name <span className="tw-text-[var(--c-danger-ink)]">*</span>
          </label>
          <input
            id="loc-city-name"
            className={`form-control tw-h-11 ${errors.name ? 'is-invalid' : ''}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            }}
            placeholder="e.g., Mumbai, Jaipur, Dubai"
          />
          {errors.name && <div className="invalid-feedback">{errors.name}</div>}
        </div>

        <div>
          <label htmlFor="loc-city-pins" className="form-label tw-text-sm tw-font-medium">
            PIN / Postal code prefixes or ranges
          </label>
          <input
            id="loc-city-pins"
            className="form-control tw-h-11 tw-font-mono tw-text-sm"
            value={pinInput}
            onChange={(event) => setPinInput(event.target.value)}
            placeholder="e.g., 400001-400104, 401*"
          />
          <div className="tw-mt-1 tw-text-xs tw-text-muted">
            Supports ranges (<span className="tw-font-mono">400001-400104</span>), wildcards (
            <span className="tw-font-mono">401*</span>), or exact codes separated by commas.
          </div>
        </div>

        <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-3">
          <div>
            <label htmlFor="loc-city-days" className="form-label tw-text-sm tw-font-medium">
              Delivery ETA <span className="tw-text-[var(--c-danger-ink)]">*</span>
            </label>
            <input
              id="loc-city-days"
              className={`form-control tw-h-11 ${errors.deliveryDays ? 'is-invalid' : ''}`}
              value={deliveryDays}
              onChange={(event) => {
                setDeliveryDays(event.target.value);
                if (errors.deliveryDays) setErrors((prev) => ({ ...prev, deliveryDays: undefined }));
              }}
              placeholder="2-4 business days"
            />
            {errors.deliveryDays && <div className="invalid-feedback">{errors.deliveryDays}</div>}
          </div>

          <div>
            <label htmlFor="loc-city-fee" className="form-label tw-text-sm tw-font-medium">
              Shipping fee
            </label>
            <input
              id="loc-city-fee"
              type="number"
              min={0}
              className={`form-control tw-h-11 tw-tabular-nums ${errors.shippingFee ? 'is-invalid' : ''}`}
              value={shippingFee}
              onChange={(event) => {
                setShippingFee(event.target.value);
                if (errors.shippingFee) setErrors((prev) => ({ ...prev, shippingFee: undefined }));
              }}
            />
            {errors.shippingFee && <div className="invalid-feedback">{errors.shippingFee}</div>}
          </div>

          <div>
            <label htmlFor="loc-city-status" className="form-label tw-text-sm tw-font-medium">
              Status
            </label>
            <select
              id="loc-city-status"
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
        </div>

        <div className="form-check form-switch tw-m-0">
          <input
            id="loc-city-cod"
            type="checkbox"
            className="form-check-input"
            checked={codAvailable}
            onChange={(event) => setCodAvailable(event.target.checked)}
          />
          <label htmlFor="loc-city-cod" className="form-check-label tw-text-sm">
            Allow Cash on Delivery (COD) for this city
          </label>
        </div>
      </Modal.Body>

      <Modal.Footer className="tw-border-t tw-border-solid tw-border-hair">
        <Button variant="ghost" type="button" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={busy}>
          {busy ? 'Saving…' : isEditing ? 'Save Changes' : 'Add City'}
        </Button>
      </Modal.Footer>
    </form>
  );
}

export default function CityFormModal({
  show,
  city,
  countries = [],
  states = [],
  defaultCountryId = '',
  defaultStateId = '',
  busy = false,
  serverError = '',
  onSave,
  onCancel,
}) {
  return (
    <Modal show={show} onHide={busy ? undefined : onCancel} size="lg" centered>
      {show && (
        <CityInnerForm
          key={city?.id || 'new-city'}
          initial={city}
          countries={countries}
          states={states}
          defaultCountryId={defaultCountryId}
          defaultStateId={defaultStateId}
          busy={busy}
          serverError={serverError}
          onSave={onSave}
          onCancel={onCancel}
        />
      )}
    </Modal>
  );
}
