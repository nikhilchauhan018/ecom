import { adsMock } from '../../data/ads.mock';
import {
  AD_PLACEMENTS,
  AD_STATUS_LABELS,
  calculateCtr,
  normalizeAdKey,
  summarizeAds,
  validateAdForm,
} from '../../features/ads/adUtils';

const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 120));

const cloneAd = (item) => ({ ...item });

function sortValue(item, field) {
  if (field === 'name') return item.name.toLowerCase();
  if (field === 'placement') return item.placement;
  if (field === 'priority') return Number(item.priority) || 0;
  if (field === 'impressions') return Number(item.impressions) || 0;
  if (field === 'clicks') return Number(item.clicks) || 0;
  if (field === 'ctr') return calculateCtr(item.clicks, item.impressions);
  if (field === 'status') return item.status;
  return item.updatedAt;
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
  const query = String(search).trim().toLowerCase();

  const filtered = adsMock.filter((item) => {
    const searchable = `${item.name} ${item.key} ${item.title} ${item.eyebrow} ${item.ctaUrl}`.toLowerCase();
    return (
      (!query || searchable.includes(query))
      && (!placement || item.placement === placement)
      && (!status || item.status === status)
    );
  });

  const sorted = [...filtered].sort((left, right) => {
    const a = sortValue(left, sort);
    const b = sortValue(right, sort);
    const cmp = a < b ? -1 : a > b ? 1 : 0;
    return order === 'asc' ? cmp : -cmp;
  });

  const safeSize = Math.max(1, Number(pageSize) || 10);
  const total = sorted.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (safePage - 1) * safeSize;
  const data = sorted.slice(start, start + safeSize).map(cloneAd);

  const placementCounts = AD_PLACEMENTS.reduce((acc, slot) => {
    acc[slot.code] = adsMock.filter((ad) => ad.placement === slot.code && ad.status === 'published').length;
    return acc;
  }, {});

  return delay({
    data,
    meta: { page: safePage, pageSize: safeSize, total, totalPages },
    summary: summarizeAds(filtered),
    placementCounts,
  });
}

export async function getAd(id) {
  const found = adsMock.find((item) => item.id === String(id));
  return delay(found ? cloneAd(found) : null);
}

export async function createAd(payload) {
  const error = validateAdForm(payload);
  if (error) throw new Error(error);

  const key = normalizeAdKey(payload.key || payload.name);
  if (adsMock.some((item) => item.key === key)) {
    throw new Error(`An ad with key "${key}" already exists.`);
  }

  const now = new Date().toISOString();
  const nextAd = {
    id: `ad-${Date.now().toString().slice(-5)}`,
    key,
    name: String(payload.name).trim(),
    placement: payload.placement,
    eyebrow: String(payload.eyebrow || '').trim(),
    title: String(payload.title || '').trim(),
    subtitle: String(payload.subtitle || '').trim(),
    ctaLabel: String(payload.ctaLabel || '').trim(),
    ctaUrl: String(payload.ctaUrl || '/shop').trim(),
    openInNewTab: Boolean(payload.openInNewTab),
    imageUrl: String(payload.imageUrl || '').trim(),
    mobileImageUrl: String(payload.mobileImageUrl || '').trim(),
    imageAlt: String(payload.imageAlt || payload.name).trim(),
    backdropColor: String(payload.backdropColor || '#cbd5cf').trim(),
    status: AD_STATUS_LABELS[payload.status] ? payload.status : 'draft',
    priority: Math.max(1, Number(payload.priority) || 1),
    startsAt: String(payload.startsAt || '').trim(),
    endsAt: String(payload.endsAt || '').trim(),
    impressions: 0,
    clicks: 0,
    updatedAt: now,
  };

  adsMock.unshift(nextAd);
  return delay(cloneAd(nextAd));
}

export async function updateAd(id, payload) {
  const target = adsMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Ad not found.');

  const merged = { ...target, ...payload };
  const error = validateAdForm(merged);
  if (error) throw new Error(error);

  const key = normalizeAdKey(payload.key ?? target.key);
  if (adsMock.some((item) => item.id !== target.id && item.key === key)) {
    throw new Error(`An ad with key "${key}" already exists.`);
  }

  target.key = key;
  target.name = String(merged.name).trim();
  target.placement = merged.placement;
  target.eyebrow = String(merged.eyebrow || '').trim();
  target.title = String(merged.title || '').trim();
  target.subtitle = String(merged.subtitle || '').trim();
  target.ctaLabel = String(merged.ctaLabel || '').trim();
  target.ctaUrl = String(merged.ctaUrl || '/shop').trim();
  target.openInNewTab = Boolean(merged.openInNewTab);
  target.imageUrl = String(merged.imageUrl || '').trim();
  target.mobileImageUrl = String(merged.mobileImageUrl || '').trim();
  target.imageAlt = String(merged.imageAlt || merged.name).trim();
  target.backdropColor = String(merged.backdropColor || '#cbd5cf').trim();
  target.status = AD_STATUS_LABELS[merged.status] ? merged.status : target.status;
  target.priority = Math.max(1, Number(merged.priority) || 1);
  target.startsAt = String(merged.startsAt || '').trim();
  target.endsAt = String(merged.endsAt || '').trim();
  target.updatedAt = new Date().toISOString();

  return delay(cloneAd(target));
}

export async function toggleAdStatus(id) {
  const target = adsMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Ad not found.');
  target.status = target.status === 'published' ? 'draft' : 'published';
  target.updatedAt = new Date().toISOString();
  return delay(cloneAd(target));
}

export async function duplicateAd(id) {
  const source = adsMock.find((item) => item.id === String(id));
  if (!source) throw new Error('Ad not found.');
  const suffix = Date.now().toString().slice(-4);
  const copy = {
    ...source,
    id: `ad-${suffix}`,
    key: `${source.key}-COPY-${suffix}`,
    name: `${source.name} (Copy)`,
    status: 'draft',
    impressions: 0,
    clicks: 0,
    updatedAt: new Date().toISOString(),
  };
  adsMock.unshift(copy);
  return delay(cloneAd(copy));
}

export async function deleteAd(id) {
  const index = adsMock.findIndex((item) => item.id === String(id));
  if (index < 0) return delay({ deleted: false });
  adsMock.splice(index, 1);
  return delay({ deleted: true });
}

export async function bulkUpdateAdStatus(ids, status) {
  if (!AD_STATUS_LABELS[status]) throw new Error('Invalid ad status.');
  const now = new Date().toISOString();
  const updated = [];
  ids.forEach((id) => {
    const target = adsMock.find((item) => item.id === String(id));
    if (!target) return;
    target.status = status;
    target.updatedAt = now;
    updated.push(target.id);
  });
  return delay({ updated });
}

export async function bulkDeleteAds(ids) {
  const idSet = new Set(ids.map(String));
  const deleted = [];
  for (let i = adsMock.length - 1; i >= 0; i -= 1) {
    if (idSet.has(adsMock[i].id)) {
      deleted.push(adsMock[i].id);
      adsMock.splice(i, 1);
    }
  }
  return delay({ deleted });
}

export async function listPublishedAdsByPlacement(placement) {
  const slot = String(placement || '').trim();
  const data = adsMock
    .filter((item) => item.status === 'published' && (!slot || item.placement === slot))
    .sort((left, right) => (Number(left.priority) || 1) - (Number(right.priority) || 1))
    .map(cloneAd);
  return delay(data);
}

export async function recordAdImpression(id) {
  const target = adsMock.find((item) => item.id === String(id));
  if (!target) return null;
  target.impressions = (Number(target.impressions) || 0) + 1;
  return cloneAd(target);
}

export async function recordAdClick(id) {
  const target = adsMock.find((item) => item.id === String(id));
  if (!target) return null;
  target.clicks = (Number(target.clicks) || 0) + 1;
  return cloneAd(target);
}

