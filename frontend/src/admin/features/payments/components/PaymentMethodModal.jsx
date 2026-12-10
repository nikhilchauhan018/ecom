import { useState } from 'react';
import Form from 'react-bootstrap/Form';
import Modal from 'react-bootstrap/Modal';
import Button from '../../../components/ui/Button';
import Icon from '../../../components/ui/Icon';
import { normalizeMethodCode, PAYMENT_METHOD_TYPES } from '../paymentUtils';

const CURRENCY_OPTIONS = ['INR', 'USD', 'EUR', 'GBP', 'AED'];

const GATEWAY_PRESETS = [
  {
    id: 'razorpay',
    label: 'Razorpay',
    name: 'Razorpay',
    provider: 'Razorpay',
    code: 'razorpay',
    type: 'online',
    mode: 'sandbox',
    settlementDays: '1-2 business days',
    currencies: ['INR'],
    description: 'Accept UPI, cards, netbanking, and wallets via Razorpay.',
    instructions: 'You will be redirected to Razorpay to complete your payment securely.',
  },
  {
    id: 'stripe',
    label: 'Stripe',
    name: 'Stripe',
    provider: 'Stripe Inc.',
    code: 'stripe',
    type: 'online',
    mode: 'sandbox',
    settlementDays: '2 business days',
    currencies: ['INR', 'USD', 'EUR', 'GBP'],
    description: 'Accept international and domestic credit/debit cards via Stripe.',
    instructions: 'Pay securely using your credit or debit card via Stripe.',
  },
  {
    id: 'paypal',
    label: 'PayPal',
    name: 'PayPal',
    provider: 'PayPal Holdings',
    code: 'paypal',
    type: 'online',
    mode: 'sandbox',
    settlementDays: '1-2 business days',
    currencies: ['USD', 'EUR', 'GBP'],
    description: 'Accept PayPal wallet and international card payments.',
    instructions: 'Complete checkout using your PayPal account.',
  },
  {
    id: 'upi',
    label: 'UPI',
    name: 'UPI Direct',
    provider: 'NPCI / UPI',
    code: 'upi',
    type: 'online',
    mode: 'live',
    settlementDays: 'Instant',
    currencies: ['INR'],
    description: 'Accept direct UPI payments via Google Pay, PhonePe, or Paytm.',
    instructions: 'Pay using your preferred UPI app and enter the UTR/reference number if requested.',
  },
  {
    id: 'bank_transfer',
    label: 'Bank Transfer',
    name: 'Bank Transfer',
    provider: 'Direct Bank Transfer',
    code: 'bank_transfer',
    type: 'offline',
    mode: 'live',
    settlementDays: '1-3 business days',
    currencies: ['INR'],
    description: 'Manual NEFT / IMPS / RTGS bank transfer.',
    instructions: 'Transfer the order total to the bank account below and include your Order ID as reference.',
  },
  {
    id: 'cod',
    label: 'Cash on Delivery',
    name: 'Cash on Delivery',
    provider: 'Store Delivery',
    code: 'cod',
    type: 'offline',
    mode: 'live',
    settlementDays: '3-5 business days',
    currencies: ['INR'],
    description: 'Collect cash or UPI from customers at doorstep delivery.',
    instructions: 'Pay with cash or UPI when your order arrives at your doorstep.',
  },
  {
    id: 'custom',
    label: 'Custom',
    name: '',
    provider: '',
    code: '',
    type: 'online',
    mode: 'sandbox',
    settlementDays: '1-2 business days',
    currencies: ['INR'],
    description: '',
    instructions: '',
  },
];

function buildInitialForm(method) {
  if (!method) {
    return {
      presetId: 'razorpay',
      name: 'Razorpay',
      code: 'razorpay',
      provider: 'Razorpay',
      type: 'online',
      mode: 'sandbox',
      description: 'Accept UPI, cards, netbanking, and wallets via Razorpay.',
      feePercent: '0',
      fixedFee: '0',
      minAmount: '0',
      maxAmount: '100000',
      settlementDays: '1-2 business days',
      currencies: ['INR'],
      instructions: 'You will be redirected to Razorpay to complete your payment securely.',
      enabled: true,
      isDefault: false,
      key: '',
      secret: '',
      publishableKey: '',
      secretKey: '',
      clientId: '',
      clientSecret: '',
      webhookSecret: '',
      webhookUrl: '',
      paymentAction: 'capture',
      merchantVpa: '',
      merchantName: '',
      bankName: '',
      accountName: '',
      accountNumber: '',
      ifscCode: '',
      requirePhoneVerification: false,
    };
  }
  const cfg = method.config || {};
  return {
    presetId: method.code || 'custom',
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
    key: cfg.key ?? '',
    secret: '',
    publishableKey: cfg.publishableKey ?? '',
    secretKey: '',
    clientId: cfg.clientId ?? '',
    clientSecret: '',
    webhookSecret: '',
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

export default function PaymentMethodModal({ show, method, busy = false, onSave, onClose }) {
  const isEdit = Boolean(method);
  const [form, setForm] = useState(() => buildInitialForm(method));
  const [showSecret, setShowSecret] = useState(false);
  const [error, setError] = useState('');

  const resolvedCode = isEdit
    ? method.code
    : normalizeMethodCode(form.code || form.name);

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (error) setError('');
  };

  const applyPreset = (preset) => {
    setForm((current) => ({
      ...current,
      presetId: preset.id,
      name: preset.name,
      provider: preset.provider,
      code: preset.code,
      type: preset.type,
      mode: preset.mode,
      settlementDays: preset.settlementDays,
      currencies: [...preset.currencies],
      description: preset.description,
      instructions: preset.instructions,
    }));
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

    const code = isEdit ? method.code : normalizeMethodCode(form.code || name);
    const config = {};

    if (code === 'razorpay') {
      if (form.key.trim()) config.key = form.key.trim();
      if (form.secret.trim()) config.secret = form.secret.trim();
      if (form.webhookSecret.trim()) config.webhookSecret = form.webhookSecret.trim();
      if (form.webhookUrl.trim()) config.webhookUrl = form.webhookUrl.trim();
      config.paymentAction = form.paymentAction;
    } else if (code === 'stripe') {
      if (form.publishableKey.trim()) config.publishableKey = form.publishableKey.trim();
      if (form.secretKey.trim()) config.secretKey = form.secretKey.trim();
      if (form.webhookSecret.trim()) config.webhookSecret = form.webhookSecret.trim();
      if (form.webhookUrl.trim()) config.webhookUrl = form.webhookUrl.trim();
    } else if (code === 'paypal') {
      if (form.clientId.trim()) config.clientId = form.clientId.trim();
      if (form.clientSecret.trim()) config.clientSecret = form.clientSecret.trim();
    } else if (code === 'upi') {
      if (form.merchantVpa.trim()) config.merchantVpa = form.merchantVpa.trim();
      if (form.merchantName.trim()) config.merchantName = form.merchantName.trim();
    } else if (code === 'bank_transfer') {
      if (form.bankName.trim()) config.bankName = form.bankName.trim();
      if (form.accountName.trim()) config.accountName = form.accountName.trim();
      if (form.accountNumber.trim()) config.accountNumber = form.accountNumber.trim();
      if (form.ifscCode.trim()) config.ifscCode = form.ifscCode.trim();
    } else if (code === 'cod') {
      config.requirePhoneVerification = Boolean(form.requirePhoneVerification);
    } else if (form.type === 'online') {
      if (form.key.trim()) config.key = form.key.trim();
      if (form.secret.trim()) config.secret = form.secret.trim();
      if (form.webhookUrl.trim()) config.webhookUrl = form.webhookUrl.trim();
      if (form.merchantVpa.trim()) config.merchantVpa = form.merchantVpa.trim();
    } else {
      if (form.bankName.trim()) config.bankName = form.bankName.trim();
      if (form.accountName.trim()) config.accountName = form.accountName.trim();
      if (form.accountNumber.trim()) config.accountNumber = form.accountNumber.trim();
      if (form.ifscCode.trim()) config.ifscCode = form.ifscCode.trim();
    }

    try {
      await onSave({
        name,
        code,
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
          {!isEdit && (
            <div>
              <div className="tw-mb-1.5 tw-text-xs tw-font-medium tw-uppercase tw-text-muted">
                Choose provider template
              </div>
              <div className="tw-flex tw-flex-wrap tw-gap-2">
                {GATEWAY_PRESETS.map((preset) => {
                  const active = form.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => applyPreset(preset)}
                      className={`tw-rounded-md tw-border tw-border-solid tw-px-3 tw-py-1.5 tw-text-xs tw-font-medium ${
                        active
                          ? 'tw-border-brand tw-bg-brand tw-text-white'
                          : 'tw-border-field tw-bg-page tw-text-ink hover:tw-border-brand'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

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
                placeholder="e.g. Razorpay, Stripe Inc., HDFC Bank"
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

          <div className="tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-4">
            <div className="tw-flex tw-items-center tw-justify-between tw-gap-2">
              <div className="tw-text-xs tw-font-semibold tw-uppercase tw-tracking-wide tw-text-muted">
                {resolvedCode === 'cod'
                  ? 'Cash on Delivery options'
                  : resolvedCode === 'bank_transfer' || form.type === 'offline'
                    ? 'Manual settlement details'
                    : 'Gateway credentials & routing'}
              </div>
              {form.type === 'online' && resolvedCode !== 'upi' && (
                <button
                  type="button"
                  onClick={() => setShowSecret((current) => !current)}
                  className="tw-inline-flex tw-items-center tw-gap-1 tw-border-0 tw-bg-transparent tw-text-xs tw-font-medium tw-text-muted hover:tw-text-ink"
                >
                  <Icon name="eye" size={14} />
                  {showSecret ? 'Hide secrets' : 'Show secrets'}
                </button>
              )}
            </div>

            {resolvedCode === 'razorpay' && (
              <div className="tw-mt-3 tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
                <Form.Group controlId="pm-rzp-key">
                  <Form.Label className="tw-text-xs tw-text-muted">Razorpay Key ID</Form.Label>
                  <Form.Control
                    placeholder="rzp_test_xxxxxxxxxxxxxx"
                    value={form.key}
                    onChange={(event) => update('key', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-rzp-secret">
                  <Form.Label className="tw-text-xs tw-text-muted">Razorpay Key Secret</Form.Label>
                  <Form.Control
                    type={showSecret ? 'text' : 'password'}
                    placeholder="Enter Razorpay Key Secret"
                    value={form.secret}
                    onChange={(event) => update('secret', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-rzp-webhook-secret">
                  <Form.Label className="tw-text-xs tw-text-muted">Webhook Secret (optional)</Form.Label>
                  <Form.Control
                    type={showSecret ? 'text' : 'password'}
                    placeholder="whsec_..."
                    value={form.webhookSecret}
                    onChange={(event) => update('webhookSecret', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-rzp-action">
                  <Form.Label className="tw-text-xs tw-text-muted">Payment capture</Form.Label>
                  <Form.Select
                    value={form.paymentAction}
                    onChange={(event) => update('paymentAction', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  >
                    <option value="capture">Automatic capture</option>
                    <option value="authorize">Authorize only (manual capture)</option>
                  </Form.Select>
                </Form.Group>
                <Form.Group controlId="pm-rzp-webhook" className="sm:tw-col-span-2">
                  <Form.Label className="tw-text-xs tw-text-muted">Webhook URL (optional)</Form.Label>
                  <Form.Control
                    type="url"
                    placeholder="https://your-domain.com/api/webhooks/razorpay"
                    value={form.webhookUrl}
                    onChange={(event) => update('webhookUrl', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-xs tw-text-ink tw-border-field"
                  />
                </Form.Group>
              </div>
            )}

            {resolvedCode === 'stripe' && (
              <div className="tw-mt-3 tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
                <Form.Group controlId="pm-stripe-pk">
                  <Form.Label className="tw-text-xs tw-text-muted">Stripe Publishable Key</Form.Label>
                  <Form.Control
                    placeholder="pk_test_xxxxxxxxxxxxxx"
                    value={form.publishableKey}
                    onChange={(event) => update('publishableKey', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-stripe-sk">
                  <Form.Label className="tw-text-xs tw-text-muted">Stripe Secret Key</Form.Label>
                  <Form.Control
                    type={showSecret ? 'text' : 'password'}
                    placeholder="sk_test_..."
                    value={form.secretKey}
                    onChange={(event) => update('secretKey', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-stripe-wh">
                  <Form.Label className="tw-text-xs tw-text-muted">Webhook Signing Secret (optional)</Form.Label>
                  <Form.Control
                    type={showSecret ? 'text' : 'password'}
                    placeholder="whsec_..."
                    value={form.webhookSecret}
                    onChange={(event) => update('webhookSecret', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-stripe-webhook-url">
                  <Form.Label className="tw-text-xs tw-text-muted">Webhook URL (optional)</Form.Label>
                  <Form.Control
                    type="url"
                    placeholder="https://your-domain.com/api/webhooks/stripe"
                    value={form.webhookUrl}
                    onChange={(event) => update('webhookUrl', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-xs tw-text-ink tw-border-field"
                  />
                </Form.Group>
              </div>
            )}

            {resolvedCode === 'paypal' && (
              <div className="tw-mt-3 tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
                <Form.Group controlId="pm-pp-id">
                  <Form.Label className="tw-text-xs tw-text-muted">PayPal Client ID</Form.Label>
                  <Form.Control
                    placeholder="Enter PayPal Client ID"
                    value={form.clientId}
                    onChange={(event) => update('clientId', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-pp-secret">
                  <Form.Label className="tw-text-xs tw-text-muted">PayPal Client Secret</Form.Label>
                  <Form.Control
                    type={showSecret ? 'text' : 'password'}
                    placeholder="Enter PayPal Client Secret"
                    value={form.clientSecret}
                    onChange={(event) => update('clientSecret', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
              </div>
            )}

            {resolvedCode === 'upi' && (
              <div className="tw-mt-3 tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
                <Form.Group controlId="pm-upi-vpa">
                  <Form.Label className="tw-text-xs tw-text-muted">Merchant UPI ID (VPA)</Form.Label>
                  <Form.Control
                    placeholder="e.g. store@icici"
                    value={form.merchantVpa}
                    onChange={(event) => update('merchantVpa', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-upi-name">
                  <Form.Label className="tw-text-xs tw-text-muted">Merchant Display Name</Form.Label>
                  <Form.Control
                    placeholder="e.g. My Store Pvt Ltd"
                    value={form.merchantName}
                    onChange={(event) => update('merchantName', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-text-ink tw-border-field"
                  />
                </Form.Group>
              </div>
            )}

            {resolvedCode === 'cod' && (
              <div className="tw-mt-3">
                <Form.Check
                  type="switch"
                  id="pm-cod-otp"
                  label="Require phone / OTP verification for COD orders"
                  checked={form.requirePhoneVerification}
                  onChange={(event) => update('requirePhoneVerification', event.target.checked)}
                />
              </div>
            )}

            {(resolvedCode === 'bank_transfer' || (form.type === 'offline' && resolvedCode !== 'cod')) && (
              <div className="tw-mt-3 tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
                <Form.Group controlId="pm-bank">
                  <Form.Label className="tw-text-xs tw-text-muted">Bank name</Form.Label>
                  <Form.Control
                    placeholder="e.g. HDFC Bank / State Bank of India"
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
                <Form.Group controlId="pm-acc-num">
                  <Form.Label className="tw-text-xs tw-text-muted">Account number</Form.Label>
                  <Form.Control
                    placeholder="e.g. 50200012345678"
                    value={form.accountNumber}
                    onChange={(event) => update('accountNumber', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
                <Form.Group controlId="pm-ifsc">
                  <Form.Label className="tw-text-xs tw-text-muted">IFSC / SWIFT code</Form.Label>
                  <Form.Control
                    placeholder="e.g. SBIN0000123"
                    value={form.ifscCode}
                    onChange={(event) => update('ifscCode', event.target.value)}
                    className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                  />
                </Form.Group>
              </div>
            )}

            {form.type === 'online'
              && !['razorpay', 'stripe', 'paypal', 'upi', 'cod', 'bank_transfer'].includes(resolvedCode) && (
                <div className="tw-mt-3 tw-grid tw-grid-cols-1 tw-gap-3 sm:tw-grid-cols-2">
                  <Form.Group controlId="pm-custom-key">
                    <Form.Label className="tw-text-xs tw-text-muted">Key / Merchant ID</Form.Label>
                    <Form.Control
                      placeholder="Enter gateway key or merchant ID"
                      value={form.key}
                      onChange={(event) => update('key', event.target.value)}
                      className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                    />
                  </Form.Group>
                  <Form.Group controlId="pm-custom-secret">
                    <Form.Label className="tw-text-xs tw-text-muted">Gateway Secret</Form.Label>
                    <Form.Control
                      type={showSecret ? 'text' : 'password'}
                      placeholder="Enter gateway secret"
                      value={form.secret}
                      onChange={(event) => update('secret', event.target.value)}
                      className="tw-h-10 tw-bg-card tw-font-mono tw-text-ink tw-border-field"
                    />
                  </Form.Group>
                  <Form.Group controlId="pm-webhook">
                    <Form.Label className="tw-text-xs tw-text-muted">Webhook endpoint URL (optional)</Form.Label>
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
                </div>
              )}

            {form.type === 'online' && resolvedCode !== 'upi' && (
              <p className="tw-m-0 tw-mt-3 tw-text-xs tw-text-muted">
                API secrets are encrypted on the backend database and never sent back to the browser after saving.
              </p>
            )}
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
