import { adminAuthStore } from './adminAuth';
import { buildQueryString, ecommerceRequest } from './ecommerceClient';

const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';

const ADMIN_ADS_PREFIX = '/api/admin/ads';
const PUBLIC_ADS_PREFIX = '/api/ads';

const adsRequest = (path, options = {}) =>
  ecommerceRequest(path, { ...options, prefix: ADMIN_ADS_PREFIX });

export function resolveAdImageUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/ads/media/') && API_ORIGIN) {
    return `${API_ORIGIN}${trimmed}`;
  }
  return trimmed;
}

export async function listAds({
  page = 1,
  pageSize = 10,
  search = '',
  placement = '',
  status = '',
  sort = 'updatedAt',
  order = 'desc',
} = {}) {
  const qs = buildQueryString({
    page,
    pageSize,
    search,
    placement,
    status,
    sort,
    order,
  });
  return adsRequest(`/${qs}`);
}

export async function getAd(id) {
  return adsRequest(`/${encodeURIComponent(String(id))}`, {
    allowNotFoundNull: true,
  });
}

export async function createAd(payload) {
  return adsRequest('/', {
    method: 'POST',
    body: payload,
  });
}

export async function updateAd(id, payload) {
  return adsRequest(`/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: payload,
  });
}

export async function toggleAdStatus(id) {
  return adsRequest(`/${encodeURIComponent(String(id))}/toggle`, {
    method: 'POST',
  });
}

export async function duplicateAd(id) {
  return adsRequest(`/${encodeURIComponent(String(id))}/duplicate`, {
    method: 'POST',
  });
}

export async function deleteAd(id) {
  return adsRequest(`/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

export async function bulkUpdateAdStatus(ids, status) {
  return adsRequest('/bulk-status', {
    method: 'POST',
    body: { ids, status },
  });
}

export async function bulkDeleteAds(ids) {
  return adsRequest('/bulk-delete', {
    method: 'POST',
    body: { ids },
  });
}

export async function uploadAdImage(file) {
  const token = adminAuthStore.getToken();
  if (!token) {
    const err = new Error('Admin session required.');
    err.status = 401;
    throw err;
  }

  const formData = new FormData();
  formData.append('image', file);

  let response;
  try {
    response = await fetch(`${API_ORIGIN}${ADMIN_ADS_PREFIX}/upload-image`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
  } catch {
    throw new Error('Unable to reach the store API server. Please try again.');
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  let data = {};
  if (isJson) {
    try {
      data = await response.json();
    } catch {
      data = {};
    }
  }

  if (response.status === 401) {
    adminAuthStore.clearSession();
  }

  if (!response.ok || !isJson || !data.url) {
    throw new Error(data.error || 'Unable to upload banner image.');
  }

  return data.url;
}

export async function listPublishedAdsByPlacement(placement) {
  const qs = buildQueryString({ placement: String(placement || '').trim() });
  const res = await ecommerceRequest(`/placements${qs}`, {
    auth: false,
    prefix: PUBLIC_ADS_PREFIX,
  });
  return Array.isArray(res?.data) ? res.data : [];
}

export async function recordAdImpression(id) {
  try {
    return await ecommerceRequest(`/${encodeURIComponent(String(id))}/impression`, {
      method: 'POST',
      auth: false,
      prefix: PUBLIC_ADS_PREFIX,
    });
  } catch {
    return null;
  }
}

export async function recordAdClick(id) {
  try {
    return await ecommerceRequest(`/${encodeURIComponent(String(id))}/click`, {
      method: 'POST',
      auth: false,
      prefix: PUBLIC_ADS_PREFIX,
    });
  } catch {
    return null;
  }
}
