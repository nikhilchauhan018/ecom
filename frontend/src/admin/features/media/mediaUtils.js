export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const MEDIA_TYPE_OPTIONS = [
  { value: 'all', label: 'All types' },
  { value: 'image', label: 'Images' },
  { value: 'video', label: 'Videos' },
  { value: 'document', label: 'Documents' },
];

export const MEDIA_SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name_asc', label: 'Name (A–Z)' },
  { value: 'name_desc', label: 'Name (Z–A)' },
  { value: 'size_desc', label: 'Largest first' },
  { value: 'size_asc', label: 'Smallest first' },
];

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg|avif)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogg)$/i;

export function inferMediaType(mimeType = '', fileName = '') {
  const mime = String(mimeType || '').toLowerCase();
  const name = String(fileName || '').toLowerCase();
  if (mime.startsWith('image/') || IMAGE_EXT_RE.test(name)) return 'image';
  if (mime.startsWith('video/') || VIDEO_EXT_RE.test(name)) return 'video';
  return 'document';
}

export function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatMediaDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function slugifyName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function validateFolderName(rawName, siblingFolders = [], excludeId = null) {
  const name = String(rawName || '').trim();
  if (!name) return 'Folder name is required.';
  if (name.length > 60) return 'Folder name must be 60 characters or fewer.';
  if (/[\\/]/.test(name)) return 'Folder name cannot contain slashes.';
  const normalized = name.toLowerCase();
  const duplicate = siblingFolders.some(
    (folder) =>
      !folder.trashedAt &&
      folder.id !== excludeId &&
      String(folder.name || '').trim().toLowerCase() === normalized,
  );
  if (duplicate) return 'A folder with this name already exists here.';
  return '';
}

export function validateUploadFile(file) {
  if (!file || !file.name) return 'Invalid file.';
  if (Number(file.size) > MAX_UPLOAD_BYTES) {
    return `${file.name}: file exceeds the 10 MB upload limit.`;
  }
  const lowerName = String(file.name || '').toLowerCase();
  const lowerMime = String(file.type || '').toLowerCase();
  if (lowerName.endsWith('.svg') || lowerMime.includes('svg')) {
    return `${file.name}: SVG uploads are blocked for security. Upload PNG, JPG, WebP, or AVIF instead.`;
  }
  const type = inferMediaType(file.type, file.name);
  const allowedDoc =
    /\.(pdf|csv|txt|docx?|xlsx?|json)$/i.test(file.name) ||
    lowerMime.startsWith('application/pdf') ||
    lowerMime.startsWith('text/plain') ||
    lowerMime.startsWith('text/csv');
  if (type === 'document' && !allowedDoc) {
    return `${file.name}: unsupported file type. Upload images, videos, or PDF/CSV documents.`;
  }
  return '';
}

export function validateUrlImport({ url, name }) {
  const errors = {};
  const trimmedUrl = String(url || '').trim();
  const isSafeRelative = trimmedUrl.startsWith('/') && !trimmedUrl.startsWith('//');
  const isSafeHttp = /^https?:\/\//i.test(trimmedUrl);
  const isSafeRasterData = /^data:image\/(png|jpe?g|webp|gif|avif);/i.test(trimmedUrl);

  if (!trimmedUrl) {
    errors.url = 'Asset URL is required.';
  } else if (!isSafeHttp && !isSafeRelative && !isSafeRasterData) {
    errors.url = 'Enter a valid http(s) URL or local asset path (no protocol-relative or SVG data URLs).';
  }
  if (name && String(name).trim().length > 100) {
    errors.name = 'File name must be 100 characters or fewer.';
  }
  return errors;
}

export function getFolderPath(folders = [], folderId = null) {
  const trail = [];
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const visited = new Set();
  let cursor = folderId ? byId.get(folderId) : null;
  while (cursor && !visited.has(cursor.id)) {
    visited.add(cursor.id);
    trail.unshift(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : null;
  }
  return [{ id: null, name: 'All Media' }, ...trail];
}

export function getDescendantFolderIds(folders = [], rootId) {
  const result = new Set([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const folder of folders) {
      if (folder.parentId && result.has(folder.parentId) && !result.has(folder.id)) {
        result.add(folder.id);
        added = true;
      }
    }
  }
  return result;
}

export function countFolderItems(items = [], folders = [], folderId) {
  const scopeIds = getDescendantFolderIds(folders, folderId);
  return items.filter((item) => !item.trashedAt && scopeIds.has(item.folderId)).length;
}

export function summarizeMedia(folders = [], items = []) {
  return items.reduce(
    (acc, item) => {
      if (item.trashedAt) {
        acc.trashCount += 1;
        return acc;
      }
      acc.totalFiles += 1;
      acc.totalBytes += Number(item.size) || 0;
      if (item.type === 'image') acc.imageCount += 1;
      else if (item.type === 'video') acc.videoCount += 1;
      else acc.documentCount += 1;
      if (item.starred) acc.favoriteCount += 1;
      return acc;
    },
    {
      totalFiles: 0,
      totalBytes: 0,
      totalFolders: folders.filter((f) => !f.trashedAt).length,
      imageCount: 0,
      videoCount: 0,
      documentCount: 0,
      favoriteCount: 0,
      trashCount: folders.filter((f) => Boolean(f.trashedAt)).length,
    },
  );
}

export function filterAndSortMedia({
  folders = [],
  items = [],
  folderId = null,
  viewScope = 'library',
  search = '',
  type = 'all',
  sortBy = 'newest',
} = {}) {
  const query = String(search || '').trim().toLowerCase();

  let visibleFolders = [];
  if (viewScope === 'library') {
    visibleFolders = folders.filter((folder) => {
      if (folder.trashedAt) return false;
      if (query) return folder.name.toLowerCase().includes(query);
      return (folder.parentId ?? null) === (folderId ?? null);
    });
  } else if (viewScope === 'trash') {
    visibleFolders = folders.filter((folder) => {
      if (!folder.trashedAt) return false;
      if (query) return folder.name.toLowerCase().includes(query);
      return true;
    });
  }

  let visibleItems = items.filter((item) => {
    if (viewScope === 'trash') {
      if (!item.trashedAt) return false;
    } else {
      if (item.trashedAt) return false;
      if (viewScope === 'favorites' && !item.starred) return false;
      if (viewScope === 'library' && !query && (item.folderId ?? null) !== (folderId ?? null)) {
        return false;
      }
    }

    if (type && type !== 'all' && item.type !== type) return false;

    if (query) {
      const hay = [
        item.name,
        item.alt,
        ...(Array.isArray(item.tags) ? item.tags : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  visibleFolders = [...visibleFolders].sort((a, b) => a.name.localeCompare(b.name));

  visibleItems = [...visibleItems].sort((a, b) => {
    if (sortBy === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
    if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
    if (sortBy === 'name_desc') return b.name.localeCompare(a.name);
    if (sortBy === 'size_desc') return (b.size || 0) - (a.size || 0);
    if (sortBy === 'size_asc') return (a.size || 0) - (b.size || 0);
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  return { folders: visibleFolders, items: visibleItems };
}

function escapeXml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates crisp, lightweight fashion-studio preview artwork as a data URI
 * so seeded storefront/admin media items never break offline or fail CORS.
 */
export function makeEditorialArtwork({
  title,
  subtitle = '',
  badge = '',
  bg = '#e7ece8',
  bg2 = '#d3ddd7',
  ink = '#17201d',
  accent = '#1f7a62',
  width = 1200,
  height = 800,
}) {
  const safeTitle = escapeXml(title);
  const safeSub = escapeXml(subtitle);
  const safeBadge = escapeXml(badge);
  const cx = Math.round(width * 0.72);
  const cy = Math.round(height * 0.45);
  const r1 = Math.round(Math.min(width, height) * 0.34);
  const r2 = Math.round(Math.min(width, height) * 0.19);
  const padX = Math.round(width * 0.08);
  const titleY = Math.round(height * 0.52);
  const subY = Math.round(height * 0.62);
  const badgeY = Math.round(height * 0.36);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${bg}"/>
      <stop offset="100%" stop-color="${bg2}"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#g)"/>
  <circle cx="${cx}" cy="${cy}" r="${r1}" fill="${accent}" opacity="0.14"/>
  <circle cx="${cx + Math.round(r2 * 0.6)}" cy="${cy + Math.round(r2 * 0.5)}" r="${r2}" fill="${ink}" opacity="0.07"/>
  <rect x="${padX}" y="${Math.round(height * 0.12)}" width="${Math.round(width * 0.06)}" height="4" rx="2" fill="${accent}"/>
  ${safeBadge ? `<text x="${padX}" y="${badgeY}" font-family="Inter,system-ui,sans-serif" font-size="${Math.round(height * 0.032)}" font-weight="600" letter-spacing="3" fill="${accent}">${safeBadge.toUpperCase()}</text>` : ''}
  <text x="${padX}" y="${titleY}" font-family="Inter,system-ui,sans-serif" font-size="${Math.round(height * 0.078)}" font-weight="600" fill="${ink}">${safeTitle}</text>
  ${safeSub ? `<text x="${padX}" y="${subY}" font-family="Inter,system-ui,sans-serif" font-size="${Math.round(height * 0.036)}" fill="${ink}" opacity="0.72">${safeSub}</text>` : ''}
</svg>`;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
