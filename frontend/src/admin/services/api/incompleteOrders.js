import { buildQueryString, ecommerceRequest } from './ecommerceClient';
import { IncompleteOrderError } from '../../features/incomplete-orders/incompleteOrderQuery.js';

export function listIncompleteOrders(query = {}) {
  return ecommerceRequest(`/incomplete-orders${buildQueryString(query)}`);
}

export function getIncompleteOrder(id) {
  return ecommerceRequest(`/incomplete-orders/${encodeURIComponent(id)}`, {
    allowNotFoundNull: true,
  });
}

export async function deleteIncompleteOrders(ids) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new IncompleteOrderError('invalid_selection');
  }
  try {
    return await ecommerceRequest('/incomplete-orders/bulk-delete', {
      method: 'POST',
      body: { ids },
    });
  } catch (err) {
    if (err.code) throw new IncompleteOrderError(err.code);
    throw err;
  }
}
