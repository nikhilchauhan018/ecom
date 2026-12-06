import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAllPermissions,
  countGrantedPermissions,
  findPlatformModule,
  formatBytes,
  normalizePermissions,
  validateAdminUserInput,
  validateRoleInput,
} from './platformUtils.js';
import {
  clearStoreCache,
  deleteAdminUser,
  deleteRole,
  listAdminUsers,
  listRoles,
  resetPlatformStore,
  saveAdminUser,
  saveRole,
  toggleAdminUserStatus,
  updateAutomationConfig,
} from '../../services/api/platform.js';

describe('platformUtils', () => {
  it('normalizes and counts granted permissions accurately', () => {
    const all = buildAllPermissions(true);
    const fullCount = countGrantedPermissions(all);
    assert.equal(fullCount.granted, fullCount.total);
    assert.ok(fullCount.total > 15);

    const partial = normalizePermissions({
      orders: { view: true, edit: true },
      unknownModule: { view: true },
    });
    assert.equal(countGrantedPermissions(partial).granted, 2);
    assert.equal(partial.unknownModule, undefined);
  });

  it('validates role names and admin user fields cleanly', () => {
    const roles = [{ id: 'role-owner', name: 'Store Owner' }];
    const users = [{ id: 'u1', email: 'owner@ateliercloth.in' }];

    assert.ok(validateRoleInput({ name: '' }, roles));
    assert.ok(validateRoleInput({ name: 'store owner' }, roles));
    assert.equal(validateRoleInput({ name: 'Support Agent' }, roles), '');

    assert.ok(validateAdminUserInput({ name: '', email: 'a@b.com', roleId: 'role-owner' }, users, roles));
    assert.ok(validateAdminUserInput({ name: 'Sam', email: 'bad-email', roleId: 'role-owner' }, users, roles));
    assert.ok(validateAdminUserInput({ name: 'Sam', email: 'owner@ateliercloth.in', roleId: 'role-owner' }, users, roles));
    assert.ok(validateAdminUserInput({ name: 'Sam', email: 'sam@store.in', roleId: 'invalid-role' }, users, roles));
    assert.equal(validateAdminUserInput({ name: 'Sam', email: 'sam@store.in', roleId: 'role-owner' }, users, roles), '');
  });

  it('formats byte sizes and resolves platform module metadata', () => {
    assert.equal(formatBytes(500), '500 B');
    assert.equal(formatBytes(2048), '2.0 KB');
    assert.equal(findPlatformModule('roles')?.title, 'Roles & Permissions');
    assert.equal(findPlatformModule('missing'), null);
  });
});

describe('platform API service', () => {
  beforeEach(() => {
    resetPlatformStore();
  });

  it('manages custom roles and protects Store Owner and in-use roles from deletion', async () => {
    await assert.rejects(() => deleteRole('role-owner'), /cannot be deleted/i);
    await assert.rejects(() => deleteRole('role-manager'), /Reassign/i);

    const created = await saveRole({
      name: 'Support Desk',
      description: 'Handle customer messages and returns.',
      permissions: { customers: { view: true, edit: true } },
    });
    assert.equal(created.name, 'Support Desk');
    assert.equal(countGrantedPermissions(created.permissions).granted, 2);

    const deleted = await deleteRole(created.id);
    assert.equal(deleted.deleted, true);

    const remaining = await listRoles();
    assert.equal(remaining.some((r) => r.id === created.id), false);
  });

  it('manages admin users and protects the primary Store Owner account', async () => {
    await assert.rejects(() => toggleAdminUserStatus('usr-owner'), /cannot be suspended/i);
    await assert.rejects(() => deleteAdminUser('usr-owner'), /cannot be removed/i);

    const added = await saveAdminUser({
      name: 'Kabir Joshi',
      email: 'kabir@ateliercloth.in',
      roleId: 'role-catalog',
      twoFactorEnabled: true,
    });
    assert.equal(added.status, 'active');

    const toggled = await toggleAdminUserStatus(added.id);
    assert.equal(toggled.status, 'suspended');

    await deleteAdminUser(added.id);
    const { users } = await listAdminUsers();
    assert.equal(users.some((u) => u.id === added.id), false);
  });

  it('clears cache scopes and clamps automation retention settings', async () => {
    const cacheRes = await clearStoreCache('appearance');
    assert.ok(cacheRes.cache.appearanceClearedAt);

    const savedAuto = await updateAutomationConfig({
      abandonedCartReminder: true,
      abandonedCartHours: 999,
      dailyLowStockDigest: false,
      autoPurgeLogsDays: 2,
      autoEmptyMediaTrashDays: 120,
    });
    assert.equal(savedAuto.abandonedCartHours, 72);
    assert.equal(savedAuto.autoPurgeLogsDays, 7);
    assert.equal(savedAuto.autoEmptyMediaTrashDays, 90);
  });
});
