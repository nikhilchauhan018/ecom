import { buildQueryString, ecommerceRequest } from './ecommerceClient';

export function listInventory({ search = '', category = '', status = '' } = {}) {
  return ecommerceRequest(`/inventory${buildQueryString({ search, category, status })}`);
}

export async function getInventoryCategories() {
  const res = await ecommerceRequest('/products/categories');
  return res.categories || [];
}

export async function getInventoryVariantIds() {
  const res = await ecommerceRequest('/inventory');
  return (res.data || []).map((row) => row.id);
}

export function getInventorySettings() {
  return ecommerceRequest('/inventory/settings');
}

export function updateInventorySettings(payload) {
  return ecommerceRequest('/inventory/settings', { method: 'PATCH', body: payload });
}

export function bulkUpdateInventory(rows) {
  return ecommerceRequest('/inventory/bulk-update', { method: 'POST', body: { rows } });
}

export function importInventory(rows) {
  return bulkUpdateInventory(
    (rows || []).map((row) => ({ variantId: row.variantId, threshold: row.threshold })),
  );
}

export function getInventorySummary() {
  return ecommerceRequest('/inventory/summary');
}

export function adjustStock(variantId, { delta, set, reason, note = '' }) {
  if (!reason) {
    return Promise.resolve({ updated: false, error: 'A stock adjustment reason is required.' });
  }
  const body = { reason, note };
  if (set !== undefined) body.set = Number(set);
  else body.delta = Number(delta || 0);
  return ecommerceRequest(`/inventory/${encodeURIComponent(variantId)}/adjust`, {
    method: 'POST',
    body,
  });
}

export async function getStockMovements(variantId) {
  const res = await ecommerceRequest(`/inventory/${encodeURIComponent(variantId)}/movements`);
  return res.data || [];
}
