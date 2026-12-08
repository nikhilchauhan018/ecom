import { buildQueryString, ecommerceRequest } from './ecommerceClient';

export function listReturns({ search = '', status = '' } = {}) {
  return ecommerceRequest(`/returns${buildQueryString({ search, status })}`);
}

export function getReturn(id) {
  return ecommerceRequest(`/returns/${encodeURIComponent(id)}`, { allowNotFoundNull: true });
}

export function createReturn(payload) {
  return ecommerceRequest('/returns', { method: 'POST', body: payload });
}

export function updateReturnStatus(id, { status, adminNote = '' }) {
  return ecommerceRequest(`/returns/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { status, adminNote },
  });
}
