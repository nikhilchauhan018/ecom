import { adminAuthStore } from './adminAuth';
import { buildQueryString, ecommerceRequest } from './ecommerceClient';
import {
  normalizeSliderKey,
  validateSlideForm,
  validateSliderForm,
} from '../../features/sliders/sliderUtils';

const API_ORIGIN =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).replace(/\/$/, '')
    : '';

const ADMIN_SLIDERS_PREFIX = '/api/admin/sliders';
const PUBLIC_SLIDERS_PREFIX = '/api/sliders';

const slidersRequest = (path, options = {}) =>
  ecommerceRequest(path, { ...options, prefix: ADMIN_SLIDERS_PREFIX });

export function resolveSliderImageUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/sliders/media/') && API_ORIGIN) {
    return `${API_ORIGIN}${trimmed}`;
  }
  return trimmed;
}

export async function listSliders({ search = '', status = '', placement = '' } = {}) {
  const qs = buildQueryString({ search, status, placement });
  return slidersRequest(`/${qs}`);
}

export async function getSlider(id) {
  return slidersRequest(`/${encodeURIComponent(String(id))}`, {
    allowNotFoundNull: true,
  });
}

export async function createSlider(payload) {
  const error = validateSliderForm(payload);
  if (error) throw new Error(error);

  return slidersRequest('/', {
    method: 'POST',
    body: {
      name: String(payload.name).trim(),
      key: normalizeSliderKey(payload.key || payload.name),
      placement: payload.placement || 'home_hero_slider',
      description: String(payload.description || '').trim(),
      status: payload.status || 'draft',
      autoplay: Boolean(payload.autoplay),
      autoplaySpeed: Math.max(1500, Number(payload.autoplaySpeed) || 5000),
      showArrows: payload.showArrows !== false,
      showDots: payload.showDots !== false,
      infiniteLoop: payload.infiniteLoop !== false,
    },
  });
}

export async function updateSlider(id, payload) {
  const error = validateSliderForm(payload);
  if (error) throw new Error(error);

  return slidersRequest(`/${encodeURIComponent(String(id))}`, {
    method: 'PATCH',
    body: {
      name: String(payload.name).trim(),
      key: normalizeSliderKey(payload.key || payload.name),
      placement: payload.placement || 'home_hero_slider',
      description: String(payload.description || '').trim(),
      status: payload.status || 'draft',
      autoplay: Boolean(payload.autoplay),
      autoplaySpeed: Math.max(1500, Number(payload.autoplaySpeed) || 5000),
      showArrows: Boolean(payload.showArrows),
      showDots: Boolean(payload.showDots),
      infiniteLoop: Boolean(payload.infiniteLoop),
    },
  });
}

export async function toggleSliderStatus(id) {
  return slidersRequest(`/${encodeURIComponent(String(id))}/toggle`, {
    method: 'POST',
  });
}

export async function deleteSlider(id) {
  return slidersRequest(`/${encodeURIComponent(String(id))}`, {
    method: 'DELETE',
  });
}

function buildSlideBody(slidePayload) {
  return {
    eyebrow: String(slidePayload.eyebrow || '').trim(),
    title: String(slidePayload.title || '').trim(),
    subtitle: String(slidePayload.subtitle || '').trim(),
    ctaLabel: String(slidePayload.ctaLabel || '').trim(),
    ctaUrl: String(slidePayload.ctaUrl || '/shop').trim(),
    openInNewTab: Boolean(slidePayload.openInNewTab),
    imageUrl: String(slidePayload.imageUrl || '').trim(),
    mobileImageUrl: String(slidePayload.mobileImageUrl || '').trim(),
    imageAlt: String(slidePayload.imageAlt || slidePayload.title || '').trim(),
    backdropColor: String(slidePayload.backdropColor || '#cbd5cf').trim(),
    active: slidePayload.active !== false,
  };
}

export async function addSlide(sliderId, slidePayload) {
  const error = validateSlideForm(slidePayload);
  if (error) throw new Error(error);

  return slidersRequest(`/${encodeURIComponent(String(sliderId))}/slides`, {
    method: 'POST',
    body: buildSlideBody(slidePayload),
  });
}

export async function updateSlide(sliderId, slideId, slidePayload) {
  const error = validateSlideForm(slidePayload);
  if (error) throw new Error(error);

  return slidersRequest(
    `/${encodeURIComponent(String(sliderId))}/slides/${encodeURIComponent(String(slideId))}`,
    {
      method: 'PATCH',
      body: buildSlideBody(slidePayload),
    },
  );
}

export async function toggleSlideStatus(sliderId, slideId) {
  return slidersRequest(
    `/${encodeURIComponent(String(sliderId))}/slides/${encodeURIComponent(String(slideId))}/toggle`,
    {
      method: 'POST',
    },
  );
}

export async function reorderSlide(sliderId, index, direction) {
  return slidersRequest(`/${encodeURIComponent(String(sliderId))}/slides/reorder`, {
    method: 'POST',
    body: { index: Number(index), direction },
  });
}

export async function deleteSlide(sliderId, slideId) {
  return slidersRequest(
    `/${encodeURIComponent(String(sliderId))}/slides/${encodeURIComponent(String(slideId))}`,
    {
      method: 'DELETE',
    },
  );
}

export async function uploadSliderImage(file) {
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
    response = await fetch(`${API_ORIGIN}${ADMIN_SLIDERS_PREFIX}/upload-image`, {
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
    throw new Error(data.error || 'Unable to upload slide image.');
  }

  return data.url;
}

export async function getPublishedSliderByPlacement(placement) {
  const qs = buildQueryString({ placement: String(placement || '').trim() });
  const res = await ecommerceRequest(`/placement${qs}`, {
    auth: false,
    prefix: PUBLIC_SLIDERS_PREFIX,
  });
  return res?.slider ?? null;
}
