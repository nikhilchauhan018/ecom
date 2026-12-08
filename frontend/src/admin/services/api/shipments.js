import { buildQueryString, ecommerceRequest } from './ecommerceClient';

export function listShipments({ search = '', status = '' } = {}) {
  return ecommerceRequest(`/shipments${buildQueryString({ search, status })}`);
}

export function getShipment(id) {
  return ecommerceRequest(`/shipments/${encodeURIComponent(id)}`, { allowNotFoundNull: true });
}

export function updateShipment(id, payload) {
  return ecommerceRequest(`/shipments/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    allowNotFoundNull: true,
  });
}
