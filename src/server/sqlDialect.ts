export type DatabaseMode = 'postgres' | 'sqlite';

export interface ResolvedDatabaseConfig {
  mode: DatabaseMode;
  connectionString?: string;
}

export interface PostgresPoolConfig {
  connectionString: string;
  ssl: false | { rejectUnauthorized: boolean };
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
  keepAlive: boolean;
  keepAliveInitialDelayMillis: number;
  query_timeout: number;
  allowExitOnIdle: boolean;
}

export interface PostgresTargetInfo {
  provider: 'supabase' | 'postgres';
  poolMode: 'transaction' | 'direct' | 'local';
}

/**
 * Converts SQLite-style `?` parameter placeholders to PostgreSQL `$1, $2, ...`
 * while safely ignoring `?` inside single-quoted string literals.
 */
export function toPgPlaceholders(sql: string): string {
  let out = '';
  let paramIndex = 0;
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        // Escaped single quote inside SQL literal
        out += "'";
        i += 1;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (ch === '?' && !inSingleQuote) {
      paramIndex += 1;
      out += `$${paramIndex}`;
      continue;
    }

    out += ch;
  }

  return out;
}

/**
 * Resolves the database connection URL from standard Vercel / Neon / Supabase / Postgres env vars.
 * Pooled URLs are checked before direct/non-pooling URLs for serverless safety.
 */
export function getPostgresConnectionString(env: Record<string, string | undefined>): string {
  const pooledCandidates = [
    env.DATABASE_URL,
    env.POSTGRES_URL,
    env.POSTGRES_PRISMA_URL,
    env.SUPABASE_POOLER_URL,
  ];
  for (const candidate of pooledCandidates) {
    const trimmed = (candidate ?? '').trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  // Prefer Vercel Supabase Integration pooler host (Supavisor :6543, IPv4-safe on serverless)
  // over non-pooling direct URLs (:5432, which can be IPv6-only on Supabase free tier).
  const poolerHost = (env.POSTGRES_POOLER_HOST ?? '').trim();
  const pgUser = (env.POSTGRES_USER ?? '').trim();
  const pgPassword = (env.POSTGRES_PASSWORD ?? '').trim();
  const pgDatabase = (env.POSTGRES_DATABASE ?? 'postgres').trim() || 'postgres';
  if (poolerHost && pgUser && pgPassword) {
    const cleanHost = poolerHost.replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    const hostWithPort = /:\d+$/.test(cleanHost) ? cleanHost : `${cleanHost}:6543`;
    return `postgresql://${encodeURIComponent(pgUser)}:${encodeURIComponent(pgPassword)}@${hostWithPort}/${encodeURIComponent(pgDatabase)}?sslmode=require&pgbouncer=true`;
  }

  const directCandidates = [
    env.POSTGRES_URL_NON_POOLING,
    env.SUPABASE_DB_URL,
    env.DIRECT_URL,
  ];
  for (const candidate of directCandidates) {
    const trimmed = (candidate ?? '').trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }

  return '';
}

/**
 * Classifies a Postgres URL into safe, non-secret metadata for /api/health diagnostics.
 * Never returns hostnames, project refs, usernames, or passwords.
 */
export function describePostgresTarget(connectionString: string): PostgresTargetInfo {
  let hostname = '';
  let port = '';
  let hasPoolerParam = false;
  try {
    const parsedUrl = new URL(connectionString);
    hostname = parsedUrl.hostname.toLowerCase();
    port = parsedUrl.port;
    hasPoolerParam =
      parsedUrl.searchParams.get('pgbouncer') === 'true' ||
      parsedUrl.searchParams.has('supa');
  } catch {
    return { provider: 'postgres', poolMode: 'direct' };
  }

  const isLocalHost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  const isSupabase =
    hostname.endsWith('.supabase.co') ||
    hostname.endsWith('.pooler.supabase.com') ||
    hostname.endsWith('.supabase.com') ||
    hasPoolerParam;
  const poolMode = isLocalHost
    ? 'local'
    : port === '6543' || parsedPoolerHint(hostname, hasPoolerParam)
      ? 'transaction'
      : 'direct';

  return {
    provider: isSupabase ? 'supabase' : 'postgres',
    poolMode,
  };
}

function parsedPoolerHint(hostname: string, hasPoolerParam: boolean): boolean {
  return hasPoolerParam && hostname.includes('pooler');
}

export function resolveDatabaseMode(env: Record<string, string | undefined>): ResolvedDatabaseConfig {
  const connectionString = getPostgresConnectionString(env);
  if (connectionString) {
    return { mode: 'postgres', connectionString };
  }

  // On Vercel serverless, the local filesystem is read-only/ephemeral so SQLite cannot persist.
  if (env.VERCEL === '1' || env.VERCEL === 'true') {
    throw new Error(
      'PostgreSQL connection string missing. Set DATABASE_URL or POSTGRES_URL in your Vercel Project Environment Variables.'
    );
  }

  return { mode: 'sqlite' };
}

export function resolvePostgresPoolConfig(
  connectionString: string,
  env: Record<string, string | undefined>
): PostgresPoolConfig {
  let hostname = '';
  let sslMode = '';
  let parsedUrl: URL | null = null;
  try {
    parsedUrl = new URL(connectionString);
    hostname = parsedUrl.hostname.toLowerCase();
    sslMode = (parsedUrl.searchParams.get('sslmode') ?? '').toLowerCase();
  } catch {
    // Allow non-URL DSNs to fall through with safe defaults
  }

  const isLocalHost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';

  const forceDisableSsl =
    sslMode === 'disable' || env.DATABASE_SSL === 'false' || (isLocalHost && sslMode === '');

  const rejectUnauthorized =
    env.DATABASE_SSL_REJECT_UNAUTHORIZED === 'true' || sslMode === 'verify-full';

  // In pg v8.13+ / pg-connection-string, ?sslmode=require inside connectionString overrides
  // ssl: { rejectUnauthorized: false } and enforces verify-full, which fails on Supabase pooler certs.
  // Strip sslmode/uselibpqcompat when using explicit ssl config so our ssl option is respected.
  let sanitizedConnectionString = connectionString;
  if (parsedUrl && !forceDisableSsl && !rejectUnauthorized && sslMode) {
    parsedUrl.searchParams.delete('sslmode');
    parsedUrl.searchParams.delete('uselibpqcompat');
    sanitizedConnectionString = parsedUrl.toString();
  }

  const isServerless = env.VERCEL === '1' || env.VERCEL === 'true';

  return {
    connectionString: sanitizedConnectionString,
    ssl: forceDisableSsl ? false : { rejectUnauthorized },
    max: isServerless ? 5 : 10,
    idleTimeoutMillis: isServerless ? 10000 : 30000,
    connectionTimeoutMillis: 10000,
    // Client-side socket keepalive + query timeout (safe on Supabase Supavisor Transaction Pooler port 6543)
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    query_timeout: 15000,
    allowExitOnIdle: isServerless,
  };
}
