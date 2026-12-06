import { initialAppearanceConfig } from '../../data/appearance.mock.js';
import {
  normalizeHex,
  safeAppearanceUrl,
  safeAssetSrc,
  sanitizeCustomCss,
  sanitizeCustomHtml,
  validateThemeSettings,
} from '../../features/appearance/appearanceUtils.js';

const STORAGE_KEY = 'ecom_appearance_config_v1';

const clone = (value) => JSON.parse(JSON.stringify(value));

const listeners = new Set();

function notify() {
  listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore subscriber error
    }
  });
}

let memoryStore = null;

function mergeWithDefaults(parsed) {
  const defaults = clone(initialAppearanceConfig);
  if (!parsed || typeof parsed !== 'object') return defaults;
  const rawTheme = parsed.theme || {};
  const rawCode = parsed.customCode || {};
  return {
    ...defaults,
    ...parsed,
    theme: {
      ...defaults.theme,
      ...rawTheme,
      logoUrl: safeAssetSrc(rawTheme.logoUrl ?? defaults.theme.logoUrl),
      faviconUrl: safeAssetSrc(rawTheme.faviconUrl ?? defaults.theme.faviconUrl),
      colors: {
        ...defaults.theme.colors,
        ...(rawTheme.colors || {}),
      },
      announcement: {
        ...defaults.theme.announcement,
        ...(rawTheme.announcement || {}),
        ctaUrl: safeAppearanceUrl(
          rawTheme.announcement?.ctaUrl ?? defaults.theme.announcement.ctaUrl,
          '/shop',
        ),
      },
    },
    menus: {
      ...defaults.menus,
      ...(parsed.menus || {}),
    },
    homepageSections:
      Array.isArray(parsed.homepageSections) && parsed.homepageSections.length
        ? parsed.homepageSections
        : defaults.homepageSections,
    customCode: {
      ...defaults.customCode,
      ...rawCode,
      css: sanitizeCustomCss(rawCode.css ?? defaults.customCode.css),
      headerHtml: sanitizeCustomHtml(rawCode.headerHtml ?? defaults.customCode.headerHtml),
      footerHtml: sanitizeCustomHtml(rawCode.footerHtml ?? defaults.customCode.footerHtml),
      enableJs: false,
      footerJs: '',
    },
  };
}

function loadStore() {
  if (memoryStore) return memoryStore;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        memoryStore = mergeWithDefaults(JSON.parse(raw));
        return memoryStore;
      }
    } catch {
      // Fall back to defaults
    }
  }
  memoryStore = clone(initialAppearanceConfig);
  return memoryStore;
}

function saveStore(next) {
  next.updatedAt = new Date().toISOString();
  memoryStore = next;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Keep in memory if localStorage quota exceeded
    }
  }
  notify();
}

export function subscribeAppearance(callback) {
  listeners.add(callback);
  return () => listeners.delete(callback);
}

export function getAppearanceSnapshot() {
  return clone(loadStore());
}

export async function getAppearanceConfig() {
  return clone(loadStore());
}

export async function updateThemeSettings(patch) {
  const store = loadStore();
  const nextTheme = {
    ...store.theme,
    ...patch,
    storeName: String(patch.storeName ?? store.theme.storeName).trim().slice(0, 60),
    tagline: String(patch.tagline ?? store.theme.tagline).trim().slice(0, 180),
    logoUrl: safeAssetSrc(patch.logoUrl ?? store.theme.logoUrl),
    logoAlt: String(patch.logoAlt ?? store.theme.logoAlt).trim().slice(0, 80),
    faviconUrl: safeAssetSrc(patch.faviconUrl ?? store.theme.faviconUrl),
    colors: {
      brand: normalizeHex(patch.colors?.brand ?? store.theme.colors.brand, '#17332c'),
      pageBg: normalizeHex(patch.colors?.pageBg ?? store.theme.colors.pageBg, '#ffffff'),
      cardBg: normalizeHex(patch.colors?.cardBg ?? store.theme.colors.cardBg, '#f8f8f6'),
      ink: normalizeHex(patch.colors?.ink ?? store.theme.colors.ink, '#17181a'),
      saleBg: normalizeHex(patch.colors?.saleBg ?? store.theme.colors.saleBg, '#fde8e7'),
      saleInk: normalizeHex(patch.colors?.saleInk ?? store.theme.colors.saleInk, '#981b1b'),
    },
    announcement: {
      enabled: Boolean(patch.announcement?.enabled ?? store.theme.announcement.enabled),
      text: String(patch.announcement?.text ?? store.theme.announcement.text).trim().slice(0, 180),
      ctaLabel: String(patch.announcement?.ctaLabel ?? store.theme.announcement.ctaLabel)
        .trim()
        .slice(0, 40),
      ctaUrl: safeAppearanceUrl(patch.announcement?.ctaUrl ?? store.theme.announcement.ctaUrl, '/shop'),
      bgColor: normalizeHex(patch.announcement?.bgColor ?? store.theme.announcement.bgColor, '#17332c'),
      textColor: normalizeHex(patch.announcement?.textColor ?? store.theme.announcement.textColor, '#ffffff'),
    },
  };

  const errors = validateThemeSettings(nextTheme);
  if (Object.keys(errors).length) {
    throw new Error(Object.values(errors)[0]);
  }

  store.theme = nextTheme;
  saveStore(store);
  return clone(store.theme);
}

function sanitizeMenuList(list = []) {
  return (Array.isArray(list) ? list : [])
    .filter((item) => item && String(item.label || '').trim())
    .map((item, idx) => ({
      id: item.id || `link-${Date.now()}-${idx}`,
      label: String(item.label).trim().slice(0, 48),
      url: safeAppearanceUrl(item.url, '/'),
      enabled: item.enabled !== false,
      openInNewTab: Boolean(item.openInNewTab),
    }));
}

export async function updateMenusConfig(patch) {
  const store = loadStore();
  store.menus = {
    ...store.menus,
    header: patch.header ? sanitizeMenuList(patch.header) : store.menus.header,
    footerShopTitle: String(patch.footerShopTitle ?? store.menus.footerShopTitle).trim().slice(0, 40) || 'Shop',
    footerShop: patch.footerShop ? sanitizeMenuList(patch.footerShop) : store.menus.footerShop,
    footerSupportTitle:
      String(patch.footerSupportTitle ?? store.menus.footerSupportTitle).trim().slice(0, 40) ||
      'Customer Care',
    footerSupport: patch.footerSupport ? sanitizeMenuList(patch.footerSupport) : store.menus.footerSupport,
    footerDescription: String(patch.footerDescription ?? store.menus.footerDescription)
      .trim()
      .slice(0, 260),
    footerHighlights: Array.isArray(patch.footerHighlights)
      ? patch.footerHighlights.map((line) => String(line).trim()).filter(Boolean).slice(0, 4)
      : store.menus.footerHighlights,
    social: Array.isArray(patch.social)
      ? patch.social
          .filter((item) => item && String(item.platform || '').trim())
          .map((item, idx) => ({
            id: item.id || `soc-${Date.now()}-${idx}`,
            platform: String(item.platform).trim().slice(0, 32),
            url: safeAppearanceUrl(item.url, 'https://instagram.com'),
          }))
      : store.menus.social,
  };
  saveStore(store);
  return clone(store.menus);
}

export function syncPageToMenus(page, prevSlug = '') {
  if (!page || !page.slug) return;
  const store = loadStore();
  const nextUrl = safeAppearanceUrl(`/page/${page.slug}`, '/');
  const oldUrl = prevSlug && prevSlug !== page.slug ? safeAppearanceUrl(`/page/${prevSlug}`, '') : '';
  const isPublished = page.status === 'published';

  const syncList = (list, shouldInclude, autoId) => {
    const matches = (item) =>
      item.id === autoId || item.url === nextUrl || (oldUrl && item.url === oldUrl);

    if (shouldInclude) {
      const idx = list.findIndex(matches);
      if (idx >= 0) {
        return list.map((item, i) =>
          i === idx ? { ...item, label: String(page.name).trim().slice(0, 48), url: nextUrl } : item,
        );
      }
      return [
        ...list,
        {
          id: autoId,
          label: String(page.name).trim().slice(0, 48),
          url: nextUrl,
          enabled: true,
          openInNewTab: false,
        },
      ];
    }
    return list.filter((item) => !matches(item));
  };

  store.menus = {
    ...store.menus,
    header: syncList(store.menus.header || [], isPublished && Boolean(page.showInHeader), `page-hdr-${page.id}`),
    footerSupport: syncList(
      store.menus.footerSupport || [],
      isPublished && Boolean(page.showInFooter),
      `page-ftr-${page.id}`,
    ),
  };
  saveStore(store);
}

export function removePageFromMenus(page) {
  if (!page || !page.slug) return;
  const store = loadStore();
  const targetUrl = safeAppearanceUrl(`/page/${page.slug}`, '');
  const keep = (item) =>
    item.url !== targetUrl &&
    item.id !== `page-hdr-${page.id}` &&
    item.id !== `page-ftr-${page.id}`;

  store.menus = {
    ...store.menus,
    header: (store.menus.header || []).filter(keep),
    footerShop: (store.menus.footerShop || []).filter(keep),
    footerSupport: (store.menus.footerSupport || []).filter(keep),
  };
  saveStore(store);
}

export async function updateHomepageSections(sections = []) {
  const store = loadStore();
  if (!Array.isArray(sections) || !sections.length) {
    throw new Error('At least one homepage section configuration is required.');
  }
  store.homepageSections = sections.map((sec) => ({
    id: String(sec.id || sec.key),
    key: String(sec.key),
    title: String(sec.title || sec.key).trim().slice(0, 80),
    description: String(sec.description || '').trim().slice(0, 180),
    enabled: Boolean(sec.enabled),
  }));
  saveStore(store);
  return clone(store.homepageSections);
}

export async function updateCustomCode(patch = {}) {
  const store = loadStore();
  store.customCode = {
    enableCss: Boolean(patch.enableCss ?? store.customCode.enableCss),
    css: sanitizeCustomCss(patch.css ?? store.customCode.css),
    enableHtml: Boolean(patch.enableHtml ?? store.customCode.enableHtml),
    headerHtml: sanitizeCustomHtml(patch.headerHtml ?? store.customCode.headerHtml),
    footerHtml: sanitizeCustomHtml(patch.footerHtml ?? store.customCode.footerHtml),
    enableJs: false,
    footerJs: '',
    updatedAt: new Date().toISOString(),
  };
  saveStore(store);
  return clone(store.customCode);
}

export async function resetAppearanceSection(section) {
  const store = loadStore();
  const defaults = clone(initialAppearanceConfig);
  if (section === 'theme') store.theme = defaults.theme;
  else if (section === 'menus') store.menus = defaults.menus;
  else if (section === 'homepageSections') store.homepageSections = defaults.homepageSections;
  else if (section === 'customCode') store.customCode = defaults.customCode;
  else {
    saveStore(defaults);
    return clone(defaults);
  }
  saveStore(store);
  return clone(store);
}

export function resetAppearanceStore() {
  memoryStore = clone(initialAppearanceConfig);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  notify();
}
