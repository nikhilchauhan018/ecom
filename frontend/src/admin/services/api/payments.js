import { paymentMethodsMock, transactionsMock } from '../../data/payments.mock';
import {
  calculateFee,
  calculateNetAmount,
  normalizeMethodCode,
  summarizeTransactions,
  TRANSACTION_STATUSES,
} from '../../features/payments/paymentUtils';

const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 120));

const cloneTransaction = (item) => ({
  ...item,
  customer: { ...item.customer },
  paymentMethod: { ...item.paymentMethod },
  refunds: item.refunds.map((entry) => ({ ...entry })),
  history: item.history.map((entry) => ({ ...entry })),
});

const cloneMethod = (item) => ({
  ...item,
  currencies: [...item.currencies],
  config: { ...item.config },
});

function sortValue(item, field) {
  if (field === 'amount') return item.amount;
  if (field === 'fee') return item.fee;
  if (field === 'netAmount') return item.netAmount;
  if (field === 'customer') return item.customer.name.toLowerCase();
  if (field === 'method') return item.paymentMethod.label.toLowerCase();
  if (field === 'status') return item.status;
  if (field === 'id') return item.id;
  return item.createdAt;
}

export async function listTransactions({
  page = 1,
  pageSize = 10,
  search = '',
  status = '',
  method = '',
  dateFrom = '',
  dateTo = '',
  amountMin = '',
  amountMax = '',
  sort = 'createdAt',
  order = 'desc',
} = {}) {
  const query = String(search).trim().toLowerCase();
  const minAmount = amountMin === '' ? null : Number(amountMin);
  const maxAmount = amountMax === '' ? null : Number(amountMax);

  const filtered = transactionsMock.filter((item) => {
    const searchable = `${item.id} ${item.chargeId} ${item.orderNumber} ${item.customer.name} ${item.customer.email} ${item.paymentMethod.label}`.toLowerCase();
    const dateKey = item.createdAt.slice(0, 10);
    return (
      (!query || searchable.includes(query))
      && (!status || item.status === status)
      && (!method || item.paymentMethod.code === method)
      && (!dateFrom || dateKey >= dateFrom)
      && (!dateTo || dateKey <= dateTo)
      && (minAmount === null || Number.isNaN(minAmount) || item.amount >= minAmount)
      && (maxAmount === null || Number.isNaN(maxAmount) || item.amount <= maxAmount)
    );
  });

  const sorted = [...filtered].sort((left, right) => {
    const a = sortValue(left, sort);
    const b = sortValue(right, sort);
    const cmp = a < b ? -1 : a > b ? 1 : 0;
    return order === 'asc' ? cmp : -cmp;
  });

  const safeSize = Math.max(1, Number(pageSize) || 10);
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (safePage - 1) * safeSize;
  const data = sorted.slice(start, start + safeSize).map(cloneTransaction);

  return delay({
    data,
    meta: { page: safePage, pageSize: safeSize, total, totalPages },
    summary: summarizeTransactions(filtered),
  });
}

export async function getTransaction(id) {
  const found = transactionsMock.find((item) => item.id === String(id));
  return delay(found ? cloneTransaction(found) : null);
}

export async function updateTransactionStatus(id, { status, note = '' }) {
  if (!TRANSACTION_STATUSES.includes(status)) {
    throw new Error('Invalid payment status.');
  }
  const target = transactionsMock.find((item) => item.id === String(id));
  if (!target) {
    throw new Error('Transaction not found.');
  }
  const now = new Date().toISOString();
  target.status = status;
  if (status === 'failed') {
    target.fee = 0;
    target.netAmount = 0;
  } else {
    target.netAmount = calculateNetAmount(target.amount, target.fee, target.refundedAmount);
  }
  target.updatedAt = now;
  target.history.push({
    status,
    note: note.trim() || `Status updated to ${status.replace('_', ' ')}`,
    by: 'Owner',
    at: now,
  });
  return delay(cloneTransaction(target));
}

export async function refundTransaction(id, { amount, reason = '' }) {
  const target = transactionsMock.find((item) => item.id === String(id));
  if (!target) {
    throw new Error('Transaction not found.');
  }
  const remaining = Math.max(0, target.amount - target.refundedAmount);
  const refundValue = Number(amount);
  if (!Number.isFinite(refundValue) || refundValue <= 0) {
    throw new Error('Enter a valid refund amount greater than zero.');
  }
  if (refundValue > remaining) {
    throw new Error(`Refund amount cannot exceed the remaining refundable balance (${remaining}).`);
  }

  const now = new Date().toISOString();
  target.refundedAmount += refundValue;
  target.status = target.refundedAmount >= target.amount ? 'refunded' : 'partially_refunded';
  target.netAmount = calculateNetAmount(target.amount, target.fee, target.refundedAmount);
  target.updatedAt = now;
  target.refunds.unshift({
    id: `REF-${Date.now().toString().slice(-5)}`,
    amount: refundValue,
    reason: reason.trim() || 'Refund issued from admin panel',
    by: 'Owner',
    at: now,
  });
  target.history.push({
    status: target.status,
    note: reason.trim() ? `Refunded ${refundValue}: ${reason.trim()}` : `Refunded ${refundValue}`,
    by: 'Owner',
    at: now,
  });

  return delay(cloneTransaction(target));
}

export async function deleteTransaction(id) {
  const index = transactionsMock.findIndex((item) => item.id === String(id));
  if (index < 0) return delay({ deleted: false });
  transactionsMock.splice(index, 1);
  return delay({ deleted: true });
}

export async function bulkUpdateTransactionStatus(ids, status) {
  if (!TRANSACTION_STATUSES.includes(status)) {
    throw new Error('Invalid payment status.');
  }
  const updated = [];
  const now = new Date().toISOString();
  ids.forEach((id) => {
    const target = transactionsMock.find((item) => item.id === String(id));
    if (!target) return;
    target.status = status;
    target.netAmount = status === 'failed' ? 0 : calculateNetAmount(target.amount, target.fee, target.refundedAmount);
    target.updatedAt = now;
    target.history.push({
      status,
      note: `Bulk status update to ${status.replace('_', ' ')}`,
      by: 'Owner',
      at: now,
    });
    updated.push(target.id);
  });
  return delay({ updated });
}

export async function bulkDeleteTransactions(ids) {
  const idSet = new Set(ids.map(String));
  const deleted = [];
  for (let i = transactionsMock.length - 1; i >= 0; i -= 1) {
    if (idSet.has(transactionsMock[i].id)) {
      deleted.push(transactionsMock[i].id);
      transactionsMock.splice(i, 1);
    }
  }
  return delay({ deleted });
}

export async function listPaymentMethodsConfig({ search = '', type = '', status = '' } = {}) {
  const query = String(search).trim().toLowerCase();
  const data = paymentMethodsMock
    .filter((method) => {
      const searchable = `${method.name} ${method.provider} ${method.code} ${method.description}`.toLowerCase();
      const statusMatch = !status
        || (status === 'enabled' && method.enabled)
        || (status === 'disabled' && !method.enabled);
      return (!query || searchable.includes(query)) && (!type || method.type === type) && statusMatch;
    })
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map(cloneMethod);

  const activeCount = paymentMethodsMock.filter((item) => item.enabled).length;
  const defaultMethod = paymentMethodsMock.find((item) => item.isDefault) ?? null;

  return delay({
    data,
    meta: {
      total: paymentMethodsMock.length,
      filteredTotal: data.length,
      activeCount,
      defaultMethodId: defaultMethod?.id ?? null,
      defaultMethodName: defaultMethod?.name ?? 'None',
    },
  });
}

export async function createPaymentMethod(payload) {
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Payment method name is required.');
  const code = normalizeMethodCode(payload.code || name);
  if (paymentMethodsMock.some((item) => item.code === code)) {
    throw new Error(`A payment method with code "${code}" already exists.`);
  }

  const now = new Date().toISOString();
  const rawConfig = { ...(payload.config || {}) };
  if (rawConfig.secret) rawConfig.hasSecret = true;
  if (rawConfig.secretKey) rawConfig.hasSecret = true;
  if (rawConfig.clientSecret) rawConfig.hasSecret = true;
  if (rawConfig.webhookSecret) rawConfig.hasWebhookSecret = true;

  const nextMethod = {
    id: `pm-${code}-${Date.now().toString().slice(-4)}`,
    code,
    name,
    provider: String(payload.provider || name).trim(),
    docsUrl: String(payload.docsUrl || '').trim(),
    logoUrl: String(payload.logoUrl || '').trim(),
    type: payload.type === 'offline' ? 'offline' : 'online',
    description: String(payload.description || '').trim(),
    enabled: Boolean(payload.enabled),
    isDefault: Boolean(payload.isDefault),
    mode: payload.mode === 'sandbox' ? 'sandbox' : 'live',
    feePercent: Math.max(0, Number(payload.feePercent) || 0),
    fixedFee: Math.max(0, Number(payload.fixedFee) || 0),
    minAmount: Math.max(0, Number(payload.minAmount) || 0),
    maxAmount: Math.max(0, Number(payload.maxAmount) || 0),
    settlementDays: String(payload.settlementDays || '1-2 business days').trim(),
    currencies: Array.isArray(payload.currencies) && payload.currencies.length ? payload.currencies : ['INR'],
    displayOrder: paymentMethodsMock.length + 1,
    instructions: String(payload.instructions || '').trim(),
    config: rawConfig,
    updatedAt: now,
  };

  if (nextMethod.isDefault) {
    nextMethod.enabled = true;
    paymentMethodsMock.forEach((item) => { item.isDefault = false; });
  }

  paymentMethodsMock.push(nextMethod);
  return delay(cloneMethod(nextMethod));
}

export async function updatePaymentMethod(id, patch) {
  const target = paymentMethodsMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Payment method not found.');

  const name = patch.name !== undefined ? String(patch.name).trim() : target.name;
  if (!name) throw new Error('Payment method name is required.');

  const now = new Date().toISOString();
  target.name = name;
  if (patch.provider !== undefined) target.provider = String(patch.provider).trim();
  if (patch.logoUrl !== undefined) target.logoUrl = String(patch.logoUrl).trim();
  if (patch.type !== undefined) target.type = patch.type === 'offline' ? 'offline' : 'online';
  if (patch.description !== undefined) target.description = String(patch.description).trim();
  if (patch.mode !== undefined) target.mode = patch.mode === 'sandbox' ? 'sandbox' : 'live';
  if (patch.feePercent !== undefined) target.feePercent = Math.max(0, Number(patch.feePercent) || 0);
  if (patch.fixedFee !== undefined) target.fixedFee = Math.max(0, Number(patch.fixedFee) || 0);
  if (patch.minAmount !== undefined) target.minAmount = Math.max(0, Number(patch.minAmount) || 0);
  if (patch.maxAmount !== undefined) target.maxAmount = Math.max(0, Number(patch.maxAmount) || 0);
  if (patch.settlementDays !== undefined) target.settlementDays = String(patch.settlementDays).trim();
  if (Array.isArray(patch.currencies) && patch.currencies.length) target.currencies = [...patch.currencies];
  if (patch.instructions !== undefined) target.instructions = String(patch.instructions).trim();
  if (patch.config !== undefined) {
    const merged = { ...target.config, ...patch.config };
    if (patch.config.secret) merged.hasSecret = true;
    if (patch.config.secretKey) merged.hasSecret = true;
    if (patch.config.clientSecret) merged.hasSecret = true;
    if (patch.config.webhookSecret) merged.hasWebhookSecret = true;
    target.config = merged;
  }
  if (patch.enabled !== undefined) {
    if (!patch.enabled && target.isDefault) {
      throw new Error('Set another default payment method before disabling this one.');
    }
    target.enabled = Boolean(patch.enabled);
  }
  if (patch.isDefault) {
    target.enabled = true;
    paymentMethodsMock.forEach((item) => { item.isDefault = item.id === target.id; });
  }
  target.updatedAt = now;

  calculateFee(1000, target.feePercent, target.fixedFee);

  return delay(cloneMethod(target));
}

export async function togglePaymentMethod(id) {
  const target = paymentMethodsMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Payment method not found.');
  if (target.enabled && target.isDefault) {
    throw new Error('Set another default payment method before disabling this one.');
  }
  target.enabled = !target.enabled;
  target.updatedAt = new Date().toISOString();
  return delay(cloneMethod(target));
}

export async function setDefaultPaymentMethod(id) {
  const target = paymentMethodsMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Payment method not found.');
  target.enabled = true;
  paymentMethodsMock.forEach((item) => { item.isDefault = item.id === target.id; });
  target.updatedAt = new Date().toISOString();
  return delay(cloneMethod(target));
}

export async function deletePaymentMethod(id) {
  const index = paymentMethodsMock.findIndex((item) => item.id === String(id));
  if (index < 0) return delay({ deleted: false });
  if (paymentMethodsMock[index].isDefault) {
    throw new Error('Cannot delete the default payment method. Choose another default first.');
  }
  paymentMethodsMock.splice(index, 1);
  return delay({ deleted: true });
}
