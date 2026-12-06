import {
  PLATFORM_STORAGE_KEY,
  buildAllPermissions,
  inspectBrowserStorage,
  normalizePermissions,
  validateAdminUserInput,
  validateRoleInput,
} from '../../features/platform/platformUtils.js';
import { recordActivity, clearActivityLogs, listActivityLogs } from './tools.js';

const DEFAULT_ROLES = [
  {
    id: 'role-owner',
    name: 'Store Owner',
    description: 'Full unrestricted access to every store operation, team role, and system tool.',
    system: true,
    permissions: buildAllPermissions(true),
    updatedAt: '2026-09-01T09:00:00.000Z',
  },
  {
    id: 'role-manager',
    name: 'Store Manager',
    description: 'Day-to-day control over orders, products, customers, discounts, and content.',
    system: false,
    permissions: normalizePermissions({
      orders: { view: true, create: true, edit: true, delete: false },
      catalog: { view: true, create: true, edit: true, delete: true },
      customers: { view: true, create: true, edit: true, delete: false },
      content: { view: true, create: true, edit: true, delete: true },
      marketing: { view: true, create: true, edit: true, delete: false },
      settings: { view: true, edit: false, delete: false },
    }),
    updatedAt: '2026-09-10T10:30:00.000Z',
  },
  {
    id: 'role-fulfillment',
    name: 'Order Fulfillment',
    description: 'Process orders, shipments, invoices, returns, and inventory updates.',
    system: false,
    permissions: normalizePermissions({
      orders: { view: true, create: false, edit: true, delete: false },
      catalog: { view: true, create: false, edit: true, delete: false },
      customers: { view: true, create: false, edit: false, delete: false },
    }),
    updatedAt: '2026-09-12T14:15:00.000Z',
  },
  {
    id: 'role-catalog',
    name: 'Catalog Editor',
    description: 'Create and update products, categories, blog posts, pages, and media assets.',
    system: false,
    permissions: normalizePermissions({
      catalog: { view: true, create: true, edit: true, delete: false },
      content: { view: true, create: true, edit: true, delete: false },
      marketing: { view: true, create: true, edit: true, delete: false },
    }),
    updatedAt: '2026-09-14T11:20:00.000Z',
  },
];

const DEFAULT_USERS = [
  {
    id: 'usr-owner',
    name: 'Nikhil Chauhan',
    email: 'owner@ateliercloth.in',
    roleId: 'role-owner',
    status: 'active',
    twoFactorEnabled: true,
    isPrimaryOwner: true,
    lastActiveAt: '2026-09-29T09:15:00.000Z',
    createdAt: '2026-06-01T08:00:00.000Z',
  },
  {
    id: 'usr-manager',
    name: 'Priya Nair',
    email: 'priya@ateliercloth.in',
    roleId: 'role-manager',
    status: 'active',
    twoFactorEnabled: true,
    isPrimaryOwner: false,
    lastActiveAt: '2026-09-28T18:40:00.000Z',
    createdAt: '2026-07-12T10:00:00.000Z',
  },
  {
    id: 'usr-fulfillment',
    name: 'Rohan Mehta',
    email: 'fulfillment@ateliercloth.in',
    roleId: 'role-fulfillment',
    status: 'active',
    twoFactorEnabled: false,
    isPrimaryOwner: false,
    lastActiveAt: '2026-09-28T15:10:00.000Z',
    createdAt: '2026-08-03T11:30:00.000Z',
  },
  {
    id: 'usr-editor',
    name: 'Ananya Verma',
    email: 'catalog@ateliercloth.in',
    roleId: 'role-catalog',
    status: 'suspended',
    twoFactorEnabled: false,
    isPrimaryOwner: false,
    lastActiveAt: '2026-09-19T12:05:00.000Z',
    createdAt: '2026-08-18T09:45:00.000Z',
  },
];

const DEFAULT_CACHE_STATE = {
  appearanceClearedAt: null,
  catalogClearedAt: null,
  searchClearedAt: null,
  allClearedAt: null,
};

const DEFAULT_AUTOMATION = {
  abandonedCartReminder: true,
  abandonedCartHours: 6,
  dailyLowStockDigest: true,
  autoPurgeLogsDays: 90,
  autoEmptyMediaTrashDays: 30,
  lastCleanupAt: null,
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function defaultState() {
  return {
    roles: clone(DEFAULT_ROLES),
    users: clone(DEFAULT_USERS),
    cache: clone(DEFAULT_CACHE_STATE),
    automation: clone(DEFAULT_AUTOMATION),
  };
}

let memoryState = null;

function sanitizeState(raw) {
  const base = defaultState();
  if (!raw || typeof raw !== 'object') return base;

  const roles = Array.isArray(raw.roles) && raw.roles.length > 0
    ? raw.roles.map((r) => ({
        id: String(r.id || `role-${Date.now()}`),
        name: String(r.name || 'Untitled Role').trim(),
        description: String(r.description || '').trim(),
        system: Boolean(r.system || r.id === 'role-owner'),
        permissions: r.id === 'role-owner' ? buildAllPermissions(true) : normalizePermissions(r.permissions),
        updatedAt: r.updatedAt || new Date().toISOString(),
      }))
    : base.roles;

  if (!roles.some((r) => r.id === 'role-owner')) {
    roles.unshift(clone(DEFAULT_ROLES[0]));
  }

  const validRoleIds = new Set(roles.map((r) => r.id));

  const users = Array.isArray(raw.users) && raw.users.length > 0
    ? raw.users.map((u) => ({
        id: String(u.id || `usr-${Date.now()}`),
        name: String(u.name || 'Team Member').trim(),
        email: String(u.email || '').trim().toLowerCase(),
        roleId: validRoleIds.has(u.roleId) ? u.roleId : roles[0].id,
        status: u.isPrimaryOwner ? 'active' : u.status === 'suspended' ? 'suspended' : 'active',
        twoFactorEnabled: Boolean(u.twoFactorEnabled),
        isPrimaryOwner: Boolean(u.isPrimaryOwner),
        lastActiveAt: u.lastActiveAt || null,
        createdAt: u.createdAt || new Date().toISOString(),
      }))
    : base.users;

  return {
    roles,
    users,
    cache: { ...base.cache, ...(raw.cache && typeof raw.cache === 'object' ? raw.cache : {}) },
    automation: {
      ...base.automation,
      ...(raw.automation && typeof raw.automation === 'object' ? raw.automation : {}),
    },
  };
}

function loadState() {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(PLATFORM_STORAGE_KEY);
      if (raw) {
        const parsed = sanitizeState(JSON.parse(raw));
        memoryState = parsed;
        return clone(parsed);
      }
    } catch {
      // Fall back to defaults on corrupted storage
    }
  }
  if (!memoryState) memoryState = defaultState();
  return clone(memoryState);
}

function saveState(next) {
  const clean = sanitizeState(next);
  memoryState = clean;
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(PLATFORM_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // Ignore quota errors
    }
  }
  return clone(clean);
}

export function resetPlatformStore() {
  memoryState = defaultState();
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(PLATFORM_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  return clone(memoryState);
}

export async function getPlatformOverview() {
  const state = loadState();
  const storage = inspectBrowserStorage();
  const logs = await listActivityLogs({});
  return {
    rolesCount: state.roles.length,
    usersCount: state.users.length,
    activeUsersCount: state.users.filter((u) => u.status === 'active').length,
    activityLogCount: logs.length,
    storageBytes: storage.totalBytes,
    storeKeysCount: storage.storeKeys,
    lastCacheClearAt: state.cache.allClearedAt || state.cache.appearanceClearedAt || state.cache.catalogClearedAt,
  };
}

export async function listRoles() {
  const state = loadState();
  return state.roles.map((role) => ({
    ...role,
    userCount: state.users.filter((u) => u.roleId === role.id).length,
  }));
}

export async function saveRole(input) {
  const state = loadState();
  const editingId = input?.id || null;
  const validationError = validateRoleInput(input, state.roles, editingId);
  if (validationError) throw new Error(validationError);

  const now = new Date().toISOString();
  if (editingId) {
    const existing = state.roles.find((r) => r.id === editingId);
    if (!existing) throw new Error('Role not found.');
    const updatedRole = {
      ...existing,
      name: existing.system ? existing.name : String(input.name).trim(),
      description: String(input.description || '').trim(),
      permissions: existing.system ? buildAllPermissions(true) : normalizePermissions(input.permissions),
      updatedAt: now,
    };
    state.roles = state.roles.map((r) => (r.id === editingId ? updatedRole : r));
    saveState(state);
    recordActivity({
      section: 'Platform',
      action: 'Updated role permissions',
      details: `${updatedRole.name}`,
    });
    return updatedRole;
  }

  const created = {
    id: `role-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: String(input.name).trim(),
    description: String(input.description || '').trim(),
    system: false,
    permissions: normalizePermissions(input.permissions),
    updatedAt: now,
  };
  state.roles = [...state.roles, created];
  saveState(state);
  recordActivity({
    section: 'Platform',
    action: 'Created admin role',
    details: created.name,
  });
  return created;
}

export async function deleteRole(roleId) {
  const state = loadState();
  const target = state.roles.find((r) => r.id === roleId);
  if (!target) throw new Error('Role not found.');
  if (target.system) throw new Error('The Store Owner role cannot be deleted.');
  const assignedCount = state.users.filter((u) => u.roleId === roleId).length;
  if (assignedCount > 0) {
    throw new Error(`Reassign ${assignedCount} user(s) before deleting "${target.name}".`);
  }
  state.roles = state.roles.filter((r) => r.id !== roleId);
  saveState(state);
  recordActivity({
    section: 'Platform',
    action: 'Deleted admin role',
    details: target.name,
  });
  return { deleted: true };
}

export async function listAdminUsers() {
  const state = loadState();
  const roleMap = new Map(state.roles.map((r) => [r.id, r.name]));
  return {
    roles: state.roles,
    users: state.users.map((u) => ({
      ...u,
      roleName: roleMap.get(u.roleId) || 'Unassigned',
    })),
  };
}

export async function saveAdminUser(input) {
  const state = loadState();
  const editingId = input?.id || null;
  const validationError = validateAdminUserInput(input, state.users, state.roles, editingId);
  if (validationError) throw new Error(validationError);

  const now = new Date().toISOString();
  if (editingId) {
    const existing = state.users.find((u) => u.id === editingId);
    if (!existing) throw new Error('Admin user not found.');
    const updatedUser = {
      ...existing,
      name: String(input.name).trim(),
      email: String(input.email).trim().toLowerCase(),
      roleId: existing.isPrimaryOwner ? 'role-owner' : input.roleId,
      status: existing.isPrimaryOwner ? 'active' : input.status === 'suspended' ? 'suspended' : 'active',
      twoFactorEnabled: Boolean(input.twoFactorEnabled),
    };
    state.users = state.users.map((u) => (u.id === editingId ? updatedUser : u));
    saveState(state);
    recordActivity({
      section: 'Platform',
      action: 'Updated admin user',
      details: `${updatedUser.name} (${updatedUser.email})`,
    });
    return updatedUser;
  }

  const created = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: String(input.name).trim(),
    email: String(input.email).trim().toLowerCase(),
    roleId: input.roleId,
    status: input.status === 'suspended' ? 'suspended' : 'active',
    twoFactorEnabled: Boolean(input.twoFactorEnabled),
    isPrimaryOwner: false,
    lastActiveAt: null,
    createdAt: now,
  };
  state.users = [created, ...state.users];
  saveState(state);
  recordActivity({
    section: 'Platform',
    action: 'Added admin user',
    details: `${created.name} (${created.email})`,
  });
  return created;
}

export async function toggleAdminUserStatus(userId) {
  const state = loadState();
  const target = state.users.find((u) => u.id === userId);
  if (!target) throw new Error('Admin user not found.');
  if (target.isPrimaryOwner) throw new Error('The primary Store Owner account cannot be suspended.');
  const nextStatus = target.status === 'active' ? 'suspended' : 'active';
  state.users = state.users.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u));
  saveState(state);
  recordActivity({
    section: 'Platform',
    action: nextStatus === 'suspended' ? 'Suspended admin user' : 'Reactivated admin user',
    details: `${target.name} (${target.email})`,
  });
  return { id: userId, status: nextStatus };
}

export async function deleteAdminUser(userId) {
  const state = loadState();
  const target = state.users.find((u) => u.id === userId);
  if (!target) throw new Error('Admin user not found.');
  if (target.isPrimaryOwner) throw new Error('The primary Store Owner account cannot be removed.');
  state.users = state.users.filter((u) => u.id !== userId);
  saveState(state);
  recordActivity({
    section: 'Platform',
    action: 'Removed admin user',
    details: `${target.name} (${target.email})`,
  });
  return { deleted: true };
}

export async function getCacheStatus() {
  const state = loadState();
  return {
    cache: state.cache,
    storage: inspectBrowserStorage(),
  };
}

export async function clearStoreCache(scope) {
  const state = loadState();
  const now = new Date().toISOString();

  if (typeof window !== 'undefined') {
    try {
      if (scope === 'search' || scope === 'all') {
        window.sessionStorage?.clear();
      }
      if (scope === 'appearance' || scope === 'all') {
        window.dispatchEvent(new CustomEvent('ecom:appearance-updated'));
      }
    } catch {
      // Ignore browser storage/dispatch issues
    }
  }

  const labelMap = {
    appearance: 'Storefront appearance cache',
    catalog: 'Product & category listing cache',
    search: 'Search & session filter cache',
    all: 'All store caches',
  };

  if (scope === 'appearance') state.cache.appearanceClearedAt = now;
  else if (scope === 'catalog') state.cache.catalogClearedAt = now;
  else if (scope === 'search') state.cache.searchClearedAt = now;
  else {
    state.cache = {
      appearanceClearedAt: now,
      catalogClearedAt: now,
      searchClearedAt: now,
      allClearedAt: now,
    };
  }

  saveState(state);
  recordActivity({
    section: 'Platform',
    action: 'Cleared cache',
    details: labelMap[scope] || labelMap.all,
  });

  return {
    cache: state.cache,
    storage: inspectBrowserStorage(),
    message: `${labelMap[scope] || labelMap.all} cleared successfully.`,
  };
}

export async function getSystemDiagnostics() {
  const storage = inspectBrowserStorage();
  const state = loadState();
  const isBrowser = typeof window !== 'undefined';

  return {
    runtime: {
      mode: import.meta.env?.MODE || 'development',
      origin: isBrowser ? window.location.origin : 'server',
      online: isBrowser && typeof navigator !== 'undefined' ? navigator.onLine : true,
      language: isBrowser && typeof navigator !== 'undefined' ? navigator.language : 'en-IN',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      viewport: isBrowser ? `${window.innerWidth} × ${window.innerHeight}px` : '—',
      platform: isBrowser && typeof navigator !== 'undefined' ? navigator.platform || 'Web Browser' : 'Node',
    },
    storage,
    modules: {
      rolesConfigured: state.roles.length,
      adminUsersConfigured: state.users.length,
      storeStorageBuckets: storage.storeKeys,
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function getAutomationConfig() {
  const state = loadState();
  const logs = await listActivityLogs({});
  return {
    automation: state.automation,
    activityLogCount: logs.length,
    storage: inspectBrowserStorage(),
  };
}

export async function updateAutomationConfig(patch) {
  const state = loadState();
  const abandonedCartHours = Math.max(1, Math.min(72, Number(patch.abandonedCartHours) || 6));
  const autoPurgeLogsDays = Math.max(7, Math.min(365, Number(patch.autoPurgeLogsDays) || 90));
  const autoEmptyMediaTrashDays = Math.max(7, Math.min(90, Number(patch.autoEmptyMediaTrashDays) || 30));

  state.automation = {
    ...state.automation,
    abandonedCartReminder: Boolean(patch.abandonedCartReminder),
    abandonedCartHours,
    dailyLowStockDigest: Boolean(patch.dailyLowStockDigest),
    autoPurgeLogsDays,
    autoEmptyMediaTrashDays,
  };
  saveState(state);
  recordActivity({
    section: 'Platform',
    action: 'Updated automation schedule',
    details: `Log retention ${autoPurgeLogsDays}d, trash retention ${autoEmptyMediaTrashDays}d`,
  });
  return state.automation;
}

export async function runCleanupTask(task) {
  const state = loadState();
  const now = new Date().toISOString();

  if (task === 'logs') {
    await clearActivityLogs();
    state.automation.lastCleanupAt = now;
    saveState(state);
    return { message: 'Activity logs cleared.', lastCleanupAt: now };
  }

  if (task === 'session') {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage?.clear();
      } catch {
        // Ignore session storage errors
      }
    }
    state.automation.lastCleanupAt = now;
    saveState(state);
    recordActivity({
      section: 'Platform',
      action: 'Ran cleanup task',
      details: 'Cleared temporary browser session state',
    });
    return { message: 'Temporary browser session state cleared.', lastCleanupAt: now };
  }

  throw new Error('Unknown cleanup task.');
}
