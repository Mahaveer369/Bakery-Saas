import crypto from 'node:crypto';

export interface KeepaliveAuthInput {
  cronSecret?: string;
  authorizationHeader?: string;
  cronSecretHeader?: string;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Validates optional CRON_SECRET for /api/cron/keepalive.
 * - When CRON_SECRET is unset/empty, keepalive works out-of-the-box for external uptime pingers.
 * - When CRON_SECRET is configured, requires matching Authorization: Bearer <secret> (Vercel Cron standard)
 *   or x-cron-secret header using constant-time comparison.
 */
export function isAuthorizedKeepaliveRequest(input: KeepaliveAuthInput): boolean {
  const expected = (input.cronSecret ?? '').trim();
  if (!expected) return true;

  const authHeader = (input.authorizationHeader ?? '').trim();
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token && timingSafeStringEqual(token, expected)) {
      return true;
    }
  }

  const headerSecret = (input.cronSecretHeader ?? '').trim();
  if (headerSecret && timingSafeStringEqual(headerSecret, expected)) {
    return true;
  }

  return false;
}

export interface KeepaliveResult {
  ok: boolean;
  database: 'postgres' | 'sqlite';
  latencyMs: number;
  catalogVersion: number;
  timestamp: string;
  wroteHeartbeat?: boolean;
  lastKeepaliveAt?: string;
  cached?: boolean;
}

/**
 * Prevents public ping floods from hammering PostgreSQL by coalescing
 * rapid requests within a short cooldown window per server instance.
 */
export class KeepaliveThrottle {
  private lastResult: KeepaliveResult | null = null;
  private lastRunAt = 0;
  private inflight: Promise<KeepaliveResult> | null = null;
  private readonly cooldownMs: number;

  constructor(cooldownMs = 10_000) {
    this.cooldownMs = cooldownMs;
  }

  async run(
    pingFn: () => Promise<KeepaliveResult>,
    options?: { force?: boolean; nowMs?: number }
  ): Promise<KeepaliveResult> {
    const now = options?.nowMs ?? Date.now();
    if (
      !options?.force &&
      this.lastResult &&
      now - this.lastRunAt < this.cooldownMs
    ) {
      return { ...this.lastResult, cached: true };
    }

    if (this.inflight) {
      return this.inflight;
    }

    this.inflight = pingFn()
      .then((res) => {
        this.lastResult = res;
        this.lastRunAt = options?.nowMs ?? Date.now();
        return { ...res, cached: false };
      })
      .finally(() => {
        this.inflight = null;
      });

    return this.inflight;
  }
}
