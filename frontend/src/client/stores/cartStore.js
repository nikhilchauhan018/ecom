import { STORAGE_KEYS } from '../config/constants';

let cartItems = [
  { id: 'prod-cotton-kurti', quantity: 1 },
  { id: 'prod-linen-shirt', quantity: 1 },
];
const listeners = new Set();
let initialized = false;

function notify() {
  listeners.forEach((listener) => listener());
}

const MAX_QTY = 10;

function clampQuantity(value) {
  const num = Math.floor(Number(value));
  if (!Number.isFinite(num) || num < 1) return 1;
  return Math.min(MAX_QTY, num);
}

function sanitizeCartItem(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = typeof entry.id === 'string' ? entry.id.trim() : String(entry.id ?? '').trim();
  if (!id) return null;
  const sanitized = { id, quantity: clampQuantity(entry.quantity) };
  if (typeof entry.size === 'string' && entry.size.trim()) sanitized.size = entry.size.trim().slice(0, 24);
  if (typeof entry.color === 'string' && entry.color.trim()) sanitized.color = entry.color.trim().slice(0, 32);
  return sanitized;
}

function initFromStorage() {
  if (initialized || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.CART);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cartItems = parsed.map(sanitizeCartItem).filter(Boolean);
      }
    }
  } catch {
    // Ignore storage errors
  }
  initialized = true;
}

function persist() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.CART, JSON.stringify(cartItems));
  } catch {
    // Ignore storage quota
  }
}

const COUPON_STORAGE_KEY = 'client_storefront_coupon_v1';
let appliedCoupon = null;
let couponInitialized = false;

function initCouponFromStorage() {
  if (couponInitialized || typeof window === 'undefined') return;
  try {
    const raw = window.sessionStorage.getItem(COUPON_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && typeof parsed.code === 'string' && parsed.code.trim()) {
        appliedCoupon = {
          id: parsed.id ? String(parsed.id) : '',
          code: parsed.code.trim().toUpperCase(),
          name: String(parsed.name || parsed.code).trim(),
          type: parsed.type === 'fixed' ? 'fixed' : 'percentage',
          value: Number(parsed.value ?? parsed.percent) || 0,
        };
      }
    }
  } catch {
    // Ignore storage errors
  }
  couponInitialized = true;
}

function persistCoupon() {
  if (typeof window === 'undefined') return;
  try {
    if (appliedCoupon) {
      window.sessionStorage.setItem(COUPON_STORAGE_KEY, JSON.stringify(appliedCoupon));
    } else {
      window.sessionStorage.removeItem(COUPON_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export const cartStore = {
  subscribe(listener) {
    initFromStorage();
    initCouponFromStorage();
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  getSnapshot() {
    initFromStorage();
    return cartItems;
  },

  getServerSnapshot() {
    return cartItems;
  },

  getCouponSnapshot() {
    initCouponFromStorage();
    return appliedCoupon;
  },

  getCouponServerSnapshot() {
    return appliedCoupon;
  },

  setCoupon(coupon) {
    initCouponFromStorage();
    if (!coupon || !coupon.code) {
      appliedCoupon = null;
    } else {
      appliedCoupon = {
        id: coupon.id ? String(coupon.id) : '',
        code: String(coupon.code).trim().toUpperCase(),
        name: String(coupon.name || coupon.code).trim(),
        type: coupon.type === 'fixed' ? 'fixed' : 'percentage',
        value: Number(coupon.value ?? coupon.percent) || 0,
      };
    }
    persistCoupon();
    notify();
  },

  clearCoupon() {
    initCouponFromStorage();
    if (!appliedCoupon) return;
    appliedCoupon = null;
    persistCoupon();
    notify();
  },

  getCount() {
    initFromStorage();
    return cartItems.reduce((sum, item) => sum + clampQuantity(item.quantity), 0);
  },

  addItem(productId, quantity = 1, options = {}) {
    initFromStorage();
    const strId = String(productId ?? '').trim();
    if (!strId) return;
    const delta = clampQuantity(quantity);
    const safeOptions = {};
    if (typeof options?.size === 'string' && options.size.trim()) safeOptions.size = options.size.trim().slice(0, 24);
    if (typeof options?.color === 'string' && options.color.trim()) safeOptions.color = options.color.trim().slice(0, 32);

    const existingIndex = cartItems.findIndex((item) => item.id === strId);
    if (existingIndex > -1) {
      cartItems = cartItems.map((item, idx) =>
        idx === existingIndex
          ? { ...item, quantity: clampQuantity((item.quantity || 1) + delta), ...safeOptions }
          : item
      );
    } else {
      cartItems = [...cartItems, { id: strId, quantity: delta, ...safeOptions }];
    }
    persist();
    notify();
  },

  updateQuantity(productId, quantity) {
    initFromStorage();
    const nextQuantity = clampQuantity(quantity);
    cartItems = cartItems.map((item) => item.id === String(productId) ? { ...item, quantity: nextQuantity } : item);
    persist();
    notify();
  },

  removeItem(productId) {
    initFromStorage();
    cartItems = cartItems.filter((item) => item.id !== String(productId));
    persist();
    notify();
  },

  clear() {
    initFromStorage();
    initCouponFromStorage();
    cartItems = [];
    appliedCoupon = null;
    persist();
    persistCoupon();
    notify();
  },
};
