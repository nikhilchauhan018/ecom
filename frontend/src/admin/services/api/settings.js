import { recordActivity } from './tools.js';
import { CURRENCY_OPTIONS, validateSettingSection } from '../../features/settings/settingsUtils.js';
import { DEFAULT_EMAIL_TEMPLATES } from '../../features/settings/emailTemplates.data.js';

export const SETTINGS_STORAGE_KEY = 'ecom_store_settings_v1';

export const DEFAULT_SETTINGS = {
  general: {
    storeName: 'Atelier Cloth',
    tagline: 'Breathable everyday tailoring and handloom essentials.',
    timezone: 'Asia/Kolkata',
    language: 'en',
    seoTitle: 'Atelier Cloth | Everyday Tailoring & Essentials',
    seoDescription: 'Shop breathable cotton, linen, and curated seasonal apparel.',
    allowIndexing: true,
  },
  email: {
    senderName: 'Atelier Cloth',
    senderEmail: 'orders@ateliercloth.example',
    smtpHost: '',
    smtpPort: 587,
    smtpEncryption: 'tls',
    smtpUser: '',
    sendOrderConfirmation: true,
    sendShippingUpdate: true,
    sendOrderCancelled: true,
    sendWelcomeEmail: true,
    adminNewOrderAlert: true,
    adminLowStockAlert: true,
  },
  'email-templates': {
    headerStyle: 'store_name',
    showStoreAddress: true,
    footerSignature: 'Need help with your order? Reply to this email or call us at {{support_phone}}.',
    templates: DEFAULT_EMAIL_TEMPLATES,
  },
  media: {
    maxUploadMb: 10,
    allowedTypes: 'jpg, jpeg, png, webp, pdf',
    autoCompressImages: true,
    generateWebp: true,
    enableWatermark: false,
  },
  tracking: {
    ga4Id: '',
    metaPixelId: '',
    gtmId: '',
    enableOrderEvents: true,
  },
  'store-info': {
    legalName: 'Atelier Cloth Retail Pvt. Ltd.',
    supportEmail: 'support@ateliercloth.example',
    supportPhone: '+91 98765 43210',
    addressLine1: '24 MG Road, Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    postalCode: '560038',
    country: 'India',
  },
  currencies: {
    code: 'INR',
    symbol: '₹',
    locale: 'en-IN',
    symbolPosition: 'before',
    decimals: 2,
  },
  products: {
    trackInventory: true,
    lowStockThreshold: 5,
    outOfStockBehavior: 'show_badge',
    skuPrefix: 'ATC-',
    showDiscountPercent: true,
    enableReviews: true,
    requireVerifiedPurchase: true,
    autoApproveReviews: false,
  },
  checkout: {
    allowGuestCheckout: true,
    minOrderAmount: 0,
    enableCod: true,
    codMaxAmount: 5000,
    enableOrderNotes: true,
    requireAddressLine2: false,
    requireTermsCheckbox: true,
    cartExpiryDays: 14,
  },
  returns: {
    enableReturns: true,
    returnWindowDays: 7,
    allowSizeExchange: true,
    requireReason: true,
    autoRestockReturned: false,
    returnInstructions: 'Keep original tags and packaging intact for pickup.',
  },
  taxes: {
    enableTax: true,
    taxLabel: 'GST',
    defaultRate: 12,
    pricesIncludeTax: true,
    taxOnShipping: false,
  },
  invoices: {
    taxId: '29AABCA1234F1Z5',
    prefix: 'INV-',
    startingNumber: 1001,
    showStoreLogo: true,
    footerNote: 'Thank you for shopping with us. This is a computer-generated invoice.',
  },
  customers: {
    allowRegistration: true,
    loginMethod: 'email_or_phone',
    requireEmailVerification: false,
    allowAccountDeletion: true,
  },
  'standard-format': {
    orderPrefix: 'ORD-',
    orderSuffix: '',
    weightUnit: 'g',
    dimensionUnit: 'cm',
  },
  'social-login': {
    enableGoogle: false,
    googleClientId: '',
    enableFacebook: false,
    facebookAppId: '',
  },
  security: {
    enableCaptcha: false,
    captchaSiteKey: '',
    protectLogin: true,
    protectContactForm: true,
    requireAdmin2fa: false,
    sessionTimeoutMinutes: 60,
  },
  staff: {
    members: [
      {
        id: 'stf-1',
        name: 'Store Owner',
        email: 'owner@ateliercloth.example',
        role: 'Owner',
        status: 'active',
      },
      {
        id: 'stf-2',
        name: 'Riya Sharma',
        email: 'riya@ateliercloth.example',
        role: 'Order Fulfillment',
        status: 'active',
      },
    ],
  },
  updatedAt: '2026-09-29T10:00:00.000Z',
};

const clone = (v) => JSON.parse(JSON.stringify(v));
const listeners = new Set();
let storeCache = null;

function mergeDefaults(raw) {
  const base = clone(DEFAULT_SETTINGS);
  if (!raw || typeof raw !== 'object') return base;
  Object.keys(base).forEach((key) => {
    if (key === 'updatedAt') {
      if (typeof raw.updatedAt === 'string') base.updatedAt = raw.updatedAt;
      return;
    }
    if (raw[key] && typeof raw[key] === 'object' && !Array.isArray(raw[key])) {
      if (key === 'email-templates') {
        const storedList = Array.isArray(raw[key].templates) ? raw[key].templates : [];
        const storedById = new Map(storedList.map((t) => [t.id, t]));
        const mergedTemplates = base[key].templates.map((def) => {
          const existing = storedById.get(def.id);
          return existing ? { ...def, ...existing, group: def.group, description: def.description } : def;
        });
        base[key] = { ...base[key], ...raw[key], templates: mergedTemplates };
      } else {
        base[key] = { ...base[key], ...raw[key] };
      }
    }
  });
  return base;
}

function stripSecrets(settingsObj) {
  if (!settingsObj || typeof settingsObj !== 'object') return settingsObj;
  const cleaned = clone(settingsObj);
  if (cleaned.email && typeof cleaned.email === 'object') {
    delete cleaned.email.smtpPassword;
    delete cleaned.email.password;
  }
  return cleaned;
}

function loadStore() {
  if (storeCache) return storeCache;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) {
        storeCache = stripSecrets(mergeDefaults(JSON.parse(raw)));
        return storeCache;
      }
    } catch {
      // Fall back to defaults
    }
  }
  storeCache = clone(DEFAULT_SETTINGS);
  return storeCache;
}

function saveStore(next) {
  const safeNext = stripSecrets(next);
  safeNext.updatedAt = new Date().toISOString();
  storeCache = safeNext;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(safeNext));
    } catch {
      // Ignore storage quota errors
    }
  }
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // Ignore subscriber errors
    }
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === SETTINGS_STORAGE_KEY) {
      storeCache = null;
      listeners.forEach((fn) => fn());
    }
  });
}

export function subscribeStoreSettings(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getStoreSettingsSnapshot() {
  return clone(loadStore());
}

export async function getAllSettings() {
  return clone(loadStore());
}

export async function getSettingSection(sectionId) {
  const store = loadStore();
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, sectionId)) {
    return null;
  }
  return clone(store[sectionId]);
}

export async function updateSettingSection(sectionId, payload) {
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, sectionId)) {
    throw new Error('Unknown setting section.');
  }
  const error = validateSettingSection(sectionId, payload);
  if (error) throw new Error(error);

  const store = loadStore();
  let nextValue = { ...store[sectionId], ...payload };

  if (sectionId === 'currencies') {
    const matched = CURRENCY_OPTIONS.find((c) => c.code === nextValue.code) || CURRENCY_OPTIONS[0];
    nextValue = {
      ...nextValue,
      code: matched.code,
      symbol: matched.symbol,
      locale: matched.locale,
      decimals: Number(nextValue.decimals) === 0 ? 0 : 2,
    };
  }

  store[sectionId] = nextValue;
  saveStore(store);

  recordActivity({
    section: 'Tools',
    action: `Updated ${sectionId} settings`,
    details: `Saved store configuration under Settings → ${sectionId}.`,
  });

  return clone(store[sectionId]);
}

export async function resetSettingSection(sectionId) {
  if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, sectionId)) {
    throw new Error('Unknown setting section.');
  }
  const store = loadStore();
  store[sectionId] = clone(DEFAULT_SETTINGS[sectionId]);
  saveStore(store);
  return clone(store[sectionId]);
}
