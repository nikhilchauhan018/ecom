import { adminAuthStore } from './adminAuth';
import { buildQueryString, ecommerceRequest } from './ecommerceClient';
import {
  validateUploadFile,
  validateUrlImport,
} from '../../features/media/mediaUtils.js';

const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';

const ADMIN_MEDIA_PREFIX = '/api/admin/media';

const mediaRequest = (path, options = {}) =>
  ecommerceRequest(path, { ...options, prefix: ADMIN_MEDIA_PREFIX });

const listeners = new Set();

function notify() {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function subscribeMedia(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export async function listMedia({
  folderId = null,
  viewScope = 'library',
  search = '',
  type = 'all',
  sortBy = 'newest',
} = {}) {
  const qs = buildQueryString({
    folderId: folderId || '',
    viewScope,
    search,
    type,
    sortBy,
  });
  return mediaRequest(`${qs}`);
}

export async function createFolder({ name, parentId = null }) {
  const res = await mediaRequest('/folders', {
    method: 'POST',
    body: {
      name: String(name || '').trim(),
      parentId: parentId || null,
    },
  });
  notify();
  return res;
}

export async function renameFolder(id, newName) {
  const res = await mediaRequest(`/folders/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: { name: String(newName || '').trim() },
  });
  notify();
  return res;
}

export async function trashFolder(id) {
  const res = await mediaRequest(`/folders/${encodeURIComponent(String(id))}/trash`, {
    method: 'POST',
  });
  notify();
  return res;
}

export async function restoreFolder(id) {
  const res = await mediaRequest(`/folders/${encodeURIComponent(String(id))}/restore`, {
    method: 'POST',
  });
  notify();
  return res;
}

export async function deleteFolderPermanently(id) {
  const res = await mediaRequest(`/folders/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
  notify();
  return res;
}

export async function uploadMediaFiles(fileList, folderId = null) {
  const files = Array.from(fileList || []);
  const validFiles = [];
  const errors = [];

  for (const file of files) {
    const err = validateUploadFile(file);
    if (err) {
      errors.push(err);
      continue;
    }
    validFiles.push(file);
  }

  if (!validFiles.length) {
    return { uploaded: [], errors };
  }

  const token = adminAuthStore.getToken();
  if (!token) {
    const err = new Error('Admin session required.');
    err.status = 401;
    throw err;
  }

  const formData = new FormData();
  if (folderId) formData.append('folderId', String(folderId));
  validFiles.forEach((file) => formData.append('files', file));

  let response;
  try {
    response = await fetch(`${API_ORIGIN}${ADMIN_MEDIA_PREFIX}/items/upload`, {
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
    const err = new Error(data.error || 'Admin session expired.');
    err.status = 401;
    throw err;
  }

  const serverUploaded = Array.isArray(data.uploaded) ? data.uploaded : [];
  const serverErrors = Array.isArray(data.errors) ? data.errors : [];

  if (!response.ok && !serverUploaded.length) {
    if (serverErrors.length) {
      return { uploaded: [], errors: [...errors, ...serverErrors] };
    }
    throw new Error(data.error || 'Upload failed. Please try again.');
  }

  if (serverUploaded.length) notify();
  return { uploaded: serverUploaded, errors: [...errors, ...serverErrors] };
}

export async function addMediaFromUrl({ url, name = '', alt = '', folderId = null }) {
  const validationErrors = validateUrlImport({ url, name });
  if (Object.keys(validationErrors).length) {
    throw new Error(Object.values(validationErrors)[0]);
  }
  const res = await mediaRequest('/items/from-url', {
    method: 'POST',
    body: {
      url: String(url || '').trim(),
      name: String(name || '').trim(),
      alt: String(alt || '').trim(),
      folderId: folderId || null,
    },
  });
  notify();
  return res;
}

export async function updateMediaItem(id, patch = {}) {
  const body = {};
  if (patch.name !== undefined) body.name = String(patch.name || '').trim();
  if (patch.alt !== undefined) body.alt = String(patch.alt || '').trim();
  if (patch.folderId !== undefined) body.folderId = patch.folderId || null;
  if (patch.starred !== undefined) body.starred = Boolean(patch.starred);
  if (patch.tags !== undefined) body.tags = patch.tags;

  const res = await mediaRequest(`/items/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body,
  });
  notify();
  return res;
}

export async function toggleMediaFavorite(id) {
  const res = await mediaRequest(`/items/${encodeURIComponent(String(id))}/favorite`, {
    method: 'POST',
  });
  notify();
  return res;
}

export async function moveMediaItems(ids = [], targetFolderId = null) {
  if (!ids.length) return { moved: 0 };
  const res = await mediaRequest('/items/move', {
    method: 'POST',
    body: {
      ids,
      folderId: targetFolderId || null,
    },
  });
  notify();
  return res;
}

export async function trashMediaItems(ids = []) {
  if (!ids.length) return { trashed: 0 };
  const res = await mediaRequest('/items/trash', {
    method: 'POST',
    body: { ids },
  });
  notify();
  return res;
}

export async function restoreMediaItems(ids = []) {
  if (!ids.length) return { restored: 0 };
  const res = await mediaRequest('/items/restore', {
    method: 'POST',
    body: { ids },
  });
  notify();
  return res;
}

export async function deleteMediaPermanently(ids = []) {
  if (!ids.length) return { deleted: 0 };
  const res = await mediaRequest('/items/delete', {
    method: 'POST',
    body: { ids },
  });
  notify();
  return res;
}

export async function emptyMediaTrash() {
  const res = await mediaRequest('/trash/empty', {
    method: 'POST',
  });
  notify();
  return res;
}
