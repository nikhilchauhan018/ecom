const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';
const API_BASE = `${API_ORIGIN}/api/admin/auth`;

// Session Bearer token lives strictly in JS memory (never localStorage or sessionStorage).
let memoryToken = '';
let authState = {
  status: 'unauthenticated', // 'authenticated' | 'unauthenticated'
  admin: null,
  expiresAt: null,
};

const listeners = new Set();

function notify() {
  listeners.forEach((listener) => listener());
}

export const adminAuthStore = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  getSnapshot() {
    return authState;
  },

  getToken() {
    return memoryToken;
  },

  setSession({ token, admin, expiresAt }) {
    memoryToken = typeof token === 'string' ? token : '';
    authState = {
      status: memoryToken && admin ? 'authenticated' : 'unauthenticated',
      admin: admin || null,
      expiresAt: expiresAt || null,
    };
    notify();
  },

  clearSession() {
    memoryToken = '';
    authState = {
      status: 'unauthenticated',
      admin: null,
      expiresAt: null,
    };
    notify();
  },
};

async function apiRequest(path, { method = 'GET', body, auth = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Unable to reach the admin authentication server. Please try again.');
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
    const fallbackMessage = !isJson
      ? 'Admin API server is not responding with JSON. Make sure the Django backend is running on port 8000 (or set VITE_API_URL).'
      : 'Authentication request failed.';
    const err = new Error(data.error || fallbackMessage);
    err.status = response.status;
    err.retryAfterSec = data.retryAfterSec;
    throw err;
  }

  return data;
}

export function fetchAdminAuthStatus() {
  return apiRequest('/status');
}

export async function verifyAdminSession() {
  if (!memoryToken) {
    adminAuthStore.clearSession();
    return null;
  }
  try {
    const data = await apiRequest('/me', { auth: true });
    adminAuthStore.setSession({
      token: memoryToken,
      admin: data.admin,
      expiresAt: data.expiresAt,
    });
    return data.admin;
  } catch {
    adminAuthStore.clearSession();
    return null;
  }
}

export async function setupStoreOwner({ name, email, password, setupCode = '' }) {
  const data = await apiRequest('/setup', {
    method: 'POST',
    body: { name, email, password, setupCode },
  });
  adminAuthStore.setSession(data);
  return data;
}

export async function loginAdmin({ email, password }) {
  const data = await apiRequest('/login', {
    method: 'POST',
    body: { email, password },
  });
  adminAuthStore.setSession(data);
  return data;
}

export async function registerInvitedAdmin({ name, email, password, inviteCode }) {
  const data = await apiRequest('/register', {
    method: 'POST',
    body: { name, email, password, inviteCode },
  });
  adminAuthStore.setSession(data);
  return data;
}

export async function logoutAdmin() {
  try {
    if (memoryToken) {
      await apiRequest('/logout', { method: 'POST', auth: true });
    }
  } finally {
    adminAuthStore.clearSession();
  }
}

export function listAdminInvites() {
  return apiRequest('/invites', { auth: true });
}

export function createAdminInvite({ email, role }) {
  return apiRequest('/invites', {
    method: 'POST',
    auth: true,
    body: { email, role },
  });
}

export function revokeAdminInvite(inviteId) {
  return apiRequest(`/invites/${encodeURIComponent(inviteId)}`, {
    method: 'DELETE',
    auth: true,
  });
}

export function validatePasswordClient(password) {
  const value = typeof password === 'string' ? password : '';
  return {
    minLength: value.length >= 10,
    hasUpper: /[A-Z]/.test(value),
    hasLower: /[a-z]/.test(value),
    hasNumber: /\d/.test(value),
  };
}
