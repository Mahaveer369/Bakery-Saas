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
} from './adminAuth.ts';
import {
  bumpCatalogVersion,
  checkDatabaseHealth,
  closeDbConnections,
  createDraftOrder,
  ensureDbReady,
  generateNextOrderNumber,
  getCatalogVersion,
  getOrderById,
  getVariantWithProduct,
  listPriceAuditLogs,
  listProducts,
  pingDatabase,
  processRazorpayWebhookEvent,
  resetDbForTests,
  updateVariantPricing,
} from './db.ts';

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

  const products = await listProducts();
  assert.equal(products.length, 84);

  const variantCount = products.reduce((sum, p) => sum + p.variants.length, 0);
  assert.equal(variantCount, 118);

  for (const product of products) {
    for (const variant of product.variants) {
      assert.equal(variant.taxRateBps, 0, `Expected 0% GST on ${product.name} (${variant.label})`);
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

test('variant rate update writes audit log and bumps persisted catalog version', async () => {
  const products = await listProducts({ search: 'Boost Puff' });
  assert.ok(products.length >= 1);
  const boostVariant = products[0].variants[0];
  const oldPrice = boostVariant.pricePaise;

  const vBefore = await getCatalogVersion();
  const updated = await updateVariantPricing({
    variantId: boostVariant.id,
    pricePaise: oldPrice + 500,
    reason: 'Seasonal butter adjustment',
  });
  assert.ok(updated);
  assert.equal(updated.changed, true);
  assert.equal(updated.variant.pricePaise, oldPrice + 500);

  const vAfter = await bumpCatalogVersion();
  assert.equal(vAfter, vBefore + 1);
  assert.equal(await getCatalogVersion(), vAfter);

  const logs = await listPriceAuditLogs(10);
  assert.ok(logs.length >= 1);
  assert.equal(logs[0].oldPricePaise, oldPrice);
  assert.equal(logs[0].newPricePaise, oldPrice + 500);
});

test('draft order + idempotent order.paid webhook decrements stock exactly once', async () => {
  const products = await listProducts({ search: 'Paneer Puff' });
  const paneerVariant = products[0].variants[0];
  await updateVariantPricing({ variantId: paneerVariant.id, stockRemaining: 10 });

  const orderNumber = await generateNextOrderNumber();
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

  const firstEvent = await processRazorpayWebhookEvent({
    eventId: 'evt_idempotent_001',
    eventType: 'order.paid',
    rawPayloadJson: JSON.stringify({ event: 'order.paid' }),
    razorpayOrderId,
    razorpayPaymentId: 'pay_test_001',
  });
  assert.equal(firstEvent.deduplicated, false);
  assert.equal(firstEvent.updatedOrderNumber, orderNumber);

  // Replay exact same event ID: must deduplicate and NOT decrement stock a second time
  const replayEvent = await processRazorpayWebhookEvent({
    eventId: 'evt_idempotent_001',
    eventType: 'order.paid',
    rawPayloadJson: JSON.stringify({ event: 'order.paid' }),
    razorpayOrderId,
    razorpayPaymentId: 'pay_test_001',
  });
  assert.equal(replayEvent.deduplicated, true);

  const paidOrder = await getOrderById(draft.id);
  assert.equal(paidOrder?.paymentStatus, 'PAID');
  assert.equal(paidOrder?.fulfillmentStatus, 'CONFIRMED');

  const afterVariant = await getVariantWithProduct(paneerVariant.id);
  assert.equal(afterVariant?.variant.stockRemaining, 8);
});
