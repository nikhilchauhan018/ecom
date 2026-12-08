import { buildQueryString, ecommerceRequest } from './ecommerceClient';

export function listShippingMethods({ search = '', zoneId = '', status = '' } = {}) {
  return ecommerceRequest(`/shipping/methods${buildQueryString({ search, zoneId, status })}`);
}

export function getShippingMetadata() {
  return ecommerceRequest('/shipping/zones');
}

export function getShippingMethod(id) {
  return ecommerceRequest(`/shipping/methods/${encodeURIComponent(id)}`, {
    allowNotFoundNull: true,
  });
}

export function createShippingZone(payload) {
  return ecommerceRequest('/shipping/zones', { method: 'POST', body: payload });
}

export function createShippingMethod(payload) {
  return ecommerceRequest('/shipping/methods', { method: 'POST', body: payload });
}

export function updateShippingMethod(id, payload) {
  return ecommerceRequest(`/shipping/methods/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    allowNotFoundNull: true,
  });
}

export function deleteShippingMethod(id) {
  return ecommerceRequest(`/shipping/methods/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
