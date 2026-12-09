import { useRef, useState } from 'react';
import Form from 'react-bootstrap/Form';
import Button from '../../../components/ui/Button';
import Icon from '../../../components/ui/Icon';
import Pill from '../../../components/ui/Pill';
import { formatMoney } from '../../../utils/formatMoney';
import { getStoreSettings } from '../../../config/settings';
import { formatFeeSummary, PAYMENT_METHOD_TYPES, paymentDateLabel } from '../paymentUtils';

const settings = getStoreSettings();
const CURRENCY_OPTIONS = ['INR', 'USD', 'EUR', 'GBP', 'AED'];
const MASKED_DOTS = '••••••••••••••••••••';

function buildDraft(method) {
  const cfg = method.config || {};
  return {
    name: method.name ?? '',
    description: method.description ?? '',
    logoUrl: method.logoUrl ?? '',
    mode: method.mode ?? 'live',
    feePercent: String(method.feePercent ?? 0),
    fixedFee: String(method.fixedFee ?? 0),
    minAmount: String(method.minAmount ?? 0),
    maxAmount: String(method.maxAmount ?? 0),
    settlementDays: method.settlementDays ?? '',
    currencies: method.currencies?.length ? [...method.currencies] : ['INR'],
    instructions: method.instructions ?? '',
    // Provider-specific fields
    key: cfg.key ?? '',
    secret: cfg.secret ?? '',
    publishableKey: cfg.publishableKey ?? '',
    secretKey: cfg.secretKey ?? '',
    clientId: cfg.clientId ?? '',
    clientSecret: cfg.clientSecret ?? '',
    webhookSecret: cfg.webhookSecret ?? '',
    webhookUrl: cfg.webhookUrl ?? '',
    paymentAction: cfg.paymentAction ?? 'capture',
    merchantVpa: cfg.merchantVpa ?? '',
    merchantName: cfg.merchantName ?? '',
    bankName: cfg.bankName ?? '',
    accountName: cfg.accountName ?? '',
    accountNumber: cfg.accountNumber ?? '',
    ifscCode: cfg.ifscCode ?? '',
    requirePhoneVerification: Boolean(cfg.requirePhoneVerification),
  };
}

function GatewayCredentialsBox({ method, draft, onChange, showSecret, onToggleSecret }) {
  const code = method.code;
  const hasSavedSecret = Boolean(method.config?.hasSecret);
  const hasSavedWebhook = Boolean(method.config?.hasWebhookSecret);

  return (
    <div className="tw-rounded-lg tw-border tw-border-solid tw-border-line tw-bg-card tw-p-4">
      <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-2">
        <p className="tw-m-0 tw-text-sm tw-font-semibold">
          Please provide information{' '}
          <span className="tw-text-brand">{method.provider || method.name}</span>:
        </p>
        {method.type === 'online' && (
          <div className="tw-flex tw-items-center tw-gap-2">
            <label htmlFor={`mode-${method.id}`} className="tw-text-xs tw-text-muted">Mode</label>
            <Form.Select
              id={`mode-${method.id}`}
              size="sm"
              value={draft.mode}
              onChange={(event) => onChange('mode', event.target.value)}
              className="tw-w-auto tw-bg-page tw-text-xs tw-text-ink tw-border-field"
            >
              <option value="live">Live</option>
              <option value="sandbox">Sandbox / Test</option>
            </Form.Select>
          </div>
        )}
      </div>

      <div className="tw-mt-4 tw-space-y-3">
        {code === 'razorpay' && (
          <>
            <Form.Group controlId={`rzp-key-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Key</Form.Label>
              <Form.Control
                type="text"
                placeholder="rzp_live_xxxxxxxxxxxxxx"
                value={draft.key}
                onChange={(event) => onChange('key', event.target.value)}
                className="tw-h-11 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
              />
            </Form.Group>

            <Form.Group controlId={`rzp-secret-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Secret</Form.Label>
              <div className="tw-relative">
                <Form.Control
                  type={showSecret ? 'text' : 'password'}
                  placeholder={hasSavedSecret ? MASKED_DOTS : 'Enter Razorpay Key Secret'}
                  value={draft.secret}
                  onChange={(event) => onChange('secret', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-pr-11 tw-font-mono tw-text-ink tw-border-field"
                />
                <button
                  type="button"
                  aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                  onClick={onToggleSecret}
                  className="tw-absolute tw-right-2 tw-top-1/2 -tw-translate-y-1/2 tw-border-0 tw-bg-transparent tw-p-1.5 tw-text-muted hover:tw-text-ink"
                >
                  <Icon name="eye" size={16} />
                </button>
              </div>
              {hasSavedSecret && !draft.secret && (
                <Form.Text className="tw-text-xs tw-text-muted">
                  Secret is saved. Leave blank to keep existing secret or type a new one to replace it.
                </Form.Text>
              )}
            </Form.Group>

            <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
              <Form.Group controlId={`rzp-webhook-secret-${method.id}`}>
                <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Webhook Secret</Form.Label>
                <Form.Control
                  type={showSecret ? 'text' : 'password'}
                  placeholder={hasSavedWebhook ? MASKED_DOTS : 'whsec_...'}
                  value={draft.webhookSecret}
                  onChange={(event) => onChange('webhookSecret', event.target.value)}
                  className="tw-h-10 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
                />
              </Form.Group>
              <Form.Group controlId={`rzp-action-${method.id}`}>
                <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Payment Type</Form.Label>
                <Form.Select
                  value={draft.paymentAction}
                  onChange={(event) => onChange('paymentAction', event.target.value)}
                  className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
                >
                  <option value="capture">Automatic capture</option>
                  <option value="authorize">Authorize only (manual capture)</option>
                </Form.Select>
              </Form.Group>
            </div>

            <Form.Group controlId={`rzp-webhook-url-${method.id}`}>
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Webhook URL</Form.Label>
              <Form.Control
                type="url"
                value={draft.webhookUrl}
                onChange={(event) => onChange('webhookUrl', event.target.value)}
                placeholder="https://your-domain.com/api/webhooks/razorpay"
                className="tw-h-10 tw-bg-page tw-font-mono tw-text-xs tw-text-ink tw-border-field"
              />
            </Form.Group>
          </>
        )}

        {code === 'stripe' && (
          <>
            <Form.Group controlId={`stripe-pk-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Stripe Public Key</Form.Label>
              <Form.Control
                type="text"
                placeholder="pk_live_xxxxxxxxxxxxxx"
                value={draft.publishableKey}
                onChange={(event) => onChange('publishableKey', event.target.value)}
                className="tw-h-11 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
              />
            </Form.Group>
            <Form.Group controlId={`stripe-sk-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Stripe Secret Key</Form.Label>
              <div className="tw-relative">
                <Form.Control
                  type={showSecret ? 'text' : 'password'}
                  placeholder={hasSavedSecret ? MASKED_DOTS : 'sk_live_...'}
                  value={draft.secretKey}
                  onChange={(event) => onChange('secretKey', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-pr-11 tw-font-mono tw-text-ink tw-border-field"
                />
                <button
                  type="button"
                  aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                  onClick={onToggleSecret}
                  className="tw-absolute tw-right-2 tw-top-1/2 -tw-translate-y-1/2 tw-border-0 tw-bg-transparent tw-p-1.5 tw-text-muted hover:tw-text-ink"
                >
                  <Icon name="eye" size={16} />
                </button>
              </div>
            </Form.Group>
            <Form.Group controlId={`stripe-wh-${method.id}`}>
              <Form.Label className="tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Webhook Secret</Form.Label>
              <Form.Control
                type={showSecret ? 'text' : 'password'}
                placeholder={hasSavedWebhook ? MASKED_DOTS : 'whsec_...'}
                value={draft.webhookSecret}
                onChange={(event) => onChange('webhookSecret', event.target.value)}
                className="tw-h-10 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
              />
            </Form.Group>
          </>
        )}

        {code === 'paypal' && (
          <>
            <Form.Group controlId={`pp-id-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Client ID</Form.Label>
              <Form.Control
                type="text"
                placeholder="Enter PayPal Client ID"
                value={draft.clientId}
                onChange={(event) => onChange('clientId', event.target.value)}
                className="tw-h-11 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
              />
            </Form.Group>
            <Form.Group controlId={`pp-secret-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Client Secret</Form.Label>
              <div className="tw-relative">
                <Form.Control
                  type={showSecret ? 'text' : 'password'}
                  placeholder={hasSavedSecret ? MASKED_DOTS : 'Enter PayPal Client Secret'}
                  value={draft.clientSecret}
                  onChange={(event) => onChange('clientSecret', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-pr-11 tw-font-mono tw-text-ink tw-border-field"
                />
                <button
                  type="button"
                  aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                  onClick={onToggleSecret}
                  className="tw-absolute tw-right-2 tw-top-1/2 -tw-translate-y-1/2 tw-border-0 tw-bg-transparent tw-p-1.5 tw-text-muted hover:tw-text-ink"
                >
                  <Icon name="eye" size={16} />
                </button>
              </div>
            </Form.Group>
          </>
        )}

        {code === 'upi' && (
          <>
            <Form.Group controlId={`upi-vpa-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Merchant UPI ID (VPA)</Form.Label>
              <Form.Control
                type="text"
                placeholder="merchant@bank"
                value={draft.merchantVpa}
                onChange={(event) => onChange('merchantVpa', event.target.value)}
                className="tw-h-11 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
              />
            </Form.Group>
            <Form.Group controlId={`upi-name-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Merchant Display Name</Form.Label>
              <Form.Control
                type="text"
                value={draft.merchantName}
                onChange={(event) => onChange('merchantName', event.target.value)}
                className="tw-h-11 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>
          </>
        )}

        {code === 'bank_transfer' && (
          <div className="tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
            <Form.Group controlId={`bank-name-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Bank Name</Form.Label>
              <Form.Control
                value={draft.bankName}
                onChange={(event) => onChange('bankName', event.target.value)}
                className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>
            <Form.Group controlId={`bank-holder-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Account Holder</Form.Label>
              <Form.Control
                value={draft.accountName}
                onChange={(event) => onChange('accountName', event.target.value)}
                className="tw-h-10 tw-bg-page tw-text-ink tw-border-field"
              />
            </Form.Group>
            <Form.Group controlId={`bank-acc-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Account Number</Form.Label>
              <Form.Control
                value={draft.accountNumber}
                onChange={(event) => onChange('accountNumber', event.target.value)}
                className="tw-h-10 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
              />
            </Form.Group>
            <Form.Group controlId={`bank-ifsc-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">IFSC / SWIFT Code</Form.Label>
              <Form.Control
                value={draft.ifscCode}
                onChange={(event) => onChange('ifscCode', event.target.value)}
                className="tw-h-10 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
              />
            </Form.Group>
          </div>
        )}

        {code === 'cod' && (
          <div className="tw-space-y-3">
            <Form.Check
              type="switch"
              id={`cod-otp-${method.id}`}
              label="Require phone / OTP verification for COD orders"
              checked={draft.requirePhoneVerification}
              onChange={(event) => onChange('requirePhoneVerification', event.target.checked)}
            />
          </div>
        )}

        {!['razorpay', 'stripe', 'paypal', 'upi', 'bank_transfer', 'cod'].includes(code) && (
          <>
            <Form.Group controlId={`custom-key-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Key / Merchant ID</Form.Label>
              <Form.Control
                type="text"
                placeholder="Enter gateway key or merchant ID"
                value={draft.key}
                onChange={(event) => onChange('key', event.target.value)}
                className="tw-h-11 tw-bg-page tw-font-mono tw-text-ink tw-border-field"
              />
            </Form.Group>
            <Form.Group controlId={`custom-secret-${method.id}`}>
              <Form.Label className="tw-text-sm tw-font-medium">Secret</Form.Label>
              <div className="tw-relative">
                <Form.Control
                  type={showSecret ? 'text' : 'password'}
                  placeholder={hasSavedSecret ? MASKED_DOTS : 'Enter gateway secret'}
                  value={draft.secret}
                  onChange={(event) => onChange('secret', event.target.value)}
                  className="tw-h-11 tw-bg-page tw-pr-11 tw-font-mono tw-text-ink tw-border-field"
                />
                <button
                  type="button"
                  aria-label={showSecret ? 'Hide secret' : 'Show secret'}
                  onClick={onToggleSecret}
                  className="tw-absolute tw-right-2 tw-top-1/2 -tw-translate-y-1/2 tw-border-0 tw-bg-transparent tw-p-1.5 tw-text-muted hover:tw-text-ink"
                >
                  <Icon name="eye" size={16} />
                </button>
              </div>
            </Form.Group>
          </>
        )}
      </div>
    </div>
  );
}

export default function PaymentMethodCard({
  method,
  expanded,
  busy,
  onToggleExpand,
  onUpdate,
  onToggleActive,
  onSetDefault,
  onDelete,
}) {
  const [draft, setDraft] = useState(() => buildDraft(method));
  const [showSecret, setShowSecret] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [localError, setLocalError] = useState('');
  const fileInputRef = useRef(null);

  const updateField = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    if (localError) setLocalError('');
  };

  const toggleCurrency = (currency) => {
    setDraft((current) => {
      const exists = current.currencies.includes(currency);
      const next = exists
        ? current.currencies.filter((item) => item !== currency)
        : [...current.currencies, currency];
      return { ...current, currencies: next.length ? next : current.currencies };
    });
  };

  const handleFilePick = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type)) {
      setLocalError('Logo image must be a PNG, JPEG, WebP, or GIF file.');
      event.target.value = '';
      return;
    }
    if (file.size > 400 * 1024) {
      setLocalError('Logo image must be under 400 KB.');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateField('logoUrl', reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (!draft.name.trim()) {
      setLocalError('Method name is required.');
      return;
    }
    const min = Number(draft.minAmount) || 0;
    const max = Number(draft.maxAmount) || 0;
    if (max > 0 && min > max) {
      setLocalError('Minimum order amount cannot exceed maximum order amount.');
      return;
    }

    const configPatch = {};
    if (method.code === 'razorpay') {
      configPatch.key = draft.key.trim();
      if (draft.secret) configPatch.secret = draft.secret;
      if (draft.webhookSecret) configPatch.webhookSecret = draft.webhookSecret;
      configPatch.webhookUrl = draft.webhookUrl.trim();
      configPatch.paymentAction = draft.paymentAction;
    } else if (method.code === 'stripe') {
      configPatch.publishableKey = draft.publishableKey.trim();
      if (draft.secretKey) configPatch.secretKey = draft.secretKey;
      if (draft.webhookSecret) configPatch.webhookSecret = draft.webhookSecret;
      configPatch.webhookUrl = draft.webhookUrl.trim();
    } else if (method.code === 'paypal') {
      configPatch.clientId = draft.clientId.trim();
      if (draft.clientSecret) configPatch.clientSecret = draft.clientSecret;
    } else if (method.code === 'upi') {
      configPatch.merchantVpa = draft.merchantVpa.trim();
      configPatch.merchantName = draft.merchantName.trim();
    } else if (method.code === 'bank_transfer') {
      configPatch.bankName = draft.bankName.trim();
      configPatch.accountName = draft.accountName.trim();
      configPatch.accountNumber = draft.accountNumber.trim();
      configPatch.ifscCode = draft.ifscCode.trim();
    } else if (method.code === 'cod') {
      configPatch.requirePhoneVerification = draft.requirePhoneVerification;
    } else {
      configPatch.key = draft.key.trim();
      if (draft.secret) configPatch.secret = draft.secret;
    }

    setLocalError('');
    await onUpdate(method.id, {
      name: draft.name.trim(),
      description: draft.description.trim(),
      logoUrl: draft.logoUrl.trim(),
      mode: draft.mode,
      feePercent: Math.max(0, Number(draft.feePercent) || 0),
      fixedFee: Math.max(0, Number(draft.fixedFee) || 0),
      minAmount: Math.max(0, min),
      maxAmount: Math.max(0, max),
      settlementDays: draft.settlementDays.trim() || '1-2 business days',
      currencies: draft.currencies,
      instructions: draft.instructions.trim(),
      config: configPatch,
    });
  };

  return (
    <article className="tw-rounded-xl tw-border tw-border-solid tw-border-line tw-bg-page">
      <div className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-4 tw-p-5">
        <div className="tw-flex tw-min-w-0 tw-items-center tw-gap-4">
          <div className="tw-flex tw-h-12 tw-w-16 tw-shrink-0 tw-items-center tw-justify-center tw-overflow-hidden tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-card">
            {method.logoUrl ? (
              <img src={method.logoUrl} alt={`${method.name} logo`} className="tw-h-full tw-w-full tw-object-contain tw-p-1" />
            ) : (
              <Icon name="card" size={22} className="tw-text-brand" />
            )}
          </div>

          <div className="tw-min-w-0">
            <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
              <h2 className="tw-text-base tw-font-semibold">{method.name}</h2>
              <Pill tone={method.enabled ? 'ok' : 'bad'}>
                {method.enabled ? 'Active' : 'Inactive'}
              </Pill>
              {method.isDefault && <Pill tone="wait">Default</Pill>}
              {method.type === 'online' && (
                <span className="tw-rounded tw-border tw-border-solid tw-border-hair tw-bg-card tw-px-2 tw-py-0.5 tw-text-[11px] tw-font-medium tw-uppercase tw-text-muted">
                  {method.mode}
                </span>
              )}
            </div>
            <p className="tw-mt-1 tw-text-sm tw-text-muted">{method.description}</p>
            <div className="tw-mt-1.5 tw-flex tw-flex-wrap tw-items-center tw-gap-x-3 tw-gap-y-1 tw-text-xs tw-text-muted">
              <span>{PAYMENT_METHOD_TYPES[method.type]}</span>
              <span>·</span>
              <span>{formatFeeSummary(method, formatMoney)}</span>
              <span>·</span>
              <span>{method.currencies.join(', ')}</span>
              <span>·</span>
              <span>Updated {paymentDateLabel(method.updatedAt, settings.locale)}</span>
            </div>
          </div>
        </div>

        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-2">
          {!method.isDefault && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onSetDefault(method)}
              className="tw-rounded-md tw-border tw-border-solid tw-border-field tw-bg-card tw-px-3 tw-py-2 tw-text-xs tw-font-medium tw-text-ink hover:tw-border-brand disabled:tw-opacity-50"
            >
              Set default
            </button>
          )}
          <Button variant={expanded ? 'brandOutline' : 'primary'} onClick={onToggleExpand}>
            <Icon name="cog" size={15} /> {expanded ? 'Close' : 'Edit'}
          </Button>
          {!method.isDefault && (
            <button
              type="button"
              aria-label={`Delete ${method.name}`}
              title={`Delete ${method.name}`}
              disabled={busy}
              onClick={() => onDelete(method)}
              className="tw-inline-flex tw-h-11 tw-w-11 tw-items-center tw-justify-center tw-rounded-lg tw-border tw-border-solid tw-border-[var(--c-danger-ink)] tw-bg-transparent tw-text-[var(--c-danger-ink)] hover:tw-bg-[var(--c-danger-bg)] disabled:tw-opacity-50"
            >
              <Icon name="trash" size={16} />
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <Form
          onSubmit={handleSave}
          className="tw-border-0 tw-border-t tw-border-solid tw-border-line tw-p-5"
        >
          <div className="tw-grid tw-grid-cols-1 tw-gap-6 lg:tw-grid-cols-2">
            <div className="tw-space-y-4">
              <Form.Group controlId={`pm-name-${method.id}`}>
                <Form.Label className="tw-text-sm tw-font-medium">Method name</Form.Label>
                <Form.Control
                  required
                  value={draft.name}
                  onChange={(event) => updateField('name', event.target.value)}
                  className="tw-h-11 tw-bg-card tw-text-ink tw-border-field"
                />
              </Form.Group>

              <Form.Group controlId={`pm-desc-${method.id}`}>
                <Form.Label className="tw-text-sm tw-font-medium">Description</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  value={draft.description}
                  onChange={(event) => updateField('description', event.target.value)}
                  className="tw-bg-card tw-text-ink tw-border-field"
                />
              </Form.Group>

              <div>
                <div className="tw-mb-1.5 tw-text-sm tw-font-medium">Method logo</div>
                <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-4">
                  <div className="tw-flex tw-h-16 tw-w-24 tw-items-center tw-justify-center tw-overflow-hidden tw-rounded-lg tw-border tw-border-solid tw-border-field tw-bg-card">
                    {draft.logoUrl ? (
                      <img src={draft.logoUrl} alt="Gateway preview" className="tw-h-full tw-w-full tw-object-contain tw-p-1" />
                    ) : (
                      <Icon name="image" size={24} className="tw-text-muted" />
                    )}
                  </div>
                  <div className="tw-flex tw-flex-col tw-gap-1 tw-text-sm">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      className="visually-hidden"
                      onChange={handleFilePick}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="link-brand tw-w-fit tw-border-0 tw-bg-transparent tw-p-0 tw-text-left tw-font-medium hover:tw-underline"
                    >
                      Choose image
                    </button>
                    <div className="tw-flex tw-items-center tw-gap-1.5 tw-text-muted">
                      <span>or</span>
                      <button
                        type="button"
                        onClick={() => setShowUrlInput((prev) => !prev)}
                        className="link-brand tw-border-0 tw-bg-transparent tw-p-0 tw-font-medium hover:tw-underline"
                      >
                        Add from URL
                      </button>
                      {draft.logoUrl && (
                        <>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={() => updateField('logoUrl', '')}
                            className="tw-border-0 tw-bg-transparent tw-p-0 tw-text-xs tw-text-[var(--c-danger-ink)] hover:tw-underline"
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                {showUrlInput && (
                  <Form.Control
                    type="url"
                    placeholder="https://example.com/razorpay-logo.png"
                    value={draft.logoUrl}
                    onChange={(event) => updateField('logoUrl', event.target.value)}
                    className="tw-mt-2 tw-h-10 tw-bg-card tw-text-sm tw-text-ink tw-border-field"
                  />
                )}
              </div>

              <div className="tw-grid tw-grid-cols-2 tw-gap-3 sm:tw-grid-cols-4">
                <Form.Group controlId={`pm-feepct-${method.id}`}>
                  <Form.Label className="tw-text-xs tw-uppercase tw-text-muted">Fee (%)</Form.Label>
                  <Form.Control
                    type="number"
                    min="0"
                    step="0.1"
                    value={draft.feePercent}
                    onChange={(event) => updateField('feePercent', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId={`pm-feefix-${method.id}`}>
                  <Form.Label className="tw-text-xs tw-uppercase tw-text-muted">Fixed fee</Form.Label>
                  <Form.Control
                    type="number"
                    min="0"
                    step="1"
                    value={draft.fixedFee}
                    onChange={(event) => updateField('fixedFee', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId={`pm-min-${method.id}`}>
                  <Form.Label className="tw-text-xs tw-uppercase tw-text-muted">Min order</Form.Label>
                  <Form.Control
                    type="number"
                    min="0"
                    step="1"
                    value={draft.minAmount}
                    onChange={(event) => updateField('minAmount', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId={`pm-max-${method.id}`}>
                  <Form.Label className="tw-text-xs tw-uppercase tw-text-muted">Max order</Form.Label>
                  <Form.Control
                    type="number"
                    min="0"
                    step="1"
                    value={draft.maxAmount}
                    onChange={(event) => updateField('maxAmount', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
              </div>

              <div>
                <div className="tw-mb-1.5 tw-text-xs tw-font-medium tw-uppercase tw-text-muted">Supported currencies</div>
                <div className="tw-flex tw-flex-wrap tw-gap-2">
                  {CURRENCY_OPTIONS.map((currency) => {
                    const active = draft.currencies.includes(currency);
                    return (
                      <button
                        key={currency}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleCurrency(currency)}
                        className={`tw-rounded-md tw-border tw-border-solid tw-px-2.5 tw-py-1 tw-text-xs tw-font-medium ${
                          active
                            ? 'tw-border-brand tw-bg-brand tw-text-white'
                            : 'tw-border-field tw-bg-card tw-text-ink hover:tw-border-brand'
                        }`}
                      >
                        {currency}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="tw-flex tw-flex-col tw-gap-4">
              <GatewayCredentialsBox
                method={method}
                draft={draft}
                onChange={updateField}
                showSecret={showSecret}
                onToggleSecret={() => setShowSecret((prev) => !prev)}
              />

              <Form.Group controlId={`pm-instr-${method.id}`}>
                <Form.Label className="tw-text-sm tw-font-medium">Payment instructions</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  value={draft.instructions}
                  onChange={(event) => updateField('instructions', event.target.value)}
                  placeholder="Shown to customers during checkout..."
                  className="tw-bg-card tw-text-ink tw-border-field"
                />
              </Form.Group>
            </div>
          </div>

          {localError && (
            <div role="alert" className="tw-mt-4 tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3 tw-text-sm tw-text-[var(--c-danger-ink)]">
              {localError}
            </div>
          )}

          <div className="tw-mt-5 tw-flex tw-flex-wrap tw-items-center tw-justify-end tw-gap-2 tw-border-0 tw-border-t tw-border-solid tw-border-hair tw-pt-4">
            <Button
              variant="brandOutline"
              disabled={busy}
              onClick={() => onToggleActive(method)}
            >
              {method.enabled ? 'Deactivate' : 'Activate'}
            </Button>
            <Button type="submit" variant="primary" loading={busy}>
              Update
            </Button>
          </div>
        </Form>
      )}
    </article>
  );
}
