import { adminAuthStore } from './adminAuth.js';

const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';
const DASHBOARD_API_BASE = `${API_ORIGIN}/api/admin/dashboard`;

async function dashboardRequest(path, { method = 'GET', body } = {}) {
  const token = adminAuthStore.getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;
  try {
    response = await fetch(`${DASHBOARD_API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Unable to reach the dashboard service. Please try again.');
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
    const err = new Error(data.error || 'Unable to load dashboard data.');
    err.status = response.status;
    throw err;
  }

  return data;
}

/**
 * Live Admin Dashboard summary from PostgreSQL + Redis (GET /api/admin/dashboard/summary).
 */
export function getDashboardSummary() {
  return dashboardRequest('/summary');
}

export function getDashboardWidgets() {
  return dashboardRequest('/widgets');
}

export function updateDashboardWidgets({ hiddenWidgets, defaultReportRange } = {}) {
  const payload = {};
  if (hiddenWidgets !== undefined) payload.hiddenWidgets = hiddenWidgets;
  if (defaultReportRange !== undefined) payload.defaultReportRange = defaultReportRange;
  return dashboardRequest('/widgets', { method: 'PATCH', body: payload });
}

export function getDashboardNotifications({ unreadOnly = false, limit = 30 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (unreadOnly) params.set('unread', 'true');
  return dashboardRequest(`/notifications?${params.toString()}`);
}

export function markDashboardNotificationsRead({ ids, all = false } = {}) {
  return dashboardRequest('/notifications/mark-read', {
    method: 'POST',
    body: all ? { all: true } : { ids: ids || [] },
  });
}

export function getDashboardActivity({ category = '', limit = 50 } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (category) params.set('category', category);
  return dashboardRequest(`/activity?${params.toString()}`);
}

export function refreshDashboardCache() {
  return dashboardRequest('/cache/refresh', { method: 'POST' });
}
