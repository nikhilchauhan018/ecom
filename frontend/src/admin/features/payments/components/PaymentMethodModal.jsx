import { useState } from 'react';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';
import Button from '../../../components/ui/Button';
import { normalizeMethodCode, PAYMENT_METHOD_TYPES } from '../paymentUtils';

const CURRENCY_OPTIONS = ['INR', 'USD', 'EUR', 'GBP', 'AED'];

function buildInitialForm(method) {
  if (!method) {
    return {
      name: '',
      code: '',
      provider: '',
      type: 'online',
      mode: 'sandbox',
      description: '',
      feePercent: '0',
      fixedFee: '0',
      minAmount: '0',
      maxAmount: '100000',
      settlementDays: '1-2 business days',
      currencies: ['INR'],
      instructions: '',
      enabled: true,
      isDefault: false,
      webhookUrl: '',
      bankName: '',
      accountName: '',
      ifscCode: '',
      merchantVpa: '',
    };
  }
  return {
    name: method.name ?? '',
    code: method.code ?? '',
    provider: method.provider ?? '',
    type: method.type ?? 'online',
    mode: method.mode ?? 'live',
    description: method.description ?? '',
    feePercent: String(method.feePercent ?? 0),
    fixedFee: String(method.fixedFee ?? 0),
    minAmount: String(method.minAmount ?? 0),
    maxAmount: String(method.maxAmount ?? 0),
    settlementDays: method.settlementDays ?? '',
    currencies: method.currencies?.length ? [...method.currencies] : ['INR'],
    instructions: method.instructions ?? '',
    enabled: Boolean(method.enabled),
    isDefault: Boolean(method.isDefault),
    webhookUrl: method.config?.webhookUrl ?? '',
    bankName: method.config?.bankName ?? '',
    accountName: method.config?.accountName ?? '',
    ifscCode: method.config?.ifscCode ?? '',
    merchantVpa: method.config?.merchantVpa ?? '',
  };
}

export default function PaymentMethodModal({ show, method, busy = false, onSave, onClose }) {
  const isEdit = Boolean(method);
  const [form, setForm] = useState(() => buildInitialForm(method));
  const [error, setError] = useState('');

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (error) setError('');
  };

  const toggleCurrency = (currency) => {
    setForm((current) => {
      const exists = current.currencies.includes(currency);
      const next = exists
        ? current.currencies.filter((item) => item !== currency)
        : [...current.currencies, currency];
      return { ...current, currencies: next.length ? next : current.currencies };
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) {
      setError('Payment method name is required.');
      return;
    }
    const min = Number(form.minAmount) || 0;
    const max = Number(form.maxAmount) || 0;
    if (max > 0 && min > max) {
      setError('Minimum order amount cannot exceed maximum order amount.');
      return;
    }

    const config = form.type === 'online'
      ? {
          ...(form.webhookUrl.trim() ? { webhookUrl: form.webhookUrl.trim() } : {}),
          ...(form.merchantVpa.trim() ? { merchantVpa: form.merchantVpa.trim() } : {}),
        }
      : {
          ...(form.bankName.trim() ? { bankName: form.bankName.trim() } : {}),
          ...(form.accountName.trim() ? { accountName: form.accountName.trim() } : {}),
          ...(form.ifscCode.trim() ? { ifscCode: form.ifscCode.trim() } : {}),
        };

    try {
      await onSave({
        name,
        code: isEdit ? method.code : normalizeMethodCode(form.code || name),
        provider: form.provider.trim() || name,
        type: form.type,
        mode: form.mode,
        description: form.description.trim(),
        feePercent: Math.max(0, Number(form.feePercent) || 0),
        fixedFee: Math.max(0, Number(form.fixedFee) || 0),
        minAmount: Math.max(0, min),
        maxAmount: Math.max(0, max),
        settlementDays: form.settlementDays.trim() || '1-2 business days',
        currencies: form.currencies,
        instructions: form.instructions.trim(),
        enabled: form.isDefault ? true : form.enabled,
        isDefault: form.isDefault,
        config,
      });
    } catch (saveError) {
      setError(saveError.message || 'Unable to save payment method.');
    }
  };

  return (
    <Modal
      show={show}
      onHide={busy ? undefined : onClose}
      size="lg"
      centered
      contentClassName="tw-bg-card tw-text-ink tw-border tw-border-solid tw-border-line"
    >
      <Form onSubmit={handleSubmit}>
        <Modal.Header closeButton={!busy} className="tw-border-hair">
          <Modal.Title className="tw-text-base tw-font-semibold">
            {isEdit ? `Configure ${method.name}` : 'Add payment method'}
          </Modal.Title>
        </Modal.Header>

        <Modal.Body className="tw-space-y-4">
          <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
            <Form.Group controlId="pm-name">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Display name</Form.Label>
              <Form.Control
                required
                placeholder="e.g. Stripe, Razorpay, Bank Transfer"
                value={form.name}
                onChange={(event) => update('name', event.target.value)}
                className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="pm-provider">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Provider</Form.Label>
              <Form.Control
                placeholder="e.g. Stripe Inc., HDFC Bank"
                value={form.provider}
                onChange={(event) => update('provider', event.target.value)}
                className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
              />
            </Form.Group>

            {!isEdit && (
              <Form.Group controlId="pm-code">
                <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Method code</Form.Label>
                <Form.Control
                  placeholder={normalizeMethodCode(form.name) || 'custom_method'}
                  value={form.code}
                  onChange={(event) => update('code', event.target.value)}
                  className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                />
              </Form.Group>
            )}

            <Form.Group controlId="pm-type">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Method type</Form.Label>
              <Form.Select
                value={form.type}
                onChange={(event) => update('type', event.target.value)}
                className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
              >
                {Object.entries(PAYMENT_METHOD_TYPES).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </Form.Select>
            </Form.Group>

            <Form.Group controlId="pm-mode">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Environment mode</Form.Label>
              <Form.Select
                value={form.mode}
                onChange={(event) => update('mode', event.target.value)}
                className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
              >
                <option value="live">Live</option>
                <option value="sandbox">Sandbox / Test</option>
              </Form.Select>
            </Form.Group>

            <Form.Group controlId="pm-settlement">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Settlement timing</Form.Label>
              <Form.Control
                placeholder="e.g. 1-2 business days"
                value={form.settlementDays}
                onChange={(event) => update('settlementDays', event.target.value)}
                className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
              />
            </Form.Group>
          </div>

          <Form.Group controlId="pm-description">
            <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Short description</Form.Label>
            <Form.Control
              placeholder="Shown to admins and optionally on checkout"
              value={form.description}
              onChange={(event) => update('description', event.target.value)}
              className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
            />
          </Form.Group>

          <div className="tw-grid tw-grid-cols-2 tw-gap-3 sm:tw-grid-cols-4">
            <Form.Group controlId="pm-fee-pct">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Fee (%)</Form.Label>
              <Form.Control
                type="number"
                min="0"
                step="0.1"
                value={form.feePercent}
                onChange={(event) => update('feePercent', event.target.value)}
                className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="pm-fee-fixed">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Fixed fee</Form.Label>
              <Form.Control
                type="number"
                min="0"
                step="1"
                value={form.fixedFee}
                onChange={(event) => update('fixedFee', event.target.value)}
                className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="pm-min">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Min order</Form.Label>
              <Form.Control
                type="number"
                min="0"
                step="1"
                value={form.minAmount}
                onChange={(event) => update('minAmount', event.target.value)}
                className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId="pm-max">
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Max order</Form.Label>
              <Form.Control
                type="number"
                min="0"
                step="1"
                value={form.maxAmount}
                onChange={(event) => update('maxAmount', event.target.value)}
                className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
              />
            </Form.Group>
          </div>

          <div>
            <div className="tw-mb-1.5 tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Supported currencies</div>
            <div className="tw-flex tw-flex-wrap tw-gap-2">
              {CURRENCY_OPTIONS.map((currency) => {
                const active = form.currencies.includes(currency);
                return (
                  <button
                    key={currency}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleCurrency(currency)}
                    className={`tw-rounded-md tw-border tw-border-solid tw-px-3 tw-py-1.5 tw-text-xs tw-font-medium ${
                      active
                        ? 'tw-border-brand tw-bg-brand tw-text-white'
                        : 'tw-border-field tw-bg-page tw-text-ink hover:tw-border-brand'
                    }`}
                  >
                    {currency}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-4">
            <div className="tw-text-xs tw-font-semibold tw-uppercase tw-tracking-wide tw-text-muted">
              {form.type === 'online' ? 'Gateway routing details' : 'Manual settlement details'}
            </div>
            {form.type === 'online' ? (
              <div className="tw-mt-3 tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
                <Form.Group controlId="pm-webhook">
                  <Form.Label className="tw-text-xs tw-text-muted">Webhook endpoint URL</Form.Label>
                  <Form.Control
                    type="url"
                    placeholder="https://api.example.com/webhooks/payments"
                    value={form.webhookUrl}
                    onChange={(event) => update('webhookUrl', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-vpa">
                  <Form.Label className="tw-text-xs tw-text-muted">Merchant VPA / Identifier (optional)</Form.Label>
                  <Form.Control
                    placeholder="e.g. store@icici"
                    value={form.merchantVpa}
                    onChange={(event) => update('merchantVpa', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <p className="tw-m-0 tw-text-xs tw-text-muted sm:tw-col-span-2">
                  Gateway secret credentials are managed strictly through server-side environment secrets and never stored in browser settings.
                </p>
              </div>
            ) : (
              <div className="tw-mt-3 tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-3">
                <Form.Group controlId="pm-bank">
                  <Form.Label className="tw-text-xs tw-text-muted">Bank name</Form.Label>
                  <Form.Control
                    placeholder="e.g. HDFC Bank"
                    value={form.bankName}
                    onChange={(event) => update('bankName', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-account">
                  <Form.Label className="tw-text-xs tw-text-muted">Account holder</Form.Label>
                  <Form.Control
                    placeholder="Legal entity name"
                    value={form.accountName}
                    onChange={(event) => update('accountName', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-ifsc">
                  <Form.Label className="tw-text-xs tw-text-muted">IFSC / SWIFT code</Form.Label>
                  <Form.Control
                    placeholder="e.g. HDFC0000240"
                    value={form.ifscCode}
                    onChange={(event) => update('ifscCode', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
              </div>
            )}
          </div>

          <Form.Group controlId="pm-instructions">
            <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Customer checkout instructions</Form.Label>
            <Form.Control
              as="textarea"
              rows={2}
              placeholder="Instructions shown to customers when selecting this method..."
              value={form.instructions}
              onChange={(event) => update('instructions', event.target.value)}
              className="tw-bg-card tw-text-ink tw-border-field"
            />
          </Form.Group>

          <div className="tw-flex tw-flex-wrap tw-gap-5 tw-pt-1">
            <Form.Check
              type="switch"
              id="pm-enabled"
              label="Enable this payment method"
              checked={form.isDefault ? true : form.enabled}
              disabled={form.isDefault}
              onChange={(event) => update('enabled', event.target.checked)}
            />
            <Form.Check
              type="switch"
              id="pm-default"
              label="Set as default checkout method"
              checked={form.isDefault}
              onChange={(event) => update('isDefault', event.target.checked)}
            />
          </div>

          {error && (
            <div role="alert" className="tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]">
              {error}
            </div>
          )}
        </Modal.Body>

        <Modal.Footer className="tw-border-hair">
          <Button variant="brandOutline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>
            {isEdit ? 'Save changes' : 'Create method'}
          </Button>
        </Modal.Footer>
      </Form>
    </Modal>
  );
}
