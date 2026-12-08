import { buildQueryString, ecommerceRequest } from './ecommerceClient';

export function listDiscounts({ search = '', status = '', type = '' } = {}) {
  return ecommerceRequest(`/discounts${buildQueryString({ search, status, type })}`);
}

export function getDiscount(id) {
  return ecommerceRequest(`/discounts/${encodeURIComponent(id)}`, { allowNotFoundNull: true });
}

export function createDiscount(payload) {
  return ecommerceRequest('/discounts', { method: 'POST', body: payload });
}

export function updateDiscount(id, payload) {
  return ecommerceRequest(`/discounts/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    allowNotFoundNull: true,
  });
}

export function deleteDiscount(id) {
  return ecommerceRequest(`/discounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function calculateCouponDiscount(coupon, subtotal) {
  const base = Math.max(0, Number(subtotal) || 0);
  if (!coupon || base <= 0) return 0;
  if (coupon.type === 'fixed') {
    return Math.min(base, Math.max(0, Number(coupon.value) || 0));
  }
  const pct = Math.max(0, Math.min(100, Number(coupon.value ?? coupon.percent) || 0));
  return Math.min(base, Math.round((base * pct) / 100));
}

export function validateDiscountCode(code, subtotal = 0) {
  return ecommerceRequest('/discounts/validate', {
    method: 'POST',
    auth: false,
    prefix: '/api/ecommerce',
    body: { code, subtotal },
  });
}

export function recordDiscountUsage(code) {
  return ecommerceRequest('/discounts/redeem', {
    method: 'POST',
    auth: false,
    prefix: '/api/ecommerce',
    body: { code },
  });
}
