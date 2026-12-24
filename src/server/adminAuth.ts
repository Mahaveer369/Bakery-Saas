import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  consumeRateLimit,
  createAdminSessionRecord,
  deleteAdminSessionRecord,
  getAdminSetting,
  hasValidAdminSession,
  logAdminAudit,
  resetRateLimit,
  setAdminSettingIfMissing,
} from './db.js';

const ADMIN_HASH_KEY = 'admin_password_hash';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 8;
/** Wrong guesses from everywhere together, for an attacker who keeps changing address. */
const MAX_ATTEMPTS_FROM_ALL = 60;
const KNOWN_ADDRESS_MS = 30 * 24 * 60 * 60 * 1000;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** One caller, one key. A line on IPv6 owns a whole /64 of addresses, so the block counts as one caller. */
export function hashClientIp(clientIp: string): string {
  const ip = (clientIp || 'unknown').replace(/^::ffff:/i, '');
  const caller = ip.includes(':') ? [...ip.split('::')[0].split(':'), '0', '0', '0', '0'].slice(0, 4).join(':') : ip;
  return sha256Hex(caller).slice(0, 16);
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

/** Compares two secrets in the same time whatever they hold. Hashing first makes any two lengths comparable. */
export function sameSecret(candidate: string, secret: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(a, b);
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

export async function claimInitialAdminPassword(
  password: string,
  clientIp = 'unknown'
): Promise<{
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
  await logAdminAudit({
    action: 'SETUP_CLAIMED',
    target: 'admin_password',
    actorIpHash: hashClientIp(clientIp),
    details: 'Initial kitchen admin password claimed.',
  });
  const session = await issueAdminSession();
  return { ok: true, token: session.token, expiresAt: session.expiresAt };
}

export async function loginAdmin(
  password: string,
  clientIp: string
): Promise<{
  ok: boolean;
  statusCode?: number;
  retryAfterSec?: number;
  error?: string;
  token?: string;
  expiresAt?: string;
}> {
  const ipHash = hashClientIp(clientIp);
  const rlKey = `login_rl:${ipHash}`;
  const knownKey = `login_ok:${ipHash}`;
  // Every try is counted before the password is looked at, so a burst of guesses runs out like a slow one.
  let limit = await consumeRateLimit({
    bucketKey: rlKey,
    maxRequests: MAX_FAILED_ATTEMPTS,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  const { remaining } = limit;
  if (limit.allowed) {
    const all = await consumeRateLimit({
      bucketKey: 'login_rl:all',
      maxRequests: MAX_ATTEMPTS_FROM_ALL,
      windowMs: RATE_LIMIT_WINDOW_MS,
    });
    if (!all.allowed) {
      // An address that has signed in before is spared the shared limit, so a stranger cannot lock the kitchen out.
      const known = await consumeRateLimit({ bucketKey: knownKey, maxRequests: 1, windowMs: KNOWN_ADDRESS_MS, peekOnly: true });
      if (known.count === 0) limit = all;
    }
  }
  if (!limit.allowed) {
    // Once per window and address is enough to know; a flood must not fill the log.
    if (limit.count === MAX_FAILED_ATTEMPTS + 1 || limit.count === MAX_ATTEMPTS_FROM_ALL + 1) {
      await logAdminAudit({
        action: 'LOGIN_LOCKED',
        target: 'admin_auth',
        actorIpHash: ipHash,
        details: `Blocked login attempt; retry in ${limit.retryAfterSec}s.`,
      });
    }
    return {
      ok: false,
      statusCode: 429,
      retryAfterSec: limit.retryAfterSec,
      error: `Too many failed attempts. Please wait ${Math.max(1, Math.ceil(limit.retryAfterSec / 60))} minutes before trying again.`,
    };
  }

  const envPass = (process.env.ADMIN_PASSCODE ?? '').trim();
  let isValid = false;

  if (envPass.length > 0) {
    isValid = sameSecret(password, envPass);
  } else {
    const storedHash = await getAdminSetting(ADMIN_HASH_KEY);
    if (!storedHash) {
      return { ok: false, statusCode: 400, error: 'Admin password not set up yet.' };
    }
    isValid = verifyPasswordScrypt(password, storedHash);
  }

  if (!isValid) {
    await logAdminAudit({
      action: 'LOGIN_FAILED',
      target: 'admin_auth',
      actorIpHash: ipHash,
      details: `Invalid passcode (${remaining} attempts remaining before cooldown).`,
    });
    return { ok: false, statusCode: 401, error: 'Incorrect kitchen admin password.' };
  }

  await resetRateLimit(rlKey);
  await consumeRateLimit({ bucketKey: knownKey, maxRequests: 1, windowMs: KNOWN_ADDRESS_MS });
  await logAdminAudit({
    action: 'LOGIN_SUCCESS',
    target: 'admin_auth',
    actorIpHash: ipHash,
    details: 'Kitchen admin signed in.',
  });
  const session = await issueAdminSession();
  return { ok: true, token: session.token, expiresAt: session.expiresAt };
}

export async function revokeAdminSession(
  token: string | undefined,
  clientIp = 'unknown'
): Promise<void> {
  if (!token) return;
  await deleteAdminSessionRecord(sha256Hex(token));
  await logAdminAudit({
    action: 'LOGOUT',
    target: 'admin_auth',
    actorIpHash: hashClientIp(clientIp),
    details: 'Kitchen admin signed out.',
  });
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
    // The menu routes ask twice: before a photo-sized body is read, and at the route itself.
    if (!res.locals.isKitchenAdmin) {
      res.locals.isKitchenAdmin = await isValidAdminBearer(req.headers.authorization);
    }
    if (!res.locals.isKitchenAdmin) {
      res.status(401).json({ error: 'Kitchen admin authentication required.' });
      return;
    }
    next();
  } catch (err) {
    console.error('Admin auth verification failed:', err instanceof Error ? err.message : 'unknown error');
    res.status(503).json({ error: 'Unable to verify admin session right now.' });
  }
}
