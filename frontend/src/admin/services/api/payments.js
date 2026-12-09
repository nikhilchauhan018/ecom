import { buildQueryString, ecommerceRequest } from './ecommerceClient';

const PAYMENTS_PREFIX = '/api/admin/payments';
const PUBLIC_PAYMENTS_PREFIX = '/api/payments';

const paymentsRequest = (path, options = {}) =>
  ecommerceRequest(path, { ...options, prefix: PAYMENTS_PREFIX });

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
  const qs = buildQueryString({
    page,
    pageSize,
    search,
    status,
    method,
    dateFrom,
    dateTo,
    amountMin,
    amountMax,
    sort,
    order,
  });
  return paymentsRequest(`/transactions${qs}`);
}

export async function getTransaction(id) {
  return paymentsRequest(`/transactions/${encodeURIComponent(String(id))}`, {
    allowNotFoundNull: true,
  });
}

export async function createTransaction(payload) {
  return paymentsRequest('/transactions', {
    method: 'POST',
    body: payload,
  });
}

export async function updateTransactionStatus(id, { status, note = '' }) {
  return paymentsRequest(`/transactions/${encodeURIComponent(String(id))}/status`, {
    method: 'POST',
    body: { status, note },
  });
}

export async function refundTransaction(id, { amount, reason = '' }) {
  return paymentsRequest(`/transactions/${encodeURIComponent(String(id))}/refund`, {
    method: 'POST',
    body: { amount: Number(amount), reason },
  });
}

export async function deleteTransaction(id) {
  return paymentsRequest(`/transactions/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

export async function bulkUpdateTransactionStatus(ids, status) {
  return paymentsRequest('/transactions/bulk-status', {
    method: 'POST',
    body: { ids, status },
  });
}

export async function bulkDeleteTransactions(ids) {
  return paymentsRequest('/transactions/bulk-delete', {
    method: 'POST',
    body: { ids },
  });
}

export async function listPaymentMethodsConfig({ search = '', type = '', status = '' } = {}) {
  const qs = buildQueryString({ search, type, status });
  return paymentsRequest(`/methods${qs}`);
}

export async function listPublicPaymentMethods() {
  return ecommerceRequest('/methods', {
    auth: false,
    prefix: PUBLIC_PAYMENTS_PREFIX,
  });
}

export async function createPaymentMethod(payload) {
  return paymentsRequest('/methods', {
    method: 'POST',
    body: payload,
  });
}

export async function updatePaymentMethod(id, patch) {
  return paymentsRequest(`/methods/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: patch,
  });
}

export async function togglePaymentMethod(id) {
  return paymentsRequest(`/methods/${encodeURIComponent(String(id))}/toggle`, {
    method: 'POST',
  });
}

export async function setDefaultPaymentMethod(id) {
  return paymentsRequest(`/methods/${encodeURIComponent(String(id))}/set-default`, {
    method: 'POST',
  });
}

export async function deletePaymentMethod(id) {
  return paymentsRequest(`/methods/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}
