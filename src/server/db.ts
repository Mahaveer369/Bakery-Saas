import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { computeAdjustedPricePaise, GST_RATE_BPS } from '../lib/pricing.ts';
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
} from '../lib/types.ts';
import { FULL_PDF_MENU } from './menuSeed.ts';

const DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.cwd(), process.env.SQLITE_DB_PATH)
  : path.resolve(process.cwd(), 'data', 'bakery.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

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
`);

function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore if already rolled back
    }
    throw error;
  }
}

function migrateLegacySchemaIfNeeded(): void {
  // Check if an older DB lacks the expanded categories or tax_rate_bps column
  const variantCols = db.prepare(`PRAGMA table_info(product_variants)`).all() as Array<{
    name: string;
  }>;
  const hasTaxRate = variantCols.some((c) => c.name === 'tax_rate_bps');
  const productSchemaRow = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'products'`)
    .get() as { sql?: string } | undefined;
  const hasExpandedCategories = Boolean(productSchemaRow?.sql?.includes('cool_cakes'));

  if (!hasTaxRate || !hasExpandedCategories) {
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      runInTransaction(() => {
        db.exec(`
          DROP TABLE IF EXISTS order_items;
          DROP TABLE IF EXISTS orders;
          DROP TABLE IF EXISTS product_variants;
          DROP TABLE IF EXISTS products;
        `);
        db.exec(`
          CREATE TABLE products (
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
          CREATE TABLE product_variants (
            id TEXT PRIMARY KEY,
            product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            label TEXT NOT NULL,
            price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
            tax_rate_bps INTEGER NOT NULL DEFAULT 500 CHECK (tax_rate_bps >= 0 AND tax_rate_bps <= 2800),
            stock_remaining INTEGER,
            updated_at TEXT NOT NULL DEFAULT ''
          );
          CREATE TABLE orders (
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
          CREATE TABLE order_items (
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
        `);
      });
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
}

migrateLegacySchemaIfNeeded();

function seedFullMenuAndOrders(): void {
  const catalogSeedVersion = getAdminSetting('catalog_seed_version');
  const productCountRow = db.prepare('SELECT COUNT(*) as count FROM products').get() as {
    count: number;
  };

  if (productCountRow.count === 0 || catalogSeedVersion !== 'gurukrupa-chirala-v3') {
    const nowIso = new Date().toISOString();
    const insertProduct = db.prepare(`
      INSERT OR REPLACE INTO products (
        id, slug, name, description, category, image_url,
        is_eggless_available, is_vegan, is_gluten_free,
        lead_time_hours, is_available, is_featured, tasting_notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);
    const insertVariant = db.prepare(`
      INSERT OR REPLACE INTO product_variants (
        id, product_id, label, price_paise, tax_rate_bps, stock_remaining, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const updateProductImageOnly = db.prepare(`
      UPDATE products SET image_url = ? WHERE id = ?
    `);

    runInTransaction(() => {
      if (
        (catalogSeedVersion === 'res-19841785-v1' || catalogSeedVersion === 'gurukrupa-chirala-v2') &&
        productCountRow.count > 0
      ) {
        // Non-destructive upgrade: refresh realistic photos & zero out GST while preserving admin-edited base rates
        for (const product of FULL_PDF_MENU) {
          updateProductImageOnly.run(product.imageUrl, product.id);
        }
        db.exec('UPDATE product_variants SET tax_rate_bps = 0');
      } else {
        if (productCountRow.count > 0) {
          db.exec('DELETE FROM products');
        }

        FULL_PDF_MENU.forEach((product, idx) => {
          const createdIso = new Date(Date.now() + idx).toISOString();
          insertProduct.run(
            product.id,
            product.slug,
            product.name,
            product.description,
            product.category,
            product.imageUrl,
            product.isEgglessAvailable ? 1 : 0,
            product.isVegan ? 1 : 0,
            product.isGlutenFree ? 1 : 0,
            product.leadTimeHours,
            product.isFeatured ? 1 : 0,
            product.tastingNotes,
            createdIso
          );
          for (const variant of product.variants) {
            insertVariant.run(
              variant.id,
              product.id,
              variant.label,
              variant.pricePaise,
              variant.taxRateBps,
              variant.stockRemaining,
              nowIso
            );
          }
        });
      }

      db.prepare(
        `INSERT OR REPLACE INTO admin_settings (key, value, updated_at) VALUES (?, ?, ?)`
      ).run('catalog_seed_version', 'gurukrupa-chirala-v3', nowIso);
    });
  }

  const existingOrderCount = db.prepare('SELECT COUNT(*) as count FROM orders').get() as {
    count: number;
  };
  if (existingOrderCount.count === 0) {
    const now = new Date();
    const slot1 = new Date(now);
    slot1.setHours(13, 0, 0, 0);
    const slot2 = new Date(now);
    slot2.setHours(16, 0, 0, 0);
    const slot3 = new Date(now);
    slot3.setDate(slot3.getDate() + 1);
    slot3.setHours(10, 0, 0, 0);
    const nowIso = now.toISOString();

    const insertOrder = db.prepare(`
      INSERT INTO orders (
        id, order_number, tracking_token, customer_name, customer_email, customer_phone,
        fulfillment_type, delivery_address_json, delivery_slot, promo_code,
        discount_paise, subtotal_paise, tax_paise, delivery_fee_paise, total_paise,
        razorpay_order_id, razorpay_payment_id, payment_status, fulfillment_status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertItem = db.prepare(`
      INSERT INTO order_items (
        id, order_id, product_id, variant_id, product_name_snapshot,
        variant_label_snapshot, unit_price_paise, tax_rate_bps, quantity, is_eggless, custom_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    runInTransaction(() => {
      // Paid active order in kitchen (Baking)
      insertOrder.run(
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
        58500, // Red Velvet Cool Cake 500g (450) + Paneer Puff x2 (80) + Osmania (55) = ₹585
        0,
        0,
        58500,
        'order_rzp_seed_0041',
        'pay_rzp_seed_0041',
        'PAID',
        'BAKING',
        nowIso,
        nowIso
      );
      insertItem.run(
        'item-seed-1',
        'ord-seed-0041',
        'prod-red-velvet-cool-cake',
        'var-red-velvet-cool-cake-500-grams',
        'Red Velvet Cool Cake',
        '500 Grams',
        45000,
        0,
        1,
        0,
        'Happy Birthday Arjun'
      );
      insertItem.run(
        'item-seed-2',
        'ord-seed-0041',
        'prod-paneer-puff',
        'var-paneer-puff-1-piece',
        'Paneer Puff',
        '1 Piece',
        4000,
        0,
        2,
        1,
        null
      );
      insertItem.run(
        'item-seed-3',
        'ord-seed-0041',
        'prod-osmania-biscuits-250-grams',
        'var-osmania-biscuits-250-grams-250-grams',
        'Osmania Biscuits [250 grams]',
        '250 grams',
        5500,
        0,
        1,
        1,
        null
      );

      // Paid confirmed order for afternoon slot
      insertOrder.run(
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
        nowIso
      );
      insertItem.run(
        'item-seed-4',
        'ord-seed-0042',
        'prod-chocolate-eggless-cool-cake',
        'var-chocolate-eggless-cool-cake-1-kg',
        'Chocolate Eggless Cool Cake',
        '1 Kg',
        85000,
        0,
        1,
        1,
        'Happy Anniversary Diya & Rohan'
      );

      // Abandoned PENDING_PAYMENT checkout (filtered out of active Kitchen Queue by default)
      insertOrder.run(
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
        nowIso
      );
      insertItem.run(
        'item-seed-5',
        'ord-seed-0043',
        'prod-butterscotch-cool-cake',
        'var-butterscotch-cool-cake-500-grams',
        'Butterscotch Cool Cake',
        '500 Grams',
        37500,
        500,
        1,
        0,
        null
      );
    });
  }
}

seedFullMenuAndOrders();

function mapProductRow(row: Record<string, unknown>, variants: ProductVariant[]): Product {
  return {
    id: String(row.id),
    slug: String(row.slug),
    name: String(row.name),
    description: String(row.description),
    category: row.category as ProductCategory,
    imageUrl: String(row.image_url),
    isEgglessAvailable: Boolean(row.is_eggless_available),
    isVegan: Boolean(row.is_vegan),
    isGlutenFree: Boolean(row.is_gluten_free),
    leadTimeHours: Number(row.lead_time_hours),
    isAvailable: Boolean(row.is_available),
    isFeatured: Boolean(row.is_featured),
    tastingNotes: String(row.tasting_notes ?? ''),
    variants,
  };
}

export function listProducts(filters?: {
  category?: string;
  dietary?: string;
  search?: string;
  includeUnavailable?: boolean;
}): Product[] {
  const whereClauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.category && filters.category !== 'all') {
    whereClauses.push('category = ?');
    params.push(filters.category);
  }
  if (filters?.dietary === 'eggless') {
    whereClauses.push('is_eggless_available = 1');
  } else if (filters?.dietary === 'vegan') {
    whereClauses.push('is_vegan = 1');
  } else if (filters?.dietary === 'gluten_free') {
    whereClauses.push('is_gluten_free = 1');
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
  const productRows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  if (productRows.length === 0) return [];

  const variantRows = db
    .prepare('SELECT * FROM product_variants ORDER BY price_paise ASC')
    .all() as Record<string, unknown>[];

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
      updatedAt: String(v.updated_at ?? ''),
    });
    variantsByProduct.set(productId, list);
  }

  return productRows.map((row) =>
    mapProductRow(row, variantsByProduct.get(String(row.id)) ?? [])
  );
}

export function getVariantWithProduct(variantId: string): {
  variant: ProductVariant;
  product: Omit<Product, 'variants'>;
} | null {
  const row = db
    .prepare(
      `
      SELECT
        v.id as v_id, v.product_id as v_product_id, v.label as v_label,
        v.price_paise as v_price_paise, v.tax_rate_bps as v_tax_rate_bps,
        v.stock_remaining as v_stock_remaining, v.updated_at as v_updated_at,
        p.id as p_id, p.slug as p_slug, p.name as p_name, p.description as p_description,
        p.category as p_category, p.image_url as p_image_url,
        p.is_eggless_available as p_eggless, p.is_vegan as p_vegan,
        p.is_gluten_free as p_gf, p.lead_time_hours as p_lead,
        p.is_available as p_avail, p.is_featured as p_featured, p.tasting_notes as p_notes
      FROM product_variants v
      INNER JOIN products p ON p.id = v.product_id
      WHERE v.id = ?
    `
    )
    .get(variantId) as Record<string, unknown> | undefined;

  if (!row) return null;

  return {
    variant: {
      id: String(row.v_id),
      productId: String(row.v_product_id),
      label: String(row.v_label),
      pricePaise: Number(row.v_price_paise),
      taxRateBps: Number(row.v_tax_rate_bps ?? GST_RATE_BPS),
      stockRemaining: row.v_stock_remaining === null ? null : Number(row.v_stock_remaining),
      updatedAt: String(row.v_updated_at ?? ''),
    },
    product: {
      id: String(row.p_id),
      slug: String(row.p_slug),
      name: String(row.p_name),
      description: String(row.p_description),
      category: row.p_category as ProductCategory,
      imageUrl: String(row.p_image_url),
      isEgglessAvailable: Boolean(row.p_eggless),
      isVegan: Boolean(row.p_vegan),
      isGlutenFree: Boolean(row.p_gf),
      leadTimeHours: Number(row.p_lead),
      isAvailable: Boolean(row.p_avail),
      isFeatured: Boolean(row.p_featured),
      tastingNotes: String(row.p_notes ?? ''),
    },
  };
}

export function updateVariantPricing(params: {
  variantId: string;
  pricePaise?: number;
  taxRateBps?: number;
  stockRemaining?: number | null;
  reason?: string;
}): {
  variant: ProductVariant;
  productName: string;
  changed: boolean;
} | null {
  const existing = getVariantWithProduct(params.variantId);
  if (!existing) return null;

  const nextPrice = params.pricePaise ?? existing.variant.pricePaise;
  const nextTax = params.taxRateBps ?? existing.variant.taxRateBps;
  const nextStock =
    params.stockRemaining !== undefined ? params.stockRemaining : existing.variant.stockRemaining;
  const nowIso = new Date().toISOString();

  const priceOrTaxChanged =
    nextPrice !== existing.variant.pricePaise || nextTax !== existing.variant.taxRateBps;

  runInTransaction(() => {
    db.prepare(
      `UPDATE product_variants
       SET price_paise = ?, tax_rate_bps = ?, stock_remaining = ?, updated_at = ?
       WHERE id = ?`
    ).run(nextPrice, nextTax, nextStock, nowIso, params.variantId);

    if (priceOrTaxChanged) {
      db.prepare(
        `INSERT INTO price_audit_logs (
          id, variant_id, product_name, variant_label,
          old_price_paise, new_price_paise, old_tax_rate_bps, new_tax_rate_bps,
          reason, changed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        crypto.randomUUID(),
        params.variantId,
        existing.product.name,
        existing.variant.label,
        existing.variant.pricePaise,
        nextPrice,
        existing.variant.taxRateBps,
        nextTax,
        (params.reason ?? 'Admin rate card update').slice(0, 120),
        nowIso
      );
    }
  });

  const updated = getVariantWithProduct(params.variantId);
  if (!updated) return null;
  return {
    variant: updated.variant,
    productName: updated.product.name,
    changed: priceOrTaxChanged || nextStock !== existing.variant.stockRemaining,
  };
}

export function bulkAdjustCategoryPricing(params: {
  category: 'all' | ProductCategory;
  mode: 'percent' | 'flat_rupees';
  amount: number;
  roundToNearestRupee: number;
  reason?: string;
}): { updatedCount: number; updatedVariantIds: string[] } {
  const rows = (
    params.category === 'all'
      ? db
          .prepare(
            `SELECT v.id, v.label, v.price_paise, v.tax_rate_bps, p.name as product_name
             FROM product_variants v INNER JOIN products p ON p.id = v.product_id`
          )
          .all()
      : db
          .prepare(
            `SELECT v.id, v.label, v.price_paise, v.tax_rate_bps, p.name as product_name
             FROM product_variants v INNER JOIN products p ON p.id = v.product_id
             WHERE p.category = ?`
          )
          .all(params.category)
  ) as Array<{
    id: string;
    label: string;
    price_paise: number;
    tax_rate_bps: number;
    product_name: string;
  }>;

  const nowIso = new Date().toISOString();
  const updatedVariantIds: string[] = [];
  const defaultReason =
    params.mode === 'percent'
      ? `Bulk ${params.amount >= 0 ? '+' : ''}${params.amount}% (${params.category})`
      : `Bulk ${params.amount >= 0 ? '+₹' : '-₹'}${Math.abs(params.amount)} (${params.category})`;
  const reason = (params.reason?.trim() || defaultReason).slice(0, 120);

  const updateStmt = db.prepare(
    `UPDATE product_variants SET price_paise = ?, updated_at = ? WHERE id = ?`
  );
  const auditStmt = db.prepare(
    `INSERT INTO price_audit_logs (
      id, variant_id, product_name, variant_label,
      old_price_paise, new_price_paise, old_tax_rate_bps, new_tax_rate_bps,
      reason, changed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  runInTransaction(() => {
    for (const row of rows) {
      const nextPrice = computeAdjustedPricePaise({
        currentPricePaise: Number(row.price_paise),
        mode: params.mode,
        amount: params.amount,
        roundToNearestRupee: params.roundToNearestRupee,
      });
      if (nextPrice !== Number(row.price_paise)) {
        updateStmt.run(nextPrice, nowIso, row.id);
        auditStmt.run(
          crypto.randomUUID(),
          row.id,
          row.product_name,
          row.label,
          Number(row.price_paise),
          nextPrice,
          Number(row.tax_rate_bps),
          Number(row.tax_rate_bps),
          reason,
          nowIso
        );
        updatedVariantIds.push(row.id);
      }
    }
  });

  return { updatedCount: updatedVariantIds.length, updatedVariantIds };
}

export function listPriceAuditLogs(limit = 40): PriceAuditLogEntry[] {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const rows = db
    .prepare(
      `SELECT * FROM price_audit_logs ORDER BY changed_at DESC LIMIT ?`
    )
    .all(safeLimit) as Record<string, unknown>[];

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
    changedAt: String(row.changed_at),
  }));
}

export function generateNextOrderNumber(): string {
  const year = new Date().getFullYear();
  const row = db
    .prepare(`SELECT COUNT(*) as count FROM orders WHERE order_number LIKE ?`)
    .get(`BAK-${year}-%`) as { count: number };
  const seq = 40 + Number(row.count) + 1;
  return `BAK-${year}-${String(seq).padStart(4, '0')}`;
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

export function createDraftOrder(input: CreateDraftOrderInput): OrderRecord {
  const orderId = crypto.randomUUID();
  const nowIso = new Date().toISOString();

  runInTransaction(() => {
    db.prepare(
      `
      INSERT INTO orders (
        id, order_number, tracking_token, customer_name, customer_email, customer_phone,
        fulfillment_type, delivery_address_json, delivery_slot, promo_code,
        discount_paise, subtotal_paise, tax_paise, delivery_fee_paise, total_paise,
        razorpay_order_id, razorpay_payment_id, payment_status, fulfillment_status,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'PENDING_PAYMENT', 'AWAITING_PAYMENT', ?, ?)
    `
    ).run(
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
      nowIso
    );

    const insertItem = db.prepare(`
      INSERT INTO order_items (
        id, order_id, product_id, variant_id, product_name_snapshot,
        variant_label_snapshot, unit_price_paise, tax_rate_bps, quantity, is_eggless, custom_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const item of input.items) {
      insertItem.run(
        crypto.randomUUID(),
        orderId,
        item.productId,
        item.variantId,
        item.productNameSnapshot,
        item.variantLabelSnapshot,
        item.unitPricePaise,
        item.taxRateBps,
        item.quantity,
        item.isEggless ? 1 : 0,
        item.customMessage
      );
    }
  });

  const created = getOrderById(orderId);
  if (!created) throw new Error('Order creation failed unexpectedly.');
  return created;
}

function hydrateOrders(orderRows: Record<string, unknown>[]): OrderRecord[] {
  if (orderRows.length === 0) return [];
  const itemRows = db.prepare('SELECT * FROM order_items').all() as Record<string, unknown>[];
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
      isEggless: Boolean(row.is_eggless),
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
    deliveryAddress: row.delivery_address_json
      ? (JSON.parse(String(row.delivery_address_json)) as DeliveryAddress)
      : null,
    deliverySlot: String(row.delivery_slot),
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
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    items: itemsByOrder.get(String(row.id)) ?? [],
  }));
}

export function getOrderById(orderId: string): OrderRecord | null {
  const row = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as
    | Record<string, unknown>
    | undefined;
  return row ? hydrateOrders([row])[0] : null;
}

export function getOrderByOrderNumber(orderNumber: string): {
  order: OrderRecord;
  trackingToken: string;
} | null {
  const row = db
    .prepare('SELECT * FROM orders WHERE UPPER(order_number) = UPPER(?)')
    .get(orderNumber.trim()) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    order: hydrateOrders([row])[0],
    trackingToken: String(row.tracking_token),
  };
}

export function getOrderByRazorpayOrderId(razorpayOrderId: string): OrderRecord | null {
  const row = db
    .prepare('SELECT * FROM orders WHERE razorpay_order_id = ?')
    .get(razorpayOrderId) as Record<string, unknown> | undefined;
  return row ? hydrateOrders([row])[0] : null;
}

export function listAdminOrders(includeUnpaid = false): OrderRecord[] {
  const rows = (
    includeUnpaid
      ? db.prepare('SELECT * FROM orders ORDER BY delivery_slot ASC, created_at DESC').all()
      : db
          .prepare(
            `SELECT * FROM orders
             WHERE payment_status IN ('PAID', 'REFUNDED')
             ORDER BY delivery_slot ASC, created_at DESC`
          )
          .all()
  ) as Record<string, unknown>[];
  return hydrateOrders(rows);
}

export function updateOrderFulfillmentStatus(
  orderId: string,
  nextStatus: FulfillmentStatus
): OrderRecord | null {
  const nowIso = new Date().toISOString();
  db.prepare(`UPDATE orders SET fulfillment_status = ?, updated_at = ? WHERE id = ?`).run(
    nextStatus,
    nowIso,
    orderId
  );
  return getOrderById(orderId);
}

export function processRazorpayWebhookEvent(params: {
  eventId: string;
  eventType: string;
  rawPayloadJson: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
}): { deduplicated: boolean; updatedOrderNumber: string | null } {
  return runInTransaction(() => {
    const existingEvent = db
      .prepare('SELECT id FROM webhook_events WHERE razorpay_event_id = ?')
      .get(params.eventId) as { id: string } | undefined;

    if (existingEvent) {
      return { deduplicated: true, updatedOrderNumber: null };
    }

    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO webhook_events (id, razorpay_event_id, event_type, payload_json, processed_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), params.eventId, params.eventType, params.rawPayloadJson, nowIso);

    let updatedOrderNumber: string | null = null;

    if (params.eventType === 'order.paid' && params.razorpayOrderId) {
      const orderRow = db
        .prepare(`SELECT id, order_number, payment_status FROM orders WHERE razorpay_order_id = ?`)
        .get(params.razorpayOrderId) as
        | { id: string; order_number: string; payment_status: string }
        | undefined;

      if (orderRow && orderRow.payment_status === 'PENDING_PAYMENT') {
        const updateRes = db
          .prepare(
            `UPDATE orders
             SET payment_status = 'PAID',
                 fulfillment_status = 'CONFIRMED',
                 razorpay_payment_id = COALESCE(?, razorpay_payment_id),
                 updated_at = ?
             WHERE id = ? AND payment_status = 'PENDING_PAYMENT'`
          )
          .run(params.razorpayPaymentId ?? null, nowIso, orderRow.id);

        if (updateRes.changes > 0) {
          updatedOrderNumber = orderRow.order_number;
          const lineItems = db
            .prepare('SELECT variant_id, quantity FROM order_items WHERE order_id = ?')
            .all(orderRow.id) as Array<{ variant_id: string | null; quantity: number }>;

          const decStmt = db.prepare(
            `UPDATE product_variants
             SET stock_remaining = CASE
               WHEN stock_remaining IS NULL THEN NULL
               WHEN stock_remaining - ? < 0 THEN 0
               ELSE stock_remaining - ?
             END
             WHERE id = ?`
          );

          for (const item of lineItems) {
            if (item.variant_id) {
              decStmt.run(item.quantity, item.quantity, item.variant_id);
            }
          }
        }
      }
    } else if (params.eventType === 'payment.failed' && params.razorpayOrderId) {
      const orderRow = db
        .prepare(`SELECT id, order_number FROM orders WHERE razorpay_order_id = ?`)
        .get(params.razorpayOrderId) as { id: string; order_number: string } | undefined;

      if (orderRow) {
        const res = db
          .prepare(
            `UPDATE orders
             SET payment_status = 'FAILED', updated_at = ?
             WHERE id = ? AND payment_status = 'PENDING_PAYMENT'`
          )
          .run(nowIso, orderRow.id);
        if (res.changes > 0) {
          updatedOrderNumber = orderRow.order_number;
        }
      }
    } else if (params.eventType === 'refund.processed') {
      const orderRow = (
        params.razorpayOrderId
          ? db
              .prepare(`SELECT id, order_number FROM orders WHERE razorpay_order_id = ?`)
              .get(params.razorpayOrderId)
          : params.razorpayPaymentId
            ? db
                .prepare(`SELECT id, order_number FROM orders WHERE razorpay_payment_id = ?`)
                .get(params.razorpayPaymentId)
            : undefined
      ) as { id: string; order_number: string } | undefined;

      if (orderRow) {
        db.prepare(
          `UPDATE orders
           SET payment_status = 'REFUNDED',
               fulfillment_status = 'CANCELLED',
               updated_at = ?
           WHERE id = ?`
        ).run(nowIso, orderRow.id);
        updatedOrderNumber = orderRow.order_number;
      }
    }

    return { deduplicated: false, updatedOrderNumber };
  });
}

export function toggleProductAvailability(productId: string, isAvailable: boolean): Product | null {
  const res = db
    .prepare('UPDATE products SET is_available = ? WHERE id = ?')
    .run(isAvailable ? 1 : 0, productId);
  if (res.changes === 0) return null;
  return listProducts({ includeUnavailable: true }).find((p) => p.id === productId) ?? null;
}

export function updateVariantStock(variantId: string, stockRemaining: number | null): boolean {
  const res = db
    .prepare('UPDATE product_variants SET stock_remaining = ?, updated_at = ? WHERE id = ?')
    .run(stockRemaining, new Date().toISOString(), variantId);
  return res.changes > 0;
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

export function createProduct(input: CreateProductInput): Product {
  const id = `prod-${crypto.randomUUID().slice(0, 8)}`;
  const slugBase = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const slug = `${slugBase}-${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = new Date().toISOString();

  runInTransaction(() => {
    db.prepare(
      `INSERT INTO products (
        id, slug, name, description, category, image_url,
        is_eggless_available, is_vegan, is_gluten_free,
        lead_time_hours, is_available, is_featured, tasting_notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`
    ).run(
      id,
      slug,
      input.name,
      input.description,
      input.category,
      input.imageUrl,
      input.isEgglessAvailable ? 1 : 0,
      input.isVegan ? 1 : 0,
      input.isGlutenFree ? 1 : 0,
      input.leadTimeHours,
      input.tastingNotes,
      nowIso
    );

    const insertVar = db.prepare(
      `INSERT INTO product_variants (id, product_id, label, price_paise, tax_rate_bps, stock_remaining, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (const v of input.variants) {
      insertVar.run(
        `var-${crypto.randomUUID().slice(0, 8)}`,
        id,
        v.label,
        v.pricePaise,
        v.taxRateBps,
        v.stockRemaining,
        nowIso
      );
    }
  });

  const created = listProducts({ includeUnavailable: true }).find((p) => p.id === id);
  if (!created) throw new Error('Failed to load newly created product.');
  return created;
}

export function deleteProduct(productId: string): boolean {
  const res = db.prepare('DELETE FROM products WHERE id = ?').run(productId);
  return res.changes > 0;
}

export function getAdminSetting(key: string): string | null {
  const row = db.prepare('SELECT value FROM admin_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setAdminSettingIfMissing(key: string, value: string): boolean {
  const nowIso = new Date().toISOString();
  const res = db
    .prepare('INSERT OR IGNORE INTO admin_settings (key, value, updated_at) VALUES (?, ?, ?)')
    .run(key, value, nowIso);
  return res.changes > 0;
}
