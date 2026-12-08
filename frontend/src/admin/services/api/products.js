import { buildQueryString, ecommerceRequest } from './ecommerceClient';
import { validateVariantPrice } from '../../features/product-prices/priceUtils';

export async function getProductCategories() {
  const res = await ecommerceRequest('/products/categories');
  return res.categories || [];
}

export function listProducts({
  page = 1,
  pageSize = 20,
  search = '',
  category = '',
  status = '',
  stockState = '',
  priceMin = '',
  priceMax = '',
  sort = 'updatedAt',
  order = 'desc',
} = {}) {
  return ecommerceRequest(
    `/products${buildQueryString({
      page,
      pageSize,
      search,
      category,
      status,
      stockState,
      priceMin,
      priceMax,
      sort,
      order,
    })}`,
  );
}

export function getProduct(id) {
  return ecommerceRequest(`/products/${encodeURIComponent(id)}`, { allowNotFoundNull: true });
}

export function createProduct(payload) {
  return ecommerceRequest('/products', { method: 'POST', body: payload });
}

export function updateProduct(id, payload) {
  return ecommerceRequest(`/products/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: payload,
    allowNotFoundNull: true,
  });
}

export function duplicateProduct(id) {
  return ecommerceRequest(`/products/${encodeURIComponent(id)}/duplicate`, {
    method: 'POST',
    body: {},
    allowNotFoundNull: true,
  });
}

export function deleteProduct(id) {
  return ecommerceRequest(`/products/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function importProducts(rows) {
  return ecommerceRequest('/products/import', { method: 'POST', body: { rows } });
}

export function listProductPrices({ search = '', category = '', discountFilter = '' } = {}) {
  return ecommerceRequest(`/prices${buildQueryString({ search, category, discountFilter })}`);
}

export function updateVariantPrice(_productId, variantId, { price, salePrice, cost }) {
  const error = validateVariantPrice({ price, salePrice, cost });
  if (error) return Promise.reject(new Error(error));

  return ecommerceRequest(`/prices/${encodeURIComponent(variantId)}`, {
    method: 'PATCH',
    body: {
      price: Number(price),
      salePrice:
        salePrice === '' || salePrice === null || salePrice === undefined
          ? null
          : Number(salePrice),
      cost: cost === '' || cost === null || cost === undefined ? null : Number(cost),
    },
  });
}

export function bulkAdjustVariantPrices(variantIds, { mode, percent }) {
  if (!Array.isArray(variantIds) || !variantIds.length) {
    return Promise.resolve({ updated: 0 });
  }
  return ecommerceRequest('/prices/bulk-adjust', {
    method: 'POST',
    body: { variantIds, mode, percent: Number(percent) || 0 },
  });
}
