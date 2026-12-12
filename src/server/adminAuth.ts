import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  createAdminSessionRecord,
  deleteAdminSessionRecord,
  getAdminSetting,
  hasValidAdminSession,
  setAdminSettingIfMissing,
  upsertAdminSetting,
} from './db.ts';

const ADMIN_HASH_KEY = 'admin_password_hash';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function verifyEnvPasscode(candidate: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function rateLimitKeyForIp(clientIp: string): string {
  return `login_rl_${sha256Hex(clientIp || 'unknown').slice(0, 16)}`;
}

async function getRateLimitState(
  clientIp: string
): Promise<{ count: number; resetAt: number } | null> {
  const raw = await getAdminSetting(rateLimitKeyForIp(clientIp));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { count?: number; resetAt?: number };
    if (typeof parsed.count === 'number' && typeof parsed.resetAt === 'number') {
      return { count: parsed.count, resetAt: parsed.resetAt };
    }
    return null;
  } catch {
    return null;
  }
}

export async function getAdminAuthStatus(): Promise<{
  needsSetup: boolean;
  configuredViaEnv: boolean;
}> {
  const envPass = (process.env.ADMIN_PASSCODE ?? '').trim();
  if (envPass.length > 0) {
    return { needsSetup: false, configuredViaEnv: true };
  }
  const storedHash = await getAdminSetting(ADMIN_HASH_KEY);
  return { needsSetup: !storedHash, configuredViaEnv: false };
}

export async function issueAdminSession(): Promise<{ token: string; expiresAt: string }> {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAtIso = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  await createAdminSessionRecord(sha256Hex(token), expiresAtIso);
  return { token, expiresAt: expiresAtIso };
}

export async function claimInitialAdminPassword(password: string): Promise<{
  ok: boolean;
  error?: string;
  token?: string;
  expiresAt?: string;
}> {
  const status = await getAdminAuthStatus();
  if (!status.needsSetup) {
    return { ok: false, error: 'Admin password has already been configured.' };
  }
  if (typeof password !== 'string' || password.trim().length < 8 || password.length > 128) {
    return { ok: false, error: 'Choose an admin password between 8 and 128 characters.' };
  }
  const hashed = hashPasswordScrypt(password);
  const inserted = await setAdminSettingIfMissing(ADMIN_HASH_KEY, hashed);
  if (!inserted) {
    return { ok: false, error: 'Admin password has already been claimed.' };
  }
  const session = await issueAdminSession();
  return { ok: true, token: session.token, expiresAt: session.expiresAt };
}

export async function loginAdmin(
  password: string,
  clientIp: string
): Promise<{
  ok: boolean;
  statusCode?: number;
  error?: string;
  token?: string;
  expiresAt?: string;
}> {
  const now = Date.now();
  const rlKey = rateLimitKeyForIp(clientIp);
  const attempt = await getRateLimitState(clientIp);
  if (attempt && now < attempt.resetAt && attempt.count >= MAX_FAILED_ATTEMPTS) {
    return {
      ok: false,
      statusCode: 429,
      error: 'Too many failed attempts. Please wait 15 minutes before trying again.',
    };
  }

  const envPass = (process.env.ADMIN_PASSCODE ?? '').trim();
  let isValid = false;

  if (envPass.length > 0) {
    isValid = verifyEnvPasscode(password, envPass);
  } else {
    const storedHash = await getAdminSetting(ADMIN_HASH_KEY);
    if (!storedHash) {
      return { ok: false, statusCode: 400, error: 'Admin password not set up yet.' };
    }
    isValid = verifyPasswordScrypt(password, storedHash);
  }

  if (!isValid) {
    const nextState =
      attempt && now < attempt.resetAt
        ? { count: attempt.count + 1, resetAt: attempt.resetAt }
        : { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
    await upsertAdminSetting(rlKey, JSON.stringify(nextState));
    return { ok: false, statusCode: 401, error: 'Incorrect kitchen admin password.' };
  }

  if (attempt) {
    await upsertAdminSetting(rlKey, JSON.stringify({ count: 0, resetAt: now }));
  }
  const session = await issueAdminSession();
  return { ok: true, token: session.token, expiresAt: session.expiresAt };
}

export async function revokeAdminSession(token: string | undefined): Promise<void> {
  if (!token) return;
  await deleteAdminSessionRecord(sha256Hex(token));
}

export async function isValidAdminBearer(authHeader: string | undefined): Promise<boolean> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return false;
  return hasValidAdminSession(sha256Hex(token));
}

export async function requireAdminAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const valid = await isValidAdminBearer(req.headers.authorization);
    if (!valid) {
      res.status(401).json({ error: 'Kitchen admin authentication required.' });
      return;
    }
    next();
  } catch (err) {
    console.error('Admin auth verification failed:', err);
    res.status(503).json({ error: 'Unable to verify admin session right now.' });
  }
}
