import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { createAdminAuthRouter } from './adminAuth.ts';

async function startTestApp(options = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ecom-admin-auth-'));
  const app = express();
  app.use(express.json());
  app.use('/api/admin/auth', createAdminAuthRouter({ dataDir: tmpDir, ...options }));

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api/admin/auth`;

  const request = async (route, { method = 'GET', body, token } = {}) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json();
    return { status: res.status, data };
  };

  const cleanup = () => {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  };

  return { request, cleanup };
}

test('locks public admin registration permanently after first Store Owner claims access', async () => {
  const { request, cleanup } = await startTestApp({ setupSecret: '' });
  try {
    const statusBefore = await request('/status');
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.data.ownerExists, false);
    assert.equal(statusBefore.data.registrationMode, 'initial_setup');

    const setup = await request('/setup', {
      method: 'POST',
      body: { name: 'Nikhil Owner', email: 'owner@example.com', password: 'StrongPassword1' },
    });
    assert.equal(setup.status, 201);
    assert.equal(setup.data.admin.role, 'owner');
    assert.ok(setup.data.token);

    // Second setup attempt must be permanently blocked
    const secondSetup = await request('/setup', {
      method: 'POST',
      body: { name: 'Attacker', email: 'hacker@example.com', password: 'StrongPassword2' },
    });
    assert.equal(secondSetup.status, 403);

    // Public staff registration without invite code must be blocked
    const uninvited = await request('/register', {
      method: 'POST',
      body: { name: 'Stranger', email: 'stranger@example.com', password: 'StrongPassword2' },
    });
    assert.equal(uninvited.status, 403);
  } finally {
    cleanup();
  }
});

test('enforces single-use email-bound Owner Invite Codes and Owner-only invite creation', async () => {
  const { request, cleanup } = await startTestApp({ setupSecret: '' });
  try {
    const ownerRes = await request('/setup', {
      method: 'POST',
      body: { name: 'Nikhil Owner', email: 'owner@example.com', password: 'StrongPassword1' },
    });
    const ownerToken = ownerRes.data.token;

    const inviteRes = await request('/invites', {
      method: 'POST',
      token: ownerToken,
      body: { email: 'priya@example.com', role: 'manager' },
    });
    assert.equal(inviteRes.status, 201);
    const code = inviteRes.data.inviteCode;
    assert.ok(code.startsWith('INV-'));

    // Wrong email cannot hijack invite code
    const wrongEmail = await request('/register', {
      method: 'POST',
      body: { name: 'Other', email: 'other@example.com', password: 'StrongPassword2', inviteCode: code },
    });
    assert.equal(wrongEmail.status, 403);

    // Invited staff succeeds
    const staffRes = await request('/register', {
      method: 'POST',
      body: { name: 'Priya Manager', email: 'priya@example.com', password: 'StrongPassword2', inviteCode: code },
    });
    assert.equal(staffRes.status, 201);
    assert.equal(staffRes.data.admin.role, 'manager');

    // Replaying the same invite code fails
    const replay = await request('/register', {
      method: 'POST',
      body: { name: 'Priya Replay', email: 'priya@example.com', password: 'StrongPassword2', inviteCode: code },
    });
    assert.equal(replay.status, 403);

    // Non-owner staff cannot generate new invites
    const staffInviteAttempt = await request('/invites', {
      method: 'POST',
      token: staffRes.data.token,
      body: { email: 'friend@example.com', role: 'catalog' },
    });
    assert.equal(staffInviteAttempt.status, 403);
  } finally {
    cleanup();
  }
});

test('enforces ADMIN_SETUP_SECRET when configured and brute-force lockout on login', async () => {
  const { request, cleanup } = await startTestApp({ setupSecret: 'SecretBoot2026!', maxFailedAttempts: 3 });
  try {
    const badSecret = await request('/setup', {
      method: 'POST',
      body: { name: 'Owner', email: 'owner@example.com', password: 'StrongPassword1', setupCode: 'wrong' },
    });
    assert.equal(badSecret.status, 403);

    const goodSecret = await request('/setup', {
      method: 'POST',
      body: { name: 'Owner', email: 'owner@example.com', password: 'StrongPassword1', setupCode: 'SecretBoot2026!' },
    });
    assert.equal(goodSecret.status, 201);

    // 3 failed login attempts lock out with 429
    const fail1 = await request('/login', {
      method: 'POST',
      body: { email: 'owner@example.com', password: 'WrongPassword1' },
    });
    assert.equal(fail1.status, 401);
    const fail2 = await request('/login', {
      method: 'POST',
      body: { email: 'owner@example.com', password: 'WrongPassword1' },
    });
    assert.equal(fail2.status, 401);
    const fail3 = await request('/login', {
      method: 'POST',
      body: { email: 'owner@example.com', password: 'WrongPassword1' },
    });
    assert.equal(fail3.status, 429);
  } finally {
    cleanup();
  }
});
