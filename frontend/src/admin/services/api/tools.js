import { BACKUP_STORAGE_ALLOWLIST } from '../../features/tools/toolsUtils.js';

const MAINTENANCE_KEY = 'ecom_tools_maintenance_v1';
const ACTIVITY_KEY = 'ecom_tools_activity_v1';
const MAX_LOGS = 150;

const DEFAULT_MAINTENANCE = {
  enabled: false,
  headline: 'We will be right back',
  message: 'Our store is getting a quick update. Please check back in a few minutes.',
  expectedReturn: '',
  updatedAt: '2026-09-29T10:00:00.000Z',
};

const SEED_LOGS = [
  {
    id: 'act-1',
    section: 'Appearance',
    action: 'Updated header & footer links',
    details: 'Connected Admin Pages picker to storefront navigation.',
    actor: 'Owner',
    createdAt: '2026-09-29T10:15:00.000Z',
  },
  {
    id: 'act-2',
    section: 'Products',
    action: 'Updated product stock',
    details: 'Restocked Everyday Linen Shirt (+20 units).',
    actor: 'Owner',
    createdAt: '2026-09-29T09:42:00.000Z',
  },
  {
    id: 'act-3',
    section: 'Orders',
    action: 'Marked order as shipped',
    details: 'Order #ORD-1042 handed over to courier.',
    actor: 'Staff',
    createdAt: '2026-09-28T18:10:00.000Z',
  },
  {
    id: 'act-4',
    section: 'Pages',
    action: 'Published page',
    details: 'Published "About us" storefront page.',
    actor: 'Owner',
    createdAt: '2026-09-28T14:25:00.000Z',
  },
  {
    id: 'act-5',
    section: 'Tools',
    action: 'Downloaded store backup',
    details: 'Exported JSON backup of store settings and pages.',
    actor: 'Owner',
    createdAt: '2026-09-27T11:05:00.000Z',
  },
];

const clone = (v) => JSON.parse(JSON.stringify(v));
const maintenanceListeners = new Set();

function notifyMaintenance() {
  maintenanceListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore subscriber errors
    }
  });
}

function readJson(key, fallback) {
  if (typeof window === 'undefined' || !window.localStorage) return clone(fallback);
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return clone(fallback);
    return JSON.parse(raw);
  } catch {
    return clone(fallback);
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

let maintenanceState = null;
let activityState = null;

function loadMaintenance() {
  if (!maintenanceState) {
    const stored = readJson(MAINTENANCE_KEY, DEFAULT_MAINTENANCE);
    maintenanceState = { ...DEFAULT_MAINTENANCE, ...(stored || {}) };
  }
  return maintenanceState;
}

function loadActivity() {
  if (!activityState) {
    const stored = readJson(ACTIVITY_KEY, SEED_LOGS);
    activityState = Array.isArray(stored) ? stored : clone(SEED_LOGS);
  }
  return activityState;
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === MAINTENANCE_KEY) {
      maintenanceState = null;
      notifyMaintenance();
    }
    if (event.key === ACTIVITY_KEY) {
      activityState = null;
    }
  });
}

export function subscribeMaintenance(callback) {
  maintenanceListeners.add(callback);
  return () => maintenanceListeners.delete(callback);
}

export function getMaintenanceSnapshot() {
  return clone(loadMaintenance());
}

export async function getMaintenanceConfig() {
  return clone(loadMaintenance());
}

export async function updateMaintenanceConfig(patch = {}) {
  const current = loadMaintenance();
  const next = {
    enabled: Boolean(patch.enabled ?? current.enabled),
    headline: String(patch.headline ?? current.headline).trim().slice(0, 100) || DEFAULT_MAINTENANCE.headline,
    message: String(patch.message ?? current.message).trim().slice(0, 320) || DEFAULT_MAINTENANCE.message,
    expectedReturn: String(patch.expectedReturn ?? current.expectedReturn).trim().slice(0, 80),
    updatedAt: new Date().toISOString(),
  };
  maintenanceState = next;
  writeJson(MAINTENANCE_KEY, next);
  notifyMaintenance();
  recordActivity({
    section: 'Tools',
    action: next.enabled ? 'Enabled maintenance mode' : 'Disabled maintenance mode',
    details: next.enabled ? `Storefront shows: "${next.headline}"` : 'Storefront is live for customers.',
  });
  return clone(next);
}

export function recordActivity({ section = 'Tools', action = '', details = '', actor = 'Owner' } = {}) {
  if (!String(action).trim()) return null;
  const list = loadActivity();
  const entry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    section: String(section).trim().slice(0, 40),
    action: String(action).trim().slice(0, 100),
    details: String(details).trim().slice(0, 220),
    actor: String(actor).trim().slice(0, 40) || 'Owner',
    createdAt: new Date().toISOString(),
  };
  activityState = [entry, ...list].slice(0, MAX_LOGS);
  writeJson(ACTIVITY_KEY, activityState);
  return clone(entry);
}

export async function listActivityLogs({ search = '', section = '' } = {}) {
  const list = loadActivity();
  const q = String(search || '').trim().toLowerCase();
  const filtered = list.filter((item) => {
    const matchSection = !section || item.section === section;
    const matchQuery =
      !q ||
      `${item.action} ${item.details} ${item.actor} ${item.section}`.toLowerCase().includes(q);
    return matchSection && matchQuery;
  });
  return clone(filtered);
}

export async function clearActivityLogs() {
  activityState = [];
  writeJson(ACTIVITY_KEY, []);
  return { cleared: true };
}

export function buildStoreBackupObject() {
  const storage = {};
  if (typeof window !== 'undefined' && window.localStorage) {
    BACKUP_STORAGE_ALLOWLIST.forEach((key) => {
      try {
        const raw = window.localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (key === 'ecom_store_settings_v1' && parsed?.email) {
            delete parsed.email.smtpPassword;
            delete parsed.email.password;
          }
          if (key === 'ecom_appearance_config_v1' && parsed?.customCode) {
            parsed.customCode.enableJs = false;
            parsed.customCode.footerJs = '';
          }
          storage[key] = parsed;
        }
      } catch {
        // Skip unreadable key
      }
    });
  }
  storage[MAINTENANCE_KEY] = loadMaintenance();
  recordActivity({
    section: 'Tools',
    action: 'Downloaded store backup',
    details: `Exported ${Object.keys(storage).length} configuration module(s).`,
  });
  return {
    app: 'ecom-store-backup',
    version: 1,
    createdAt: new Date().toISOString(),
    storage,
  };
}

export async function applyStoreBackup(validatedData) {
  let restored = 0;
  if (typeof window !== 'undefined' && window.localStorage && validatedData?.storage) {
    BACKUP_STORAGE_ALLOWLIST.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(validatedData.storage, key)) {
        writeJson(key, validatedData.storage[key]);
        restored += 1;
      }
    });
  }
  maintenanceState = null;
  activityState = null;
  notifyMaintenance();
  recordActivity({
    section: 'Tools',
    action: 'Restored store backup',
    details: `Restored ${restored} configuration module(s) from backup file.`,
  });
  return { restored };
}

export async function clearStoreCache() {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.clear();
    } catch {
      // Ignore
    }
  }
  recordActivity({
    section: 'Tools',
    action: 'Cleared storefront cache',
    details: 'Cleared temporary browser session cache.',
  });
  return { cleared: true };
}
