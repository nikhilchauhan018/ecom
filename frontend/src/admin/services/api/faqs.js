import { buildQueryString, ecommerceRequest } from './ecommerceClient';
import { slugifyFaqCategory } from '../../features/faqs/faqUtils';

const ADMIN_FAQS_PREFIX = '/api/admin/faqs';
const PUBLIC_FAQS_PREFIX = '/api/faqs';

const faqsRequest = (path, options = {}) =>
  ecommerceRequest(path, { ...options, prefix: ADMIN_FAQS_PREFIX });

export async function listFaqCategories({ search = '', status = '' } = {}) {
  const qs = buildQueryString({ search, status });
  return faqsRequest(`/categories${qs}`);
}

export async function createFaqCategory(payload) {
  const slug = slugifyFaqCategory(payload.slug || payload.name);
  return faqsRequest('/categories', {
    method: 'POST',
    body: {
      name: String(payload.name || '').trim(),
      slug,
      description: String(payload.description || '').trim(),
      order: Number(payload.order) > 0 ? Number(payload.order) : undefined,
      status: payload.status === 'draft' ? 'draft' : 'published',
    },
  });
}

export async function updateFaqCategory(id, payload) {
  const slug = slugifyFaqCategory(payload.slug || payload.name);
  return faqsRequest(`/categories/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: {
      name: String(payload.name || '').trim(),
      slug,
      description: String(payload.description || '').trim(),
      order: Number(payload.order) > 0 ? Number(payload.order) : undefined,
      status: payload.status === 'draft' ? 'draft' : 'published',
    },
  });
}

export async function toggleFaqCategoryStatus(id) {
  return faqsRequest(`/categories/${encodeURIComponent(String(id))}/toggle`, {
    method: 'POST',
  });
}

export async function reorderFaqCategory(id, direction) {
  const res = await faqsRequest(`/categories/${encodeURIComponent(String(id))}/reorder`, {
    method: 'POST',
    body: { direction },
  });
  return Array.isArray(res?.data) ? res.data : [];
}

export async function deleteFaqCategory(id) {
  return faqsRequest(`/categories/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

export async function listFaqs({
  search = '',
  categoryId = '',
  status = '',
  placement = '',
  sort = 'order',
  dir = 'asc',
  page = 1,
  perPage = 10,
} = {}) {
  const qs = buildQueryString({
    search,
    categoryId,
    status,
    placement,
    sort,
    dir,
    page,
    perPage,
  });
  return faqsRequest(`/${qs}`);
}

export async function getFaq(id) {
  return faqsRequest(`/${encodeURIComponent(String(id))}`);
}

export async function createFaq(payload) {
  return faqsRequest('/', {
    method: 'POST',
    body: {
      categoryId: String(payload.categoryId || '').trim(),
      question: String(payload.question || '').trim(),
      answer: String(payload.answer || '').trim(),
      placements: Array.isArray(payload.placements) ? [...payload.placements] : ['help_center'],
      order: Number(payload.order) > 0 ? Number(payload.order) : undefined,
      featured: Boolean(payload.featured),
      includeInSchema: payload.includeInSchema !== false,
      status: payload.status === 'draft' ? 'draft' : 'published',
    },
  });
}

export async function updateFaq(id, payload) {
  return faqsRequest(`/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: {
      categoryId: String(payload.categoryId || '').trim(),
      question: String(payload.question || '').trim(),
      answer: String(payload.answer || '').trim(),
      placements: Array.isArray(payload.placements) ? [...payload.placements] : ['help_center'],
      order: Number(payload.order) > 0 ? Number(payload.order) : undefined,
      featured: Boolean(payload.featured),
      includeInSchema: Boolean(payload.includeInSchema),
      status: payload.status === 'draft' ? 'draft' : 'published',
    },
  });
}

export async function toggleFaqStatus(id) {
  return faqsRequest(`/${encodeURIComponent(String(id))}/toggle`, {
    method: 'POST',
  });
}

export async function reorderFaq(id, direction) {
  const res = await faqsRequest(`/${encodeURIComponent(String(id))}/reorder`, {
    method: 'POST',
    body: { direction },
  });
  return Array.isArray(res?.data) ? res.data : [];
}

export async function deleteFaq(id) {
  return faqsRequest(`/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

export async function bulkUpdateFaqStatus(ids, status) {
  return faqsRequest('/bulk-status', {
    method: 'POST',
    body: {
      ids: Array.isArray(ids) ? ids.map(String) : [],
      status: status === 'draft' ? 'draft' : 'published',
    },
  });
}

export async function bulkDeleteFaqs(ids) {
  return faqsRequest('/bulk-delete', {
    method: 'POST',
    body: {
      ids: Array.isArray(ids) ? ids.map(String) : [],
    },
  });
}

export async function listPublishedFaqs({ placement = '', categoryId = '', search = '' } = {}) {
  const qs = buildQueryString({ placement, categoryId, search });
  return ecommerceRequest(`/${qs}`, {
    auth: false,
    prefix: PUBLIC_FAQS_PREFIX,
  });
}

export async function voteFaqHelpful(id, helpful = true) {
  return ecommerceRequest(`/${encodeURIComponent(String(id))}/vote`, {
    method: 'POST',
    body: { helpful: Boolean(helpful) },
    auth: false,
    prefix: PUBLIC_FAQS_PREFIX,
  });
}
