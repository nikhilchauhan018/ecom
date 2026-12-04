export const SLIDER_STATUS_LABELS = {
  published: 'Published',
  draft: 'Draft',
};

export const SLIDER_PLACEMENTS = [
  {
    code: 'home_hero_slider',
    label: 'Home — Hero Carousel',
    description: 'Full-bleed multi-slide hero carousel at the top of the Storefront Home page.',
    desktopSize: '1440 × 640 px',
    mobileSize: '780 × 800 px',
  },
  {
    code: 'shop_promo_slider',
    label: 'Shop — Featured Carousel',
    description: 'Rotating promotional slider above the catalog grid on /shop.',
    desktopSize: '1280 × 360 px',
    mobileSize: '720 × 420 px',
  },
];

export const SLIDE_BACKDROP_SWATCHES = [
  { label: 'Sage Mist', value: '#cbd5cf' },
  { label: 'Warm Sand', value: '#fae8cd' },
  { label: 'Festive Rose', value: '#eed3d6' },
  { label: 'Monsoon Blue', value: '#cfe0e8' },
  { label: 'Winter Slate', value: '#e1e3e8' },
  { label: 'Blush Peach', value: '#f5dfd5' },
];

export const SLIDE_ROUTE_PRESETS = [
  { label: 'All Shop', url: '/shop' },
  { label: 'New Arrivals', url: '/shop?sort=newest' },
  { label: 'Sale Collection', url: '/shop?category=sale' },
  { label: 'Women', url: '/shop?category=women' },
  { label: 'Men', url: '/shop?category=men' },
  { label: 'Ethnic Wear', url: '/shop?category=ethnic' },
  { label: 'Season Collections', url: '/seasons' },
];

const PLACEMENT_MAP = Object.fromEntries(SLIDER_PLACEMENTS.map((item) => [item.code, item]));

export function getSliderPlacementMeta(code) {
  return PLACEMENT_MAP[code] ?? SLIDER_PLACEMENTS[0];
}

export function sliderStatusLabel(status) {
  return SLIDER_STATUS_LABELS[status] ?? status;
}

export function sliderStatusTone(status) {
  return status === 'published' ? 'ok' : 'wait';
}

export function normalizeSliderKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'home-slider';
}

export function formatSliderDate(value, locale = 'en-IN') {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function summarizeSliders(sliders = []) {
  return sliders.reduce((acc, slider) => {
    acc.totalSliders += 1;
    if (slider.status === 'published') acc.publishedSliders += 1;
    const slides = slider.slides || [];
    acc.totalSlides += slides.length;
    acc.activeSlides += slides.filter((slide) => slide.active).length;
    return acc;
  }, {
    totalSliders: 0,
    publishedSliders: 0,
    totalSlides: 0,
    activeSlides: 0,
  });
}

export function reorderItems(list, index, direction) {
  const nextIndex = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= list.length || nextIndex < 0 || nextIndex >= list.length) {
    return [...list];
  }
  const copy = [...list];
  const [moved] = copy.splice(index, 1);
  copy.splice(nextIndex, 0, moved);
  return copy.map((item, idx) => ({ ...item, order: idx + 1 }));
}

export function validateSliderForm(form) {
  if (!String(form.name || '').trim()) return 'Slider name is required.';
  const interval = Number(form.autoplaySpeed);
  if (form.autoplay && (!Number.isFinite(interval) || interval < 1500)) {
    return 'Autoplay interval must be at least 1500 ms.';
  }
  return '';
}

export function validateSlideForm(slide) {
  if (!String(slide.title || '').trim()) return 'Slide headline title is required.';
  const url = String(slide.ctaUrl || '').trim();
  if (url && !url.startsWith('/') && !/^https?:\/\//i.test(url)) {
    return 'Target URL must start with / or https://.';
  }
  return '';
}
