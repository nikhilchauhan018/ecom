import { buildQueryString, ecommerceRequest } from './ecommerceClient';

export function listCategories({ search = '', status = '', parentId = '' } = {}) {
  return ecommerceRequest(`/categories${buildQueryString({ search, status, parentId })}`);
}

export function getCategory(id) {
  return ecommerceRequest(`/categories/${encodeURIComponent(id)}`, { allowNotFoundNull: true });
}

export function createCategory(payload) {
  return ecommerceRequest('/categories', { method: 'POST', body: payload });
}

export function updateCategory(id, payload) {
  return ecommerceRequest(`/categories/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    allowNotFoundNull: true,
  });
}

export function deleteCategory(id) {
  return ecommerceRequest(`/categories/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
