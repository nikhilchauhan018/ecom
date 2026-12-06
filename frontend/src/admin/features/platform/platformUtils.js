export const PLATFORM_STORAGE_KEY = 'ecom_platform_admin_v1';

export const PERMISSION_MODULES = [
  {
    id: 'orders',
    label: 'Orders & Fulfillment',
    description: 'View orders, update statuses, shipments, invoices, and returns.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    id: 'catalog',
    label: 'Products & Inventory',
    description: 'Manage products, variants, categories, pricing, and stock levels.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    id: 'customers',
    label: 'Customers & Reviews',
    description: 'View customer profiles, support inquiries, and moderate product reviews.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    id: 'content',
    label: 'Pages, Blog & Media',
    description: 'Publish CMS pages, blog posts, sliders, FAQs, and media assets.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    id: 'marketing',
    label: 'Discounts, Ads & Newsletters',
    description: 'Create promo codes, storefront banners, and newsletter campaigns.',
    actions: ['view', 'create', 'edit', 'delete'],
  },
  {
    id: 'settings',
    label: 'Settings & Platform Admin',
    description: 'Change store settings, email templates, roles, admin users, and cache.',
    actions: ['view', 'edit', 'delete'],
  },
];

export const ACTION_LABELS = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
};

export const PLATFORM_MODULES = [
  {
    id: 'roles',
    group: 'Access Control',
    title: 'Roles & Permissions',
    description: 'Define admin roles and control module-level view, edit, and delete access.',
    icon: 'shield',
    keywords: 'roles permissions rbac access matrix owner manager editor',
  },
  {
    id: 'users',
    group: 'Access Control',
    title: 'Admin Users',
    description: 'Add, suspend, or update team accounts and assign roles.',
    icon: 'users',
    keywords: 'users staff admins accounts invite suspend active role',
  },
  {
    id: 'cache',
    group: 'System & Maintenance',
    title: 'Cache Management',
    description: 'Clear cached store configuration, listings, and browser state.',
    icon: 'refresh',
    keywords: 'cache clear flush refresh performance speed storage',
  },
  {
    id: 'system-info',
    group: 'System & Maintenance',
    title: 'System Information',
    description: 'Inspect runtime environment, browser storage usage, and active modules.',
    icon: 'sliders',
    keywords: 'system info diagnostics environment browser storage modules version',
  },
  {
    id: 'activity-logs',
    group: 'System & Maintenance',
    title: 'Activity Logs',
    description: 'Review and export team actions across orders, products, and platform tools.',
    icon: 'clock',
    keywords: 'activity audit logs history security export csv events',
  },
  {
    id: 'cleanup',
    group: 'System & Maintenance',
    title: 'Cleanup & Automation',
    description: 'Purge old logs, empty media trash, and configure scheduled housekeeping.',
    icon: 'wrench',
    keywords: 'cleanup cron automation schedule purge trash maintenance',
  },
];

export const PLATFORM_GROUPS = [
  {
    id: 'access',
    title: 'Access Control',
    items: PLATFORM_MODULES.filter((item) => item.group === 'Access Control'),
  },
  {
    id: 'system',
    title: 'System & Maintenance',
    items: PLATFORM_MODULES.filter((item) => item.group === 'System & Maintenance'),
  },
];

export function findPlatformModule(moduleId) {
  return PLATFORM_MODULES.find((item) => item.id === moduleId) || null;
}

export function buildAllPermissions(enabled = false) {
  const perms = {};
  for (const mod of PERMISSION_MODULES) {
    perms[mod.id] = {};
    for (const action of mod.actions) {
      perms[mod.id][action] = Boolean(enabled);
    }
  }
  return perms;
}

export function normalizePermissions(input = {}) {
  const clean = buildAllPermissions(false);
  if (!input || typeof input !== 'object') return clean;
  for (const mod of PERMISSION_MODULES) {
    const src = input[mod.id];
    if (!src || typeof src !== 'object') continue;
    for (const action of mod.actions) {
      clean[mod.id][action] = Boolean(src[action]);
    }
  }
  return clean;
}

export function countGrantedPermissions(permissions = {}) {
  let granted = 0;
  let total = 0;
  for (const mod of PERMISSION_MODULES) {
    for (const action of mod.actions) {
      total += 1;
      if (permissions?.[mod.id]?.[action]) granted += 1;
    }
  }
  return { granted, total };
}

export function validateRoleInput(input = {}, existingRoles = [], editingId = null) {
  const name = String(input.name || '').trim();
  if (!name) return 'Role name is required.';
  if (name.length > 60) return 'Role name must be 60 characters or fewer.';
  const duplicate = existingRoles.some(
    (role) => role.id !== editingId && role.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) return 'A role with this name already exists.';
  return '';
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateAdminUserInput(input = {}, existingUsers = [], roles = [], editingId = null) {
  const name = String(input.name || '').trim();
  const email = String(input.email || '').trim().toLowerCase();
  const roleId = String(input.roleId || '').trim();

  if (!name) return 'Full name is required.';
  if (name.length > 80) return 'Full name must be 80 characters or fewer.';
  if (!email || !EMAIL_RE.test(email)) return 'Enter a valid email address.';
  const duplicate = existingUsers.some(
    (user) => user.id !== editingId && user.email.trim().toLowerCase() === email,
  );
  if (duplicate) return 'An admin user with this email already exists.';
  if (!roles.some((role) => role.id === roleId)) return 'Select a valid role.';
  return '';
}

export function formatBytes(bytes = 0) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function inspectBrowserStorage() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { totalKeys: 0, storeKeys: 0, totalBytes: 0, keys: [] };
  }
  const keys = [];
  let totalBytes = 0;
  let storeKeys = 0;

  try {
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (!key) continue;
      const val = window.localStorage.getItem(key) || '';
      const bytes = (key.length + val.length) * 2;
      totalBytes += bytes;
      const isStoreKey = key.startsWith('ecom_');
      if (isStoreKey) storeKeys += 1;
      keys.push({ key, bytes, isStoreKey });
    }
  } catch {
    return { totalKeys: 0, storeKeys: 0, totalBytes: 0, keys: [] };
  }

  keys.sort((a, b) => b.bytes - a.bytes);
  return {
    totalKeys: keys.length,
    storeKeys,
    totalBytes,
    keys,
  };
}

export function formatDateTime(iso) {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Never';
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
