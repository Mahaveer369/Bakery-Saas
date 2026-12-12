import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getAdminSetting, setAdminSettingIfMissing } from './db.ts';

const ADMIN_HASH_KEY = 'admin_password_hash';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

interface AdminSession {
  token: string;
  createdAt: number;
  expiresAt: number;
}

const activeSessions = new Map<string, AdminSession>();
const failedLoginAttempts = new Map<string, { count: number; resetAt: number }>();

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

export function getAdminAuthStatus(): { needsSetup: boolean; configuredViaEnv: boolean } {
  const envPass = (process.env.ADMIN_PASSCODE ?? '').trim();
  if (envPass.length > 0) {
    return { needsSetup: false, configuredViaEnv: true };
  }
  const storedHash = getAdminSetting(ADMIN_HASH_KEY);
  return { needsSetup: !storedHash, configuredViaEnv: false };
}

export function issueAdminSession(): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  activeSessions.set(token, { token, createdAt: now, expiresAt });
  return { token, expiresAt: new Date(expiresAt).toISOString() };
}

export function claimInitialAdminPassword(password: string): {
  ok: boolean;
  error?: string;
  token?: string;
  expiresAt?: string;
} {
  const status = getAdminAuthStatus();
  if (!status.needsSetup) {
    return { ok: false, error: 'Admin password has already been configured.' };
  }
  if (typeof password !== 'string' || password.trim().length < 8 || password.length > 128) {
    return { ok: false, error: 'Choose an admin password between 8 and 128 characters.' };
  }
  const hashed = hashPasswordScrypt(password);
  const inserted = setAdminSettingIfMissing(ADMIN_HASH_KEY, hashed);
  if (!inserted) {
    return { ok: false, error: 'Admin password has already been claimed.' };
  }
  const session = issueAdminSession();
  return { ok: true, token: session.token, expiresAt: session.expiresAt };
}

export function loginAdmin(password: string, clientIp: string): {
  ok: boolean;
  statusCode?: number;
  error?: string;
  token?: string;
  expiresAt?: string;
} {
  const now = Date.now();
  const attempt = failedLoginAttempts.get(clientIp);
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
    const storedHash = getAdminSetting(ADMIN_HASH_KEY);
    if (!storedHash) {
      return { ok: false, statusCode: 400, error: 'Admin password not set up yet.' };
    }
    isValid = verifyPasswordScrypt(password, storedHash);
  }

  if (!isValid) {
    const current =
      attempt && now < attempt.resetAt
        ? { count: attempt.count + 1, resetAt: attempt.resetAt }
        : { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS };
    failedLoginAttempts.set(clientIp, current);
    return { ok: false, statusCode: 401, error: 'Incorrect kitchen admin password.' };
  }

  failedLoginAttempts.delete(clientIp);
  const session = issueAdminSession();
  return { ok: true, token: session.token, expiresAt: session.expiresAt };
}

export function revokeAdminSession(token: string | undefined): void {
  if (token) activeSessions.delete(token);
}

export function isValidAdminBearer(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) return false;
  const session = activeSessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isValidAdminBearer(req.headers.authorization)) {
    res.status(401).json({ error: 'Kitchen admin authentication required.' });
    return;
  }
  next();
}
