import { buildQueryString, ecommerceRequest } from './ecommerceClient';

export function listCustomers({ search = '', status = '' } = {}) {
  return ecommerceRequest(`/customers${buildQueryString({ search, status })}`);
}

export function getCustomer(id) {
  return ecommerceRequest(`/customers/${encodeURIComponent(id)}`, { allowNotFoundNull: true });
}

export function createCustomer(payload) {
  return ecommerceRequest('/customers', { method: 'POST', body: payload });
}

export function updateCustomer(id, payload) {
  return ecommerceRequest(`/customers/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    allowNotFoundNull: true,
  });
}
