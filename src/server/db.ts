import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { cleanText } from '../lib/inputRules.js';
import { computeAdjustedPricePaise, DEFAULT_STORE_CONFIG, GST_RATE_BPS } from '../lib/pricing.js';
import type {
  AdminAuditLogEntry,
  BulkInquiryRecord,
  DeliveryAddress,
  FulfillmentStatus,
  FulfillmentType,
  InquiryStatus,
  OrderItemSnapshot,
  OrderRecord,
  PaginatedOrdersResponse,
  PaymentMethod,
  PaymentStatus,
  PriceAuditLogEntry,
  Product,
  ProductCategory,
  ProductVariant,
  PromoRule,
  StoreConfig,
} from '../lib/types.js';
import { FULL_PDF_MENU } from './menuSeed.js';
import {
  type DatabaseMode,
  describePostgresTarget,
  resolveDatabaseMode,
  resolvePostgresPoolConfig,
  toPgPlaceholders,
} from './sqlDialect.js';

const CATALOG_SEED_VERSION = 'gurukrupa-chirala-v3';
const SCHEMA_MIGRATION_VERSION = 'order-ack-v3';

export class ConcurrencyConflictError extends Error {
  readonly statusCode = 409;
  readonly currentVersion: number;

  constructor(message: string, currentVersion: number) {
    super(message);
    this.name = 'ConcurrencyConflictError';
    this.currentVersion = currentVersion;
  }
}

interface SqlExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
}

// Minimal structural type for Node's built-in DatabaseSync (loaded dynamically only in local SQLite fallback)
interface SqliteSyncLike {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...params: unknown[]): unknown[];
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint };
  };
  close?: () => void;
}

const globalCache = globalThis as unknown as {
  __gurukrupaPgPool?: Pool;
  __gurukrupaPgUrl?: string;
  __gurukrupaSqliteDb?: SqliteSyncLike;
  __gurukrupaSqlitePath?: string;
};

let activeMode: DatabaseMode | null = null;
let initPromise: Promise<void> | null = null;

function isPostgres(): boolean {
  return activeMode === 'postgres';
}

function toSqlBool(value: boolean): boolean | number {
  return isPostgres() ? value : value ? 1 : 0;
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return value ? String(value) : '';
}

function parseJsonColumn<T>(value: unknown): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return value as T;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return null;
  }
}

function toBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') return value === 'true' || value === '1' || value === 't';
  return Boolean(value);
}

async function getPgPool(connectionString: string): Promise<Pool> {
  if (globalCache.__gurukrupaPgPool && globalCache.__gurukrupaPgUrl === connectionString) {
    return globalCache.__gurukrupaPgPool;
  }
  const config = resolvePostgresPoolConfig(connectionString, process.env);
  const pool = new Pool(config);
  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
  });
  globalCache.__gurukrupaPgPool = pool;
  globalCache.__gurukrupaPgUrl = connectionString;
  return pool;
}

async function getSqliteDb(): Promise<SqliteSyncLike> {
  const dbPath = process.env.SQLITE_DB_PATH
    ? path.resolve(process.cwd(), process.env.SQLITE_DB_PATH)
    : path.resolve(process.cwd(), 'data', 'bakery.db');

  if (globalCache.__gurukrupaSqliteDb && globalCache.__gurukrupaSqlitePath === dbPath) {
    return globalCache.__gurukrupaSqliteDb;
  }

  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  // Dynamic import keeps Vercel Node runtimes clean when running strictly on PostgreSQL
  const sqliteMod = (await import('node:sqlite')) as unknown as {
    DatabaseSync: new (filename: string) => SqliteSyncLike;
  };
  const instance = new sqliteMod.DatabaseSync(dbPath);
  instance.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  globalCache.__gurukrupaSqliteDb = instance;
  globalCache.__gurukrupaSqlitePath = dbPath;
  return instance;
}

function makePgExecutor(target: Pool | PoolClient): SqlExecutor {
  return {
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      const res = await target.query(toPgPlaceholders(sql), params);
      return res.rows as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const res = await target.query(toPgPlaceholders(sql), params);
      return (res.rows[0] as T | undefined) ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
      const res = await target.query(toPgPlaceholders(sql), params);
      return { rowCount: res.rowCount ?? 0 };
    },
  };
}

function makeSqliteExecutor(sqlite: SqliteSyncLike): SqlExecutor {
  return {
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      return sqlite.prepare(sql).all(...params) as T[];
    },
    async queryOne<T = Record<string, unknown>>(
      sql: string,
      params: unknown[] = []
    ): Promise<T | null> {
      const row = sqlite.prepare(sql).get(...params);
      return (row as T | undefined) ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
      const res = sqlite.prepare(sql).run(...params);
      return { rowCount: Number(res.changes ?? 0) };
    },
  };
}

async function getRootExecutor(): Promise<SqlExecutor> {
  await ensureDbReady();
  if (activeMode === 'postgres') {
    const resolved = resolveDatabaseMode(process.env);
    const pool = await getPgPool(resolved.connectionString!);
    return makePgExecutor(pool);
  }
  const sqlite = await getSqliteDb();
  return makeSqliteExecutor(sqlite);
}

function forUpdateClause(alias?: string): string {
  if (!isPostgres()) return '';
  return alias ? ` FOR UPDATE OF ${alias}` : ' FOR UPDATE';
}

function isRetryablePgConcurrencyError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || !('code' in err)) return false;
  const code = String((err as { code?: unknown }).code ?? '');
  // 40001 = serialization_failure, 40P01 = deadlock_detected
  return code === '40001' || code === '40P01';
}

async function withTransaction<T>(
  fn: (tx: SqlExecutor) => Promise<T>,
  options?: { isolation?: 'READ COMMITTED' | 'SERIALIZABLE'; maxRetries?: number }
): Promise<T> {
  await ensureDbReady();
  const maxRetries = options?.maxRetries ?? 3;
  const isolation = options?.isolation ?? 'READ COMMITTED';

  if (activeMode === 'postgres') {
    const resolved = resolveDatabaseMode(process.env);
    const pool = await getPgPool(resolved.connectionString!);

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const client = await pool.connect();
      try {
        await client.query(`BEGIN ISOLATION LEVEL ${isolation}`);
        const result = await fn(makePgExecutor(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        if (isRetryablePgConcurrencyError(err) && attempt < maxRetries) {
          const jitterMs = 15 + Math.floor(Math.random() * 35) * attempt;
          await new Promise((resolve) => setTimeout(resolve, jitterMs));
          continue;
        }
        throw err;
      } finally {
        client.release();
      }
    }
    throw new Error('Transaction failed after maximum concurrency retries.');
  }

  const sqlite = await getSqliteDb();
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = await fn(makeSqliteExecutor(sqlite));
    sqlite.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      sqlite.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

const POSTGRES_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL CHECK (
      category IN ('cool_cakes', 'cakes', 'pastries', 'puffs', 'breads', 'biscuits', 'snacks')
    ),
    image_url TEXT NOT NULL,
    is_eggless_available BOOLEAN NOT NULL DEFAULT TRUE,
    is_vegan BOOLEAN NOT NULL DEFAULT FALSE,
    is_gluten_free BOOLEAN NOT NULL DEFAULT FALSE,
    lead_time_hours INTEGER NOT NULL DEFAULT 2,
    is_available BOOLEAN NOT NULL DEFAULT TRUE,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    tasting_notes TEXT NOT NULL DEFAULT '',
    row_version INTEGER NOT NULL DEFAULT 1 CHECK (row_version >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS product_variants (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
    tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 2800),
    stock_remaining INTEGER CHECK (stock_remaining IS NULL OR stock_remaining >= 0),
    row_version INTEGER NOT NULL DEFAULT 1 CHECK (row_version >= 1),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    order_number TEXT UNIQUE NOT NULL,
    tracking_token TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('DELIVERY', 'PICKUP')),
    delivery_address_json JSONB,
    delivery_slot TIMESTAMPTZ NOT NULL,
    promo_code TEXT,
    discount_paise INTEGER NOT NULL DEFAULT 0,
    subtotal_paise INTEGER NOT NULL,
    tax_paise INTEGER NOT NULL DEFAULT 0,
    delivery_fee_paise INTEGER NOT NULL DEFAULT 0,
    total_paise INTEGER NOT NULL,
    razorpay_order_id TEXT UNIQUE,
    razorpay_payment_id TEXT UNIQUE,
    payment_status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
      CHECK (payment_status IN ('PENDING_PAYMENT', 'PAID', 'FAILED', 'REFUNDED')),
    fulfillment_status TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT'
      CHECK (fulfillment_status IN ('AWAITING_PAYMENT', 'CONFIRMED', 'BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
    variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
    product_name_snapshot TEXT NOT NULL,
    variant_label_snapshot TEXT NOT NULL,
    unit_price_paise INTEGER NOT NULL,
    tax_rate_bps INTEGER NOT NULL DEFAULT 0,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    is_eggless BOOLEAN NOT NULL DEFAULT FALSE,
    custom_message TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS webhook_events (
    id TEXT PRIMARY KEY,
    razorpay_event_id TEXT UNIQUE NOT NULL,
    event_type TEXT NOT NULL,
    payload_json JSONB NOT NULL,
    processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS price_audit_logs (
    id TEXT PRIMARY KEY,
    variant_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    variant_label TEXT NOT NULL,
    old_price_paise INTEGER NOT NULL,
    new_price_paise INTEGER NOT NULL,
    old_tax_rate_bps INTEGER NOT NULL DEFAULT 0,
    new_tax_rate_bps INTEGER NOT NULL DEFAULT 0,
    reason TEXT NOT NULL DEFAULT '',
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS admin_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL
  )`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS row_version INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE products ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`,
  `ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS row_version INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'ONLINE'`,
  `ALTER TABLE orders ADD COLUMN IF NOT EXISTS admin_acknowledged_at TIMESTAMPTZ`,
  `UPDATE orders SET admin_acknowledged_at = updated_at WHERE admin_acknowledged_at IS NULL AND fulfillment_status IN ('BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`,
  `CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    reset_at BIGINT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '',
    actor_ip_hash TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS bulk_inquiries (
    id TEXT PRIMARY KEY,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    occasion TEXT NOT NULL,
    event_date TEXT NOT NULL,
    weight_kg TEXT NOT NULL,
    eggless_required BOOLEAN NOT NULL DEFAULT TRUE,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'CONTACTED', 'COMPLETED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_products_category ON products(category)`,
  `CREATE INDEX IF NOT EXISTS idx_products_available ON products(is_available)`,
  `CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants(product_id)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_payment_slot ON orders(payment_status, delivery_slot)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_unack ON orders(fulfillment_status, admin_acknowledged_at, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_order_number_upper ON orders(UPPER(order_number))`,
  `CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id)`,
  `CREATE INDEX IF NOT EXISTS idx_price_audit_logs_changed_at ON price_audit_logs(changed_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at ON admin_audit_logs(created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_bulk_inquiries_status_created ON bulk_inquiries(status, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON admin_sessions(expires_at)`,
];

const POSTGRES_RLS_MIGRATION_SQL = `
DO $$
BEGIN
  ALTER TABLE products ENABLE ROW LEVEL SECURITY;
  ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
  ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
  ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
  ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
  ALTER TABLE price_audit_logs ENABLE ROW LEVEL SECURITY;
  ALTER TABLE admin_settings ENABLE ROW LEVEL SECURITY;
  ALTER TABLE admin_sessions ENABLE ROW LEVEL SECURITY;
  ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;
  ALTER TABLE admin_audit_logs ENABLE ROW LEVEL SECURITY;
  ALTER TABLE bulk_inquiries ENABLE ROW LEVEL SECURITY;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    DROP POLICY IF EXISTS public_read_products ON products;
    CREATE POLICY public_read_products ON products
      FOR SELECT TO anon, authenticated USING (true);

    DROP POLICY IF EXISTS public_read_product_variants ON product_variants;
    CREATE POLICY public_read_product_variants ON product_variants
      FOR SELECT TO anon, authenticated USING (true);
  END IF;
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END
$$;
`;

const SQLITE_SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('cool_cakes', 'cakes', 'pastries', 'puffs', 'breads', 'biscuits', 'snacks')),
    image_url TEXT NOT NULL,
    is_eggless_available INTEGER NOT NULL DEFAULT 1,
    is_vegan INTEGER NOT NULL DEFAULT 0,
    is_gluten_free INTEGER NOT NULL DEFAULT 0,
    lead_time_hours INTEGER NOT NULL DEFAULT 2,
    is_available INTEGER NOT NULL DEFAULT 1,
    is_featured INTEGER NOT NULL DEFAULT 0,
    tasting_notes TEXT NOT NULL DEFAULT '',
    row_version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS product_variants (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
    tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 2800),
    stock_remaining INTEGER,
    row_version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    order_number TEXT UNIQUE NOT NULL,
    tracking_token TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_email TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('DELIVERY', 'PICKUP')),
    delivery_address_json TEXT,
    delivery_slot TEXT NOT NULL,
    promo_code TEXT,
    discount_paise INTEGER NOT NULL DEFAULT 0,
    subtotal_paise INTEGER NOT NULL,
    tax_paise INTEGER NOT NULL,
    delivery_fee_paise INTEGER NOT NULL,
    total_paise INTEGER NOT NULL,
    razorpay_order_id TEXT UNIQUE,
    razorpay_payment_id TEXT UNIQUE,
    payment_status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
      CHECK (payment_status IN ('PENDING_PAYMENT', 'PAID', 'FAILED', 'REFUNDED')),
    fulfillment_status TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT'
      CHECK (fulfillment_status IN ('AWAITING_PAYMENT', 'CONFIRMED', 'BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
    payment_method TEXT NOT NULL DEFAULT 'ONLINE',
    admin_acknowledged_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
    variant_id TEXT REFERENCES product_variants(id) ON DELETE SET NULL,
    product_name_snapshot TEXT NOT NULL,
    variant_label_snapshot TEXT NOT NULL,
    unit_price_paise INTEGER NOT NULL,
    tax_rate_bps INTEGER NOT NULL DEFAULT 0,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    is_eggless INTEGER NOT NULL DEFAULT 0,
    custom_message TEXT
  );

  CREATE TABLE IF NOT EXISTS webhook_events (
    id TEXT PRIMARY KEY,
    razorpay_event_id TEXT UNIQUE NOT NULL,
    event_type TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    processed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS price_audit_logs (
    id TEXT PRIMARY KEY,
    variant_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    variant_label TEXT NOT NULL,
    old_price_paise INTEGER NOT NULL,
    new_price_paise INTEGER NOT NULL,
    old_tax_rate_bps INTEGER NOT NULL,
    new_tax_rate_bps INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    changed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    reset_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '',
    actor_ip_hash TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bulk_inquiries (
    id TEXT PRIMARY KEY,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    occasion TEXT NOT NULL,
    event_date TEXT NOT NULL,
    weight_kg TEXT NOT NULL,
    eggless_required INTEGER NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'CONTACTED', 'COMPLETED')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
  CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants(product_id);
  CREATE INDEX IF NOT EXISTS idx_orders_payment_slot ON orders(payment_status, delivery_slot);
  CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
  CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created_at ON admin_audit_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_bulk_inquiries_status_created ON bulk_inquiries(status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON admin_sessions(expires_at);
`;

async function seedCatalogAndOptionalDemoOrders(exec: SqlExecutor): Promise<void> {
  const versionRow = await exec.queryOne<{ value: string }>(
    `SELECT value FROM admin_settings WHERE key = ?`,
    ['catalog_seed_version']
  );
  const catalogSeedVersion = versionRow?.value ?? null;

  const countRow = await exec.queryOne<{ count: string | number }>(
    `SELECT COUNT(*) AS count FROM products`
  );
  const productCount = Number(countRow?.count ?? 0);

  if (productCount === 0 || catalogSeedVersion !== CATALOG_SEED_VERSION) {
    const nowIso = new Date().toISOString();

    if (
      (catalogSeedVersion === 'res-19841785-v1' || catalogSeedVersion === 'gurukrupa-chirala-v2') &&
      productCount > 0
    ) {
      // Non-destructive upgrade: refresh realistic photos & zero out GST while preserving admin-edited rates
      for (const product of FULL_PDF_MENU) {
        await exec.execute(`UPDATE products SET image_url = ? WHERE id = ?`, [
          product.imageUrl,
          product.id,
        ]);
      }
      await exec.execute(`UPDATE product_variants SET tax_rate_bps = 0`);
    } else {
      const baseTime = Date.now();
      const productPlaceholders: string[] = [];
      const productParams: unknown[] = [];
      const variantPlaceholders: string[] = [];
      const variantParams: unknown[] = [];

      for (let idx = 0; idx < FULL_PDF_MENU.length; idx++) {
        const product = FULL_PDF_MENU[idx];
        const createdIso = new Date(baseTime + idx).toISOString();
        productPlaceholders.push('(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        productParams.push(
          product.id,
          product.slug,
          product.name,
          product.description,
          product.category,
          product.imageUrl,
          toSqlBool(product.isEgglessAvailable),
          toSqlBool(product.isVegan),
          toSqlBool(product.isGlutenFree),
          product.leadTimeHours,
          toSqlBool(true),
          toSqlBool(Boolean(product.isFeatured)),
          product.tastingNotes,
          createdIso
        );

        for (const variant of product.variants) {
          variantPlaceholders.push('(?, ?, ?, ?, ?, ?, ?)');
          variantParams.push(
            variant.id,
            product.id,
            variant.label,
            variant.pricePaise,
            variant.taxRateBps,
            variant.stockRemaining,
            nowIso
          );
        }
      }

      if (productPlaceholders.length > 0) {
        await exec.execute(
          `INSERT INTO products (
            id, slug, name, description, category, image_url,
            is_eggless_available, is_vegan, is_gluten_free,
            lead_time_hours, is_available, is_featured, tasting_notes, created_at
          ) VALUES ${productPlaceholders.join(', ')}
          ON CONFLICT (id) DO NOTHING`,
          productParams
        );
      }

      if (variantPlaceholders.length > 0) {
        await exec.execute(
          `INSERT INTO product_variants (
            id, product_id, label, price_paise, tax_rate_bps, stock_remaining, updated_at
          ) VALUES ${variantPlaceholders.join(', ')}
          ON CONFLICT (id) DO NOTHING`,
          variantParams
        );
      }
    }

    await exec.execute(
      `INSERT INTO admin_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      ['catalog_seed_version', CATALOG_SEED_VERSION, nowIso]
    );
  }

  // Seed sample demo orders ONLY in local preview/dev OR when explicitly requested via SEED_DEMO_ORDERS=true
  const shouldSeedDemoOrders =
    process.env.SEED_DEMO_ORDERS === 'true' ||
    (activeMode === 'sqlite' && !process.env.VERCEL && process.env.NODE_ENV !== 'production');

  if (!shouldSeedDemoOrders) return;

  const orderCountRow = await exec.queryOne<{ count: string | number }>(
    `SELECT COUNT(*) AS count FROM orders`
  );
  if (Number(orderCountRow?.count ?? 0) > 0) return;

  const now = new Date();
  const slot1 = new Date(now);
  slot1.setHours(13, 0, 0, 0);
  const slot2 = new Date(now);
  slot2.setHours(16, 0, 0, 0);
  const slot3 = new Date(now);
  slot3.setDate(slot3.getDate() + 1);
  slot3.setHours(10, 0, 0, 0);
  const nowIso = now.toISOString();

  const insertOrderSql = `
    INSERT INTO orders (
      id, order_number, tracking_token, customer_name, customer_email, customer_phone,
      fulfillment_type, delivery_address_json, delivery_slot, promo_code,
      discount_paise, subtotal_paise, tax_paise, delivery_fee_paise, total_paise,
      razorpay_order_id, razorpay_payment_id, payment_status, fulfillment_status,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO NOTHING
  `;

  const insertItemSql = `
    INSERT INTO order_items (
      id, order_id, product_id, variant_id, product_name_snapshot,
      variant_label_snapshot, unit_price_paise, tax_rate_bps, quantity, is_eggless, custom_message
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (id) DO NOTHING
  `;

  await exec.execute(insertOrderSql, [
    'ord-seed-0041',
    'BAK-2026-0041',
    'demo-track-0041',
    'Aarav Kulkarni',
    'aarav.k@example.in',
    '+91 98450 22109',
    'DELIVERY',
    JSON.stringify({
      line1: '14-2-48, Near Clock Tower, Muntha Vari Centre',
      landmark: 'Opp. HDFC Bank',
      city: 'Chirala',
      pinCode: '523155',
    }),
    slot1.toISOString(),
    null,
    0,
    58500,
    0,
    0,
    58500,
    'order_rzp_seed_0041',
    'pay_rzp_seed_0041',
    'PAID',
    'BAKING',
    nowIso,
    nowIso,
  ]);

  await exec.execute(insertItemSql, [
    'item-seed-1',
    'ord-seed-0041',
    'prod-red-velvet-cool-cake',
    'var-red-velvet-cool-cake-500-grams',
    'Red Velvet Cool Cake',
    '500 Grams',
    45000,
    0,
    1,
    toSqlBool(false),
    'Happy Birthday Arjun',
  ]);
  await exec.execute(insertItemSql, [
    'item-seed-2',
    'ord-seed-0041',
    'prod-paneer-puff',
    'var-paneer-puff-1-piece',
    'Paneer Puff',
    '1 Piece',
    4000,
    0,
    2,
    toSqlBool(true),
    null,
  ]);
  await exec.execute(insertItemSql, [
    'item-seed-3',
    'ord-seed-0041',
    'prod-osmania-biscuits-250-grams',
    'var-osmania-biscuits-250-grams-250-grams',
    'Osmania Biscuits [250 grams]',
    '250 grams',
    5500,
    0,
    1,
    toSqlBool(true),
    null,
  ]);

  await exec.execute(insertOrderSql, [
    'ord-seed-0042',
    'BAK-2026-0042',
    'demo-track-0042',
    'Meera Devi',
    'meera.devi@example.in',
    '+91 98480 77412',
    'DELIVERY',
    JSON.stringify({
      line1: '22-4-11, Ramakrishna Nagar, Perala',
      landmark: 'Near Chirala Railway Station',
      city: 'Chirala',
      pinCode: '523157',
    }),
    slot2.toISOString(),
    'FRESH10',
    8500,
    85000,
    0,
    0,
    76500,
    'order_rzp_seed_0042',
    'pay_rzp_seed_0042',
    'PAID',
    'CONFIRMED',
    nowIso,
    nowIso,
  ]);
  await exec.execute(insertItemSql, [
    'item-seed-4',
    'ord-seed-0042',
    'prod-chocolate-eggless-cool-cake',
    'var-chocolate-eggless-cool-cake-1-kg',
    'Chocolate Eggless Cool Cake',
    '1 Kg',
    85000,
    0,
    1,
    toSqlBool(true),
    'Happy Anniversary Diya & Rohan',
  ]);

  await exec.execute(insertOrderSql, [
    'ord-seed-0043',
    'BAK-2026-0043',
    'demo-track-0043',
    'Vikram Rao',
    'vikram.rao@example.in',
    '+91 97400 11298',
    'PICKUP',
    null,
    slot3.toISOString(),
    null,
    0,
    37500,
    0,
    0,
    37500,
    'order_rzp_seed_0043',
    null,
    'PENDING_PAYMENT',
    'AWAITING_PAYMENT',
    nowIso,
    nowIso,
  ]);
  await exec.execute(insertItemSql, [
    'item-seed-5',
    'ord-seed-0043',
    'prod-butterscotch-cool-cake',
    'var-butterscotch-cool-cake-500-grams',
    'Butterscotch Cool Cake',
    '500 Grams',
    37500,
    0,
    1,
    toSqlBool(false),
    null,
  ]);
}

function ensureSqliteColumns(sqlite: SqliteSyncLike): void {
  const productCols = (sqlite.prepare(`PRAGMA table_info(products)`).all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!productCols.includes('row_version')) {
    sqlite.exec(`ALTER TABLE products ADD COLUMN row_version INTEGER NOT NULL DEFAULT 1`);
  }
  if (!productCols.includes('updated_at')) {
    sqlite.exec(`ALTER TABLE products ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''`);
  }
  const variantCols = (
    sqlite.prepare(`PRAGMA table_info(product_variants)`).all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!variantCols.includes('row_version')) {
    sqlite.exec(`ALTER TABLE product_variants ADD COLUMN row_version INTEGER NOT NULL DEFAULT 1`);
  }
  const orderCols = (
    sqlite.prepare(`PRAGMA table_info(orders)`).all() as Array<{ name: string }>
  ).map((c) => c.name);
  if (!orderCols.includes('payment_method')) {
    sqlite.exec(`ALTER TABLE orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'ONLINE'`);
  }
  if (!orderCols.includes('admin_acknowledged_at')) {
    sqlite.exec(`ALTER TABLE orders ADD COLUMN admin_acknowledged_at TEXT`);
    sqlite.exec(
      `UPDATE orders
       SET admin_acknowledged_at = updated_at
       WHERE admin_acknowledged_at IS NULL
         AND fulfillment_status IN ('BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`
    );
  }
  sqlite.exec(
    `CREATE INDEX IF NOT EXISTS idx_orders_unack ON orders(fulfillment_status, admin_acknowledged_at, created_at DESC)`
  );
}

export async function ensureDbReady(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const resolved = resolveDatabaseMode(process.env);
    activeMode = resolved.mode;

    if (resolved.mode === 'postgres') {
      const pool = await getPgPool(resolved.connectionString!);

      // Fast path: 1 lightweight read skips DDL + advisory lock on every cold start once seed & schema migration match
      try {
        const check = await pool.query<{ key: string; value: string }>(
          `SELECT key, value FROM admin_settings WHERE key IN ('catalog_seed_version', 'schema_migration_version')`
        );
        const byKey = new Map(check.rows.map((r) => [r.key, r.value]));
        if (
          byKey.get('catalog_seed_version') === CATALOG_SEED_VERSION &&
          byKey.get('schema_migration_version') === SCHEMA_MIGRATION_VERSION
        ) {
          // Verify critical newer columns actually exist even if version key matches
          await pool.query(`SELECT payment_method, admin_acknowledged_at FROM orders LIMIT 0`);
          return;
        }
      } catch {
        // Fresh database or missing column -> proceed to atomic schema bootstrap below
      }

      const client = await pool.connect();
      try {
        // Use transaction-scoped pg_advisory_xact_lock inside BEGIN/COMMIT so it is 100% compatible
        // with Supabase Supavisor Transaction Pooler (port 6543) and auto-releases on commit/rollback.
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(84396408)');
        await client.query(POSTGRES_SCHEMA_STATEMENTS.join(';\n'));
        await client.query(POSTGRES_RLS_MIGRATION_SQL);
        await seedCatalogAndOptionalDemoOrders(makePgExecutor(client));
        const nowIso = new Date().toISOString();
        await client.query(
          `INSERT INTO admin_settings (key, value, updated_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
          ['schema_migration_version', SCHEMA_MIGRATION_VERSION, nowIso]
        );
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
      return;
    }

    const sqlite = await getSqliteDb();
    sqlite.exec(SQLITE_SCHEMA_SQL);
    ensureSqliteColumns(sqlite);
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      await seedCatalogAndOptionalDemoOrders(makeSqliteExecutor(sqlite));
      const nowIso = new Date().toISOString();
      sqlite
        .prepare(
          `INSERT INTO admin_settings (key, value, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`
        )
        .run('schema_migration_version', SCHEMA_MIGRATION_VERSION, nowIso);
      sqlite.exec('COMMIT');
    } catch (err) {
      sqlite.exec('ROLLBACK');
      throw err;
    }
  })().catch((err) => {
    // Reset cached promise on failure so subsequent requests can retry cleanly
    initPromise = null;
    throw err;
  });

  return initPromise;
}

export async function resetDbForTests(): Promise<void> {
  initPromise = null;
  activeMode = null;
  if (globalCache.__gurukrupaSqliteDb) {
    try {
      globalCache.__gurukrupaSqliteDb.close?.();
    } catch {
      // ignore close errors
    }
    globalCache.__gurukrupaSqliteDb = undefined;
    globalCache.__gurukrupaSqlitePath = undefined;
  }
}

export async function closeDbConnections(): Promise<void> {
  initPromise = null;
  activeMode = null;
  if (globalCache.__gurukrupaPgPool) {
    try {
      await globalCache.__gurukrupaPgPool.end();
    } catch {
      // ignore pool shutdown errors
    }
    globalCache.__gurukrupaPgPool = undefined;
    globalCache.__gurukrupaPgUrl = undefined;
  }
  if (globalCache.__gurukrupaSqliteDb) {
    try {
      globalCache.__gurukrupaSqliteDb.close?.();
    } catch {
      // ignore sqlite close errors
    }
    globalCache.__gurukrupaSqliteDb = undefined;
    globalCache.__gurukrupaSqlitePath = undefined;
  }
}

export async function ensurePostgresOperationalIndexes(): Promise<void> {
  await ensureDbReady();
  if (!isPostgres()) return;
  const resolved = resolveDatabaseMode(process.env);
  const pool = await getPgPool(resolved.connectionString!);
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_orders_unack ON orders(fulfillment_status, admin_acknowledged_at, created_at DESC)`
  );
}

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  database: DatabaseMode;
  provider: 'supabase' | 'postgres' | 'sqlite';
  poolMode: 'transaction' | 'direct' | 'local';
  latencyMs: number;
  catalogItems: number;
}> {
  const startedAt = Date.now();
  const exec = await getRootExecutor();
  const row = await exec.queryOne<{ count: string | number }>(
    `SELECT COUNT(*) AS count FROM products`
  );
  const mode = activeMode ?? 'sqlite';
  const target =
    mode === 'postgres'
      ? describePostgresTarget(resolveDatabaseMode(process.env).connectionString ?? '')
      : { provider: 'sqlite' as const, poolMode: 'local' as const };
  return {
    ok: true,
    database: mode,
    provider: target.provider,
    poolMode: target.poolMode,
    latencyMs: Math.max(0, Date.now() - startedAt),
    catalogItems: Number(row?.count ?? 0),
  };
}

const KEEPALIVE_WRITE_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export async function pingDatabase(options?: { forceWrite?: boolean }): Promise<{
  ok: boolean;
  database: DatabaseMode;
  latencyMs: number;
  catalogVersion: number;
  wroteHeartbeat: boolean;
  lastKeepaliveAt: string;
}> {
  const startedAt = Date.now();
  const exec = await getRootExecutor();
  await exec.queryOne<{ alive: number }>(`SELECT 1 AS alive`);
  const versionRow = await exec.queryOne<{ value: string }>(
    `SELECT value FROM admin_settings WHERE key = ?`,
    ['catalog_version']
  );

  // Supabase Free Tier pauses projects after 7 days without real database write activity.
  // A single overwritten key in admin_settings keeps table size constant while resetting the timer.
  const nowIso = new Date().toISOString();
  const existingHeartbeat = await exec.queryOne<{ value: string }>(
    `SELECT value FROM admin_settings WHERE key = ?`,
    ['last_keepalive_at']
  );
  const lastHeartbeatMs = existingHeartbeat?.value ? Date.parse(existingHeartbeat.value) : NaN;
  const shouldWrite =
    Boolean(options?.forceWrite) ||
    !Number.isFinite(lastHeartbeatMs) ||
    startedAt - lastHeartbeatMs >= KEEPALIVE_WRITE_COOLDOWN_MS;

  let lastKeepaliveAt = existingHeartbeat?.value ?? nowIso;
  if (shouldWrite) {
    await exec.execute(
      `INSERT INTO admin_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      ['last_keepalive_at', nowIso, nowIso]
    );
    await exec.execute(`DELETE FROM rate_limits WHERE reset_at < ?`, [startedAt]);
    lastKeepaliveAt = nowIso;
  }

  const parsedVersion = Number(versionRow?.value ?? '1');
  return {
    ok: true,
    database: activeMode ?? 'sqlite',
    latencyMs: Math.max(0, Date.now() - startedAt),
    catalogVersion: Number.isFinite(parsedVersion) && parsedVersion > 0 ? parsedVersion : 1,
    wroteHeartbeat: shouldWrite,
    lastKeepaliveAt,
  };
}

export async function getCatalogMeta(): Promise<{ version: number; updatedAt: string }> {
  const exec = await getRootExecutor();
  const row = await exec.queryOne<{ value: string; updated_at: string }>(
    `SELECT value, updated_at FROM admin_settings WHERE key = ?`,
    ['catalog_version']
  );
  const parsed = Number(row?.value ?? '1');
  return {
    version: Number.isFinite(parsed) && parsed > 0 ? parsed : 1,
    updatedAt: row?.updated_at ? toIsoString(row.updated_at) : new Date(0).toISOString(),
  };
}

export async function getCatalogVersion(): Promise<number> {
  const meta = await getCatalogMeta();
  return meta.version;
}

/**
 * Atomically increments `catalog_version` inside the caller's active ACID transaction.
 * Uses SQL-level atomic increment so concurrent writers can never lose a version bump.
 */
async function incrementCatalogVersionTx(tx: SqlExecutor, nowIso: string): Promise<number> {
  const sql = isPostgres()
    ? `INSERT INTO admin_settings (key, value, updated_at)
       VALUES (?, '2', ?)
       ON CONFLICT (key) DO UPDATE
       SET value = CAST(COALESCE(NULLIF(admin_settings.value, ''), '1')::BIGINT + 1 AS TEXT),
           updated_at = EXCLUDED.updated_at
       RETURNING value`
    : `INSERT INTO admin_settings (key, value, updated_at)
       VALUES (?, '2', ?)
       ON CONFLICT (key) DO UPDATE
       SET value = CAST(CAST(admin_settings.value AS INTEGER) + 1 AS TEXT),
           updated_at = EXCLUDED.updated_at
       RETURNING value`;
  const row = await tx.queryOne<{ value: string }>(sql, ['catalog_version', nowIso]);
  const parsed = Number(row?.value ?? '2');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 2;
}

export async function bumpCatalogVersion(): Promise<number> {
  return withTransaction(async (tx) => {
    return incrementCatalogVersionTx(tx, new Date().toISOString());
  });
}

function mapVariantRow(v: Record<string, unknown>): ProductVariant {
  return {
    id: String(v.id),
    productId: String(v.product_id),
    label: String(v.label),
    pricePaise: Number(v.price_paise),
    taxRateBps: Number(v.tax_rate_bps ?? GST_RATE_BPS),
    stockRemaining: v.stock_remaining === null ? null : Number(v.stock_remaining),
    rowVersion: Number(v.row_version ?? 1),
    updatedAt: toIsoString(v.updated_at),
  };
}

function mapProductRow(row: Record<string, unknown>, variants: ProductVariant[]): Product {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description),
    category: row.category as ProductCategory,
    imageUrl: String(row.image_url),
    isEgglessAvailable: toBool(row.is_eggless_available),
    isVegan: toBool(row.is_vegan),
    isGlutenFree: toBool(row.is_gluten_free),
    leadTimeHours: Number(row.lead_time_hours),
    isAvailable: toBool(row.is_available),
    isFeatured: toBool(row.is_featured),
    tastingNotes: String(row.tasting_notes ?? ''),
    rowVersion: Number(row.row_version ?? 1),
    updatedAt: toIsoString(row.updated_at || row.created_at),
    variants,
  };
}

async function getProductByIdTx(tx: SqlExecutor, productId: string): Promise<Product | null> {
  const row = await tx.queryOne<Record<string, unknown>>(`SELECT * FROM products WHERE id = ?`, [
    productId,
  ]);
  if (!row) return null;
  const variantRows = await tx.query<Record<string, unknown>>(
    `SELECT * FROM product_variants WHERE product_id = ? ORDER BY price_paise ASC`,
    [productId]
  );
  return mapProductRow(row, variantRows.map(mapVariantRow));
}

/** Finds text anywhere in a column. A typed "%" or "_" is only itself; pair with LIKE ? ESCAPE '!', which both databases read alike. */
function containing(text: string): string {
  return `%${text.trim().toLowerCase().replace(/[!%_]/g, '!$&')}%`;
}

export async function listProducts(filters?: {
  category?: string;
  dietary?: string;
  search?: string;
  includeUnavailable?: boolean;
}): Promise<Product[]> {
  const exec = await getRootExecutor();
  const whereClauses: string[] = [];
  const params: unknown[] = [];

  if (filters?.category && filters.category !== 'all') {
    whereClauses.push('category = ?');
    params.push(filters.category);
  }
  if (filters?.dietary === 'eggless') {
    whereClauses.push('is_eggless_available = ?');
    params.push(toSqlBool(true));
  } else if (filters?.dietary === 'vegan') {
    whereClauses.push('is_vegan = ?');
    params.push(toSqlBool(true));
  } else if (filters?.dietary === 'gluten_free') {
    whereClauses.push('is_gluten_free = ?');
    params.push(toSqlBool(true));
  }
  if (filters?.search && filters.search.trim()) {
    whereClauses.push(
      `(LOWER(name) LIKE ? ESCAPE '!' OR LOWER(description) LIKE ? ESCAPE '!' OR LOWER(tasting_notes) LIKE ? ESCAPE '!')`
    );
    const q = containing(filters.search);
    params.push(q, q, q);
  }

  const sql = `
    SELECT * FROM products
    ${whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : ''}
    ORDER BY created_at ASC, name ASC
  `;
  const productRows = await exec.query<Record<string, unknown>>(sql, params);
  if (productRows.length === 0) return [];

  const variantRows = await exec.query<Record<string, unknown>>(
    `SELECT * FROM product_variants ORDER BY price_paise ASC`
  );

  const variantsByProduct = new Map<string, ProductVariant[]>();
  for (const v of variantRows) {
    const mapped = mapVariantRow(v);
    const list = variantsByProduct.get(mapped.productId) ?? [];
    list.push(mapped);
    variantsByProduct.set(mapped.productId, list);
  }

  return productRows.map((row) =>
    mapProductRow(row, variantsByProduct.get(String(row.id)) ?? [])
  );
}

export async function getVariantWithProduct(variantId: string): Promise<{
  variant: ProductVariant;
  product: Omit<Product, 'variants'>;
} | null> {
  const exec = await getRootExecutor();
  const row = await exec.queryOne<Record<string, unknown>>(
    `
    SELECT
      v.id AS v_id, v.product_id AS v_product_id, v.label AS v_label,
      v.price_paise AS v_price_paise, v.tax_rate_bps AS v_tax_rate_bps,
      v.stock_remaining AS v_stock_remaining, v.row_version AS v_row_version, v.updated_at AS v_updated_at,
      p.id AS p_id, p.slug AS p_slug, p.name AS p_name, p.description AS p_description,
      p.category AS p_category, p.image_url AS p_image_url,
      p.is_eggless_available AS p_eggless, p.is_vegan AS p_vegan,
      p.is_gluten_free AS p_gf, p.lead_time_hours AS p_lead,
      p.is_available AS p_avail, p.is_featured AS p_featured, p.tasting_notes AS p_notes,
      p.row_version AS p_row_version, p.updated_at AS p_updated_at
    FROM product_variants v
    INNER JOIN products p ON p.id = v.product_id
    WHERE v.id = ?
    `,
    [variantId]
  );

  if (!row) return null;

  return {
    variant: {
      id: String(row.v_id),
      productId: String(row.v_product_id),
      label: String(row.v_label),
      pricePaise: Number(row.v_price_paise),
      taxRateBps: Number(row.v_tax_rate_bps ?? GST_RATE_BPS),
      stockRemaining: row.v_stock_remaining === null ? null : Number(row.v_stock_remaining),
      rowVersion: Number(row.v_row_version ?? 1),
      updatedAt: toIsoString(row.v_updated_at),
    },
    product: {
      id: String(row.p_id),
      slug: String(row.p_slug),
      name: String(row.p_name),
      description: String(row.p_description),
      category: row.p_category as ProductCategory,
      imageUrl: String(row.p_image_url),
      isEgglessAvailable: toBool(row.p_eggless),
      isVegan: toBool(row.p_vegan),
      isGlutenFree: toBool(row.p_gf),
      leadTimeHours: Number(row.p_lead),
      isAvailable: toBool(row.p_avail),
      isFeatured: toBool(row.p_featured),
      tastingNotes: String(row.p_notes ?? ''),
      rowVersion: Number(row.p_row_version ?? 1),
      updatedAt: toIsoString(row.p_updated_at),
    },
  };
}

/**
 * Single-query batch lookup for checkout validation (eliminates N+1 round trips to Supabase).
 */
export async function getVariantsWithProductsByIds(
  variantIds: string[]
): Promise<Map<string, { variant: ProductVariant; product: Omit<Product, 'variants'> }>> {
  const uniqueIds = Array.from(new Set(variantIds.filter(Boolean)));
  const map = new Map<string, { variant: ProductVariant; product: Omit<Product, 'variants'> }>();
  if (uniqueIds.length === 0) return map;

  const exec = await getRootExecutor();
  const placeholders = uniqueIds.map(() => '?').join(', ');
  const rows = await exec.query<Record<string, unknown>>(
    `
    SELECT
      v.id AS v_id, v.product_id AS v_product_id, v.label AS v_label,
      v.price_paise AS v_price_paise, v.tax_rate_bps AS v_tax_rate_bps,
      v.stock_remaining AS v_stock_remaining, v.row_version AS v_row_version, v.updated_at AS v_updated_at,
      p.id AS p_id, p.slug AS p_slug, p.name AS p_name, p.description AS p_description,
      p.category AS p_category, p.image_url AS p_image_url,
      p.is_eggless_available AS p_eggless, p.is_vegan AS p_vegan,
      p.is_gluten_free AS p_gf, p.lead_time_hours AS p_lead,
      p.is_available AS p_avail, p.is_featured AS p_featured, p.tasting_notes AS p_notes,
      p.row_version AS p_row_version, p.updated_at AS p_updated_at
    FROM product_variants v
    INNER JOIN products p ON p.id = v.product_id
    WHERE v.id IN (${placeholders})
    ORDER BY v.id ASC
    `,
    uniqueIds
  );

  for (const row of rows) {
    const id = String(row.v_id);
    map.set(id, {
      variant: {
        id,
        productId: String(row.v_product_id),
        label: String(row.v_label),
        pricePaise: Number(row.v_price_paise),
        taxRateBps: Number(row.v_tax_rate_bps ?? GST_RATE_BPS),
        stockRemaining: row.v_stock_remaining === null ? null : Number(row.v_stock_remaining),
        rowVersion: Number(row.v_row_version ?? 1),
        updatedAt: toIsoString(row.v_updated_at),
      },
      product: {
        id: String(row.p_id),
        slug: String(row.p_slug),
        name: String(row.p_name),
        description: String(row.p_description),
        category: row.p_category as ProductCategory,
        imageUrl: String(row.p_image_url),
        isEgglessAvailable: toBool(row.p_eggless),
        isVegan: toBool(row.p_vegan),
        isGlutenFree: toBool(row.p_gf),
        leadTimeHours: Number(row.p_lead),
        isAvailable: toBool(row.p_avail),
        isFeatured: toBool(row.p_featured),
        tastingNotes: String(row.p_notes ?? ''),
        rowVersion: Number(row.p_row_version ?? 1),
        updatedAt: toIsoString(row.p_updated_at),
      },
    });
  }
  return map;
}

export async function updateVariantPricing(params: {
  variantId: string;
  pricePaise?: number;
  taxRateBps?: number;
  stockRemaining?: number | null;
  reason?: string;
  expectedVersion?: number;
}): Promise<{
  variant: ProductVariant;
  productName: string;
  changed: boolean;
  catalogVersion: number;
  auditEntry: PriceAuditLogEntry | null;
} | null> {
  return withTransaction(async (tx) => {
    // Row-level lock serializes concurrent updates to this SKU
    const existing = await tx.queryOne<Record<string, unknown>>(
      `
      SELECT
        v.id AS v_id, v.product_id AS v_product_id, v.label AS v_label,
        v.price_paise AS v_price_paise, v.tax_rate_bps AS v_tax_rate_bps,
        v.stock_remaining AS v_stock_remaining, v.row_version AS v_row_version,
        p.name AS p_name
      FROM product_variants v
      INNER JOIN products p ON p.id = v.product_id
      WHERE v.id = ?${forUpdateClause('v')}
      `,
      [params.variantId]
    );
    if (!existing) return null;

    const currentRowVersion = Number(existing.v_row_version ?? 1);
    if (
      params.expectedVersion !== undefined &&
      params.expectedVersion !== currentRowVersion
    ) {
      throw new ConcurrencyConflictError(
        'This item was just updated by another session. Reloaded latest rate.',
        currentRowVersion
      );
    }

    const oldPrice = Number(existing.v_price_paise);
    const oldTax = Number(existing.v_tax_rate_bps ?? GST_RATE_BPS);
    const oldStock =
      existing.v_stock_remaining === null ? null : Number(existing.v_stock_remaining);
    const productName = String(existing.p_name);
    const variantLabel = String(existing.v_label);

    const nextPrice = params.pricePaise ?? oldPrice;
    const nextTax = params.taxRateBps ?? oldTax;
    const nextStock =
      params.stockRemaining !== undefined ? params.stockRemaining : oldStock;
    const nowIso = new Date().toISOString();

    const priceOrTaxChanged = nextPrice !== oldPrice || nextTax !== oldTax;
    const stockChanged = nextStock !== oldStock;
    const changed = priceOrTaxChanged || stockChanged;

    if (!changed) {
      const versionRow = await tx.queryOne<{ value: string }>(
        `SELECT value FROM admin_settings WHERE key = ?`,
        ['catalog_version']
      );
      const currentCatalogVersion = Math.max(1, Number(versionRow?.value ?? '1') || 1);
      return {
        variant: {
          id: String(existing.v_id),
          productId: String(existing.v_product_id),
          label: variantLabel,
          pricePaise: oldPrice,
          taxRateBps: oldTax,
          stockRemaining: oldStock,
          rowVersion: currentRowVersion,
          updatedAt: nowIso,
        },
        productName,
        changed: false,
        catalogVersion: currentCatalogVersion,
        auditEntry: null,
      };
    }

    const nextRowVersion = currentRowVersion + 1;
    await tx.execute(
      `UPDATE product_variants
       SET price_paise = ?, tax_rate_bps = ?, stock_remaining = ?, row_version = ?, updated_at = ?
       WHERE id = ?`,
      [nextPrice, nextTax, nextStock, nextRowVersion, nowIso, params.variantId]
    );

    let auditEntry: PriceAuditLogEntry | null = null;
    if (priceOrTaxChanged) {
      const auditId = crypto.randomUUID();
      const reason = (params.reason ?? 'Admin rate card update').slice(0, 120);
      await tx.execute(
        `INSERT INTO price_audit_logs (
          id, variant_id, product_name, variant_label,
          old_price_paise, new_price_paise, old_tax_rate_bps, new_tax_rate_bps,
          reason, changed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          auditId,
          params.variantId,
          productName,
          variantLabel,
          oldPrice,
          nextPrice,
          oldTax,
          nextTax,
          reason,
          nowIso,
        ]
      );
      auditEntry = {
        id: auditId,
        variantId: params.variantId,
        productName,
        variantLabel,
        oldPricePaise: oldPrice,
        newPricePaise: nextPrice,
        oldTaxRateBps: oldTax,
        newTaxRateBps: nextTax,
        reason,
        changedAt: nowIso,
      };
    }

    const catalogVersion = await incrementCatalogVersionTx(tx, nowIso);
    return {
      variant: {
        id: String(existing.v_id),
        productId: String(existing.v_product_id),
        label: variantLabel,
        pricePaise: nextPrice,
        taxRateBps: nextTax,
        stockRemaining: nextStock,
        rowVersion: nextRowVersion,
        updatedAt: nowIso,
      },
      productName,
      changed: true,
      catalogVersion,
      auditEntry,
    };
  });
}

export async function bulkAdjustCategoryPricing(params: {
  category: 'all' | ProductCategory;
  mode: 'percent' | 'flat_rupees';
  amount: number;
  roundToNearestRupee: number;
  reason?: string;
}): Promise<{ updatedCount: number; updatedVariantIds: string[]; catalogVersion: number }> {
  const nowIso = new Date().toISOString();
  const defaultReason =
    params.mode === 'percent'
      ? `Bulk ${params.amount >= 0 ? '+' : ''}${params.amount}% (${params.category})`
      : `Bulk ${params.amount >= 0 ? '+₹' : '-₹'}${Math.abs(params.amount)} (${params.category})`;
  const reason = (params.reason?.trim() || defaultReason).slice(0, 120);

  return withTransaction(async (tx) => {
    // Deterministic ORDER BY v.id ASC + FOR UPDATE OF v prevents deadlocks across concurrent bulk updates
    const rows =
      params.category === 'all'
        ? await tx.query<{
            id: string;
            label: string;
            price_paise: number;
            tax_rate_bps: number;
            product_name: string;
          }>(
            `SELECT v.id, v.label, v.price_paise, v.tax_rate_bps, p.name AS product_name
             FROM product_variants v
             INNER JOIN products p ON p.id = v.product_id
             ORDER BY v.id ASC${forUpdateClause('v')}`
          )
        : await tx.query<{
            id: string;
            label: string;
            price_paise: number;
            tax_rate_bps: number;
            product_name: string;
          }>(
            `SELECT v.id, v.label, v.price_paise, v.tax_rate_bps, p.name AS product_name
             FROM product_variants v
             INNER JOIN products p ON p.id = v.product_id
             WHERE p.category = ?
             ORDER BY v.id ASC${forUpdateClause('v')}`,
            [params.category]
          );

    const updatedVariantIds: string[] = [];
    const auditPlaceholders: string[] = [];
    const auditParams: unknown[] = [];

    for (const row of rows) {
      const currentPaise = Number(row.price_paise);
      const nextPrice = computeAdjustedPricePaise({
        currentPricePaise: currentPaise,
        mode: params.mode,
        amount: params.amount,
        roundToNearestRupee: params.roundToNearestRupee,
      });
      if (nextPrice !== currentPaise) {
        await tx.execute(
          `UPDATE product_variants
           SET price_paise = ?, row_version = row_version + 1, updated_at = ?
           WHERE id = ?`,
          [nextPrice, nowIso, row.id]
        );
        auditPlaceholders.push('(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        auditParams.push(
          crypto.randomUUID(),
          row.id,
          row.product_name,
          row.label,
          currentPaise,
          nextPrice,
          Number(row.tax_rate_bps),
          Number(row.tax_rate_bps),
          reason,
          nowIso
        );
        updatedVariantIds.push(row.id);
      }
    }

    if (auditPlaceholders.length > 0) {
      await tx.execute(
        `INSERT INTO price_audit_logs (
          id, variant_id, product_name, variant_label,
          old_price_paise, new_price_paise, old_tax_rate_bps, new_tax_rate_bps,
          reason, changed_at
        ) VALUES ${auditPlaceholders.join(', ')}`,
        auditParams
      );
      const catalogVersion = await incrementCatalogVersionTx(tx, nowIso);
      return { updatedCount: updatedVariantIds.length, updatedVariantIds, catalogVersion };
    }

    const versionRow = await tx.queryOne<{ value: string }>(
      `SELECT value FROM admin_settings WHERE key = ?`,
      ['catalog_version']
    );
    const catalogVersion = Math.max(1, Number(versionRow?.value ?? '1') || 1);
    return { updatedCount: 0, updatedVariantIds, catalogVersion };
  });
}

export async function listPriceAuditLogs(limit = 40): Promise<PriceAuditLogEntry[]> {
  const exec = await getRootExecutor();
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const rows = await exec.query<Record<string, unknown>>(
    `SELECT * FROM price_audit_logs ORDER BY changed_at DESC LIMIT ?`,
    [safeLimit]
  );

  return rows.map((row) => ({
    id: String(row.id),
    variantId: String(row.variant_id),
    productName: String(row.product_name),
    variantLabel: String(row.variant_label),
    oldPricePaise: Number(row.old_price_paise),
    newPricePaise: Number(row.new_price_paise),
    oldTaxRateBps: Number(row.old_tax_rate_bps),
    newTaxRateBps: Number(row.new_tax_rate_bps),
    reason: String(row.reason ?? ''),
    changedAt: toIsoString(row.changed_at),
  }));
}

export async function generateNextOrderNumber(): Promise<string> {
  const year = new Date().getFullYear();
  return withTransaction(async (tx) => {
    const seqKey = `order_seq_${year}`;
    const nowIso = new Date().toISOString();

    // Ensure row exists first, then row-lock it so concurrent checkouts serialize cleanly
    await tx.execute(
      `INSERT INTO admin_settings (key, value, updated_at)
       VALUES (?, '40', ?)
       ON CONFLICT (key) DO NOTHING`,
      [seqKey, nowIso]
    );

    const existing = await tx.queryOne<{ value: string }>(
      `SELECT value FROM admin_settings WHERE key = ?${forUpdateClause()}`,
      [seqKey]
    );
    const countRow = await tx.queryOne<{ count: string | number }>(
      `SELECT COUNT(*) AS count FROM orders WHERE order_number LIKE ?`,
      [`BAK-${year}-%`]
    );
    const minFromOrders = 40 + Number(countRow?.count ?? 0);
    const prevSeq = Number(existing?.value ?? '40') || 40;
    const nextSeq = Math.max(prevSeq, minFromOrders) + 1;

    await tx.execute(`UPDATE admin_settings SET value = ?, updated_at = ? WHERE key = ?`, [
      String(nextSeq),
      nowIso,
      seqKey,
    ]);
    return `BAK-${year}-${String(nextSeq).padStart(4, '0')}`;
  });
}

export interface CreateDraftOrderInput {
  orderNumber: string;
  trackingToken: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  fulfillmentType: FulfillmentType;
  paymentMethod?: PaymentMethod;
  deliveryAddress: DeliveryAddress | null;
  deliverySlot: string;
  promoCode: string | null;
  discountPaise: number;
  subtotalPaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  razorpayOrderId: string | null;
  items: Array<{
    productId: string;
    variantId: string;
    productNameSnapshot: string;
    variantLabelSnapshot: string;
    unitPricePaise: number;
    taxRateBps: number;
    quantity: number;
    isEggless: boolean;
    customMessage: string | null;
  }>;
}

export async function createDraftOrder(input: CreateDraftOrderInput): Promise<OrderRecord> {
  const orderId = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  const paymentMethod: PaymentMethod = input.paymentMethod ?? 'ONLINE';
  const initialFulfillmentStatus: FulfillmentStatus =
    paymentMethod === 'PAY_AT_PICKUP' ? 'CONFIRMED' : 'AWAITING_PAYMENT';

  await withTransaction(async (tx) => {
    // For Pay at Pickup orders, decrement stock atomically inside the same ACID transaction
    // using deterministic variant_id lock order to prevent overselling and deadlocks.
    if (paymentMethod === 'PAY_AT_PICKUP' && input.items.length > 0) {
      const qtyByVariant = new Map<string, number>();
      for (const item of input.items) {
        qtyByVariant.set(item.variantId, (qtyByVariant.get(item.variantId) ?? 0) + item.quantity);
      }
      const sortedVariantIds = Array.from(qtyByVariant.keys()).sort();
      let stockChanged = false;
      for (const variantId of sortedVariantIds) {
        const qty = qtyByVariant.get(variantId) ?? 0;
        const row = await tx.queryOne<{ stock_remaining: number | null; label: string }>(
          `SELECT stock_remaining, label FROM product_variants WHERE id = ? ${forUpdateClause()}`,
          [variantId]
        );
        if (row && row.stock_remaining !== null) {
          const currentStock = Number(row.stock_remaining);
          if (currentStock < qty) {
            throw new ConcurrencyConflictError(
              `Only ${currentStock} left today for ${row.label}.`,
              currentStock
            );
          }
          await tx.execute(
            `UPDATE product_variants
             SET stock_remaining = stock_remaining - ?, row_version = row_version + 1, updated_at = ?
             WHERE id = ?`,
            [qty, nowIso, variantId]
          );
          stockChanged = true;
        }
      }
      if (stockChanged) {
        await incrementCatalogVersionTx(tx, nowIso);
      }
    }

    await tx.execute(
      `
      INSERT INTO orders (
        id, order_number, tracking_token, customer_name, customer_email, customer_phone,
        fulfillment_type, payment_method, delivery_address_json, delivery_slot, promo_code,
        discount_paise, subtotal_paise, tax_paise, delivery_fee_paise, total_paise,
        razorpay_order_id, razorpay_payment_id, payment_status, fulfillment_status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'PENDING_PAYMENT', ?, ?, ?)
      `,
      [
        orderId,
        input.orderNumber,
        input.trackingToken,
        input.customerName,
        input.customerEmail,
        input.customerPhone,
        input.fulfillmentType,
        paymentMethod,
        input.deliveryAddress ? JSON.stringify(input.deliveryAddress) : null,
        input.deliverySlot,
        input.promoCode,
        input.discountPaise,
        input.subtotalPaise,
        input.taxPaise,
        input.deliveryFeePaise,
        input.totalPaise,
        input.razorpayOrderId,
        initialFulfillmentStatus,
        nowIso,
        nowIso,
      ]
    );

    for (const item of input.items) {
      await tx.execute(
        `INSERT INTO order_items (
          id, order_id, product_id, variant_id, product_name_snapshot,
          variant_label_snapshot, unit_price_paise, tax_rate_bps, quantity, is_eggless, custom_message
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          orderId,
          item.productId,
          item.variantId,
          item.productNameSnapshot,
          item.variantLabelSnapshot,
          item.unitPricePaise,
          item.taxRateBps,
          item.quantity,
          toSqlBool(item.isEggless),
          item.customMessage,
        ]
      );
    }
  });

  const created = await getOrderById(orderId);
  if (!created) throw new Error('Order creation failed unexpectedly.');
  return created;
}

async function hydrateOrders(
  exec: SqlExecutor,
  orderRows: Record<string, unknown>[]
): Promise<OrderRecord[]> {
  if (orderRows.length === 0) return [];
  const orderIds = orderRows.map((r) => String(r.id));
  const placeholders = orderIds.map(() => '?').join(', ');
  const itemRows = await exec.query<Record<string, unknown>>(
    `SELECT * FROM order_items WHERE order_id IN (${placeholders})`,
    orderIds
  );

  const itemsByOrder = new Map<string, OrderItemSnapshot[]>();
  for (const row of itemRows) {
    const orderId = String(row.order_id);
    const list = itemsByOrder.get(orderId) ?? [];
    list.push({
      id: String(row.id),
      productId: String(row.product_id ?? ''),
      variantId: String(row.variant_id ?? ''),
      productNameSnapshot: String(row.product_name_snapshot),
      variantLabelSnapshot: String(row.variant_label_snapshot),
      unitPricePaise: Number(row.unit_price_paise),
      taxRateBps: Number(row.tax_rate_bps ?? GST_RATE_BPS),
      quantity: Number(row.quantity),
      isEggless: toBool(row.is_eggless),
      customMessage: row.custom_message ? String(row.custom_message) : null,
    });
    itemsByOrder.set(orderId, list);
  }

  return orderRows.map((row) => ({
    id: String(row.id),
    orderNumber: String(row.order_number),
    customerName: String(row.customer_name),
    customerEmail: String(row.customer_email),
    customerPhone: String(row.customer_phone),
    fulfillmentType: row.fulfillment_type as FulfillmentType,
    paymentMethod: (row.payment_method ? String(row.payment_method) : 'ONLINE') as PaymentMethod,
    deliveryAddress: parseJsonColumn<DeliveryAddress>(row.delivery_address_json),
    deliverySlot: toIsoString(row.delivery_slot),
    promoCode: row.promo_code ? String(row.promo_code) : null,
    discountPaise: Number(row.discount_paise),
    subtotalPaise: Number(row.subtotal_paise),
    taxPaise: Number(row.tax_paise),
    deliveryFeePaise: Number(row.delivery_fee_paise),
    totalPaise: Number(row.total_paise),
    razorpayOrderId: row.razorpay_order_id ? String(row.razorpay_order_id) : null,
    razorpayPaymentId: row.razorpay_payment_id ? String(row.razorpay_payment_id) : null,
    paymentStatus: row.payment_status as PaymentStatus,
    fulfillmentStatus: row.fulfillment_status as FulfillmentStatus,
    adminAcknowledgedAt: row.admin_acknowledged_at ? toIsoString(row.admin_acknowledged_at) : null,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
    items: itemsByOrder.get(String(row.id)) ?? [],
  }));
}

export async function getOrderById(orderId: string): Promise<OrderRecord | null> {
  const exec = await getRootExecutor();
  const row = await exec.queryOne<Record<string, unknown>>(
    `SELECT * FROM orders WHERE id = ?`,
    [orderId]
  );
  if (!row) return null;
  const hydrated = await hydrateOrders(exec, [row]);
  return hydrated[0] ?? null;
}

/** Only what decides who may see an order. The order itself is read after that decision. */
export async function getOrderAccess(orderNumber: string): Promise<{
  id: string;
  trackingToken: string;
  customerEmail: string;
  customerPhone: string;
} | null> {
  const exec = await getRootExecutor();
  const row = await exec.queryOne<Record<string, unknown>>(
    `SELECT id, tracking_token, customer_email, customer_phone FROM orders WHERE UPPER(order_number) = UPPER(?)`,
    [orderNumber]
  );
  return (
    row && {
      id: String(row.id),
      trackingToken: String(row.tracking_token),
      customerEmail: String(row.customer_email),
      customerPhone: String(row.customer_phone),
    }
  );
}

export async function getOrderByOrderNumber(orderNumber: string): Promise<{
  order: OrderRecord;
  trackingToken: string;
} | null> {
  const exec = await getRootExecutor();
  const row = await exec.queryOne<Record<string, unknown>>(
    `SELECT * FROM orders WHERE UPPER(order_number) = UPPER(?)`,
    [orderNumber.trim()]
  );
  if (!row) return null;
  const hydrated = await hydrateOrders(exec, [row]);
  return {
    order: hydrated[0],
    trackingToken: String(row.tracking_token),
  };
}

export async function getOrderByRazorpayOrderId(
  razorpayOrderId: string
): Promise<OrderRecord | null> {
  const exec = await getRootExecutor();
  const row = await exec.queryOne<Record<string, unknown>>(
    `SELECT * FROM orders WHERE razorpay_order_id = ?`,
    [razorpayOrderId]
  );
  if (!row) return null;
  const hydrated = await hydrateOrders(exec, [row]);
  return hydrated[0] ?? null;
}

export async function listAdminOrders(includeUnpaid = false): Promise<OrderRecord[]> {
  const exec = await getRootExecutor();
  const rows = includeUnpaid
    ? await exec.query<Record<string, unknown>>(
        `SELECT * FROM orders ORDER BY delivery_slot ASC, created_at DESC`
      )
    : await exec.query<Record<string, unknown>>(
        `SELECT * FROM orders
         WHERE (payment_status IN ('PAID', 'REFUNDED') OR payment_method = 'PAY_AT_PICKUP')
         ORDER BY delivery_slot ASC, created_at DESC`
      );
  return hydrateOrders(exec, rows);
}

export async function listAdminOrdersPaginated(params: {
  includeUnpaid?: boolean;
  search?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  page?: number;
  pageSize?: number;
}): Promise<PaginatedOrdersResponse> {
  const exec = await getRootExecutor();
  const pageSize = Math.max(1, Math.min(100, Math.floor(params.pageSize ?? 20)));
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const offset = (page - 1) * pageSize;

  const whereClauses: string[] = [];
  const queryParams: unknown[] = [];

  if (!params.includeUnpaid) {
    whereClauses.push(
      `(payment_status IN ('PAID', 'REFUNDED') OR payment_method = 'PAY_AT_PICKUP')`
    );
  }

  const normalizedStatus = (params.status ?? '').trim().toUpperCase();
  if (
    normalizedStatus &&
    ['AWAITING_PAYMENT', 'CONFIRMED', 'BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'].includes(
      normalizedStatus
    )
  ) {
    whereClauses.push(`fulfillment_status = ?`);
    queryParams.push(normalizedStatus);
  }

  if (params.search?.trim()) {
    whereClauses.push(
      `(LOWER(order_number) LIKE ? ESCAPE '!' OR LOWER(customer_name) LIKE ? ESCAPE '!' OR LOWER(customer_phone) LIKE ? ESCAPE '!' OR LOWER(customer_email) LIKE ? ESCAPE '!')`
    );
    const pattern = containing(params.search);
    queryParams.push(pattern, pattern, pattern, pattern);
  }

  const dateFrom = (params.dateFrom ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    whereClauses.push(`created_at >= ?`);
    queryParams.push(`${dateFrom}T00:00:00.000Z`);
  }

  const dateTo = (params.dateTo ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    whereClauses.push(`created_at <= ?`);
    queryParams.push(`${dateTo}T23:59:59.999Z`);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const runQueries = async () => {
    const countRow = await exec.queryOne<{ total: string | number }>(
      `SELECT COUNT(*) AS total FROM orders ${whereSql}`,
      queryParams
    );
    const total = Number(countRow?.total ?? 0);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    const orderRows = await exec.query<Record<string, unknown>>(
      `SELECT * FROM orders ${whereSql} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [...queryParams, pageSize, offset]
    );

    const summaryRow = await exec.queryOne<{
      active_count: string | number;
      paid_revenue: string | number | null;
    }>(
      `SELECT
         SUM(CASE WHEN fulfillment_status IN ('CONFIRMED', 'BAKING', 'OUT_FOR_DELIVERY') AND (payment_status = 'PAID' OR payment_method = 'PAY_AT_PICKUP') THEN 1 ELSE 0 END) AS active_count,
         SUM(CASE WHEN payment_status = 'PAID' THEN total_paise ELSE 0 END) AS paid_revenue
       FROM orders`
    );

    const unackRows = await exec.query<Record<string, unknown>>(
      `SELECT * FROM orders
       WHERE admin_acknowledged_at IS NULL
         AND fulfillment_status = 'CONFIRMED'
         AND (payment_status = 'PAID' OR payment_method = 'PAY_AT_PICKUP')
       ORDER BY created_at DESC
       LIMIT 50`
    );

    return { total, totalPages, orderRows, summaryRow, unackRows };
  };

  let queryResult;
  try {
    queryResult = await runQueries();
  } catch (err) {
    if (isMissingOrderAckColumnError(err)) {
      await selfHealOrderAckColumn();
      queryResult = await runQueries();
    } else {
      throw err;
    }
  }

  const [orders, unacknowledgedOrders] = await Promise.all([
    hydrateOrders(exec, queryResult.orderRows),
    hydrateOrders(exec, queryResult.unackRows),
  ]);

  return {
    orders,
    total: queryResult.total,
    page,
    pageSize,
    totalPages: queryResult.totalPages,
    summary: {
      activePaidCount: Number(queryResult.summaryRow?.active_count ?? 0),
      paidRevenuePaise: Number(queryResult.summaryRow?.paid_revenue ?? 0),
    },
    unacknowledgedOrders,
    unacknowledgedCount: unacknowledgedOrders.length,
  };
}

function isMissingOrderAckColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; message?: unknown };
  const code = typeof record.code === 'string' ? record.code : '';
  const msg = typeof record.message === 'string' ? record.message : '';
  return (
    (code === '42703' || /no such column|does not exist/i.test(msg)) &&
    /admin_acknowledged_at|payment_method/i.test(msg)
  );
}

async function selfHealOrderAckColumn(): Promise<void> {
  await ensureDbReady();
  if (isPostgres()) {
    const pool = await getPgPool(resolveDatabaseMode(process.env).connectionString!);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(84396408)');
      await client.query(
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'ONLINE'`
      );
      await client.query(
        `ALTER TABLE orders ADD COLUMN IF NOT EXISTS admin_acknowledged_at TIMESTAMPTZ`
      );
      await client.query(
        `UPDATE orders
         SET admin_acknowledged_at = updated_at
         WHERE admin_acknowledged_at IS NULL
           AND fulfillment_status IN ('BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`
      );
      await client.query(
        `CREATE INDEX IF NOT EXISTS idx_orders_unack ON orders(fulfillment_status, admin_acknowledged_at, created_at DESC)`
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
    return;
  }

  const sqlite = await getSqliteDb();
  ensureSqliteColumns(sqlite);
}

export async function listUnacknowledgedAdminOrders(): Promise<OrderRecord[]> {
  const exec = await getRootExecutor();
  const run = async () => {
    const rows = await exec.query<Record<string, unknown>>(
      `SELECT * FROM orders
       WHERE admin_acknowledged_at IS NULL
         AND fulfillment_status = 'CONFIRMED'
         AND (payment_status = 'PAID' OR payment_method = 'PAY_AT_PICKUP')
       ORDER BY created_at DESC
       LIMIT 50`
    );
    return hydrateOrders(exec, rows);
  };
  try {
    return await run();
  } catch (err) {
    if (isMissingOrderAckColumnError(err)) {
      await selfHealOrderAckColumn();
      return run();
    }
    throw err;
  }
}

export async function acknowledgeOrderForAdmin(orderId: string): Promise<OrderRecord | null> {
  const exec = await getRootExecutor();
  const nowIso = new Date().toISOString();
  const run = () =>
    exec.execute(
      `UPDATE orders
       SET admin_acknowledged_at = COALESCE(admin_acknowledged_at, ?),
           updated_at = ?
       WHERE id = ?`,
      [nowIso, nowIso, orderId]
    );
  try {
    await run();
  } catch (err) {
    if (isMissingOrderAckColumnError(err)) {
      await selfHealOrderAckColumn();
      await run();
    } else {
      throw err;
    }
  }
  return getOrderById(orderId);
}

export async function acknowledgeAllOrdersForAdmin(): Promise<number> {
  const exec = await getRootExecutor();
  const nowIso = new Date().toISOString();
  const run = () =>
    exec.execute(
      `UPDATE orders
       SET admin_acknowledged_at = ?,
           updated_at = ?
       WHERE admin_acknowledged_at IS NULL
         AND fulfillment_status = 'CONFIRMED'
         AND (payment_status = 'PAID' OR payment_method = 'PAY_AT_PICKUP')`,
      [nowIso, nowIso]
    );
  try {
    return (await run()).rowCount;
  } catch (err) {
    if (isMissingOrderAckColumnError(err)) {
      await selfHealOrderAckColumn();
      return (await run()).rowCount;
    }
    throw err;
  }
}

export async function markOrderPaidAtCounter(orderId: string): Promise<OrderRecord | null> {
  return withTransaction(async (tx) => {
    const existing = await tx.queryOne<{
      id: string;
      payment_status: string;
      payment_method: string;
    }>(`SELECT id, payment_status, payment_method FROM orders WHERE id = ? ${forUpdateClause()}`, [
      orderId,
    ]);
    if (!existing) return null;
    if (existing.payment_status === 'PAID') {
      return getOrderById(orderId);
    }
    const nowIso = new Date().toISOString();
    await tx.execute(
      `UPDATE orders
       SET payment_status = 'PAID',
           razorpay_payment_id = COALESCE(razorpay_payment_id, ?),
           admin_acknowledged_at = COALESCE(admin_acknowledged_at, ?),
           updated_at = ?
       WHERE id = ?`,
      [`counter_${crypto.randomBytes(6).toString('hex')}`, nowIso, nowIso, orderId]
    );
    const row = await tx.queryOne<Record<string, unknown>>(`SELECT * FROM orders WHERE id = ?`, [
      orderId,
    ]);
    if (!row) return null;
    const hydrated = await hydrateOrders(tx, [row]);
    return hydrated[0] ?? null;
  });
}

export async function updateOrderFulfillmentStatus(
  orderId: string,
  nextStatus: FulfillmentStatus
): Promise<OrderRecord | null> {
  const exec = await getRootExecutor();
  const nowIso = new Date().toISOString();
  await exec.execute(
    `UPDATE orders
     SET fulfillment_status = ?,
         admin_acknowledged_at = COALESCE(admin_acknowledged_at, ?),
         updated_at = ?
     WHERE id = ?`,
    [nextStatus, nowIso, nowIso, orderId]
  );
  return getOrderById(orderId);
}

export async function processRazorpayWebhookEvent(params: {
  eventId: string;
  eventType: string;
  rawPayloadJson: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
}): Promise<{
  deduplicated: boolean;
  updatedOrderNumber: string | null;
  catalogVersion: number | null;
}> {
  return withTransaction(async (tx) => {
    const existingEvent = await tx.queryOne<{ id: string }>(
      `SELECT id FROM webhook_events WHERE razorpay_event_id = ?`,
      [params.eventId]
    );

    if (existingEvent) {
      return { deduplicated: true, updatedOrderNumber: null, catalogVersion: null };
    }

    const nowIso = new Date().toISOString();
    const insertedEvent = await tx.execute(
      `INSERT INTO webhook_events (id, razorpay_event_id, event_type, payload_json, processed_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (razorpay_event_id) DO NOTHING`,
      [
        crypto.randomUUID(),
        params.eventId,
        params.eventType,
        params.rawPayloadJson,
        nowIso,
      ]
    );

    if (insertedEvent.rowCount === 0) {
      return { deduplicated: true, updatedOrderNumber: null, catalogVersion: null };
    }

    let updatedOrderNumber: string | null = null;
    let catalogVersion: number | null = null;

    if (params.eventType === 'order.paid' && params.razorpayOrderId) {
      const orderRow = await tx.queryOne<{
        id: string;
        order_number: string;
        payment_status: string;
      }>(
        `SELECT id, order_number, payment_status FROM orders WHERE razorpay_order_id = ?${forUpdateClause()}`,
        [params.razorpayOrderId]
      );

      if (orderRow && orderRow.payment_status === 'PENDING_PAYMENT') {
        const updateRes = await tx.execute(
          `UPDATE orders
           SET payment_status = 'PAID',
               fulfillment_status = 'CONFIRMED',
               razorpay_payment_id = COALESCE(?, razorpay_payment_id),
               updated_at = ?
           WHERE id = ? AND payment_status = 'PENDING_PAYMENT'`,
          [params.razorpayPaymentId ?? null, nowIso, orderRow.id]
        );

        if (updateRes.rowCount > 0) {
          updatedOrderNumber = orderRow.order_number;
          // Deterministic ORDER BY variant_id prevents lock-ordering deadlocks across concurrent paid orders
          const lineItems = await tx.query<{ variant_id: string | null; quantity: number }>(
            `SELECT variant_id, quantity FROM order_items WHERE order_id = ? ORDER BY variant_id ASC`,
            [orderRow.id]
          );

          let stockTouched = false;
          for (const item of lineItems) {
            if (item.variant_id) {
              await tx.execute(
                `UPDATE product_variants
                 SET stock_remaining = CASE
                   WHEN stock_remaining IS NULL THEN NULL
                   WHEN stock_remaining - ? < 0 THEN 0
                   ELSE stock_remaining - ?
                 END,
                 row_version = row_version + 1,
                 updated_at = ?
                 WHERE id = ?`,
                [item.quantity, item.quantity, nowIso, item.variant_id]
              );
              stockTouched = true;
            }
          }

          if (stockTouched) {
            catalogVersion = await incrementCatalogVersionTx(tx, nowIso);
          }
        }
      }
    } else if (params.eventType === 'payment.failed' && params.razorpayOrderId) {
      const orderRow = await tx.queryOne<{ id: string; order_number: string }>(
        `SELECT id, order_number FROM orders WHERE razorpay_order_id = ?${forUpdateClause()}`,
        [params.razorpayOrderId]
      );

      if (orderRow) {
        const res = await tx.execute(
          `UPDATE orders
           SET payment_status = 'FAILED', updated_at = ?
           WHERE id = ? AND payment_status = 'PENDING_PAYMENT'`,
          [nowIso, orderRow.id]
        );
        if (res.rowCount > 0) {
          updatedOrderNumber = orderRow.order_number;
        }
      }
    } else if (params.eventType === 'refund.processed') {
      const orderRow = params.razorpayOrderId
        ? await tx.queryOne<{ id: string; order_number: string }>(
            `SELECT id, order_number FROM orders WHERE razorpay_order_id = ?${forUpdateClause()}`,
            [params.razorpayOrderId]
          )
        : params.razorpayPaymentId
          ? await tx.queryOne<{ id: string; order_number: string }>(
              `SELECT id, order_number FROM orders WHERE razorpay_payment_id = ?${forUpdateClause()}`,
              [params.razorpayPaymentId]
            )
          : null;

      if (orderRow) {
        await tx.execute(
          `UPDATE orders
           SET payment_status = 'REFUNDED',
               fulfillment_status = 'CANCELLED',
               updated_at = ?
           WHERE id = ?`,
          [nowIso, orderRow.id]
        );
        updatedOrderNumber = orderRow.order_number;
      }
    }

    return { deduplicated: false, updatedOrderNumber, catalogVersion };
  });
}

export async function toggleProductAvailability(
  productId: string,
  isAvailable: boolean,
  expectedVersion?: number
): Promise<{ product: Product; catalogVersion: number } | null> {
  return withTransaction(async (tx) => {
    const existing = await tx.queryOne<Record<string, unknown>>(
      `SELECT * FROM products WHERE id = ?${forUpdateClause()}`,
      [productId]
    );
    if (!existing) return null;

    const currentRowVersion = Number(existing.row_version ?? 1);
    if (expectedVersion !== undefined && expectedVersion !== currentRowVersion) {
      throw new ConcurrencyConflictError(
        'Product availability was modified by another session. Reloaded latest status.',
        currentRowVersion
      );
    }

    const nowIso = new Date().toISOString();
    const nextRowVersion = currentRowVersion + 1;
    await tx.execute(
      `UPDATE products
       SET is_available = ?, row_version = ?, updated_at = ?
       WHERE id = ?`,
      [toSqlBool(isAvailable), nextRowVersion, nowIso, productId]
    );

    const catalogVersion = await incrementCatalogVersionTx(tx, nowIso);
    const variantRows = await tx.query<Record<string, unknown>>(
      `SELECT * FROM product_variants WHERE product_id = ? ORDER BY price_paise ASC`,
      [productId]
    );

    return {
      product: mapProductRow(
        {
          ...existing,
          is_available: toSqlBool(isAvailable),
          row_version: nextRowVersion,
          updated_at: nowIso,
        },
        variantRows.map(mapVariantRow)
      ),
      catalogVersion,
    };
  });
}

export async function updateVariantStock(
  variantId: string,
  stockRemaining: number | null,
  expectedVersion?: number
): Promise<{ variant: ProductVariant; catalogVersion: number } | null> {
  return withTransaction(async (tx) => {
    const existing = await tx.queryOne<Record<string, unknown>>(
      `SELECT * FROM product_variants WHERE id = ?${forUpdateClause()}`,
      [variantId]
    );
    if (!existing) return null;

    const currentRowVersion = Number(existing.row_version ?? 1);
    if (expectedVersion !== undefined && expectedVersion !== currentRowVersion) {
      throw new ConcurrencyConflictError(
        'Variant stock was modified by another session. Reloaded latest stock.',
        currentRowVersion
      );
    }

    const nowIso = new Date().toISOString();
    const nextRowVersion = currentRowVersion + 1;
    await tx.execute(
      `UPDATE product_variants
       SET stock_remaining = ?, row_version = ?, updated_at = ?
       WHERE id = ?`,
      [stockRemaining, nextRowVersion, nowIso, variantId]
    );

    const catalogVersion = await incrementCatalogVersionTx(tx, nowIso);
    return {
      variant: mapVariantRow({
        ...existing,
        stock_remaining: stockRemaining,
        row_version: nextRowVersion,
        updated_at: nowIso,
      }),
      catalogVersion,
    };
  });
}

export interface CreateProductInput {
  name: string;
  description: string;
  category: ProductCategory;
  imageUrl: string;
  isEgglessAvailable: boolean;
  isVegan: boolean;
  isGlutenFree: boolean;
  leadTimeHours: number;
  tastingNotes: string;
  variants: Array<{
    label: string;
    pricePaise: number;
    taxRateBps: number;
    stockRemaining: number | null;
  }>;
}

export async function createProduct(
  input: CreateProductInput
): Promise<{ product: Product; catalogVersion: number }> {
  const id = `prod-${crypto.randomUUID().slice(0, 8)}`;
  const slugBase = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const slug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();

  return withTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO products (
        id, slug, name, description, category, image_url,
        is_eggless_available, is_vegan, is_gluten_free,
        lead_time_hours, is_available, is_featured, tasting_notes, row_version, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        id,
        slug,
        input.name,
        input.description,
        input.category,
        input.imageUrl,
        toSqlBool(input.isEgglessAvailable),
        toSqlBool(input.isVegan),
        toSqlBool(input.isGlutenFree),
        input.leadTimeHours,
        toSqlBool(true),
        toSqlBool(false),
        input.tastingNotes,
        nowIso,
        nowIso,
      ]
    );

    for (const v of input.variants) {
      await tx.execute(
        `INSERT INTO product_variants (id, product_id, label, price_paise, tax_rate_bps, stock_remaining, row_version, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
        [
          `var-${crypto.randomUUID().slice(0, 8)}`,
          id,
          v.label,
          v.pricePaise,
          v.taxRateBps,
          v.stockRemaining,
          nowIso,
        ]
      );
    }

    const catalogVersion = await incrementCatalogVersionTx(tx, nowIso);
    const created = await getProductByIdTx(tx, id);
    if (!created) throw new Error('Failed to load newly created product.');
    return { product: created, catalogVersion };
  });
}

export async function deleteProduct(
  productId: string
): Promise<{ deleted: boolean; catalogVersion: number | null }> {
  return withTransaction(async (tx) => {
    const res = await tx.execute(`DELETE FROM products WHERE id = ?`, [productId]);
    if (res.rowCount === 0) {
      return { deleted: false, catalogVersion: null };
    }
    const catalogVersion = await incrementCatalogVersionTx(tx, new Date().toISOString());
    return { deleted: true, catalogVersion };
  });
}

export async function getAdminSetting(key: string): Promise<string | null> {
  const exec = await getRootExecutor();
  const row = await exec.queryOne<{ value: string }>(
    `SELECT value FROM admin_settings WHERE key = ?`,
    [key]
  );
  return row ? row.value : null;
}

export async function setAdminSettingIfMissing(key: string, value: string): Promise<boolean> {
  const exec = await getRootExecutor();
  const nowIso = new Date().toISOString();
  const res = await exec.execute(
    `INSERT INTO admin_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT (key) DO NOTHING`,
    [key, value, nowIso]
  );
  return res.rowCount > 0;
}

export async function upsertAdminSetting(key: string, value: string): Promise<void> {
  const exec = await getRootExecutor();
  const nowIso = new Date().toISOString();
  await exec.execute(
    `INSERT INTO admin_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
    [key, value, nowIso]
  );
}

export async function createAdminSessionRecord(
  tokenHash: string,
  expiresAtIso: string
): Promise<void> {
  const exec = await getRootExecutor();
  const nowIso = new Date().toISOString();
  await exec.execute(`DELETE FROM admin_sessions WHERE expires_at <= ?`, [nowIso]);
  await exec.execute(
    `INSERT INTO admin_sessions (token_hash, created_at, expires_at)
     VALUES (?, ?, ?)
     ON CONFLICT (token_hash) DO UPDATE SET expires_at = EXCLUDED.expires_at`,
    [tokenHash, nowIso, expiresAtIso]
  );
}

export async function hasValidAdminSession(tokenHash: string): Promise<boolean> {
  const exec = await getRootExecutor();
  const nowIso = new Date().toISOString();
  const row = await exec.queryOne<{ token_hash: string }>(
    `SELECT token_hash FROM admin_sessions WHERE token_hash = ? AND expires_at > ?`,
    [tokenHash, nowIso]
  );
  return Boolean(row);
}

export async function deleteAdminSessionRecord(tokenHash: string): Promise<void> {
  const exec = await getRootExecutor();
  await exec.execute(`DELETE FROM admin_sessions WHERE token_hash = ?`, [tokenHash]);
}

// ---------------------------------------------------------------------------
// SHOP PHOTO UPDATE, STORE CONFIG, RATE LIMITS, AUDIT LOGS & BULK INQUIRIES
// ---------------------------------------------------------------------------

export async function updateProductImage(
  productId: string,
  imageUrl: string,
  expectedVersion?: number
): Promise<{ product: Product; catalogVersion: number } | null> {
  return withTransaction(async (tx) => {
    const existing = await tx.queryOne<{ id: string; row_version: number }>(
      `SELECT id, row_version FROM products WHERE id = ? ${forUpdateClause()}`,
      [productId]
    );
    if (!existing) return null;
    const currentVersion = Number(existing.row_version ?? 1);
    if (expectedVersion !== undefined && expectedVersion !== currentVersion) {
      throw new ConcurrencyConflictError(
        'This menu item was modified in another session. Refresh and try again.',
        currentVersion
      );
    }
    const nowIso = new Date().toISOString();
    await tx.execute(
      `UPDATE products SET image_url = ?, row_version = ?, updated_at = ? WHERE id = ?`,
      [imageUrl, currentVersion + 1, nowIso, productId]
    );
    const catalogVersion = await incrementCatalogVersionTx(tx, nowIso);
    const product = await getProductByIdTx(tx, productId);
    if (!product) return null;
    return { product, catalogVersion };
  });
}

function normalizeStoreConfig(raw: Partial<StoreConfig> | null): StoreConfig {
  const isOpen = typeof raw?.isOpen === 'boolean' ? raw.isOpen : DEFAULT_STORE_CONFIG.isOpen;
  const closedMessage =
    typeof raw?.closedMessage === 'string' && raw.closedMessage.trim()
      ? raw.closedMessage.trim().slice(0, 240)
      : DEFAULT_STORE_CONFIG.closedMessage;
  const deliveryFeePaise =
    typeof raw?.deliveryFeePaise === 'number' &&
    Number.isInteger(raw.deliveryFeePaise) &&
    raw.deliveryFeePaise >= 0 &&
    raw.deliveryFeePaise <= 50000
      ? raw.deliveryFeePaise
      : DEFAULT_STORE_CONFIG.deliveryFeePaise;
  const freeDeliveryThresholdPaise =
    typeof raw?.freeDeliveryThresholdPaise === 'number' &&
    Number.isInteger(raw.freeDeliveryThresholdPaise) &&
    raw.freeDeliveryThresholdPaise >= 0 &&
    raw.freeDeliveryThresholdPaise <= 1000000
      ? raw.freeDeliveryThresholdPaise
      : DEFAULT_STORE_CONFIG.freeDeliveryThresholdPaise;

  const promoCodes: PromoRule[] = Array.isArray(raw?.promoCodes)
    ? raw.promoCodes
        .filter(
          (p): p is PromoRule =>
            Boolean(p) &&
            typeof p.code === 'string' &&
            /^[A-Z0-9_-]{3,20}$/i.test(p.code.trim()) &&
            (p.type === 'PERCENT' || p.type === 'FLAT') &&
            Number.isFinite(p.value) &&
            p.value > 0 &&
            Number.isFinite(p.minSubtotalPaise) &&
            p.minSubtotalPaise >= 0
        )
        .slice(0, 12)
        .map((p) => {
          const code = p.code.trim().toUpperCase();
          const type = p.type;
          const value =
            type === 'PERCENT'
              ? Math.max(1, Math.min(80, Math.round(p.value)))
              : Math.max(100, Math.min(200000, Math.round(p.value)));
          const minSubtotalPaise = Math.max(0, Math.min(1000000, Math.round(p.minSubtotalPaise)));
          const maxDiscountPaise =
            type === 'PERCENT' && Number.isFinite(p.maxDiscountPaise) && Number(p.maxDiscountPaise) > 0
              ? Math.round(Number(p.maxDiscountPaise))
              : undefined;
          const applicableCategories = Array.isArray(p.applicableCategories)
            ? p.applicableCategories.filter(
                (c): c is ProductCategory =>
                  typeof c === 'string' &&
                  ['cool_cakes', 'cakes', 'pastries', 'puffs', 'breads', 'biscuits', 'snacks'].includes(c)
              )
            : undefined;
          const applicableWeightTokens = Array.isArray(p.applicableWeightTokens)
            ? p.applicableWeightTokens
                .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
                .map((w) => w.trim().slice(0, 24))
                .slice(0, 8)
            : undefined;
          const applicableProductIds = Array.isArray(p.applicableProductIds)
            ? p.applicableProductIds
                .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
                .map((id) => id.trim().slice(0, 80))
                .slice(0, 30)
            : undefined;
          return {
            code,
            type,
            value,
            maxDiscountPaise,
            minSubtotalPaise,
            label:
              cleanText(p.label, { max: 120 }) ||
              (type === 'PERCENT'
                ? `${value}% off on orders ₹${Math.round(minSubtotalPaise / 100)}+`
                : `Flat ₹${Math.round(value / 100)} off on orders ₹${Math.round(minSubtotalPaise / 100)}+`),
            active: p.active !== false,
            ...(applicableCategories && applicableCategories.length > 0
              ? { applicableCategories }
              : {}),
            ...(applicableWeightTokens && applicableWeightTokens.length > 0
              ? { applicableWeightTokens }
              : {}),
            ...(applicableProductIds && applicableProductIds.length > 0
              ? { applicableProductIds }
              : {}),
          };
        })
    : DEFAULT_STORE_CONFIG.promoCodes;

  const rawQrCode =
    typeof raw?.defaultQrPromoCode === 'string'
      ? raw.defaultQrPromoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '')
      : '';
  const defaultQrPromoCode =
    rawQrCode && promoCodes.some((p) => p.code === rawQrCode)
      ? rawQrCode
      : (DEFAULT_STORE_CONFIG.defaultQrPromoCode &&
          promoCodes.some((p) => p.code === DEFAULT_STORE_CONFIG.defaultQrPromoCode)
            ? DEFAULT_STORE_CONFIG.defaultQrPromoCode
            : promoCodes.find((p) => p.active !== false)?.code);

  return {
    isOpen,
    closedMessage,
    deliveryFeePaise,
    freeDeliveryThresholdPaise,
    promoCodes,
    defaultQrPromoCode,
    updatedAt: raw?.updatedAt,
  };
}

export async function getStoreConfig(): Promise<StoreConfig> {
  const exec = await getRootExecutor();
  const row = await exec.queryOne<{ value: string; updated_at: string }>(
    `SELECT value, updated_at FROM admin_settings WHERE key = ?`,
    ['store_config_json']
  );
  if (!row) return { ...DEFAULT_STORE_CONFIG };
  try {
    const parsed = JSON.parse(row.value) as Partial<StoreConfig>;
    return normalizeStoreConfig({ ...parsed, updatedAt: toIsoString(row.updated_at) });
  } catch {
    return { ...DEFAULT_STORE_CONFIG };
  }
}

export async function updateStoreConfig(
  patch: Partial<StoreConfig>
): Promise<{ config: StoreConfig; catalogVersion: number }> {
  return withTransaction(async (tx) => {
    const existingRow = await tx.queryOne<{ value: string }>(
      `SELECT value FROM admin_settings WHERE key = ? ${forUpdateClause()}`,
      ['store_config_json']
    );
    let current = DEFAULT_STORE_CONFIG;
    if (existingRow) {
      try {
        current = normalizeStoreConfig(JSON.parse(existingRow.value) as Partial<StoreConfig>);
      } catch {
        current = DEFAULT_STORE_CONFIG;
      }
    }
    const nowIso = new Date().toISOString();
    const next = normalizeStoreConfig({
      isOpen: patch.isOpen ?? current.isOpen,
      closedMessage: patch.closedMessage ?? current.closedMessage,
      deliveryFeePaise: patch.deliveryFeePaise ?? current.deliveryFeePaise,
      freeDeliveryThresholdPaise:
        patch.freeDeliveryThresholdPaise ?? current.freeDeliveryThresholdPaise,
      promoCodes: patch.promoCodes ?? current.promoCodes,
      defaultQrPromoCode: patch.defaultQrPromoCode ?? current.defaultQrPromoCode,
      updatedAt: nowIso,
    });
    await tx.execute(
      `INSERT INTO admin_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      ['store_config_json', JSON.stringify(next), nowIso]
    );
    const catalogVersion = await incrementCatalogVersionTx(tx, nowIso);
    return { config: next, catalogVersion };
  });
}

export async function consumeRateLimit(params: {
  bucketKey: string;
  maxRequests: number;
  windowMs: number;
  peekOnly?: boolean;
}): Promise<{
  allowed: boolean;
  /** Tries in this window, with this one. */
  count: number;
  remaining: number;
  resetAt: number;
  retryAfterSec: number;
}> {
  const exec = await getRootExecutor();
  const now = Date.now();
  // One statement, so tries that arrive together are all counted, whichever server instance they reach.
  const row = params.peekOnly
    ? await exec.queryOne<{ count: string | number; reset_at: string | number }>(
        `SELECT count, reset_at FROM rate_limits WHERE bucket_key = ? AND reset_at > ?`,
        [params.bucketKey, now]
      )
    : await exec.queryOne<{ count: string | number; reset_at: string | number }>(
        `INSERT INTO rate_limits (bucket_key, count, reset_at)
         VALUES (?, 1, ?)
         ON CONFLICT (bucket_key) DO UPDATE SET
           count = CASE WHEN rate_limits.reset_at > ? THEN rate_limits.count + 1 ELSE 1 END,
           reset_at = CASE WHEN rate_limits.reset_at > ? THEN rate_limits.reset_at ELSE EXCLUDED.reset_at END
         RETURNING count, reset_at`,
        [params.bucketKey, now + params.windowMs, now, now]
      );
  const count = Number(row?.count ?? 0);
  const resetAt = Number(row?.reset_at ?? now + params.windowMs);
  const allowed = params.peekOnly ? count < params.maxRequests : count <= params.maxRequests;
  return {
    allowed,
    count,
    remaining: Math.max(0, params.maxRequests - count),
    resetAt,
    retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((resetAt - now) / 1000)),
  };
}

export async function resetRateLimit(bucketKey: string): Promise<void> {
  const exec = await getRootExecutor();
  await exec.execute(`DELETE FROM rate_limits WHERE bucket_key = ?`, [bucketKey]);
}

export async function logAdminAudit(params: {
  action: string;
  target?: string;
  actorIpHash?: string;
  details?: string;
}): Promise<void> {
  const exec = await getRootExecutor();
  await exec.execute(
    `INSERT INTO admin_audit_logs (id, action, target, actor_ip_hash, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      crypto.randomUUID(),
      params.action.slice(0, 64),
      (params.target ?? '').slice(0, 120),
      (params.actorIpHash ?? '').slice(0, 32),
      (params.details ?? '').slice(0, 400),
      new Date().toISOString(),
    ]
  );
}

export async function listAdminAuditLogs(limit = 60): Promise<AdminAuditLogEntry[]> {
  const exec = await getRootExecutor();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = await exec.query<Record<string, unknown>>(
    `SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT ?`,
    [safeLimit]
  );
  return rows.map((row) => ({
    id: String(row.id),
    action: String(row.action),
    target: String(row.target ?? ''),
    actorIpHash: String(row.actor_ip_hash ?? ''),
    details: String(row.details ?? ''),
    createdAt: toIsoString(row.created_at),
  }));
}

export async function createBulkInquiry(input: {
  customerName: string;
  customerPhone: string;
  occasion: string;
  eventDate: string;
  weightKg: string;
  egglessRequired: boolean;
  notes: string;
}): Promise<BulkInquiryRecord> {
  const exec = await getRootExecutor();
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  await exec.execute(
    `INSERT INTO bulk_inquiries (
       id, customer_name, customer_phone, occasion, event_date, weight_kg, eggless_required, notes, status, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?)`,
    [
      id,
      input.customerName,
      input.customerPhone,
      input.occasion,
      input.eventDate,
      input.weightKg,
      toSqlBool(input.egglessRequired),
      input.notes,
      nowIso,
      nowIso,
    ]
  );
  return {
    id,
    ...input,
    status: 'NEW',
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function listBulkInquiries(limit = 50): Promise<BulkInquiryRecord[]> {
  const exec = await getRootExecutor();
  const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
  const rows = await exec.query<Record<string, unknown>>(
    `SELECT * FROM bulk_inquiries ORDER BY created_at DESC LIMIT ?`,
    [safeLimit]
  );
  return rows.map((row) => ({
    id: String(row.id),
    customerName: String(row.customer_name),
    customerPhone: String(row.customer_phone),
    occasion: String(row.occasion),
    eventDate: String(row.event_date),
    weightKg: String(row.weight_kg),
    egglessRequired: toBool(row.eggless_required),
    notes: String(row.notes ?? ''),
    status: row.status as InquiryStatus,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  }));
}

export async function updateBulkInquiryStatus(
  id: string,
  status: InquiryStatus
): Promise<BulkInquiryRecord | null> {
  const exec = await getRootExecutor();
  const nowIso = new Date().toISOString();
  const res = await exec.execute(
    `UPDATE bulk_inquiries SET status = ?, updated_at = ? WHERE id = ?`,
    [status, nowIso, id]
  );
  if (res.rowCount === 0) return null;
  const row = await exec.queryOne<Record<string, unknown>>(
    `SELECT * FROM bulk_inquiries WHERE id = ?`,
    [id]
  );
  if (!row) return null;
  return {
    id: String(row.id),
    customerName: String(row.customer_name),
    customerPhone: String(row.customer_phone),
    occasion: String(row.occasion),
    eventDate: String(row.event_date),
    weightKg: String(row.weight_kg),
    egglessRequired: toBool(row.eggless_required),
    notes: String(row.notes ?? ''),
    status: row.status as InquiryStatus,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}
