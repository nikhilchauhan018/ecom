export const THEME_PRESETS = [
  {
    id: 'forest-atelier',
    name: 'Forest Atelier',
    description: 'Deep botanical green on crisp ivory',
    colors: {
      brand: '#17332c',
      pageBg: '#ffffff',
      cardBg: '#f8f8f6',
      ink: '#17181a',
      saleBg: '#fde8e7',
      saleInk: '#981b1b',
    },
    announcementBg: '#17332c',
    announcementInk: '#ffffff',
  },
  {
    id: 'terracotta-linen',
    name: 'Terracotta Linen',
    description: 'Warm clay accent with soft sand tones',
    colors: {
      brand: '#9a3412',
      pageBg: '#fdfbf7',
      cardBg: '#f5efe6',
      ink: '#231b16',
      saleBg: '#fef3c7',
      saleInk: '#92400e',
    },
    announcementBg: '#7c2d12',
    announcementInk: '#fff7ed',
  },
  {
    id: 'midnight-tailored',
    name: 'Midnight Tailored',
    description: 'Editorial monochrome charcoal & white',
    colors: {
      brand: '#18181b',
      pageBg: '#ffffff',
      cardBg: '#f4f4f5',
      ink: '#09090b',
      saleBg: '#fee2e2',
      saleInk: '#b91c1c',
    },
    announcementBg: '#09090b',
    announcementInk: '#ffffff',
  },
  {
    id: 'royal-plum',
    name: 'Royal Festive',
    description: 'Rich plum accent for ethnic & festive edits',
    colors: {
      brand: '#6b214f',
      pageBg: '#fffdfe',
      cardBg: '#f9f2f6',
      ink: '#22141d',
      saleBg: '#fce7f3',
      saleInk: '#9d174d',
    },
    announcementBg: '#50163a',
    announcementInk: '#ffffff',
  },
  {
    id: 'coastal-indigo',
    name: 'Coastal Indigo',
    description: 'Refined denim indigo & cool mist',
    colors: {
      brand: '#1e3a5f',
      pageBg: '#ffffff',
      cardBg: '#f1f5f9',
      ink: '#0f172a',
      saleBg: '#ffe4e6',
      saleInk: '#be123c',
    },
    announcementBg: '#172e4d',
    announcementInk: '#f8fafc',
  },
];

export const FONT_PRESETS = [
  {
    id: 'inter',
    label: 'Inter (Clean Modern Sans)',
    stack: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  {
    id: 'editorial',
    label: 'Editorial Serif Headings',
    stack: "Georgia, 'Times New Roman', serif",
  },
  {
    id: 'geometric',
    label: 'Geometric Minimal',
    stack: "'Plus Jakarta Sans', Inter, system-ui, sans-serif",
  },
  {
    id: 'system',
    label: 'System Native',
    stack: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
];

export const RADIUS_PRESETS = [
  { id: 'sharp', label: 'Sharp (6px)', heroRadius: '8px', cardRadius: '6px' },
  { id: 'soft', label: 'Soft (16px)', heroRadius: '18px', cardRadius: '12px' },
  { id: 'rounded', label: 'Editorial Rounded (28px)', heroRadius: '28px', cardRadius: '18px' },
];

const HEX_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isValidHexColor(value) {
  return HEX_RE.test(String(value || '').trim());
}

export function normalizeHex(value, fallback = '#17332c') {
  const trimmed = String(value || '').trim();
  if (!HEX_RE.test(trimmed)) return fallback;
  if (trimmed.length === 4) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return trimmed.toLowerCase();
}

function parseHexRgb(hex) {
  const norm = normalizeHex(hex);
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function computeContrastColor(hex) {
  const { r, g, b } = parseHexRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#17181a' : '#ffffff';
}

export function hexToRgba(hex, alpha = 0.1) {
  const { r, g, b } = parseHexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function shiftHexBrightness(hex, delta = 16) {
  const { r, g, b } = parseHexRgb(hex);
  const clamp = (v) => Math.max(0, Math.min(255, v));
  const toHex = (v) => clamp(v).toString(16).padStart(2, '0');
  return `#${toHex(r + delta)}${toHex(g + delta)}${toHex(b + delta)}`;
}

export function safeAppearanceUrl(raw, fallback = '/') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (trimmed.startsWith('#')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return fallback;
}

export function safeAssetSrc(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^data:image\/(png|jpe?g|webp|gif|avif|svg\+xml);/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

/**
 * Safe URL for clickable links/downloads (<a href>): blocks javascript:, vbscript:,
 * protocol-relative // links, and inline SVG data URIs that can execute scripts if navigated to.
 */
export function safeLinkHref(raw, fallback = '') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (trimmed.startsWith('#')) return trimmed;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^blob:/i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpe?g|webp|gif|avif);/i.test(trimmed)) return trimmed;
  return fallback;
}

/**
 * Strips closing </style> tags and dangerous @import/expression constructs so user CSS stays confined.
 */
export function sanitizeCustomCss(raw) {
  return String(raw || '')
    .replace(/<\/style/gi, '/* blocked */')
    .replace(/@import\s+url\s*\([^)]*\)\s*;?/gi, '/* blocked import */')
    .replace(/expression\s*\(/gi, '/* blocked */(')
    .slice(0, 25000);
}

const ALLOWED_HTML_TAGS = new Set([
  'div',
  'span',
  'p',
  'a',
  'strong',
  'em',
  'b',
  'i',
  'u',
  'small',
  'br',
  'hr',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'img',
  'section',
  'header',
  'footer',
  'nav',
]);

const ALLOWED_HTML_ATTRS = new Set([
  'class',
  'title',
  'alt',
  'width',
  'height',
  'target',
  'rel',
  'href',
  'src',
  'aria-label',
]);

function sanitizeHtmlWithDomParser(input) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${input}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walk = (node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === 1) {
        const tag = child.tagName.toLowerCase();
        if (!ALLOWED_HTML_TAGS.has(tag)) {
          child.remove();
          continue;
        }
        const attrs = Array.from(child.attributes);
        for (const attr of attrs) {
          const name = attr.name.toLowerCase();
          if (!ALLOWED_HTML_ATTRS.has(name) || name.startsWith('on')) {
            child.removeAttribute(attr.name);
            continue;
          }
          if (name === 'href') {
            const safe = safeAppearanceUrl(attr.value, '#');
            child.setAttribute('href', safe);
          } else if (name === 'src') {
            const safe = safeAssetSrc(attr.value);
            if (!safe || /^data:image\/svg\+xml/i.test(safe)) {
              child.removeAttribute('src');
            } else {
              child.setAttribute('src', safe);
            }
          } else if (name === 'target') {
            if (attr.value === '_blank') {
              child.setAttribute('target', '_blank');
              child.setAttribute('rel', 'noopener noreferrer');
            } else {
              child.removeAttribute('target');
            }
          }
        }
        walk(child);
      } else if (child.nodeType === 8) {
        child.remove();
      }
    }
  };

  walk(root);
  return root.innerHTML.trim();
}

function sanitizeHtmlFallback(input) {
  let html = input;
  let previous = '';
  // Repeat until stable so nested tags like <scr<script></script>ipt> cannot reassemble
  for (let pass = 0; pass < 6 && html !== previous; pass += 1) {
    previous = html;
    html = html.replace(
      /<\s*(script|iframe|object|embed|style|link|meta|base|form|svg|math|template|noscript|textarea)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi,
      '',
    );
    html = html.replace(
      /<\s*\/?\s*(script|iframe|object|embed|style|link|meta|base|form|svg|math|template|noscript|textarea)[^>]*\/?>/gi,
      '',
    );
    // Remove event handlers even when separated by `/` instead of space (e.g. <img/onerror=...>)
    html = html.replace(
      /([\s/]+)(?:on[a-z]+|srcdoc|style|formaction|xlink:href)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
      ' ',
    );
  }
  // Decode basic numeric entities inside href/src checks and neutralize dangerous schemes
  html = html.replace(
    /(href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (_, attr, dq, sq, bare) => {
      const rawVal = dq ?? sq ?? bare ?? '';
      const decoded = Array.from(
        rawVal
          .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
          .replace(/&#(\d+);?/g, (_, dec) => String.fromCharCode(parseInt(dec, 10))),
      )
        .filter((ch) => ch.charCodeAt(0) > 0x20)
        .join('');
      if (/^(javascript|vbscript|data):/i.test(decoded)) {
        return `${attr}="#"`;
      }
      if (attr.toLowerCase() === 'href') {
        return `href="${safeAppearanceUrl(rawVal, '#').replace(/"/g, '&quot;')}"`;
      }
      const safeSrc = safeAssetSrc(rawVal);
      return safeSrc && !/^data:image\/svg\+xml/i.test(safeSrc)
        ? `src="${safeSrc.replace(/"/g, '&quot;')}"`
        : 'src=""';
    },
  );
  return html.trim();
}

/**
 * Sanitizes Custom HTML for storefront banner/footer slots using a strict allowlist
 * (DOMParser in browser + iterative hardened fallback in Node/non-DOM environments).
 */
export function sanitizeCustomHtml(raw) {
  const bounded = String(raw || '').slice(0, 20000);
  if (!bounded.trim()) return '';
  if (typeof DOMParser !== 'undefined') {
    try {
      return sanitizeHtmlWithDomParser(bounded);
    } catch {
      return sanitizeHtmlFallback(bounded);
    }
  }
  return sanitizeHtmlFallback(bounded);
}

export function validateThemeSettings(theme = {}) {
  const errors = {};
  if (!String(theme.storeName || '').trim()) {
    errors.storeName = 'Store name is required.';
  } else if (String(theme.storeName).trim().length > 60) {
    errors.storeName = 'Store name must be 60 characters or fewer.';
  }
  const colorFields = ['brand', 'pageBg', 'cardBg', 'ink', 'saleBg', 'saleInk'];
  for (const key of colorFields) {
    if (theme.colors?.[key] && !isValidHexColor(theme.colors[key])) {
      errors[key] = 'Enter a valid hex color (e.g., #17332c).';
    }
  }
  if (theme.announcement?.enabled && !String(theme.announcement?.text || '').trim()) {
    errors.announcementText = 'Announcement message is required when enabled.';
  }
  return errors;
}

export function validateMenuItem(item = {}) {
  const errors = {};
  if (!String(item.label || '').trim()) {
    errors.label = 'Link label is required.';
  }
  const url = String(item.url || '').trim();
  if (!url) {
    errors.url = 'Destination URL is required.';
  } else if (!/^(\/|#|https?:\/\/)/i.test(url)) {
    errors.url = 'Use a storefront path (/shop) or http(s) URL.';
  }
  return errors;
}

export function buildStorefrontThemeVars(theme = {}) {
  const brand = normalizeHex(theme.colors?.brand, '#17332c');
  const pageBg = normalizeHex(theme.colors?.pageBg, '#ffffff');
  const cardBg = normalizeHex(theme.colors?.cardBg, '#f8f8f6');
  const ink = normalizeHex(theme.colors?.ink, '#17181a');
  const saleBg = normalizeHex(theme.colors?.saleBg, '#fde8e7');
  const saleInk = normalizeHex(theme.colors?.saleInk, '#981b1b');
  const contrast = computeContrastColor(brand);
  const hover = shiftHexBrightness(brand, contrast === '#ffffff' ? 16 : -16);
  const fontPreset = FONT_PRESETS.find((f) => f.id === theme.fontPreset) || FONT_PRESETS[0];
  const radiusPreset = RADIUS_PRESETS.find((r) => r.id === theme.radiusPreset) || RADIUS_PRESETS[2];

  return {
    '--brand': brand,
    '--brand-contrast': contrast,
    '--brand-hover': hover,
    '--brand-tint': hexToRgba(brand, 0.1),
    '--c-page': pageBg,
    '--c-card': cardBg,
    '--c-ink': ink,
    '--surface': pageBg,
    '--surface-raised': cardBg,
    '--ink': ink,
    '--c-badge-sale-bg': saleBg,
    '--c-badge-sale-fg': saleInk,
    '--hero-radius': radiusPreset.heroRadius,
    '--store-card-radius': radiusPreset.cardRadius,
    '--store-font-family': fontPreset.stack,
  };
}
