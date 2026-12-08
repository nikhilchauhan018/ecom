import { buildQueryString, ecommerceRequest } from './ecommerceClient';

export function listInvoices({ search = '', status = '' } = {}) {
  return ecommerceRequest(`/invoices${buildQueryString({ search, status })}`);
}

export function getInvoice(id) {
  return ecommerceRequest(`/invoices/${encodeURIComponent(id)}`, { allowNotFoundNull: true });
}

export function deleteInvoice(id) {
  return ecommerceRequest(`/invoices/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
