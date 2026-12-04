import { ordersMock } from './orders.mock';

export const paymentMethodsMock = [
  {
    id: 'pm-razorpay',
    code: 'razorpay',
    name: 'Razorpay',
    provider: 'Razorpay',
    docsUrl: 'https://razorpay.com/docs/payments/dashboard/account-settings/api-keys/',
    logoUrl: '',
    type: 'online',
    description: 'Customer can buy product and pay directly using Visa, Credit card, UPI, or Netbanking via Razorpay.',
    enabled: true,
    isDefault: true,
    mode: 'live',
    feePercent: 2.0,
    fixedFee: 0,
    minAmount: 1,
    maxAmount: 500000,
    settlementDays: '1-2 business days',
    currencies: ['INR'],
    displayOrder: 1,
    instructions: 'Instant verification for UPI, RuPay, Visa, Mastercard, and major Indian banks.',
    config: {
      key: 'rzp_test_demoKeyId001',
      secret: '',
      hasSecret: true,
      webhookSecret: '',
      hasWebhookSecret: true,
      webhookUrl: 'https://api.example.com/webhooks/razorpay',
      paymentAction: 'capture',
    },
    updatedAt: '2026-09-28T10:15:00.000Z',
  },
  {
    id: 'pm-stripe',
    code: 'stripe',
    name: 'Stripe',
    provider: 'Stripe',
    docsUrl: 'https://dashboard.stripe.com/apikeys',
    logoUrl: '',
    type: 'online',
    description: 'Accept credit cards, debit cards, Apple Pay, and Google Pay worldwide via Stripe.',
    enabled: true,
    isDefault: false,
    mode: 'live',
    feePercent: 2.9,
    fixedFee: 3,
    minAmount: 50,
    maxAmount: 500000,
    settlementDays: '2 business days',
    currencies: ['INR', 'USD', 'EUR'],
    displayOrder: 2,
    instructions: 'Customers pay directly on checkout using 3D Secure encrypted card processing.',
    config: {
      publishableKey: 'pk_test_demoPublishable01',
      secretKey: '',
      hasSecret: true,
      webhookSecret: '',
      hasWebhookSecret: false,
      webhookUrl: 'https://api.example.com/webhooks/stripe',
      paymentAction: 'capture',
    },
    updatedAt: '2026-09-25T14:30:00.000Z',
  },
  {
    id: 'pm-paypal',
    code: 'paypal',
    name: 'PayPal Express',
    provider: 'PayPal',
    docsUrl: 'https://developer.paypal.com/dashboard/applications',
    logoUrl: '',
    type: 'online',
    description: 'Fast international checkout with PayPal balance and linked cards.',
    enabled: false,
    isDefault: false,
    mode: 'sandbox',
    feePercent: 3.4,
    fixedFee: 25,
    minAmount: 100,
    maxAmount: 250000,
    settlementDays: '2-3 business days',
    currencies: ['USD', 'EUR', 'GBP'],
    displayOrder: 3,
    instructions: 'Sandbox mode is active. Switch to Live once merchant verification completes.',
    config: {
      clientId: 'sb_demo_client_id_4410',
      clientSecret: '',
      hasSecret: true,
      webhookUrl: 'https://api.example.com/webhooks/paypal',
    },
    updatedAt: '2026-09-18T09:05:00.000Z',
  },
  {
    id: 'pm-upi',
    code: 'upi',
    name: 'UPI Direct',
    provider: 'NPCI UPI',
    docsUrl: '',
    logoUrl: '',
    type: 'online',
    description: 'Zero-fee QR and VPA instant transfers via GPay, PhonePe, and Paytm.',
    enabled: true,
    isDefault: false,
    mode: 'live',
    feePercent: 0,
    fixedFee: 0,
    minAmount: 1,
    maxAmount: 100000,
    settlementDays: 'Instant',
    currencies: ['INR'],
    displayOrder: 4,
    instructions: 'Scan the QR code or approve the collect request in your UPI app within 5 minutes.',
    config: {
      merchantVpa: 'store@icici',
      merchantName: 'Storefront Retail Pvt Ltd',
    },
    updatedAt: '2026-09-22T11:45:00.000Z',
  },
  {
    id: 'pm-bank-transfer',
    code: 'bank_transfer',
    name: 'Bank transfer',
    provider: 'Direct NEFT / IMPS',
    docsUrl: '',
    logoUrl: '',
    type: 'offline',
    description: 'Manual bank deposit for wholesale and high-value orders.',
    enabled: true,
    isDefault: false,
    mode: 'live',
    feePercent: 0,
    fixedFee: 0,
    minAmount: 500,
    maxAmount: 1000000,
    settlementDays: '1-3 business days',
    currencies: ['INR', 'USD'],
    displayOrder: 5,
    instructions: 'Transfer the order total to the bank account listed below and include your Order ID as reference.',
    config: {
      bankName: 'HDFC Bank',
      accountName: 'Storefront Retail Pvt Ltd',
      accountNumber: 'XXXX-XXXX-4821',
      ifscCode: 'HDFC0000240',
    },
    updatedAt: '2026-09-14T16:20:00.000Z',
  },
  {
    id: 'pm-cod',
    code: 'cod',
    name: 'Cash on delivery (COD)',
    provider: 'Courier Collection',
    docsUrl: '',
    logoUrl: '',
    type: 'offline',
    description: 'Collect cash or UPI payment at the customer doorstep upon delivery.',
    enabled: true,
    isDefault: false,
    mode: 'live',
    feePercent: 0,
    fixedFee: 40,
    minAmount: 100,
    maxAmount: 15000,
    settlementDays: '5-7 business days',
    currencies: ['INR'],
    displayOrder: 6,
    instructions: 'Pay in cash or scan the delivery partner UPI QR when your package arrives.',
    config: {
      codFeeLabel: 'Cash handling charge',
      requirePhoneVerification: true,
    },
    updatedAt: '2026-09-20T08:00:00.000Z',
  },
];

const METHOD_FEE_RATE = {
  stripe: { pct: 2.9, fixed: 3, prefix: 'ch_3Q9x' },
  razorpay: { pct: 2.0, fixed: 0, prefix: 'pay_Pz8' },
  paypal: { pct: 3.4, fixed: 25, prefix: 'PP-' },
  upi: { pct: 0, fixed: 0, prefix: 'UTR' },
  bank_transfer: { pct: 0, fixed: 0, prefix: 'BNK-' },
  cod: { pct: 0, fixed: 40, prefix: 'COD-' },
};

function deriveStatus(order, index) {
  if (index % 13 === 0) return 'failed';
  if (index % 11 === 0) return 'partially_refunded';
  return order.paymentStatus;
}

function createTransaction(order, index) {
  const code = order.paymentMethod.code;
  const spec = METHOD_FEE_RATE[code] ?? { pct: 0, fixed: 0, prefix: 'TXN-' };
  const amount = order.amounts.total;
  const status = deriveStatus(order, index);
  const fee = status === 'failed' ? 0 : Math.round((amount * spec.pct) / 100 + spec.fixed);
  const refundedAmount = status === 'refunded'
    ? amount
    : status === 'partially_refunded'
      ? Math.round(amount * 0.4)
      : 0;
  const netAmount = status === 'failed' ? 0 : Math.max(0, amount - fee - refundedAmount);
  const chargeId = `${spec.prefix}${String(40120 + index * 37)}`;

  const refunds = refundedAmount > 0
    ? [{
        id: `REF-${1001 + index}`,
        amount: refundedAmount,
        reason: status === 'refunded' ? 'Order cancelled / returned by customer' : 'Partial adjustment for missing item',
        by: 'Owner',
        at: new Date(Date.parse(order.createdAt) + 86400000).toISOString(),
      }]
    : [];

  const history = [
    {
      status: 'pending',
      note: `Payment initiated via ${order.paymentMethod.label}`,
      by: 'System',
      at: order.createdAt,
    },
  ];
  if (status !== 'pending') {
    history.push({
      status,
      note: status === 'completed'
        ? `Payment captured (${chargeId})`
        : status === 'failed'
          ? 'Gateway declined authorization (insufficient funds)'
          : status === 'refunded'
            ? `Full refund of ${refundedAmount} processed`
            : `Partial refund of ${refundedAmount} processed`,
      by: status === 'failed' ? 'Gateway' : 'Owner',
      at: new Date(Date.parse(order.createdAt) + 3600000).toISOString(),
    });
  }

  return {
    id: `TXN-${2001 + index}`,
    chargeId,
    orderId: order.id,
    orderNumber: order.number,
    customer: { ...order.customer },
    paymentMethod: { ...order.paymentMethod },
    currency: order.currency,
    amount,
    fee,
    refundedAmount,
    netAmount,
    status,
    createdAt: order.createdAt,
    updatedAt: history[history.length - 1].at,
    gatewayMessage: status === 'failed'
      ? 'Card issuer declined the transaction.'
      : status === 'pending'
        ? 'Awaiting customer or bank settlement confirmation.'
        : 'Verified and reconciled.',
    refunds,
    history,
  };
}

export const transactionsMock = ordersMock.map((order, index) => createTransaction(order, index));
