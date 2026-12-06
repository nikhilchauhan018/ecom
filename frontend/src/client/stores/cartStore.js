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

export const cartStore = {
  subscribe(listener) {
    initFromStorage();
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
};
