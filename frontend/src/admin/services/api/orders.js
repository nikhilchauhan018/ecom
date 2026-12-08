import { buildQueryString, ecommerceRequest } from './ecommerceClient';
import { OrderError, stripProtectedFields } from '../../features/orders/orderActions';

export function listOrders({
  page = 1,
  pageSize = 10,
  search = '',
  sort = 'createdAt',
  order = 'desc',
  status,
  paymentStatus,
  paymentMethod,
  dateFrom,
  dateTo,
  amountMin,
  amountMax,
  customer,
} = {}) {
  return ecommerceRequest(
    `/orders${buildQueryString({
      page,
      pageSize,
      search,
      sort,
      order,
      status,
      paymentStatus,
      paymentMethod,
      dateFrom,
      dateTo,
      amountMin,
      amountMax,
      customer,
    })}`,
  );
}

export async function listPaymentMethods() {
  const options = await getOrderFormOptions();
  return options.paymentMethods || [];
}

export function getOrderFormOptions() {
  return ecommerceRequest('/orders/form-options');
}

export function getOrder(id) {
  return ecommerceRequest(`/orders/${encodeURIComponent(id)}`, { allowNotFoundNull: true });
}

export function getOrderCounts() {
  return ecommerceRequest('/orders/counts');
}

export async function createOrder(payload) {
  const customer = payload?.customer;
  if (!customer?.name || !customer?.email || !Array.isArray(payload?.items) || payload.items.length === 0) {
    throw new OrderError('invalid_order');
  }
  try {
    return await ecommerceRequest('/orders', {
      method: 'POST',
      body: stripProtectedFields(payload),
    });
  } catch (err) {
    if (err.code) throw new OrderError(err.code);
    throw err;
  }
}

export function updateOrder(id, payload) {
  return ecommerceRequest(`/orders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: stripProtectedFields(payload),
    allowNotFoundNull: true,
  });
}

export async function updateOrderStatus(id, status, options = {}) {
  try {
    return await ecommerceRequest(`/orders/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      body: { status, note: options.note || '' },
      allowNotFoundNull: true,
    });
  } catch (err) {
    if (err.code) throw new OrderError(err.code);
    throw err;
  }
}

export async function bulkUpdateStatus(ids, status) {
  try {
    return await ecommerceRequest('/orders/bulk-status', {
      method: 'POST',
      body: { ids, status },
    });
  } catch (err) {
    if (err.code) throw new OrderError(err.code);
    throw err;
  }
}

export function deleteOrder(id) {
  return ecommerceRequest(`/orders/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function bulkDelete(ids) {
  try {
    return await ecommerceRequest('/orders/bulk-delete', {
      method: 'POST',
      body: { ids },
    });
  } catch (err) {
    if (err.code) throw new OrderError(err.code);
    throw err;
  }
}

export function refundOrder(id, payload) {
  return ecommerceRequest(`/orders/${encodeURIComponent(id)}/refund`, {
    method: 'POST',
    body: payload,
    allowNotFoundNull: true,
  });
}

export function addOrderNote(id, text) {
  return ecommerceRequest(`/orders/${encodeURIComponent(id)}/notes`, {
    method: 'POST',
    body: { text },
    allowNotFoundNull: true,
  });
}
