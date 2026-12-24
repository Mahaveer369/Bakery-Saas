import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import {
  claimInitialAdminPassword,
  getAdminAuthStatus,
  isValidAdminBearer,
  loginAdmin,
  revokeAdminSession,
} from './adminAuth.js';
import { calculateOrderPricing } from '../lib/pricing.js';
import {
  acknowledgeAllOrdersForAdmin,
  acknowledgeOrderForAdmin,
  bulkAdjustCategoryPricing,
  bumpCatalogVersion,
  checkDatabaseHealth,
  closeDbConnections,
  ConcurrencyConflictError,
  consumeRateLimit,
  createBulkInquiry,
  createDraftOrder,
  ensureDbReady,
  generateNextOrderNumber,
  getCatalogVersion,
  getOrderById,
  getStoreConfig,
  getVariantsWithProductsByIds,
  getVariantWithProduct,
  listAdminAuditLogs,
  listAdminOrdersPaginated,
  listBulkInquiries,
  listPriceAuditLogs,
  listProducts,
  listUnacknowledgedAdminOrders,
  logAdminAudit,
  markOrderPaidAtCounter,
  pingDatabase,
  processRazorpayWebhookEvent,
  resetDbForTests,
  resetRateLimit,
  toggleProductAvailability,
  updateBulkInquiryStatus,
  updateOrderFulfillmentStatus,
  updateProductImage,
  updateStoreConfig,
  updateVariantPricing,
  updateVariantStock,
} from './db.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gurukrupa-db-test-'));
const tmpDbPath = path.join(tmpDir, 'test.db');

before(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  delete process.env.POSTGRES_PRISMA_URL;
  delete process.env.ADMIN_PASSCODE;
  process.env.SQLITE_DB_PATH = tmpDbPath;
  await resetDbForTests();
  await ensureDbReady();
});

after(async () => {
  await closeDbConnections();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('bootstraps schema and seeds all 84 Gurukrupa Bakery products with 0% GST', async () => {
  const health = await checkDatabaseHealth();
  assert.equal(health.ok, true);
  assert.equal(health.database, 'sqlite');
  assert.equal(health.catalogItems, 84);

  const ping = await pingDatabase();
  assert.equal(ping.ok, true);
  assert.equal(ping.database, 'sqlite');
  assert.ok(ping.latencyMs >= 0);
  assert.ok(ping.catalogVersion >= 1);
  assert.equal(ping.wroteHeartbeat, true);
  assert.ok(ping.lastKeepaliveAt);

  const cachedPing = await pingDatabase();
  assert.equal(cachedPing.wroteHeartbeat, false);
  assert.equal(cachedPing.lastKeepaliveAt, ping.lastKeepaliveAt);

  const forcedPing = await pingDatabase({ forceWrite: true });
  assert.equal(forcedPing.wroteHeartbeat, true);

  const products = await listProducts();
  assert.equal(products.length, 84);

  const variantCount = products.reduce((sum, p) => sum + p.variants.length, 0);
  assert.equal(variantCount, 118);

  for (const product of products) {
    assert.ok((product.rowVersion ?? 0) >= 1);
    for (const variant of product.variants) {
      assert.equal(variant.taxRateBps, 0, `Expected 0% GST on ${product.name} (${variant.label})`);
      assert.ok((variant.rowVersion ?? 0) >= 1);
    }
  }
});

test('admin auth persists hashed session in database and revokes on logout', async () => {
  const initialStatus = await getAdminAuthStatus();
  assert.equal(initialStatus.needsSetup, true);

  const claimed = await claimInitialAdminPassword('Gurukrupa#2026');
  assert.equal(claimed.ok, true);
  assert.ok(claimed.token);

  assert.equal(await isValidAdminBearer(`Bearer ${claimed.token}`), true);
  assert.equal(await isValidAdminBearer('Bearer invalid-token'), false);

  const badLogin = await loginAdmin('wrong-password', '127.0.0.1');
  assert.equal(badLogin.ok, false);
  assert.equal(badLogin.statusCode, 401);

  const goodLogin = await loginAdmin('Gurukrupa#2026', '127.0.0.1');
  assert.equal(goodLogin.ok, true);
  assert.ok(goodLogin.token);

  await revokeAdminSession(claimed.token);
  assert.equal(await isValidAdminBearer(`Bearer ${claimed.token}`), false);
  assert.equal(await isValidAdminBearer(`Bearer ${goodLogin.token}`), true);
});

test('variant rate update atomically increments row_version, catalog_version, and rejects stale expectedVersion', async () => {
  const products = await listProducts({ search: 'Boost Puff' });
  assert.ok(products.length >= 1);
  const boostVariant = products[0].variants[0];
  const oldPrice = boostVariant.pricePaise;
  const oldRowVersion = boostVariant.rowVersion ?? 1;

  const vBefore = await getCatalogVersion();
  const updated = await updateVariantPricing({
    variantId: boostVariant.id,
    pricePaise: oldPrice + 500,
    reason: 'Seasonal butter adjustment',
    expectedVersion: oldRowVersion,
  });
  assert.ok(updated);
  assert.equal(updated.changed, true);
  assert.equal(updated.variant.pricePaise, oldPrice + 500);
  assert.equal(updated.variant.rowVersion, oldRowVersion + 1);
  assert.equal(updated.catalogVersion, vBefore + 1);
  assert.equal(await getCatalogVersion(), vBefore + 1);
  assert.ok(updated.auditEntry);
  assert.equal(updated.auditEntry?.newPricePaise, oldPrice + 500);

  // Stale expectedVersion must throw ConcurrencyConflictError (409) instead of silently overwriting
  await assert.rejects(
    async () =>
      updateVariantPricing({
        variantId: boostVariant.id,
        pricePaise: oldPrice + 900,
        expectedVersion: oldRowVersion,
      }),
    (err: unknown) => {
      assert.ok(err instanceof ConcurrencyConflictError);
      assert.equal(err.statusCode, 409);
      assert.equal(err.currentVersion, oldRowVersion + 1);
      return true;
    }
  );

  // Explicit bumpCatalogVersion remains strictly monotonic
  const vAfter = await bumpCatalogVersion();
  assert.equal(vAfter, vBefore + 2);
  assert.equal(await getCatalogVersion(), vAfter);

  const logs = await listPriceAuditLogs(10);
  assert.ok(logs.length >= 1);
  assert.equal(logs[0].oldPricePaise, oldPrice);
  assert.equal(logs[0].newPricePaise, oldPrice + 500);
});

test('sold-out toggle, stock update, bulk pricing, and batch lookup enforce ACID + row_version', async () => {
  const products = await listProducts({ search: 'Curry Puff' });
  assert.ok(products.length >= 1);
  const curryPuff = products[0];
  const variant = curryPuff.variants[0];
  const v0 = await getCatalogVersion();

  const toggled = await toggleProductAvailability(curryPuff.id, false, curryPuff.rowVersion);
  assert.ok(toggled);
  assert.equal(toggled.product.isAvailable, false);
  assert.equal(toggled.product.rowVersion, (curryPuff.rowVersion ?? 1) + 1);
  assert.equal(toggled.catalogVersion, v0 + 1);

  // Stale toggle must reject with ConcurrencyConflictError
  await assert.rejects(
    async () => toggleProductAvailability(curryPuff.id, true, curryPuff.rowVersion),
    (err: unknown) => err instanceof ConcurrencyConflictError
  );

  // Restock with current version succeeds
  const restocked = await toggleProductAvailability(
    curryPuff.id,
    true,
    toggled.product.rowVersion
  );
  assert.ok(restocked);
  assert.equal(restocked.product.isAvailable, true);
  assert.equal(restocked.catalogVersion, v0 + 2);

  // Stock update bumps variant row_version and catalog_version atomically
  const stockRes = await updateVariantStock(variant.id, 15, variant.rowVersion);
  assert.ok(stockRes);
  assert.equal(stockRes.variant.stockRemaining, 15);
  assert.equal(stockRes.variant.rowVersion, (variant.rowVersion ?? 1) + 1);
  assert.equal(stockRes.catalogVersion, v0 + 3);

  // Bulk pricing updates category atomically in 1 transaction
  const bulkRes = await bulkAdjustCategoryPricing({
    category: 'puffs',
    mode: 'flat_rupees',
    amount: 5,
    roundToNearestRupee: 1,
    reason: 'Test puffs adjustment',
  });
  assert.ok(bulkRes.updatedCount >= 1);
  assert.equal(bulkRes.catalogVersion, v0 + 4);

  // Batch lookup fetches live variants in a single query
  const lookup = await getVariantsWithProductsByIds([variant.id]);
  assert.equal(lookup.size, 1);
  assert.equal(lookup.get(variant.id)?.variant.stockRemaining, 15);
});

test('draft order + idempotent order.paid webhook decrements stock once and bumps catalog version', async () => {
  const products = await listProducts({ search: 'Paneer Puff' });
  const paneerVariant = products[0].variants[0];
  await updateVariantPricing({ variantId: paneerVariant.id, stockRemaining: 10 });

  const orderNumber = await generateNextOrderNumber();
  const secondOrderNumber = await generateNextOrderNumber();
  assert.notEqual(orderNumber, secondOrderNumber);

  const razorpayOrderId = 'order_test_idempotent_001';
  const draft = await createDraftOrder({
    orderNumber,
    trackingToken: 'real-customer-token-123456',
    customerName: 'Lakshmi Narayana',
    customerEmail: 'lakshmi@example.in',
    customerPhone: '+91 92900 88397',
    fulfillmentType: 'PICKUP',
    deliveryAddress: null,
    deliverySlot: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    promoCode: null,
    discountPaise: 0,
    subtotalPaise: paneerVariant.pricePaise * 2,
    taxPaise: 0,
    deliveryFeePaise: 0,
    totalPaise: paneerVariant.pricePaise * 2,
    razorpayOrderId,
    items: [
      {
        productId: products[0].id,
        variantId: paneerVariant.id,
        productNameSnapshot: products[0].name,
        variantLabelSnapshot: paneerVariant.label,
        unitPricePaise: paneerVariant.pricePaise,
        taxRateBps: 0,
        quantity: 2,
        isEggless: true,
        customMessage: null,
      },
    ],
  });

  assert.equal(draft.paymentStatus, 'PENDING_PAYMENT');
  const vBeforePaid = await getCatalogVersion();

  const firstEvent = await processRazorpayWebhookEvent({
    eventId: 'evt_idempotent_001',
    eventType: 'order.paid',
    rawPayloadJson: JSON.stringify({ event: 'order.paid' }),
    razorpayOrderId,
    razorpayPaymentId: 'pay_test_001',
  });
  assert.equal(firstEvent.deduplicated, false);
  assert.equal(firstEvent.updatedOrderNumber, orderNumber);
  assert.equal(firstEvent.catalogVersion, vBeforePaid + 1);

  // Replay exact same event ID: must deduplicate and NOT decrement stock a second time
  const replayEvent = await processRazorpayWebhookEvent({
    eventId: 'evt_idempotent_001',
    eventType: 'order.paid',
    rawPayloadJson: JSON.stringify({ event: 'order.paid' }),
    razorpayOrderId,
    razorpayPaymentId: 'pay_test_001',
  });
  assert.equal(replayEvent.deduplicated, true);
  assert.equal(replayEvent.catalogVersion, null);

  const paidOrder = await getOrderById(draft.id);
  assert.equal(paidOrder?.paymentStatus, 'PAID');
  assert.equal(paidOrder?.fulfillmentStatus, 'CONFIRMED');

  const afterVariant = await getVariantWithProduct(paneerVariant.id);
  assert.equal(afterVariant?.variant.stockRemaining, 8);
});

test('PAY_AT_PICKUP order reserves stock atomically, supports pagination/search, and markOrderPaidAtCounter', async () => {
  const products = await listProducts({ search: 'Paneer Puff' });
  const paneerVariant = products[0].variants[0];
  const stockBefore = paneerVariant.stockRemaining ?? 0;

  const orderNumber = await generateNextOrderNumber();
  const pickupOrder = await createDraftOrder({
    orderNumber,
    trackingToken: 'pickup-token-xyz-123',
    customerName: 'Chirala Pickup Guest',
    customerEmail: 'pickup@example.in',
    customerPhone: '9290088397',
    fulfillmentType: 'PICKUP',
    paymentMethod: 'PAY_AT_PICKUP',
    deliveryAddress: null,
    deliverySlot: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    promoCode: null,
    discountPaise: 0,
    subtotalPaise: paneerVariant.pricePaise * 2,
    taxPaise: 0,
    deliveryFeePaise: 0,
    totalPaise: paneerVariant.pricePaise * 2,
    razorpayOrderId: null,
    items: [
      {
        productId: products[0].id,
        variantId: paneerVariant.id,
        productNameSnapshot: products[0].name,
        variantLabelSnapshot: paneerVariant.label,
        unitPricePaise: paneerVariant.pricePaise,
        taxRateBps: 0,
        quantity: 2,
        isEggless: true,
        customMessage: null,
      },
    ],
  });

  assert.equal(pickupOrder.paymentMethod, 'PAY_AT_PICKUP');
  assert.equal(pickupOrder.paymentStatus, 'PENDING_PAYMENT');
  assert.equal(pickupOrder.fulfillmentStatus, 'CONFIRMED');

  const afterReserve = await getVariantWithProduct(paneerVariant.id);
  assert.equal(afterReserve?.variant.stockRemaining, stockBefore - 2);

  // Appears in admin paginated queue without needing includeUnpaid=true
  const searched = await listAdminOrdersPaginated({
    includeUnpaid: false,
    search: 'Chirala Pickup Guest',
    page: 1,
    pageSize: 10,
  });
  assert.equal(searched.total, 1);
  assert.equal(searched.orders[0].orderNumber, orderNumber);

  const paid = await markOrderPaidAtCounter(pickupOrder.id);
  assert.equal(paid?.paymentStatus, 'PAID');
});

test('storeConfig persistence drives dynamic pricing and store pause toggle', async () => {
  const updated = await updateStoreConfig({
    isOpen: false,
    closedMessage: 'Paused for Diwali baking',
    deliveryFeePaise: 5000,
    freeDeliveryThresholdPaise: 60000,
    promoCodes: [
      {
        code: 'DIWALI50',
        type: 'FLAT',
        value: 5000,
        minSubtotalPaise: 20000,
        label: 'Flat ₹50 off',
        active: true,
      },
    ],
  });
  assert.equal(updated.config.isOpen, false);
  assert.equal(updated.config.deliveryFeePaise, 5000);

  const loaded = await getStoreConfig();
  assert.equal(loaded.closedMessage, 'Paused for Diwali baking');

  const pricing = calculateOrderPricing({
    items: [{ unitPricePaise: 30000, quantity: 1, taxRateBps: 0 }],
    fulfillmentType: 'DELIVERY',
    promoCode: 'DIWALI50',
    storeConfig: loaded,
  });
  assert.equal(pricing.discountPaise, 5000);
  assert.equal(pricing.deliveryFeePaise, 5000);
  assert.equal(pricing.totalPaise, 30000);

  await updateStoreConfig({ ...loaded, isOpen: true });
});

test('DB-backed rate limits, product photo update, bulk inquiries, and security audit logs work', async () => {
  const rl1 = await consumeRateLimit({ bucketKey: 'test:rl', maxRequests: 2, windowMs: 60_000 });
  const rl2 = await consumeRateLimit({ bucketKey: 'test:rl', maxRequests: 2, windowMs: 60_000 });
  const rl3 = await consumeRateLimit({ bucketKey: 'test:rl', maxRequests: 2, windowMs: 60_000 });
  assert.equal(rl1.allowed, true);
  assert.equal(rl2.allowed, true);
  assert.equal(rl3.allowed, false);
  await resetRateLimit('test:rl');
  const rl4 = await consumeRateLimit({ bucketKey: 'test:rl', maxRequests: 2, windowMs: 60_000 });
  assert.equal(rl4.allowed, true);

  const products = await listProducts({ search: 'Boost Puff' });
  const vBefore = await getCatalogVersion();
  const imgRes = await updateProductImage(
    products[0].id,
    'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA='
  );
  assert.ok(imgRes);
  assert.equal(imgRes.catalogVersion, vBefore + 1);
  assert.match(imgRes.product.imageUrl, /^data:image\/webp;base64,/);

  const inq = await createBulkInquiry({
    customerName: 'Ramesh',
    customerPhone: '9848011223',
    occasion: 'Festival',
    eventDate: '2026-12-25',
    weightKg: '3 Kg',
    egglessRequired: true,
    notes: 'Two tier vanilla cake',
  });
  assert.equal(inq.status, 'NEW');
  const updatedInq = await updateBulkInquiryStatus(inq.id, 'CONTACTED');
  assert.equal(updatedInq?.status, 'CONTACTED');
  const allInq = await listBulkInquiries();
  assert.ok(allInq.some((i) => i.id === inq.id && i.status === 'CONTACTED'));

  await logAdminAudit({
    action: 'STORE_CONFIG_UPDATED',
    target: 'store_config',
    details: 'Integration test audit entry',
    actorIpHash: 'abc123def456',
  });
  const secLogs = await listAdminAuditLogs(10);
  assert.ok(secLogs.some((l) => l.action === 'STORE_CONFIG_UPDATED'));
});

test('admin_acknowledged_at persists, survives query filters, and clears via ack or status/payment updates', async () => {
  await acknowledgeAllOrdersForAdmin();
  assert.equal((await listUnacknowledgedAdminOrders()).length, 0);

  const products = await listProducts({ search: 'Paneer Puff' });
  const variant = products[0].variants[0];
  await updateVariantPricing({ variantId: variant.id, stockRemaining: 20 });

  const makePickup = async (name: string) => {
    const orderNumber = await generateNextOrderNumber();
    return createDraftOrder({
      orderNumber,
      trackingToken: `tok-${orderNumber}`,
      customerName: name,
      customerEmail: '',
      customerPhone: '9290088397',
      fulfillmentType: 'PICKUP',
      paymentMethod: 'PAY_AT_PICKUP',
      deliveryAddress: null,
      deliverySlot: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
      promoCode: null,
      discountPaise: 0,
      subtotalPaise: variant.pricePaise,
      taxPaise: 0,
      deliveryFeePaise: 0,
      totalPaise: variant.pricePaise,
      razorpayOrderId: null,
      items: [
        {
          productId: products[0].id,
          variantId: variant.id,
          productNameSnapshot: products[0].name,
          variantLabelSnapshot: variant.label,
          unitPricePaise: variant.pricePaise,
          taxRateBps: 0,
          quantity: 1,
          isEggless: true,
          customMessage: null,
        },
      ],
    });
  };

  const o1 = await makePickup('Alert Guest One');
  const o2 = await makePickup('Alert Guest Two');
  const o3 = await makePickup('Alert Guest Three');
  const o4 = await makePickup('Alert Guest Four');

  // Survives unrelated search filter
  const filtered = await listAdminOrdersPaginated({
    includeUnpaid: false,
    search: 'NONEXISTENT_QUERY_XYZ',
    page: 1,
    pageSize: 5,
  });
  assert.equal(filtered.total, 0);
  assert.equal(filtered.unacknowledgedCount, 4);
  assert.equal(filtered.unacknowledgedOrders?.length, 4);

  // Manual acknowledge clears only targeted order
  const ack1 = await acknowledgeOrderForAdmin(o1.id);
  assert.ok(ack1?.adminAcknowledgedAt);
  let remaining = await listUnacknowledgedAdminOrders();
  assert.equal(remaining.length, 3);
  assert.ok(!remaining.some((o) => o.id === o1.id));

  // markOrderPaidAtCounter auto-acknowledges
  const paid2 = await markOrderPaidAtCounter(o2.id);
  assert.ok(paid2?.adminAcknowledgedAt);
  remaining = await listUnacknowledgedAdminOrders();
  assert.equal(remaining.length, 2);

  // updateOrderFulfillmentStatus auto-acknowledges
  const baked3 = await updateOrderFulfillmentStatus(o3.id, 'BAKING');
  assert.ok(baked3?.adminAcknowledgedAt);
  remaining = await listUnacknowledgedAdminOrders();
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, o4.id);

  // Batch acknowledge-all clears remaining
  const clearedCount = await acknowledgeAllOrdersForAdmin();
  assert.equal(clearedCount, 1);
  assert.equal((await listUnacknowledgedAdminOrders()).length, 0);
});

test('listAdminOrdersPaginated self-heals missing admin_acknowledged_at column on legacy DB', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const rawDb = new DatabaseSync(tmpDbPath);
  try {
    rawDb.exec(`DROP INDEX IF EXISTS idx_orders_unack`);
    rawDb.exec(`ALTER TABLE orders DROP COLUMN admin_acknowledged_at`);
  } finally {
    rawDb.close();
  }

  const res = await listAdminOrdersPaginated({
    includeUnpaid: false,
    page: 1,
    pageSize: 20,
  });
  assert.ok(res.total >= 1, 'Expected orders to be returned after self-healing migration');
  assert.ok(Array.isArray(res.orders) && res.orders.length >= 1);
  assert.ok(
    res.orders.every((o) => 'adminAcknowledgedAt' in o),
    'Expected hydrated orders to include adminAcknowledgedAt'
  );
  // Historical BAKING/DELIVERED orders should have been backfilled as seen
  for (const o of res.orders) {
    if (['BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'].includes(o.fulfillmentStatus)) {
      assert.ok(o.adminAcknowledgedAt, `Expected ${o.orderNumber} to be backfilled as seen`);
    }
  }
});

test('listAdminOrdersPaginated self-heals missing payment_method AND admin_acknowledged_at columns', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const rawDb = new DatabaseSync(tmpDbPath);
  try {
    rawDb.exec(`DROP INDEX IF EXISTS idx_orders_unack`);
    rawDb.exec(`ALTER TABLE orders DROP COLUMN admin_acknowledged_at`);
    rawDb.exec(`ALTER TABLE orders DROP COLUMN payment_method`);
  } finally {
    rawDb.close();
  }

  const res = await listAdminOrdersPaginated({
    includeUnpaid: false,
    page: 1,
    pageSize: 20,
  });
  assert.ok(res.total >= 1, 'Expected orders to load after healing both columns');
  assert.ok(res.orders.every((o) => o.paymentMethod === 'ONLINE' || o.paymentMethod === 'PAY_AT_PICKUP'));
});

