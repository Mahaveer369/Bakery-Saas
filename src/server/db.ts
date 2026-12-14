import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { computeAdjustedPricePaise, GST_RATE_BPS } from '../lib/pricing.js';
import type {
  DeliveryAddress,
  FulfillmentStatus,
  FulfillmentType,
  OrderItemSnapshot,
  OrderRecord,
  PaymentStatus,
  PriceAuditLogEntry,
  Product,
  ProductCategory,
  ProductVariant,
} from '../lib/types.js';
import { FULL_PDF_MENU } from './menuSeed.js';
import {
  type DatabaseMode,
  resolveDatabaseMode,
  resolvePostgresPoolConfig,
  toPgPlaceholders,
} from './sqlDialect.js';

const CATALOG_SEED_VERSION = 'gurukrupa-chirala-v3';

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
  instance.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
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

async function withTransaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
  await ensureDbReady();
  if (activeMode === 'postgres') {
    const resolved = resolveDatabaseMode(process.env);
    const pool = await getPgPool(resolved.connectionString!);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(makePgExecutor(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      client.release();
    }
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
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS product_variants (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
    tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 2800),
    stock_remaining INTEGER CHECK (stock_remaining IS NULL OR stock_remaining >= 0),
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
  `CREATE INDEX IF NOT EXISTS idx_products_category ON products(category)`,
  `CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants(product_id)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_payment_slot ON orders(payment_status, delivery_slot)`,
  `CREATE INDEX IF NOT EXISTS idx_orders_order_number_upper ON orders(UPPER(order_number))`,
  `CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id)`,
  `CREATE INDEX IF NOT EXISTS idx_price_audit_logs_changed_at ON price_audit_logs(changed_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON admin_sessions(expires_at)`,
];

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
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS product_variants (
    id TEXT PRIMARY KEY,
    product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    label TEXT NOT NULL,
    price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
    tax_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 2800),
    stock_remaining INTEGER,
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

  CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
  CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants(product_id);
  CREATE INDEX IF NOT EXISTS idx_orders_payment_slot ON orders(payment_status, delivery_slot);
  CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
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

export async function ensureDbReady(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const resolved = resolveDatabaseMode(process.env);
    activeMode = resolved.mode;

    if (resolved.mode === 'postgres') {
      const pool = await getPgPool(resolved.connectionString!);

      // Fast path: 1 lightweight read skips DDL + advisory lock on every cold start after initial seed
      try {
        const check = await pool.query<{ value: string }>(
          `SELECT value FROM admin_settings WHERE key = 'catalog_seed_version' LIMIT 1`
        );
        if (check.rows[0]?.value === CATALOG_SEED_VERSION) {
          return;
        }
      } catch {
        // Fresh database without tables yet -> proceed to atomic schema bootstrap below
      }

      const client = await pool.connect();
      try {
        // Use transaction-scoped pg_advisory_xact_lock inside BEGIN/COMMIT so it is 100% compatible
        // with Supabase Supavisor Transaction Pooler (port 6543) and auto-releases on commit/rollback.
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(84396408)');
        await client.query(POSTGRES_SCHEMA_STATEMENTS.join(';\n'));
        await seedCatalogAndOptionalDemoOrders(makePgExecutor(client));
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
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      await seedCatalogAndOptionalDemoOrders(makeSqliteExecutor(sqlite));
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

export async function checkDatabaseHealth(): Promise<{
  ok: boolean;
  database: DatabaseMode;
  catalogItems: number;
}> {
  const exec = await getRootExecutor();
  const row = await exec.queryOne<{ count: string | number }>(
    `SELECT COUNT(*) AS count FROM products`
  );
  return {
    ok: true,
    database: activeMode ?? 'sqlite',
    catalogItems: Number(row?.count ?? 0),
  };
}

export async function pingDatabase(): Promise<{
  ok: boolean;
  database: DatabaseMode;
  latencyMs: number;
  catalogVersion: number;
}> {
  const startedAt = Date.now();
  const exec = await getRootExecutor();
  await exec.queryOne<{ alive: number }>(`SELECT 1 AS alive`);
  const versionRow = await exec.queryOne<{ value: string }>(
    `SELECT value FROM admin_settings WHERE key = ?`,
    ['catalog_version']
  );
  const parsedVersion = Number(versionRow?.value ?? '1');
  return {
    ok: true,
    database: activeMode ?? 'sqlite',
    latencyMs: Math.max(0, Date.now() - startedAt),
    catalogVersion: Number.isFinite(parsedVersion) && parsedVersion > 0 ? parsedVersion : 1,
  };
}

export async function getCatalogVersion(): Promise<number> {
  const val = await getAdminSetting('catalog_version');
  const parsed = Number(val ?? '1');
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export async function bumpCatalogVersion(): Promise<number> {
  return withTransaction(async (tx) => {
    const existing = await tx.queryOne<{ value: string }>(
      `SELECT value FROM admin_settings WHERE key = ?`,
      ['catalog_version']
    );
    const next = (Number(existing?.value ?? '1') || 1) + 1;
    const nowIso = new Date().toISOString();
    await tx.execute(
      `INSERT INTO admin_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      ['catalog_version', String(next), nowIso]
    );
    return next;
  });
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
    variants,
  };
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
      '(LOWER(name) LIKE ? OR LOWER(description) LIKE ? OR LOWER(tasting_notes) LIKE ?)'
    );
    const q = `%${filters.search.trim().toLowerCase()}%`;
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
    const productId = String(v.product_id);
    const list = variantsByProduct.get(productId) ?? [];
    list.push({
      id: String(v.id),
      productId,
      label: String(v.label),
      pricePaise: Number(v.price_paise),
      taxRateBps: Number(v.tax_rate_bps ?? GST_RATE_BPS),
      stockRemaining: v.stock_remaining === null ? null : Number(v.stock_remaining),
      updatedAt: toIsoString(v.updated_at),
    });
    variantsByProduct.set(productId, list);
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
      v.stock_remaining AS v_stock_remaining, v.updated_at AS v_updated_at,
      p.id AS p_id, p.slug AS p_slug, p.name AS p_name, p.description AS p_description,
      p.category AS p_category, p.image_url AS p_image_url,
      p.is_eggless_available AS p_eggless, p.is_vegan AS p_vegan,
      p.is_gluten_free AS p_gf, p.lead_time_hours AS p_lead,
      p.is_available AS p_avail, p.is_featured AS p_featured, p.tasting_notes AS p_notes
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
    },
  };
}

export async function updateVariantPricing(params: {
  variantId: string;
  pricePaise?: number;
  taxRateBps?: number;
  stockRemaining?: number | null;
  reason?: string;
}): Promise<{
  variant: ProductVariant;
  productName: string;
  changed: boolean;
} | null> {
  const existing = await getVariantWithProduct(params.variantId);
  if (!existing) return null;

  const nextPrice = params.pricePaise ?? existing.variant.pricePaise;
  const nextTax = params.taxRateBps ?? existing.variant.taxRateBps;
  const nextStock =
    params.stockRemaining !== undefined ? params.stockRemaining : existing.variant.stockRemaining;
  const nowIso = new Date().toISOString();

  const priceOrTaxChanged =
    nextPrice !== existing.variant.pricePaise || nextTax !== existing.variant.taxRateBps;

  await withTransaction(async (tx) => {
    await tx.execute(
      `UPDATE product_variants
       SET price_paise = ?, tax_rate_bps = ?, stock_remaining = ?, updated_at = ?
       WHERE id = ?`,
      [nextPrice, nextTax, nextStock, nowIso, params.variantId]
    );

    if (priceOrTaxChanged) {
      await tx.execute(
        `INSERT INTO price_audit_logs (
          id, variant_id, product_name, variant_label,
          old_price_paise, new_price_paise, old_tax_rate_bps, new_tax_rate_bps,
          reason, changed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomUUID(),
          params.variantId,
          existing.product.name,
          existing.variant.label,
          existing.variant.pricePaise,
          nextPrice,
          existing.variant.taxRateBps,
          nextTax,
          (params.reason ?? 'Admin rate card update').slice(0, 120),
          nowIso,
        ]
      );
    }
  });

  const updated = await getVariantWithProduct(params.variantId);
  if (!updated) return null;
  return {
    variant: updated.variant,
    productName: updated.product.name,
    changed: priceOrTaxChanged || nextStock !== existing.variant.stockRemaining,
  };
}

export async function bulkAdjustCategoryPricing(params: {
  category: 'all' | ProductCategory;
  mode: 'percent' | 'flat_rupees';
  amount: number;
  roundToNearestRupee: number;
  reason?: string;
}): Promise<{ updatedCount: number; updatedVariantIds: string[] }> {
  const nowIso = new Date().toISOString();
  const updatedVariantIds: string[] = [];
  const defaultReason =
    params.mode === 'percent'
      ? `Bulk ${params.amount >= 0 ? '+' : ''}${params.amount}% (${params.category})`
      : `Bulk ${params.amount >= 0 ? '+₹' : '-₹'}${Math.abs(params.amount)} (${params.category})`;
  const reason = (params.reason?.trim() || defaultReason).slice(0, 120);

  await withTransaction(async (tx) => {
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
             FROM product_variants v INNER JOIN products p ON p.id = v.product_id`
          )
        : await tx.query<{
            id: string;
            label: string;
            price_paise: number;
            tax_rate_bps: number;
            product_name: string;
          }>(
            `SELECT v.id, v.label, v.price_paise, v.tax_rate_bps, p.name AS product_name
             FROM product_variants v INNER JOIN products p ON p.id = v.product_id
             WHERE p.category = ?`,
            [params.category]
          );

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
          `UPDATE product_variants SET price_paise = ?, updated_at = ? WHERE id = ?`,
          [nextPrice, nowIso, row.id]
        );
        await tx.execute(
          `INSERT INTO price_audit_logs (
            id, variant_id, product_name, variant_label,
            old_price_paise, new_price_paise, old_tax_rate_bps, new_tax_rate_bps,
            reason, changed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            crypto.randomUUID(),
            row.id,
            row.product_name,
            row.label,
            currentPaise,
            nextPrice,
            Number(row.tax_rate_bps),
            Number(row.tax_rate_bps),
            reason,
            nowIso,
          ]
        );
        updatedVariantIds.push(row.id);
      }
    }
  });

  return { updatedCount: updatedVariantIds.length, updatedVariantIds };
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
    const existing = await tx.queryOne<{ value: string }>(
      `SELECT value FROM admin_settings WHERE key = ?`,
      [seqKey]
    );

    const countRow = await tx.queryOne<{ count: string | number }>(
      `SELECT COUNT(*) AS count FROM orders WHERE order_number LIKE ?`,
      [`BAK-${year}-%`]
    );
    const minFromOrders = 40 + Number(countRow?.count ?? 0);
    const prevSeq = Number(existing?.value ?? '0') || 0;
    const nextSeq = Math.max(prevSeq, minFromOrders) + 1;
    const nowIso = new Date().toISOString();

    await tx.execute(
      `INSERT INTO admin_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
      [seqKey, String(nextSeq), nowIso]
    );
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
  deliveryAddress: DeliveryAddress | null;
  deliverySlot: string;
  promoCode: string | null;
  discountPaise: number;
  subtotalPaise: number;
  taxPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
  razorpayOrderId: string;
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

  await withTransaction(async (tx) => {
    await tx.execute(
      `
      INSERT INTO orders (
        id, order_number, tracking_token, customer_name, customer_email, customer_phone,
        fulfillment_type, delivery_address_json, delivery_slot, promo_code,
        discount_paise, subtotal_paise, tax_paise, delivery_fee_paise, total_paise,
        razorpay_order_id, razorpay_payment_id, payment_status, fulfillment_status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'PENDING_PAYMENT', 'AWAITING_PAYMENT', ?, ?)
      `,
      [
        orderId,
        input.orderNumber,
        input.trackingToken,
        input.customerName,
        input.customerEmail,
        input.customerPhone,
        input.fulfillmentType,
        input.deliveryAddress ? JSON.stringify(input.deliveryAddress) : null,
        input.deliverySlot,
        input.promoCode,
        input.discountPaise,
        input.subtotalPaise,
        input.taxPaise,
        input.deliveryFeePaise,
        input.totalPaise,
        input.razorpayOrderId,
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
         WHERE payment_status IN ('PAID', 'REFUNDED')
         ORDER BY delivery_slot ASC, created_at DESC`
      );
  return hydrateOrders(exec, rows);
}

export async function updateOrderFulfillmentStatus(
  orderId: string,
  nextStatus: FulfillmentStatus
): Promise<OrderRecord | null> {
  const exec = await getRootExecutor();
  const nowIso = new Date().toISOString();
  await exec.execute(`UPDATE orders SET fulfillment_status = ?, updated_at = ? WHERE id = ?`, [
    nextStatus,
    nowIso,
    orderId,
  ]);
  return getOrderById(orderId);
}

export async function processRazorpayWebhookEvent(params: {
  eventId: string;
  eventType: string;
  rawPayloadJson: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
}): Promise<{ deduplicated: boolean; updatedOrderNumber: string | null }> {
  return withTransaction(async (tx) => {
    const existingEvent = await tx.queryOne<{ id: string }>(
      `SELECT id FROM webhook_events WHERE razorpay_event_id = ?`,
      [params.eventId]
    );

    if (existingEvent) {
      return { deduplicated: true, updatedOrderNumber: null };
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
      return { deduplicated: true, updatedOrderNumber: null };
    }

    let updatedOrderNumber: string | null = null;

    if (params.eventType === 'order.paid' && params.razorpayOrderId) {
      const orderRow = await tx.queryOne<{
        id: string;
        order_number: string;
        payment_status: string;
      }>(`SELECT id, order_number, payment_status FROM orders WHERE razorpay_order_id = ?`, [
        params.razorpayOrderId,
      ]);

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
          const lineItems = await tx.query<{ variant_id: string | null; quantity: number }>(
            `SELECT variant_id, quantity FROM order_items WHERE order_id = ?`,
            [orderRow.id]
          );

          for (const item of lineItems) {
            if (item.variant_id) {
              await tx.execute(
                `UPDATE product_variants
                 SET stock_remaining = CASE
                   WHEN stock_remaining IS NULL THEN NULL
                   WHEN stock_remaining - ? < 0 THEN 0
                   ELSE stock_remaining - ?
                 END
                 WHERE id = ?`,
                [item.quantity, item.quantity, item.variant_id]
              );
            }
          }
        }
      }
    } else if (params.eventType === 'payment.failed' && params.razorpayOrderId) {
      const orderRow = await tx.queryOne<{ id: string; order_number: string }>(
        `SELECT id, order_number FROM orders WHERE razorpay_order_id = ?`,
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
            `SELECT id, order_number FROM orders WHERE razorpay_order_id = ?`,
            [params.razorpayOrderId]
          )
        : params.razorpayPaymentId
          ? await tx.queryOne<{ id: string; order_number: string }>(
              `SELECT id, order_number FROM orders WHERE razorpay_payment_id = ?`,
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

    return { deduplicated: false, updatedOrderNumber };
  });
}

export async function toggleProductAvailability(
  productId: string,
  isAvailable: boolean
): Promise<Product | null> {
  const exec = await getRootExecutor();
  const res = await exec.execute(`UPDATE products SET is_available = ? WHERE id = ?`, [
    toSqlBool(isAvailable),
    productId,
  ]);
  if (res.rowCount === 0) return null;
  const all = await listProducts({ includeUnavailable: true });
  return all.find((p) => p.id === productId) ?? null;
}

export async function updateVariantStock(
  variantId: string,
  stockRemaining: number | null
): Promise<boolean> {
  const exec = await getRootExecutor();
  const res = await exec.execute(
    `UPDATE product_variants SET stock_remaining = ?, updated_at = ? WHERE id = ?`,
    [stockRemaining, new Date().toISOString(), variantId]
  );
  return res.rowCount > 0;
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

export async function createProduct(input: CreateProductInput): Promise<Product> {
  const id = `prod-${crypto.randomUUID().slice(0, 8)}`;
  const slugBase = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const slug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();

  await withTransaction(async (tx) => {
    await tx.execute(
      `INSERT INTO products (
        id, slug, name, description, category, image_url,
        is_eggless_available, is_vegan, is_gluten_free,
        lead_time_hours, is_available, is_featured, tasting_notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
      ]
    );

    for (const v of input.variants) {
      await tx.execute(
        `INSERT INTO product_variants (id, product_id, label, price_paise, tax_rate_bps, stock_remaining, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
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
  });

  const all = await listProducts({ includeUnavailable: true });
  const created = all.find((p) => p.id === id);
  if (!created) throw new Error('Failed to load newly created product.');
  return created;
}

export async function deleteProduct(productId: string): Promise<boolean> {
  const exec = await getRootExecutor();
  const res = await exec.execute(`DELETE FROM products WHERE id = ?`, [productId]);
  return res.rowCount > 0;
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
