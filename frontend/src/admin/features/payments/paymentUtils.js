export const TRANSACTION_STATUSES = ['completed', 'pending', 'failed', 'refunded', 'partially_refunded'];

export const TRANSACTION_STATUS_LABELS = {
  completed: 'Completed',
  pending: 'Pending',
  failed: 'Failed',
  refunded: 'Refunded',
  partially_refunded: 'Partially refunded',
};

export const PAYMENT_METHOD_TYPES = {
  online: 'Online gateway',
  offline: 'Offline / Manual',
};

export const PAYMENT_METHOD_STATUSES = {
  enabled: 'Active',
  disabled: 'Inactive',
};

const TRANSACTION_TONES = {
  completed: 'ok',
  pending: 'wait',
  partially_refunded: 'wait',
  failed: 'bad',
  refunded: 'bad',
};

export function transactionStatusLabel(status) {
  return TRANSACTION_STATUS_LABELS[status] ?? status;
}

export function transactionStatusTone(status) {
  return TRANSACTION_TONES[status] ?? 'wait';
}

export function paymentDateLabel(value, locale = 'en-IN') {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function paymentDateTimeLabel(value, locale = 'en-IN') {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function calculateFee(amount, feePercent = 0, fixedFee = 0) {
  const safeAmount = Math.max(0, Number(amount) || 0);
  const pct = Math.max(0, Number(feePercent) || 0);
  const fixed = Math.max(0, Number(fixedFee) || 0);
  return Math.round((safeAmount * pct) / 100 + fixed);
}

export function calculateNetAmount(amount, fee = 0, refundedAmount = 0) {
  return Math.max(0, (Number(amount) || 0) - (Number(fee) || 0) - (Number(refundedAmount) || 0));
}

export function summarizeTransactions(transactions = []) {
  return transactions.reduce((acc, item) => {
    acc.count += 1;
    if (item.status === 'completed' || item.status === 'partially_refunded') {
      acc.grossVolume += item.amount;
      acc.netVolume += item.netAmount;
      acc.completedCount += 1;
    } else if (item.status === 'pending') {
      acc.pendingVolume += item.amount;
      acc.pendingCount += 1;
    } else if (item.status === 'failed') {
      acc.failedCount += 1;
    }
    if (item.refundedAmount > 0) {
      acc.refundedVolume += item.refundedAmount;
    }
    return acc;
  }, {
    count: 0,
    completedCount: 0,
    pendingCount: 0,
    failedCount: 0,
    grossVolume: 0,
    netVolume: 0,
    pendingVolume: 0,
    refundedVolume: 0,
  });
}

export function formatFeeSummary(method, formatMoney) {
  const hasPct = Number(method.feePercent) > 0;
  const hasFixed = Number(method.fixedFee) > 0;
  if (!hasPct && !hasFixed) return 'No processing fee';
  if (hasPct && hasFixed) return `${method.feePercent}% + ${formatMoney(method.fixedFee)}`;
  if (hasPct) return `${method.feePercent}% per transaction`;
  return `${formatMoney(method.fixedFee)} flat fee`;
}

export function normalizeMethodCode(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'custom_method';
}

export function validateRefundAmount(amount, totalAmount, alreadyRefunded = 0) {
  const remaining = Math.max(0, Number(totalAmount) - Number(alreadyRefunded));
  const parsed = Number(amount);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 'Enter an amount greater than 0.';
  }
  if (parsed > remaining) {
    return `Amount cannot exceed refundable balance (${remaining}).`;
  }
  return '';
}

export function canRefundTransaction(transaction) {
  if (!transaction) return false;
  if (transaction.status === 'failed' || transaction.status === 'pending' || transaction.status === 'refunded') {
    return false;
  }
  return Math.max(0, transaction.amount - (transaction.refundedAmount || 0)) > 0;
}

export function escapePaymentCsvCell(value) {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
