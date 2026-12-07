import { dashboardMock } from '../../data/dashboard.mock.js';
import { adminAuthStore } from './adminAuth.js';

const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';
const DASHBOARD_API_BASE = `${API_ORIGIN}/api/admin/dashboard`;

const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 120));

async function dashboardRequest(path, { method = 'GET', body } = {}) {
  const token = adminAuthStore.getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${DASHBOARD_API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }

  if (response.status === 401) {
    adminAuthStore.clearSession();
  }

  if (!response.ok) {
    const err = new Error(data.error || 'Dashboard request failed.');
    err.status = response.status;
    throw err;
  }

  return data;
}

/**
 * Everything the dashboard shows, in one response (GET /api/admin/dashboard/summary).
 * Uses the live Django + PostgreSQL + Redis backend when VITE_API_URL is configured,
 * and falls back cleanly to local preview data otherwise.
 */
export async function getDashboardSummary() {
  if (API_ORIGIN && adminAuthStore.getToken()) {
    return dashboardRequest('/summary');
  }
  return delay(structuredClone(dashboardMock));
}

export async function getDashboardWidgets() {
  if (API_ORIGIN && adminAuthStore.getToken()) {
    return dashboardRequest('/widgets');
  }
  return delay({ hiddenWidgets: [], defaultReportRange: '30d' });
}

export async function updateDashboardWidgets({ hiddenWidgets, defaultReportRange } = {}) {
  const payload = {};
  if (hiddenWidgets !== undefined) payload.hiddenWidgets = hiddenWidgets;
  if (defaultReportRange !== undefined) payload.defaultReportRange = defaultReportRange;

  if (API_ORIGIN && adminAuthStore.getToken()) {
    return dashboardRequest('/widgets', { method: 'PATCH', body: payload });
  }
  return delay({
    hiddenWidgets: hiddenWidgets ?? [],
    defaultReportRange: defaultReportRange ?? '30d',
  });
}

export async function getDashboardNotifications({ unreadOnly = false, limit = 30 } = {}) {
  if (API_ORIGIN && adminAuthStore.getToken()) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (unreadOnly) params.set('unread', 'true');
    return dashboardRequest(`/notifications?${params.toString()}`);
  }
  const items = dashboardMock.notifications.map((n, index) => ({
    id: `mock-${index + 1}`,
    ...n,
    isRead: false,
  }));
  return delay({ unreadCount: items.length, items });
}

export async function markDashboardNotificationsRead({ ids, all = false } = {}) {
  if (API_ORIGIN && adminAuthStore.getToken()) {
    return dashboardRequest('/notifications/mark-read', {
      method: 'POST',
      body: all ? { all: true } : { ids: ids || [] },
    });
  }
  return delay({ ok: true, updated: all ? dashboardMock.notifications.length : (ids?.length || 0) });
}

export async function getDashboardActivity({ category = '', limit = 50 } = {}) {
  if (API_ORIGIN && adminAuthStore.getToken()) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (category) params.set('category', category);
    return dashboardRequest(`/activity?${params.toString()}`);
  }
  return delay({ total: dashboardMock.activity.length, items: structuredClone(dashboardMock.activity) });
}

export async function refreshDashboardCache() {
  if (API_ORIGIN && adminAuthStore.getToken()) {
    return dashboardRequest('/cache/refresh', { method: 'POST' });
  }
  return delay({ ok: true, cacheVersion: 1 });
}
