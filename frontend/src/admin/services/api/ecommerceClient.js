import { adminAuthStore } from './adminAuth';

const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';

export function buildQueryString(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      qs.set(key, String(value));
    }
  });
  const encoded = qs.toString();
  return encoded ? `?${encoded}` : '';
}

export async function ecommerceRequest(
  path,
  { method = 'GET', body, auth = true, prefix = '/api/admin/ecommerce', allowNotFoundNull = false } = {},
) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = adminAuthStore.getToken();
    if (!token) {
      const err = new Error('Admin session required.');
      err.status = 401;
      throw err;
    }
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${API_ORIGIN}${prefix}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Unable to reach the store API server. Please try again.');
  }

  if (response.status === 404 && allowNotFoundNull) {
    return null;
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

  if (response.status === 401 && auth) {
    adminAuthStore.clearSession();
  }

  if (!response.ok || !isJson) {
    const fallback = !isJson
      ? 'Service is temporarily unavailable. Please try again shortly.'
      : 'Request failed.';
    const err = new Error(data.error || fallback);
    err.status = response.status;
    err.code = data.code || '';
    throw err;
  }

  return data;
}
