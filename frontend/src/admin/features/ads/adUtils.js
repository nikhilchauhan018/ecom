export const AD_PLACEMENTS = [
  {
    code: 'home_hero',
    label: 'Home — Hero Banner',
    shortLabel: 'Hero Banner',
    description: 'Full-bleed top banner (y=0) above Search Launcher & Category Circles.',
    desktopSize: '1440 × 640 px',
    mobileSize: '780 × 800 px',
    defaultColor: '#cbd5cf',
  },
  {
    code: 'home_after_categories',
    label: 'Home — Below Category Circles',
    shortLabel: 'Below Categories',
    description: 'Mid-page promotional strip between Category Circles and Season Collections.',
    desktopSize: '1280 × 320 px',
    mobileSize: '720 × 360 px',
    defaultColor: '#f5dfd5',
  },
  {
    code: 'home_season_promo',
    label: 'Home — Season Spotlight',
    shortLabel: 'Season Spotlight',
    description: 'Campaign feature aligned with Summer, Monsoon, Winter & Festive collections.',
    desktopSize: '1280 × 380 px',
    mobileSize: '720 × 480 px',
    defaultColor: '#fae8cd',
  },
  {
    code: 'home_after_new_arrivals',
    label: 'Home — Below New Arrivals',
    shortLabel: 'Below New Arrivals',
    description: 'Bottom-of-page conversion banner below the New Arrivals product grid.',
    desktopSize: '1280 × 320 px',
    mobileSize: '720 × 360 px',
    defaultColor: '#eed3d6',
  },
  {
    code: 'shop_top_banner',
    label: 'Shop — Listing Top Banner',
    shortLabel: 'Shop Top Banner',
    description: 'Promotional strip shown at the top of the /shop catalog and sale pages.',
    desktopSize: '1280 × 260 px',
    mobileSize: '720 × 300 px',
    defaultColor: '#cfe0e8',
  },
];

export const AD_STATUS_LABELS = {
  published: 'Published',
  scheduled: 'Scheduled',
  draft: 'Draft',
  expired: 'Expired',
};

export const STOREFRONT_BACKDROP_SWATCHES = [
  { label: 'Sage Mist (Hero)', value: '#cbd5cf' },
  { label: 'Warm Sand (Summer)', value: '#fae8cd' },
  { label: 'Monsoon Blue', value: '#cfe0e8' },
  { label: 'Festive Rose', value: '#eed3d6' },
  { label: 'Blush Peach', value: '#f5dfd5' },
  { label: 'Winter Slate', value: '#e1e3e8' },
];

export const STOREFRONT_ROUTE_PRESETS = [
  { label: 'All Shop', url: '/shop' },
  { label: 'Sale Collection', url: '/shop?category=sale' },
  { label: 'Women', url: '/shop?category=women' },
  { label: 'Men', url: '/shop?category=men' },
  { label: 'Ethnic Wear', url: '/shop?category=ethnic' },
  { label: 'Season Collections', url: '/seasons' },
];

const PLACEMENT_MAP = Object.fromEntries(AD_PLACEMENTS.map((item) => [item.code, item]));

const STATUS_TONES = {
  published: 'ok',
  scheduled: 'wait',
  draft: 'wait',
  expired: 'bad',
};

export function getPlacementMeta(code) {
  return PLACEMENT_MAP[code] ?? AD_PLACEMENTS[0];
}

export function adStatusLabel(status) {
  return AD_STATUS_LABELS[status] ?? status;
}

export function adStatusTone(status) {
  return STATUS_TONES[status] ?? 'wait';
}

export function calculateCtr(clicks = 0, impressions = 0) {
  const safeImpressions = Number(impressions) || 0;
  if (safeImpressions <= 0) return 0;
  const safeClicks = Math.max(0, Number(clicks) || 0);
  return Number(((safeClicks / safeImpressions) * 100).toFixed(2));
}

export function formatCtr(clicks = 0, impressions = 0) {
  return `${calculateCtr(clicks, impressions).toFixed(2)}%`;
}

export function normalizeAdKey(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'HOME-AD';
}

export function summarizeAds(ads = []) {
  const totals = ads.reduce((acc, item) => {
    acc.total += 1;
    if (item.status === 'published') acc.published += 1;
    else if (item.status === 'scheduled') acc.scheduled += 1;
    else if (item.status === 'draft') acc.draft += 1;
    acc.impressions += Number(item.impressions) || 0;
    acc.clicks += Number(item.clicks) || 0;
    return acc;
  }, {
    total: 0,
    published: 0,
    scheduled: 0,
    draft: 0,
    impressions: 0,
    clicks: 0,
  });

  return {
    ...totals,
    avgCtr: calculateCtr(totals.clicks, totals.impressions),
  };
}

export function formatAdDate(value, locale = 'en-IN') {
  if (!value) return 'No expiry';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function validateAdForm(form) {
  if (!String(form.name || '').trim()) return 'Ad name is required.';
  if (!String(form.title || '').trim()) return 'Headline title is required.';
  if (!PLACEMENT_MAP[form.placement]) return 'Select a valid storefront placement.';
  if (form.startsAt && form.endsAt && form.endsAt < form.startsAt) {
    return 'End date cannot be earlier than start date.';
  }
  const url = String(form.ctaUrl || '').trim();
  if (url && !url.startsWith('/') && !/^https?:\/\//i.test(url)) {
    return 'Target URL must start with / (storefront path) or https://.';
  }
  return '';
}

export function escapeAdCsvCell(value) {
  const raw = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}
