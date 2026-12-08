import { adminAuthStore } from './adminAuth.js';

const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';

export async function getSalesReport({ range = '30d' } = {}) {
  const token = adminAuthStore.getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(
      `${API_ORIGIN}/api/admin/dashboard/reports?range=${encodeURIComponent(range)}`,
      { headers },
    );
  } catch {
    throw new Error('Unable to reach the reports service. Please try again.');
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

  if (!response.ok || !isJson) {
    const err = new Error(data.error || 'Failed to load sales report.');
    err.status = response.status;
    throw err;
  }

  return data;
}
