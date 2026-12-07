import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction, Router } from 'express';

export type AdminRole = 'owner' | 'manager' | 'fulfillment' | 'catalog';

export interface StoredAdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  status: 'active' | 'suspended';
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface StoredAdminInvite {
  id: string;
  email: string;
  role: Exclude<AdminRole, 'owner'>;
  codeHash: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  usedByEmail: string | null;
  revokedAt: string | null;
}

interface AdminAuthStoreData {
  admins: StoredAdminUser[];
  invites: StoredAdminInvite[];
}

interface AdminSession {
  token: string;
  adminId: string;
  createdAt: number;
  lastSeenAt: number;
}

interface RateRecord {
  failures: number;
  lockedUntil: number;
}

export interface AdminAuthOptions {
  dataDir?: string;
  setupSecret?: string;
  nowFn?: () => number;
  idleTtlMs?: number;
  absoluteTtlMs?: number;
  maxFailedAttempts?: number;
  lockoutMs?: number;
  inviteTtlMs?: number;
  maxBurstPerMin?: number;
}

const ALLOWED_STAFF_ROLES = new Set<Exclude<AdminRole, 'owner'>>(['manager', 'fulfillment', 'catalog']);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUMMY_SALT = '00112233445566778899aabbccddeeff';
const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 };

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, SCRYPT_KEYLEN, SCRYPT_OPTS).toString('hex');
}

function safeEqualHex(aHex: string, bHex: string): boolean {
  const a = Buffer.from(aHex, 'hex');
  const b = Buffer.from(bHex, 'hex');
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function safeEqualUtf8(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  if (a.length !== b.length) {
    crypto.timingSafeEqual(Buffer.alloc(32), Buffer.alloc(32));
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function normalizeInviteCode(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

function generateInviteCode(): string {
  const hex = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `INV-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}`;
}

export function validatePasswordStrength(password: unknown): string {
  if (typeof password !== 'string' || password.length < 10) {
    return 'Password must be at least 10 characters long.';
  }
  if (password.length > 128) {
    return 'Password must be 128 characters or fewer.';
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }
  if (!/\d/.test(password)) {
    return 'Password must include at least one number.';
  }
  return '';
}

function sanitizePublicAdmin(user: StoredAdminUser) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function getInviteStatus(invite: StoredAdminInvite, now: number): 'active' | 'used' | 'revoked' | 'expired' {
  if (invite.usedAt) return 'used';
  if (invite.revokedAt) return 'revoked';
  if (Date.parse(invite.expiresAt) <= now) return 'expired';
  return 'active';
}

function sanitizePublicInvite(invite: StoredAdminInvite, now: number) {
  return {
    id: invite.id,
    email: invite.email,
    role: invite.role,
    status: getInviteStatus(invite, now),
    createdAt: invite.createdAt,
    expiresAt: invite.expiresAt,
    usedAt: invite.usedAt,
    revokedAt: invite.revokedAt,
  };
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export function createAdminAuthRouter(options: AdminAuthOptions = {}): Router {
  const router = express.Router();
  const baseDataDir = path.resolve(options.dataDir || path.join(process.cwd(), '.data'));
  const storePath = path.resolve(baseDataDir, 'admin-auth.json');
  if (!storePath.startsWith(baseDataDir + path.sep)) {
    throw new Error('Invalid admin auth data directory.');
  }

  const now = options.nowFn || (() => Date.now());
  const idleTtlMs = options.idleTtlMs ?? 30 * 60 * 1000;
  const absoluteTtlMs = options.absoluteTtlMs ?? 12 * 60 * 60 * 1000;
  const maxFailedAttempts = options.maxFailedAttempts ?? 5;
  const lockoutMs = options.lockoutMs ?? 15 * 60 * 1000;
  const inviteTtlMs = options.inviteTtlMs ?? 24 * 60 * 60 * 1000;
  const maxBurstPerMin = options.maxBurstPerMin ?? 60;
  const HONEYPOT_FIELDS = ['website', 'company_url', 'hp_field'];

  const getConfiguredSetupSecret = (): string => {
    const raw = options.setupSecret !== undefined ? options.setupSecret : process.env.ADMIN_SETUP_SECRET;
    return typeof raw === 'string' ? raw.trim() : '';
  };

  const sessions = new Map<string, AdminSession>();
  const rateLimits = new Map<string, RateRecord>();
  const burstWindows = new Map<string, { count: number; resetAt: number }>();

  function checkBurstLimit(ip: string): { blocked: boolean; retryAfterSec: number } {
    const t = now();
    if (burstWindows.size > 5000) {
      for (const [key, entry] of burstWindows.entries()) {
        if (entry.resetAt <= t) burstWindows.delete(key);
      }
    }
    const existing = burstWindows.get(ip);
    if (!existing || existing.resetAt <= t) {
      burstWindows.set(ip, { count: 1, resetAt: t + 60_000 });
      return { blocked: false, retryAfterSec: 0 };
    }
    existing.count += 1;
    if (existing.count > maxBurstPerMin) {
      return {
        blocked: true,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - t) / 1000)),
      };
    }
    return { blocked: false, retryAfterSec: 0 };
  }

  function isBotHoneypotTriggered(req: Request): boolean {
    if (!req.body || typeof req.body !== 'object') return false;
    for (const field of HONEYPOT_FIELDS) {
      const value = (req.body as Record<string, unknown>)[field];
      if (typeof value === 'string' && value.trim().length > 0) {
        return true;
      }
    }
    return false;
  }

  function readStore(): AdminAuthStoreData {
    try {
      if (!fs.existsSync(storePath)) {
        return { admins: [], invites: [] };
      }
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf8')) as Partial<AdminAuthStoreData>;
      return {
        admins: Array.isArray(parsed.admins) ? parsed.admins : [],
        invites: Array.isArray(parsed.invites) ? parsed.invites : [],
      };
    } catch {
      return { admins: [], invites: [] };
    }
  }

  function writeStore(data: AdminAuthStoreData): void {
    fs.mkdirSync(baseDataDir, { recursive: true, mode: 0o700 });
    const tmpPath = `${storePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
    if (!tmpPath.startsWith(baseDataDir + path.sep)) {
      throw new Error('Invalid temporary store path.');
    }
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmpPath, storePath);
  }

  function hasOwner(store: AdminAuthStoreData): boolean {
    return store.admins.some((user) => user.role === 'owner' && user.status === 'active');
  }

  function checkRateLimit(bucketKey: string): { blocked: boolean; retryAfterSec: number } {
    const t = now();
    const record = rateLimits.get(bucketKey);
    if (!record) return { blocked: false, retryAfterSec: 0 };
    if (record.lockedUntil > t) {
      return {
        blocked: true,
        retryAfterSec: Math.max(1, Math.ceil((record.lockedUntil - t) / 1000)),
      };
    }
    if (record.lockedUntil > 0 && record.lockedUntil <= t) {
      rateLimits.delete(bucketKey);
    }
    return { blocked: false, retryAfterSec: 0 };
  }

  function recordFailure(bucketKey: string): { locked: boolean; retryAfterSec: number; attemptsLeft: number } {
    const t = now();
    const current = rateLimits.get(bucketKey) || { failures: 0, lockedUntil: 0 };
    current.failures += 1;
    if (current.failures >= maxFailedAttempts) {
      current.lockedUntil = t + lockoutMs;
      rateLimits.set(bucketKey, current);
      return {
        locked: true,
        retryAfterSec: Math.max(1, Math.ceil(lockoutMs / 1000)),
        attemptsLeft: 0,
      };
    }
    rateLimits.set(bucketKey, current);
    return {
      locked: false,
      retryAfterSec: 0,
      attemptsLeft: maxFailedAttempts - current.failures,
    };
  }

  function clearFailures(bucketKey: string): void {
    rateLimits.delete(bucketKey);
  }

  function issueSession(adminId: string): { token: string; expiresAt: number } {
    const t = now();
    const token = crypto.randomBytes(32).toString('hex');
    const session: AdminSession = {
      token,
      adminId,
      createdAt: t,
      lastSeenAt: t,
    };
    sessions.set(token, session);
    const expiresAt = Math.min(session.lastSeenAt + idleTtlMs, session.createdAt + absoluteTtlMs);
    return { token, expiresAt };
  }

  function extractBearerToken(req: Request): string {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string') return '';
    const match = /^Bearer\s+([A-Za-z0-9._-]{20,256})$/.exec(authHeader.trim());
    return match ? match[1] : '';
  }

  interface AuthenticatedRequest extends Request {
    adminUser?: StoredAdminUser;
    adminToken?: string;
    adminExpiresAt?: number;
  }

  function requireAdminAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const session = sessions.get(token);
    if (!session) {
      res.status(401).json({ error: 'Invalid or expired admin session.' });
      return;
    }

    const t = now();
    const expiresAt = Math.min(session.lastSeenAt + idleTtlMs, session.createdAt + absoluteTtlMs);
    if (t >= expiresAt) {
      sessions.delete(token);
      res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
      return;
    }

    const store = readStore();
    const admin = store.admins.find((entry) => entry.id === session.adminId && entry.status === 'active');
    if (!admin) {
      sessions.delete(token);
      res.status(401).json({ error: 'Admin account is no longer active.' });
      return;
    }

    session.lastSeenAt = t;
    req.adminUser = admin;
    req.adminToken = token;
    req.adminExpiresAt = Math.min(session.lastSeenAt + idleTtlMs, session.createdAt + absoluteTtlMs);
    next();
  }

  function requireOwner(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (req.adminUser?.role !== 'owner') {
      res.status(403).json({ error: 'Only the Store Owner can perform this action.' });
      return;
    }
    next();
  }

  // Prevent browser/proxy caching, throttle abusive IP bursts, and drop bot honeypots early
  router.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const burst = checkBurstLimit(getClientIp(req));
    if (burst.blocked) {
      res.setHeader('Retry-After', String(burst.retryAfterSec));
      res.status(429).json({
        error: 'Too many requests. Please slow down and try again shortly.',
        retryAfterSec: burst.retryAfterSec,
      });
      return;
    }
    if (req.method === 'POST' && isBotHoneypotTriggered(req)) {
      res.status(403).json({ error: 'Request blocked.' });
      return;
    }
    next();
  });

  // Public status: tells UI whether first-run owner claim is still open or locked to invite-only
  router.get('/status', (_req, res) => {
    const store = readStore();
    const ownerExists = hasOwner(store);
    const setupCodeRequired = Boolean(getConfiguredSetupSecret());
    res.json({
      ownerExists,
      setupCodeRequired,
      registrationMode: ownerExists ? 'invite_only' : 'initial_setup',
    });
  });

  // One-time initial Store Owner setup (locks permanently once claimed)
  router.post('/setup', (req, res) => {
    const store = readStore();
    if (hasOwner(store)) {
      res.status(403).json({
        error: 'Store Owner account is already claimed. Public admin registration is locked.',
      });
      return;
    }

    const ipKey = `setup:${getClientIp(req)}`;
    const rate = checkRateLimit(ipKey);
    if (rate.blocked) {
      res.status(429).json({
        error: `Too many setup attempts. Try again in ${Math.ceil(rate.retryAfterSec / 60)} minute(s).`,
        retryAfterSec: rate.retryAfterSec,
      });
      return;
    }

    const configuredSecret = getConfiguredSetupSecret();
    if (configuredSecret) {
      const providedCode = typeof req.body?.setupCode === 'string' ? req.body.setupCode.trim() : '';
      if (!providedCode || !safeEqualUtf8(providedCode, configuredSecret)) {
        recordFailure(ipKey);
        res.status(403).json({ error: 'Invalid Admin Setup Secret.' });
        return;
      }
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body?.password;

    if (name.length < 2 || name.length > 80) {
      res.status(422).json({ error: 'Please enter your full name (2-80 characters).' });
      return;
    }
    if (!EMAIL_RE.test(email) || email.length > 140) {
      res.status(422).json({ error: 'Please enter a valid admin email address.' });
      return;
    }
    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      res.status(422).json({ error: passwordError });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(password, salt);
    const createdAt = new Date(now()).toISOString();

    const owner: StoredAdminUser = {
      id: `adm_${crypto.randomBytes(6).toString('hex')}`,
      name,
      email,
      role: 'owner',
      status: 'active',
      passwordSalt: salt,
      passwordHash: hash,
      createdAt,
      lastLoginAt: createdAt,
    };

    store.admins.push(owner);
    writeStore(store);
    clearFailures(ipKey);

    const { token, expiresAt } = issueSession(owner.id);
    res.status(201).json({
      token,
      expiresAt,
      admin: sanitizePublicAdmin(owner),
    });
  });

  // Protected staff registration: strictly requires an unused, unexpired Owner Invite Code bound to the email
  router.post('/register', (req, res) => {
    const store = readStore();
    if (!hasOwner(store)) {
      res.status(403).json({
        error: 'Initial Store Owner setup must be completed before inviting staff.',
      });
      return;
    }

    const ipKey = `register:${getClientIp(req)}`;
    const rate = checkRateLimit(ipKey);
    if (rate.blocked) {
      res.status(429).json({
        error: `Too many failed registration attempts. Try again in ${Math.ceil(rate.retryAfterSec / 60)} minute(s).`,
        retryAfterSec: rate.retryAfterSec,
      });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body?.password;
    const inviteCode = normalizeInviteCode(req.body?.inviteCode);

    if (name.length < 2 || name.length > 80) {
      res.status(422).json({ error: 'Please enter your full name (2-80 characters).' });
      return;
    }
    if (!EMAIL_RE.test(email) || email.length > 140) {
      res.status(422).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!inviteCode || inviteCode.length < 10) {
      recordFailure(ipKey);
      res.status(403).json({
        error: 'Admin registration is invite-only. A valid invite code from the Store Owner is required.',
      });
      return;
    }
    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      res.status(422).json({ error: passwordError });
      return;
    }

    const t = now();
    const submittedHash = sha256Hex(inviteCode);
    const matchingInvite = store.invites.find((inv) => {
      if (getInviteStatus(inv, t) !== 'active') return false;
      if (inv.email !== email) return false;
      return safeEqualHex(inv.codeHash, submittedHash);
    });

    if (!matchingInvite) {
      recordFailure(ipKey);
      res.status(403).json({
        error: 'Invalid, expired, or email-mismatched invite code. Contact the Store Owner.',
      });
      return;
    }

    if (store.admins.some((entry) => entry.email === email)) {
      res.status(409).json({ error: 'An admin account with this email already exists.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(password, salt);
    const createdAt = new Date(t).toISOString();

    const staffAdmin: StoredAdminUser = {
      id: `adm_${crypto.randomBytes(6).toString('hex')}`,
      name,
      email,
      role: matchingInvite.role,
      status: 'active',
      passwordSalt: salt,
      passwordHash: hash,
      createdAt,
      lastLoginAt: createdAt,
    };

    matchingInvite.usedAt = createdAt;
    matchingInvite.usedByEmail = email;
    store.admins.push(staffAdmin);
    writeStore(store);
    clearFailures(ipKey);

    const { token, expiresAt } = issueSession(staffAdmin.id);
    res.status(201).json({
      token,
      expiresAt,
      admin: sanitizePublicAdmin(staffAdmin),
    });
  });

  // Brute-force protected admin login
  router.post('/login', (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!EMAIL_RE.test(email) || !password) {
      res.status(422).json({ error: 'Please enter both your email and password.' });
      return;
    }

    const rateKey = `login:${getClientIp(req)}:${email}`;
    const rate = checkRateLimit(rateKey);
    if (rate.blocked) {
      res.status(429).json({
        error: `Account temporarily locked due to failed attempts. Try again in ${Math.ceil(rate.retryAfterSec / 60)} minute(s).`,
        retryAfterSec: rate.retryAfterSec,
      });
      return;
    }

    const store = readStore();
    const user = store.admins.find((entry) => entry.email === email);

    if (!user || user.status !== 'active') {
      // Uniform scrypt work to avoid timing-based account enumeration
      hashPassword(password, DUMMY_SALT);
      const failure = recordFailure(rateKey);
      res.status(failure.locked ? 429 : 401).json({
        error: failure.locked
          ? `Too many failed sign-in attempts. Try again in ${Math.ceil(failure.retryAfterSec / 60)} minute(s).`
          : 'Invalid email or password.',
        ...(failure.locked ? { retryAfterSec: failure.retryAfterSec } : {}),
      });
      return;
    }

    const candidateHash = hashPassword(password, user.passwordSalt);
    if (!safeEqualHex(candidateHash, user.passwordHash)) {
      const failure = recordFailure(rateKey);
      res.status(failure.locked ? 429 : 401).json({
        error: failure.locked
          ? `Too many failed sign-in attempts. Try again in ${Math.ceil(failure.retryAfterSec / 60)} minute(s).`
          : 'Invalid email or password.',
        ...(failure.locked ? { retryAfterSec: failure.retryAfterSec } : {}),
      });
      return;
    }

    clearFailures(rateKey);
    user.lastLoginAt = new Date(now()).toISOString();
    writeStore(store);

    const { token, expiresAt } = issueSession(user.id);
    res.json({
      token,
      expiresAt,
      admin: sanitizePublicAdmin(user),
    });
  });

  // Verify current Bearer session
  router.get('/me', requireAdminAuth, (req: AuthenticatedRequest, res) => {
    res.json({
      admin: sanitizePublicAdmin(req.adminUser!),
      expiresAt: req.adminExpiresAt,
    });
  });

  // Logout current session
  router.post('/logout', requireAdminAuth, (req: AuthenticatedRequest, res) => {
    if (req.adminToken) sessions.delete(req.adminToken);
    res.json({ ok: true });
  });

  // Logout all sessions for the current admin
  router.post('/logout-all', requireAdminAuth, (req: AuthenticatedRequest, res) => {
    const targetId = req.adminUser?.id;
    for (const [token, session] of sessions.entries()) {
      if (session.adminId === targetId) sessions.delete(token);
    }
    res.json({ ok: true });
  });

  // Owner-only: list admin accounts & invite codes (metadata only, never hashes)
  router.get('/invites', requireAdminAuth, requireOwner, (_req, res) => {
    const store = readStore();
    const t = now();
    res.json({
      admins: store.admins.map(sanitizePublicAdmin),
      invites: store.invites
        .slice()
        .reverse()
        .map((inv) => sanitizePublicInvite(inv, t)),
    });
  });

  // Owner-only: generate a single-use, email-bound staff invite code
  router.post('/invites', requireAdminAuth, requireOwner, (req: AuthenticatedRequest, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const role = typeof req.body?.role === 'string' ? req.body.role.trim() : 'manager';

    if (!EMAIL_RE.test(email) || email.length > 140) {
      res.status(422).json({ error: 'Please enter a valid email address for the invited staff member.' });
      return;
    }
    if (!ALLOWED_STAFF_ROLES.has(role as Exclude<AdminRole, 'owner'>)) {
      res.status(422).json({ error: 'Role must be manager, fulfillment, or catalog.' });
      return;
    }

    const store = readStore();
    if (store.admins.some((entry) => entry.email === email)) {
      res.status(409).json({ error: 'This email already has an admin account.' });
      return;
    }

    const t = now();
    const rawCode = generateInviteCode();
    const invite: StoredAdminInvite = {
      id: `inv_${crypto.randomBytes(6).toString('hex')}`,
      email,
      role: role as Exclude<AdminRole, 'owner'>,
      codeHash: sha256Hex(rawCode),
      createdBy: req.adminUser!.id,
      createdAt: new Date(t).toISOString(),
      expiresAt: new Date(t + inviteTtlMs).toISOString(),
      usedAt: null,
      usedByEmail: null,
      revokedAt: null,
    };

    store.invites.push(invite);
    writeStore(store);

    res.status(201).json({
      inviteCode: rawCode,
      invite: sanitizePublicInvite(invite, t),
    });
  });

  // Owner-only: revoke an unused invite code
  router.delete('/invites/:id', requireAdminAuth, requireOwner, (req, res) => {
    const inviteId = String(req.params.id || '').trim();
    const store = readStore();
    const target = store.invites.find((inv) => inv.id === inviteId);
    if (!target) {
      res.status(404).json({ error: 'Invite not found.' });
      return;
    }
    if (target.usedAt) {
      res.status(409).json({ error: 'Used invites cannot be revoked.' });
      return;
    }
    target.revokedAt = new Date(now()).toISOString();
    writeStore(store);
    res.json({ ok: true });
  });

  return router;
}
