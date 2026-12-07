import { slidersMock } from '../../data/sliders.mock';
import {
  normalizeSliderKey,
  reorderItems,
  SLIDER_STATUS_LABELS,
  summarizeSliders,
  validateSlideForm,
  validateSliderForm,
} from '../../features/sliders/sliderUtils';

const delay = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 120));

const cloneSlider = (slider) => ({
  ...slider,
  slides: slider.slides.map((slide) => ({ ...slide })),
});

export async function listSliders({ search = '', status = '', placement = '' } = {}) {
  const query = String(search).trim().toLowerCase();
  const data = slidersMock
    .filter((slider) => {
      const searchable = `${slider.name} ${slider.key} ${slider.description}`.toLowerCase();
      return (
        (!query || searchable.includes(query))
        && (!status || slider.status === status)
        && (!placement || slider.placement === placement)
      );
    })
    .map(cloneSlider);

  return delay({
    data,
    meta: { total: data.length },
    summary: summarizeSliders(slidersMock),
  });
}

export async function getSlider(id) {
  const found = slidersMock.find((item) => item.id === String(id));
  return delay(found ? cloneSlider(found) : null);
}

export async function createSlider(payload) {
  const error = validateSliderForm(payload);
  if (error) throw new Error(error);

  const key = normalizeSliderKey(payload.key || payload.name);
  if (slidersMock.some((item) => item.key === key)) {
    throw new Error(`A slider with key "${key}" already exists.`);
  }

  const now = new Date().toISOString();
  const next = {
    id: `slider-${Date.now().toString().slice(-5)}`,
    name: String(payload.name).trim(),
    key,
    placement: payload.placement || 'home_hero_slider',
    description: String(payload.description || '').trim(),
    status: SLIDER_STATUS_LABELS[payload.status] ? payload.status : 'draft',
    autoplay: Boolean(payload.autoplay),
    autoplaySpeed: Math.max(1500, Number(payload.autoplaySpeed) || 5000),
    showArrows: payload.showArrows !== false,
    showDots: payload.showDots !== false,
    infiniteLoop: payload.infiniteLoop !== false,
    updatedAt: now,
    slides: [],
  };

  slidersMock.unshift(next);
  return delay(cloneSlider(next));
}

export async function updateSlider(id, payload) {
  const target = slidersMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Slider not found.');

  const merged = { ...target, ...payload };
  const error = validateSliderForm(merged);
  if (error) throw new Error(error);

  const key = normalizeSliderKey(payload.key ?? target.key);
  if (slidersMock.some((item) => item.id !== target.id && item.key === key)) {
    throw new Error(`A slider with key "${key}" already exists.`);
  }

  target.name = String(merged.name).trim();
  target.key = key;
  target.placement = merged.placement || target.placement;
  target.description = String(merged.description || '').trim();
  target.status = SLIDER_STATUS_LABELS[merged.status] ? merged.status : target.status;
  target.autoplay = Boolean(merged.autoplay);
  target.autoplaySpeed = Math.max(1500, Number(merged.autoplaySpeed) || 5000);
  target.showArrows = Boolean(merged.showArrows);
  target.showDots = Boolean(merged.showDots);
  target.infiniteLoop = Boolean(merged.infiniteLoop);
  target.updatedAt = new Date().toISOString();

  return delay(cloneSlider(target));
}

export async function toggleSliderStatus(id) {
  const target = slidersMock.find((item) => item.id === String(id));
  if (!target) throw new Error('Slider not found.');
  target.status = target.status === 'published' ? 'draft' : 'published';
  target.updatedAt = new Date().toISOString();
  return delay(cloneSlider(target));
}

export async function deleteSlider(id) {
  const index = slidersMock.findIndex((item) => item.id === String(id));
  if (index < 0) return delay({ deleted: false });
  slidersMock.splice(index, 1);
  return delay({ deleted: true });
}

export async function addSlide(sliderId, slidePayload) {
  const error = validateSlideForm(slidePayload);
  if (error) throw new Error(error);

  const slider = slidersMock.find((item) => item.id === String(sliderId));
  if (!slider) throw new Error('Slider not found.');

  const nextSlide = {
    id: `slide-${Date.now().toString().slice(-5)}`,
    order: slider.slides.length + 1,
    eyebrow: String(slidePayload.eyebrow || '').trim(),
    title: String(slidePayload.title).trim(),
    subtitle: String(slidePayload.subtitle || '').trim(),
    ctaLabel: String(slidePayload.ctaLabel || '').trim(),
    ctaUrl: String(slidePayload.ctaUrl || '/shop').trim(),
    openInNewTab: Boolean(slidePayload.openInNewTab),
    imageUrl: String(slidePayload.imageUrl || '').trim(),
    mobileImageUrl: String(slidePayload.mobileImageUrl || '').trim(),
    imageAlt: String(slidePayload.imageAlt || slidePayload.title).trim(),
    backdropColor: String(slidePayload.backdropColor || '#cbd5cf').trim(),
    active: slidePayload.active !== false,
  };

  slider.slides.push(nextSlide);
  slider.updatedAt = new Date().toISOString();
  return delay(cloneSlider(slider));
}

export async function updateSlide(sliderId, slideId, slidePayload) {
  const error = validateSlideForm(slidePayload);
  if (error) throw new Error(error);

  const slider = slidersMock.find((item) => item.id === String(sliderId));
  if (!slider) throw new Error('Slider not found.');
  const slide = slider.slides.find((item) => item.id === String(slideId));
  if (!slide) throw new Error('Slide not found.');

  Object.assign(slide, {
    eyebrow: String(slidePayload.eyebrow || '').trim(),
    title: String(slidePayload.title).trim(),
    subtitle: String(slidePayload.subtitle || '').trim(),
    ctaLabel: String(slidePayload.ctaLabel || '').trim(),
    ctaUrl: String(slidePayload.ctaUrl || '/shop').trim(),
    openInNewTab: Boolean(slidePayload.openInNewTab),
    imageUrl: String(slidePayload.imageUrl || '').trim(),
    mobileImageUrl: String(slidePayload.mobileImageUrl || '').trim(),
    imageAlt: String(slidePayload.imageAlt || slidePayload.title).trim(),
    backdropColor: String(slidePayload.backdropColor || '#cbd5cf').trim(),
    active: Boolean(slidePayload.active),
  });
  slider.updatedAt = new Date().toISOString();
  return delay(cloneSlider(slider));
}

export async function toggleSlideStatus(sliderId, slideId) {
  const slider = slidersMock.find((item) => item.id === String(sliderId));
  if (!slider) throw new Error('Slider not found.');
  const slide = slider.slides.find((item) => item.id === String(slideId));
  if (!slide) throw new Error('Slide not found.');
  slide.active = !slide.active;
  slider.updatedAt = new Date().toISOString();
  return delay(cloneSlider(slider));
}

export async function reorderSlide(sliderId, index, direction) {
  const slider = slidersMock.find((item) => item.id === String(sliderId));
  if (!slider) throw new Error('Slider not found.');
  slider.slides = reorderItems(slider.slides, index, direction);
  slider.updatedAt = new Date().toISOString();
  return delay(cloneSlider(slider));
}

export async function deleteSlide(sliderId, slideId) {
  const slider = slidersMock.find((item) => item.id === String(sliderId));
  if (!slider) throw new Error('Slider not found.');
  slider.slides = slider.slides
    .filter((item) => item.id !== String(slideId))
    .map((item, idx) => ({ ...item, order: idx + 1 }));
  slider.updatedAt = new Date().toISOString();
  return delay(cloneSlider(slider));
}

export async function getPublishedSliderByPlacement(placement) {
  const slot = String(placement || '').trim();
  const found = slidersMock.find(
    (item) => item.status === 'published' && (!slot || item.placement === slot),
  );
  if (!found) return delay(null);

  const activeSlides = [...(found.slides || [])]
    .filter((slide) => slide.active !== false)
    .sort((left, right) => (Number(left.order) || 0) - (Number(right.order) || 0))
    .map((slide) => ({ ...slide }));

  if (!activeSlides.length) return delay(null);

  return delay({
    ...found,
    slides: activeSlides,
  });
}

