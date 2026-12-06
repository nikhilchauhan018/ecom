import { initialMediaData } from '../../data/media.mock.js';
import {
  filterAndSortMedia,
  getDescendantFolderIds,
  inferMediaType,
  summarizeMedia,
  validateFolderName,
  validateUploadFile,
  validateUrlImport,
} from '../../features/media/mediaUtils.js';

const STORAGE_KEY = 'ecom_media_library_v1';

const clone = (value) => JSON.parse(JSON.stringify(value));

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

let memoryStore = null;

function revokeBlobUrls(items = []) {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return;
  items.forEach((item) => {
    if (item && typeof item.url === 'string' && item.url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(item.url);
      } catch {
        // Ignore already-revoked URLs
      }
    }
  });
}

function loadStore() {
  if (memoryStore) return memoryStore;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.folders) && Array.isArray(parsed.items)) {
          // Strip expired blob: URLs from previous sessions so they never render broken links
          parsed.items = parsed.items.map((item) =>
            item && typeof item.url === 'string' && item.url.startsWith('blob:')
              ? { ...item, url: '' }
              : item,
          );
          memoryStore = parsed;
          return memoryStore;
        }
      }
    } catch {
      // Fall back to defaults
    }
  }
  memoryStore = clone(initialMediaData);
  return memoryStore;
}

function saveStore(store) {
  memoryStore = store;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const persistable = {
        ...store,
        items: store.items.map((item) =>
          item && typeof item.url === 'string' && item.url.startsWith('blob:')
            ? { ...item, url: '' }
            : item,
        ),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // Storage quota may be reached with large binary uploads; keep in memory safely
    }
  }
  notify();
}

export function subscribeMedia(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function resetMediaStore() {
  if (memoryStore?.items) revokeBlobUrls(memoryStore.items);
  memoryStore = clone(initialMediaData);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  notify();
}

export async function listMedia({
  folderId = null,
  viewScope = 'library',
  search = '',
  type = 'all',
  sortBy = 'newest',
} = {}) {
  const store = loadStore();
  const filtered = filterAndSortMedia({
    folders: store.folders,
    items: store.items,
    folderId,
    viewScope,
    search,
    type,
    sortBy,
  });

  return {
    folders: clone(filtered.folders),
    items: clone(filtered.items),
    allFolders: clone(store.folders.filter((f) => !f.trashedAt)),
    allItemsCount: store.items.length,
    summary: summarizeMedia(store.folders, store.items),
  };
}

export async function createFolder({ name, parentId = null }) {
  const store = loadStore();
  const siblings = store.folders.filter((f) => (f.parentId ?? null) === (parentId ?? null));
  const error = validateFolderName(name, siblings);
  if (error) throw new Error(error);

  const next = {
    id: `fld-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: String(name).trim(),
    parentId: parentId || null,
    createdAt: new Date().toISOString(),
    trashedAt: null,
  };
  store.folders.push(next);
  saveStore(store);
  return clone(next);
}

export async function renameFolder(id, newName) {
  const store = loadStore();
  const folder = store.folders.find((f) => f.id === id);
  if (!folder) throw new Error('Folder not found.');
  const siblings = store.folders.filter(
    (f) => (f.parentId ?? null) === (folder.parentId ?? null),
  );
  const error = validateFolderName(newName, siblings, id);
  if (error) throw new Error(error);

  folder.name = String(newName).trim();
  saveStore(store);
  return clone(folder);
}

export async function trashFolder(id) {
  const store = loadStore();
  const targetIds = getDescendantFolderIds(store.folders, id);
  const now = new Date().toISOString();
  store.folders.forEach((f) => {
    if (targetIds.has(f.id) && !f.trashedAt) f.trashedAt = now;
  });
  store.items.forEach((item) => {
    if (targetIds.has(item.folderId) && !item.trashedAt) item.trashedAt = now;
  });
  saveStore(store);
  return { trashedFolderIds: Array.from(targetIds) };
}

export async function restoreFolder(id) {
  const store = loadStore();
  const folder = store.folders.find((f) => f.id === id);
  if (!folder) throw new Error('Folder not found.');
  const targetIds = getDescendantFolderIds(store.folders, id);
  // If parent folder is still trashed, restore at root level
  if (folder.parentId) {
    const parent = store.folders.find((f) => f.id === folder.parentId);
    if (!parent || parent.trashedAt) folder.parentId = null;
  }
  store.folders.forEach((f) => {
    if (targetIds.has(f.id)) f.trashedAt = null;
  });
  store.items.forEach((item) => {
    if (targetIds.has(item.folderId)) item.trashedAt = null;
  });
  saveStore(store);
  return clone(folder);
}

export async function deleteFolderPermanently(id) {
  const store = loadStore();
  const targetIds = getDescendantFolderIds(store.folders, id);
  revokeBlobUrls(store.items.filter((item) => targetIds.has(item.folderId)));
  store.folders = store.folders.filter((f) => !targetIds.has(f.id));
  store.items = store.items.filter((item) => !targetIds.has(item.folderId));
  saveStore(store);
  return { deleted: true };
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function readImageDimensions(dataUrl) {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve({ width: null, height: null });
      return;
    }
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth || null, height: img.naturalHeight || null });
    img.onerror = () => resolve({ width: null, height: null });
    img.src = dataUrl;
  });
}

export async function uploadMediaFiles(fileList, folderId = null) {
  const store = loadStore();
  const files = Array.from(fileList || []);
  const uploaded = [];
  const errors = [];

  for (const file of files) {
    const err = validateUploadFile(file);
    if (err) {
      errors.push(err);
      continue;
    }

    const mediaType = inferMediaType(file.type, file.name);
    let url = '';
    let width = null;
    let height = null;

    if (mediaType === 'image') {
      try {
        url = await readFileAsDataUrl(file);
        const dims = await readImageDimensions(url);
        width = dims.width;
        height = dims.height;
      } catch {
        errors.push(`${file.name}: could not process image.`);
        continue;
      }
    } else if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      url = URL.createObjectURL(file);
    }

    const baseAlt = file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[-_]+/g, ' ')
      .trim();

    const record = {
      id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      folderId: folderId || null,
      type: mediaType,
      mimeType: file.type || (mediaType === 'image' ? 'image/jpeg' : 'application/octet-stream'),
      size: Number(file.size) || 0,
      width,
      height,
      alt: baseAlt,
      tags: [],
      starred: false,
      url,
      createdAt: new Date().toISOString(),
      trashedAt: null,
    };

    store.items.unshift(record);
    uploaded.push(record);
  }

  if (uploaded.length) saveStore(store);
  return { uploaded: clone(uploaded), errors };
}

export async function addMediaFromUrl({ url, name = '', alt = '', folderId = null }) {
  const errors = validateUrlImport({ url, name });
  if (Object.keys(errors).length) {
    throw new Error(Object.values(errors)[0]);
  }
  const trimmedUrl = String(url).trim();
  const derivedName =
    String(name || '').trim() ||
    trimmedUrl.split('?')[0].split('/').filter(Boolean).pop() ||
    `remote-asset-${Date.now()}.jpg`;

  const mediaType = inferMediaType('', derivedName);
  const dims = mediaType === 'image' ? await readImageDimensions(trimmedUrl) : { width: null, height: null };

  const store = loadStore();
  const record = {
    id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: derivedName,
    folderId: folderId || null,
    type: mediaType,
    mimeType:
      mediaType === 'image'
        ? 'image/jpeg'
        : mediaType === 'video'
          ? 'video/mp4'
          : 'application/pdf',
    size: 0,
    width: dims.width,
    height: dims.height,
    alt: String(alt || '').trim() || derivedName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
    tags: ['imported'],
    starred: false,
    url: trimmedUrl,
    createdAt: new Date().toISOString(),
    trashedAt: null,
  };

  store.items.unshift(record);
  saveStore(store);
  return clone(record);
}

export async function updateMediaItem(id, patch = {}) {
  const store = loadStore();
  const item = store.items.find((entry) => entry.id === id);
  if (!item) throw new Error('Media item not found.');

  if (patch.name !== undefined) {
    const trimmed = String(patch.name).trim();
    if (!trimmed) throw new Error('File name cannot be empty.');
    item.name = trimmed.slice(0, 120);
  }
  if (patch.alt !== undefined) item.alt = String(patch.alt).trim().slice(0, 200);
  if (patch.folderId !== undefined) item.folderId = patch.folderId || null;
  if (patch.starred !== undefined) item.starred = Boolean(patch.starred);
  if (patch.tags !== undefined) {
    item.tags = Array.isArray(patch.tags)
      ? patch.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
      : String(patch.tags)
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 12);
  }

  saveStore(store);
  return clone(item);
}

export async function toggleMediaFavorite(id) {
  const store = loadStore();
  const item = store.items.find((entry) => entry.id === id);
  if (!item) throw new Error('Media item not found.');
  item.starred = !item.starred;
  saveStore(store);
  return clone(item);
}

export async function moveMediaItems(ids = [], targetFolderId = null) {
  const store = loadStore();
  const idSet = new Set(ids);
  let moved = 0;
  store.items.forEach((item) => {
    if (idSet.has(item.id)) {
      item.folderId = targetFolderId || null;
      moved += 1;
    }
  });
  if (moved) saveStore(store);
  return { moved };
}

export async function trashMediaItems(ids = []) {
  const store = loadStore();
  const idSet = new Set(ids);
  const now = new Date().toISOString();
  let count = 0;
  store.items.forEach((item) => {
    if (idSet.has(item.id) && !item.trashedAt) {
      item.trashedAt = now;
      count += 1;
    }
  });
  if (count) saveStore(store);
  return { trashed: count };
}

export async function restoreMediaItems(ids = []) {
  const store = loadStore();
  const idSet = new Set(ids);
  let count = 0;
  store.items.forEach((item) => {
    if (idSet.has(item.id) && item.trashedAt) {
      // If item's folder is trashed or gone, restore to root
      if (item.folderId) {
        const folder = store.folders.find((f) => f.id === item.folderId);
        if (!folder || folder.trashedAt) item.folderId = null;
      }
      item.trashedAt = null;
      count += 1;
    }
  });
  if (count) saveStore(store);
  return { restored: count };
}

export async function deleteMediaPermanently(ids = []) {
  const store = loadStore();
  const idSet = new Set(ids);
  const before = store.items.length;
  revokeBlobUrls(store.items.filter((item) => idSet.has(item.id)));
  store.items = store.items.filter((item) => !idSet.has(item.id));
  const deleted = before - store.items.length;
  if (deleted) saveStore(store);
  return { deleted };
}

export async function emptyMediaTrash() {
  const store = loadStore();
  revokeBlobUrls(store.items.filter((item) => Boolean(item.trashedAt)));
  store.items = store.items.filter((item) => !item.trashedAt);
  store.folders = store.folders.filter((folder) => !folder.trashedAt);
  saveStore(store);
  return { emptied: true };
}
