/**
 * Talks to the real API over HTTP, the way a customer, the kitchen, Razorpay or an attacker would.
 * Runs on a throwaway SQLite file. Set TEST_DATABASE_URL to a scratch Postgres database to run the same checks there.
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { createApiApp } from './app.js';
import {
  closeDbConnections,
  createDraftOrder,
  ensureDbReady,
  getStoreConfig,
  listAdminAuditLogs,
  listProducts,
  resetDbForTests,
  updateVariantStock,
} from './db.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gurukrupa-input-test-'));
const PASSWORD = 'Kitchen#Pass 2026';
const WEBHOOK_SECRET = 'test-webhook-secret';
const DAY_MS = 24 * 60 * 60 * 1000;
const SLOT = new Date(Date.now() + 3 * DAY_MS).toISOString();
const EVENT_DAY = SLOT.slice(0, 10);

let server: http.Server;
let port = 0;
let cake: { productId: string; variantId: string; pricePaise: number };

before(async () => {
  for (const name of ['DATABASE_URL', 'POSTGRES_URL', 'POSTGRES_PRISMA_URL', 'POSTGRES_URL_NON_POOLING', 'SUPABASE_DB_URL']) {
    delete process.env[name];
  }
  for (const name of ['ADMIN_PASSCODE', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET']) delete process.env[name];
  if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.SQLITE_DB_PATH = path.join(tmpDir, 'test.db');
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  await resetDbForTests();
  await ensureDbReady();
  const product = (await listProducts()).find((p) => p.isAvailable && p.isEgglessAvailable)!;
  cake = { productId: product.id, variantId: product.variants[0].id, pricePaise: product.variants[0].pricePaise };
  await updateVariantStock(cake.variantId, null); // these tests place many orders for it
  server = createApiApp().listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  port = (server.address() as AddressInfo).port;
});

after(async () => {
  server.closeAllConnections();
  server.close();
  await closeDbConnections();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

interface Reply {
  status: number;
  headers: http.IncomingHttpHeaders;
  text: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any;
}

let callers = 0;
/** A caller of its own for every test, so one test's tries never use up another's limit. */
const newCaller = () => `203.0.113.${++callers}`;

function call(
  method: string,
  url: string,
  options: { body?: unknown; raw?: string; from?: string; token?: string; headers?: Record<string, string> } = {}
): Promise<Reply> {
  const payload = options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
  const headers: Record<string, string | number> = { 'x-forwarded-for': options.from ?? newCaller() };
  if (payload !== undefined) headers['content-type'] = 'application/json';
  if (payload !== undefined || method !== 'GET') headers['content-length'] = Buffer.byteLength(payload ?? '');
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { ...headers, ...options.headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json: unknown = null;
        try {
          json = JSON.parse(text);
        } catch {
          // Not JSON: the test that cares checks this.
        }
        resolve({ status: res.statusCode ?? 0, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

const order = (changes: Record<string, unknown> = {}) => ({
  customerName: 'Ravi Kumar',
  customerEmail: 'ravi@example.in',
  customerPhone: '+91 92900 88397',
  fulfillmentType: 'DELIVERY',
  paymentMethod: 'ONLINE',
  deliveryAddress: { line1: '#12-3/4, Gandhi Rd', landmark: '', city: 'Chirala', pinCode: '523155' },
  deliverySlot: SLOT,
  promoCode: '',
  items: [{ variantId: cake.variantId, quantity: 1, isEggless: true, customMessage: '' }],
  ...changes,
});
const place = (changes: Record<string, unknown> = {}, from?: string) =>
  call('POST', '/api/checkout/create-order', { body: order(changes), from });
const readBack = async (placed: Reply) => {
  assert.equal(placed.status, 201, placed.text);
  const found = await call('GET', `/api/orders/${placed.json.orderNumber}?token=${placed.json.trackingToken}`);
  assert.equal(found.status, 200, found.text);
  return found.json.order;
};
const inquiry = (changes: Record<string, unknown> = {}) =>
  call('POST', '/api/inquiries/bulk-cake', {
    body: {
      customerName: 'Ravi Kumar',
      customerPhone: '92900 88397',
      occasion: 'Birthday',
      eventDate: EVENT_DAY,
      weightKg: '2.5 Kg',
      egglessRequired: true,
      notes: '',
      ...changes,
    },
  });

let kitchen = '';
async function kitchenToken(): Promise<string> {
  if (!kitchen) {
    const claimed = await call('POST', '/api/admin/auth/claim', { body: { password: PASSWORD } });
    kitchen = (claimed.json.token ??
      (await call('POST', '/api/admin/auth/login', { body: { password: PASSWORD } })).json.token) as string;
    assert.ok(kitchen, 'the kitchen can sign in');
  }
  return kitchen;
}

// ---------------------------------------------------------------- real customers

test('Telugu, accented and Indian details are kept letter for letter', async () => {
  const name = 'శ్రీనివాస్ రావు';
  const address = {
    line1: "ఇంటి నెం. 12-3/4, #5, గాంధీ రోడ్, O'Brien's lane (హెచ్\u200Cడిఎఫ్\u200Cసి ఎదురుగా)",
    landmark: 'రామాలయం దగ్గర, 2nd floor \u{1F3E0}',
    city: 'Chirala',
    pinCode: '523155',
  };
  const words = 'హ్యాపీ బర్త్\u200Cడే అమ్మ';
  const zwj = 'క్\u200Dష José';
  const stored = await readBack(
    await place({
      customerName: name,
      deliveryAddress: address,
      items: [
        { variantId: cake.variantId, quantity: 2, isEggless: true, customMessage: words },
        { variantId: cake.variantId, quantity: 1, isEggless: false, customMessage: zwj },
      ],
    })
  );
  assert.equal(stored.customerName, name);
  assert.deepEqual(stored.deliveryAddress, address);
  assert.deepEqual(stored.items.map((i: { customMessage: string }) => i.customMessage).sort(), [words, zwj].sort());

  const from = newCaller();
  for (const real of ["D'Souza", 'José Álvarez', 'M/s. Lakshmi & Sons', 'వెంకట్\u200C రావు', 'K. V. S. Ramana (Chirala)']) {
    assert.equal((await readBack(await place({ customerName: real }, from))).customerName, real);
  }
  for (const phone of ['9290088397', '+91 92900-88397', '092900 88397', '+91-92900-88397', '(+91) 92900 88397', '08594 234567']) {
    assert.equal((await place({ customerPhone: phone }, from)).status, 201, phone);
  }

  const notes = 'రెండు అంతస్తుల కేక్ \u{1F382}\nపేరు: "సాయి" & 40 puffs <3';
  const asked = await inquiry({ customerName: name, notes });
  assert.equal(asked.status, 201, asked.text);
  assert.equal(asked.json.inquiry.notes, notes);
});

test('a number copied from WhatsApp, a decomposed accent and an emoji in a name are put right, not refused', async () => {
  const stored = await readBack(
    await place({ customerName: 'Jose\u0301 \u{1F60A}', customerPhone: '\u202A+91 92900 88397\u202C' })
  );
  assert.equal(stored.customerName, 'Jos\u00E9');
  assert.equal(stored.customerPhone, '+91 92900 88397');
});

test('ordering, test payment, tracking and a signed Razorpay event still work', async () => {
  const placed = await place({ promoCode: '' });
  assert.equal(placed.status, 201, placed.text);
  const paid = await call('POST', '/api/checkout/sandbox-complete', {
    body: { razorpayOrderId: placed.json.razorpayOrderId, outcome: 'paid' },
  });
  assert.equal(paid.status, 200, paid.text);
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = paid.json;
  const verified = await call('POST', '/api/checkout/verify', {
    body: { razorpay_order_id, razorpay_payment_id, razorpay_signature },
  });
  assert.equal(verified.json.verified, true);
  assert.equal((await readBack(placed)).paymentStatus, 'PAID');

  const second = await place();
  const event = JSON.stringify({
    event: 'order.paid',
    payload: {
      order: { entity: { id: second.json.razorpayOrderId } },
      payment: { entity: { id: `pay_${crypto.randomBytes(7).toString('hex')}`, order_id: second.json.razorpayOrderId } },
    },
  });
  const signature = crypto.createHmac('sha256', WEBHOOK_SECRET).update(event).digest('hex');
  const headers = { 'x-razorpay-event-id': `evt_${crypto.randomBytes(7).toString('hex')}` };
  const forged = await call('POST', '/api/webhooks/razorpay', { raw: event, headers: { ...headers, 'x-razorpay-signature': 'ab'.repeat(32) } });
  assert.equal(forged.status, 400);
  assert.equal((await readBack(second)).paymentStatus, 'PENDING_PAYMENT');
  const told = await call('POST', '/api/webhooks/razorpay', { raw: event, headers: { ...headers, 'x-razorpay-signature': signature } });
  assert.equal(told.status, 200, told.text);
  assert.equal((await readBack(second)).paymentStatus, 'PAID');
});

test('prices, discounts and totals sent by the browser change nothing', async () => {
  const cheap = { unitPricePaise: 1, pricePaise: 1, price: 1 };
  const placed = await place({
    totalPaise: 1,
    amountPaise: 1,
    discountPaise: 999999,
    deliveryFeePaise: 0,
    promoCode: 'FREE100',
    items: [{ variantId: cake.variantId, quantity: 1, isEggless: false, customMessage: '', ...cheap }],
  });
  assert.equal(placed.status, 201, placed.text);
  assert.equal(placed.json.pricing.subtotalPaise, cake.pricePaise);
  assert.equal(placed.json.pricing.discountPaise, 0);
  assert.ok(placed.json.amountPaise >= cake.pricePaise);
});

// ---------------------------------------------------------------- hostile text and types

test('hidden, direction-changing and control characters never reach the kitchen', async () => {
  const stored = await readBack(
    await place({
      customerName: 'Ra\u202Evi\u0000 \u200BKu\u2066mar\uFEFF',
      deliveryAddress: { line1: '12\u0007 Gandhi\nRoad\u202E', landmark: 'near\u0000 temple', city: 'Chirala', pinCode: '523155' },
    })
  );
  assert.equal(stored.customerName, 'Ravi Kumar');
  assert.equal(stored.deliveryAddress.line1, '12 Gandhi Road');
  assert.equal(stored.deliveryAddress.landmark, 'near temple');
  // U+3164 counts as a letter but draws nothing.
  assert.equal((await place({ customerName: '\u3164\u3164\u3164' })).status, 400);
});

test('script tags and SQL are refused in a name and stay plain text in free text', async () => {
  for (const name of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', "=cmd|'/c calc'!A1"]) {
    assert.equal((await place({ customerName: name })).status, 400, name);
  }
  const text = `Robert'); DROP TABLE orders;-- <script>alert(1)</script>`;
  const stored = await readBack(await place({ deliveryAddress: { line1: text, landmark: text, city: 'Chirala', pinCode: '523155' } }));
  assert.equal(stored.deliveryAddress.line1, text);
  const shown = await call('GET', `/api/orders/${stored.orderNumber}`);
  assert.match(String(shown.headers['content-type']), /^application\/json/);
  assert.equal(shown.headers['x-content-type-options'], 'nosniff');
});

test('a wrong type is refused, never guessed at and never a crash', async () => {
  const item = { variantId: cake.variantId, quantity: 1, isEggless: false, customMessage: '' };
  const wrong: Array<Record<string, unknown>> = [
    { items: [null] },
    { items: ['cake'] },
    { items: 'cake' },
    { items: Array.from({ length: 26 }, () => item) },
    { items: [{ ...item, quantity: '2' }] },
    { items: [{ ...item, quantity: [2] }] },
    { items: [{ ...item, quantity: true }] },
    { items: [{ ...item, quantity: 1.5 }] },
    { items: [{ ...item, quantity: -1 }] },
    { items: [{ ...item, quantity: 21 }] },
    { items: [{ ...item, isEggless: 'false' }] },
    { items: [{ ...item, customMessage: { text: 'hi' } }] },
    { items: [{ ...item, variantId: [cake.variantId] }] },
    { items: [{ ...item, variantId: `${cake.variantId}\u0000` }] },
    { customerName: ['Ravi Kumar'] },
    { customerEmail: { address: 'ravi@example.in' } },
    { customerPhone: 9290088397 },
    { customerPhone: '----------' },
    { customerPhone: '          ' },
    { deliveryAddress: ['12 Gandhi Road'] },
    { deliveryAddress: { line1: '-----', pinCode: '523155' } },
    { paymentMethod: 'FREE' },
    { fulfillmentType: ['PICKUP'] },
    { deliverySlot: `${new Date(SLOT).toUTCString()} (<b>anything</b>)` },
    { deliverySlot: '2026-99-99T99:99:99.000Z' },
    { deliverySlot: Date.parse(SLOT) },
  ];
  for (const changes of wrong) {
    const reply = await place(changes);
    assert.equal(reply.status, 400, `${JSON.stringify(changes).slice(0, 90)} -> ${reply.status} ${reply.text}`);
    assert.equal(typeof reply.json.error, 'string');
  }
  for (const changes of [{ eventDate: '2026-99-99' }, { eventDate: '2001-01-01' }, { weightKg: '999999 Kg' }, { egglessRequired: 'false' }]) {
    assert.equal((await inquiry(changes)).status, 400, JSON.stringify(changes));
  }
});

test('a body that plants a prototype is refused', async () => {
  const good = JSON.stringify(order());
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const reply = await call('POST', '/api/checkout/create-order', { raw: good.replace('{', `{"${key}":{"isAdmin":true},`) });
    assert.equal(reply.status, 400, key);
  }
  assert.equal(({} as { isAdmin?: boolean }).isAdmin, undefined);
});

test('a long, tangled email address cannot hold the server up', async () => {
  for (const length of [30_000, 90_000]) {
    const started = Date.now();
    const reply = await place({ customerEmail: `a@${'.'.repeat(length)}@` });
    assert.ok([400, 413].includes(reply.status), String(reply.status));
    assert.ok(Date.now() - started < 1000, `${length} characters took ${Date.now() - started} ms`);
  }
});

// ---------------------------------------------------------------- the front door

test('another website cannot send anything through a visitor', async () => {
  const from = (headers: Record<string, string>) => call('POST', '/api/checkout/create-order', { body: order(), headers });
  for (const headers of [
    { 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
    { origin: 'https://evil.example' },
    { origin: 'null' },
    { origin: `http://127.0.0.1.evil.example:${port}` },
    { origin: 'https://evil.example', host: 'inner.vercel.app', 'x-forwarded-host': 'shop.example' },
  ] as Array<Record<string, string>>) {
    assert.equal((await from(headers)).status, 403, JSON.stringify(headers));
  }
  for (const headers of [
    { 'sec-fetch-site': 'same-origin', origin: 'https://shop.example' },
    // Browsers that send no sec-fetch-site: old ones, and every one on http://0.0.0.0
    { origin: 'http://0.0.0.0:3000', host: '0.0.0.0:3000' },
    { origin: 'http://localhost:3000', host: 'localhost:3000' },
    { origin: 'http://127.0.0.1:3000', host: '127.0.0.1:3000' },
    { origin: 'https://shop.example', host: 'inner.vercel.app', 'x-forwarded-host': 'shop.example' },
    {}, // not a browser
  ] as Array<Record<string, string>>) {
    assert.equal((await from(headers)).status, 201, JSON.stringify(headers));
  }
});

test('only JSON bodies are read', async () => {
  for (const type of ['application/x-www-form-urlencoded', 'text/plain', 'multipart/form-data; boundary=x']) {
    const reply = await call('POST', '/api/checkout/create-order', { body: order(), headers: { 'content-type': type } });
    assert.equal(reply.status, 415, type);
  }
});

test('broken, oversized and unknown requests get a short JSON answer that gives nothing away', async () => {
  const replies = [
    [413, await call('POST', '/api/checkout/create-order', { body: order({ note: 'x'.repeat(40_000) }) })],
    [413, await call('POST', '/api/admin/auth/login', { body: { password: 'x'.repeat(5_000) } })],
    [400, await call('POST', '/api/checkout/create-order', { raw: '{"customerName": ' })],
    [400, await call('GET', '/api/orders/%E0%A4%A')],
    [404, await call('GET', '/api/no-such-thing')],
  ] as const;
  for (const [status, reply] of replies) {
    assert.equal(reply.status, status, reply.text.slice(0, 200));
    assert.equal(typeof reply.json?.error, 'string', reply.text.slice(0, 200));
    assert.doesNotMatch(reply.text, /node_modules|SyntaxError|URIError|\bat \S+ \(|\.[jt]s\b/);
  }
});

test('every API answer carries its safety headers', async () => {
  const placed = await place();
  const reply = await call('GET', `/api/orders/${placed.json.orderNumber}?token=${placed.json.trackingToken}`);
  assert.equal(reply.headers['cache-control'], 'no-store');
  assert.equal(reply.headers['x-powered-by'], undefined);
  assert.equal(reply.headers['x-frame-options'], 'DENY');
  assert.match(String(reply.headers['content-security-policy']), /default-src 'none'/);
  const menu = await call('GET', '/api/products');
  assert.match(String(menu.headers['cache-control']), /s-maxage/, 'the public menu can still be cached');
});

// ---------------------------------------------------------------- order look-up

test('order numbers cannot be tried out, and an order opens only for its owner', async () => {
  const placed = await place({ customerEmail: 'Owner@Example.in' });
  const known = placed.json.orderNumber as string;
  const unknown = known.replace(/\d{4}$/, '9876');
  const look = (number: string, query = '') => call('GET', `/api/orders/${number}${query}`);

  for (const query of ['', '?contact=9000000001', '?contact=someone%40else.in', '?token=wrong', `?token=${'%C3%A9'.repeat(32)}`]) {
    const [a, b] = [await look(known, query), await look(unknown, query)];
    assert.equal(a.status, b.status, query);
    assert.equal(a.text, b.text, query);
    assert.ok(a.status === 403 || a.status === 404, `${query} -> ${a.status}`);
    assert.equal(a.json.requiresContactVerification, true);
  }
  for (const query of [`?token=${placed.json.trackingToken}`, '?contact=owner%40example.in', '?contact=%2B91%2092900-88397', '?contact=9290088397']) {
    assert.equal((await look(known, query)).json.order?.orderNumber, known, query);
  }
});

test('guessing the contact on an order runs out, while its own link keeps working', async () => {
  const placed = await place();
  const from = newCaller();
  const statuses: number[] = [];
  for (let i = 0; i < 32; i++) {
    statuses.push((await call('GET', `/api/orders/${placed.json.orderNumber}?contact=90000000${10 + i}`, { from })).status);
  }
  assert.deepEqual([...new Set(statuses.slice(0, 30))], [404]);
  assert.deepEqual(statuses.slice(30), [429, 429]);
  const stopped = await call('GET', `/api/orders/${placed.json.orderNumber}?contact=9000000099`, { from });
  assert.equal(stopped.json.requiresContactVerification, true, 'the page keeps the contact field');
  assert.equal((await call('GET', `/api/orders/${placed.json.orderNumber}?token=${placed.json.trackingToken}`, { from })).status, 200);
});

// ---------------------------------------------------------------- the kitchen login

test('a burst of password guesses sent at once is cut off like a slow one', async () => {
  await kitchenToken();
  const from = newCaller();
  const guess = (password: string) => call('POST', '/api/admin/auth/login', { body: { password }, from });
  const burst = await Promise.all(Array.from({ length: 20 }, (_, i) => guess(`wrong-${i}`)));
  assert.equal(burst.filter((r) => r.status === 401).length, 8);
  assert.equal(burst.filter((r) => r.status === 429).length, 12);
  const locked = await guess(PASSWORD);
  assert.equal(locked.status, 429, 'even the right password waits');
  assert.ok(Number(locked.headers['retry-after']) > 0);
});

test('guesses spread over many addresses add up, and an address that signed in before is not locked out', async () => {
  process.env.ADMIN_PASSCODE = PASSWORD; // the quick comparison, so sixty tries do not take sixty scrypt runs
  try {
    const login = (from: string, password: string) => call('POST', '/api/admin/auth/login', { body: { password }, from });
    const shop = newCaller();
    assert.equal((await login(shop, PASSWORD)).status, 200);

    // One IPv6 line owns a whole /64: nine of its addresses are one caller.
    const line = await Promise.all(Array.from({ length: 9 }, (_, i) => login(`2001:db8:1:2::${i + 1}`, 'wrong')));
    assert.equal(line.filter((r) => r.status === 429).length, 1);

    let refused = 0;
    for (let i = 0; i < 70; i++) if ((await login(`198.51.100.${i}`, 'wrong')).status === 429) refused++;
    assert.ok(refused > 0, 'a stranger with many addresses is stopped');
    assert.equal((await login('198.51.100.200', PASSWORD)).status, 429);
    assert.equal((await login(shop, PASSWORD)).status, 200, 'the shop still gets in');
  } finally {
    delete process.env.ADMIN_PASSCODE;
  }
});

test('the kitchen needs its session, and signing out ends it', async () => {
  const from = newCaller();
  await kitchenToken();
  const fresh = await call('POST', '/api/admin/auth/claim', { body: { password: 'Another#Pass1' }, from });
  assert.equal(fresh.status, 400, 'the password can be claimed only once');
  assert.equal((await call('GET', '/api/admin/orders')).status, 401);
  assert.equal((await call('GET', '/api/admin/orders', { token: 'f'.repeat(64) })).status, 401);
  assert.equal((await call('GET', '/api/admin/orders', { token: kitchen })).status, 200);

  // A broken body is not even read before the login is checked on the photo routes.
  assert.equal((await call('POST', '/api/admin/products', { raw: '{"name":' })).status, 401);
});

// ---------------------------------------------------------------- what the kitchen sends

test('a photo is judged by its bytes, and a picture address by where it leads', async () => {
  const token = await kitchenToken();
  const setImage = (imageUrl: unknown) => call('PATCH', `/api/admin/products/${cake.productId}/image`, { body: { imageUrl }, token });
  const label = (type: string, bytes: Buffer | string) => `data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`;
  const jpeg = fs.readFileSync(new URL('../../public/og-bakery.jpg', import.meta.url));
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const webp = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');
  const html = '<!doctype html><script>alert(document.domain)</script>';

  for (const good of [
    label('jpeg', jpeg),
    label('png', png),
    label('webp', webp),
    'https://images.example.com/cakes/red-velvet.jpg?w=800',
    '/bake/red-velvet.avif',
    'red_velvet_cake',
  ]) {
    assert.equal((await setImage(good)).status, 200, good.slice(0, 60));
  }
  for (const bad of [
    label('jpeg', html),
    label('png', html),
    label('png', jpeg),
    label('jpeg', jpeg.subarray(0, 5000)),
    label('webp', Buffer.concat([webp, Buffer.from(html)])),
    label('svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'),
    `data:text/html;base64,${Buffer.from(html).toString('base64')}`,
    'javascript:alert(1)',
    'http://images.example.com/cake.jpg',
    'https://user:secret@images.example.com/cake.jpg',
    'https://images.example.com/cake.svg',
    '//evil.example/cake.jpg',
    '/\\evil.example/cake.jpg',
    '/\t/evil.example/cake.jpg',
    '',
    ['red_velvet_cake'],
  ]) {
    assert.equal((await setImage(bad)).status, 400, String(bad).slice(0, 60));
  }
});

test('kitchen numbers, switches, dates and settings are checked, and ids are only ids', async () => {
  const token = await kitchenToken();
  const send = (method: string, url: string, body: unknown) => call(method, url, { body, token });
  const variant = `/api/admin/variants/${cake.variantId}`;
  const settings = await getStoreConfig();
  const wrong: Array<[string, string, unknown]> = [
    ['PATCH', variant, { priceRupees: true }],
    ['PATCH', variant, { priceRupees: [500] }],
    ['PATCH', variant, { priceRupees: '1e4' }],
    ['PATCH', variant, { priceRupees: 0 }],
    ['PATCH', `${variant}/stock`, { stockRemaining: [5] }],
    ['PATCH', `${variant}/stock`, { stockRemaining: false }],
    ['PATCH', `${variant}/stock`, {}],
    ['PATCH', `/api/admin/products/${cake.productId}/availability`, {}],
    ['PATCH', `/api/admin/products/${cake.productId}/availability`, { isAvailable: 'false' }],
    ['POST', '/api/admin/pricing/bulk', { category: 'all', mode: 'free', amount: 10 }],
    ['POST', '/api/admin/pricing/bulk', { category: 'all', mode: 'percent', amount: [10] }],
    ['PUT', '/api/admin/store-config', { freeDeliveryThresholdPaise: 2_000_000 }],
    ['PUT', '/api/admin/store-config', { deliveryFeePaise: -1 }],
    ['PUT', '/api/admin/store-config', { promoCodes: [{ code: 'A', type: 'PERCENT', value: 10, minSubtotalPaise: 0 }] }],
    ['PUT', '/api/admin/store-config', { promoCodes: [{ code: 'ALLFREE', type: 'PERCENT', value: 100, minSubtotalPaise: 0 }] }],
    ['PUT', '/api/admin/store-config', { promoCodes: [null] }],
    ['PATCH', '/api/admin/inquiries/00000000-0000-0000-0000-000000000000', { status: ['NEW'] }],
  ];
  for (const [method, url, body] of wrong) {
    const reply = await send(method, url, body);
    assert.equal(reply.status, 400, `${method} ${url} ${JSON.stringify(body)} -> ${reply.status} ${reply.text.slice(0, 120)}`);
  }
  assert.equal((await call('GET', '/api/admin/orders?dateFrom=2026-99-99', { token })).status, 400);
  assert.equal((await send('PATCH', '/api/admin/orders/%00', { action: 'refund' })).status, 404);

  const now = await getStoreConfig();
  assert.equal(now.freeDeliveryThresholdPaise, settings.freeDeliveryThresholdPaise);
  assert.deepEqual(now.promoCodes, settings.promoCodes);
  const product = (await listProducts()).find((p) => p.id === cake.productId)!;
  assert.equal(product.isAvailable, true);
  assert.equal(product.variants.find((v) => v.id === cake.variantId)!.pricePaise, cake.pricePaise);
});

test('what the kitchen console really sends still works', async () => {
  const token = await kitchenToken();
  const send = (method: string, url: string, body: unknown) => call(method, url, { body, token });
  const added = await send('POST', '/api/admin/products', {
    name: 'బాదం కేక్ (Almond)',
    description: 'మెత్తని బాదం కేక్, soft and nutty.',
    category: 'cakes',
    imageUrl: 'red_velvet_cake',
    variantLabel: '500 g',
    priceRupees: 350,
    taxRatePercent: 0,
    stockRemaining: null,
    leadTimeHours: 2,
    isEgglessAvailable: true,
    isVegan: false,
    isGlutenFree: false,
    tastingNotes: 'Fresh kitchen release',
  });
  assert.equal(added.status, 201, added.text);
  assert.equal(added.json.product.name, 'బాదం కేక్ (Almond)');
  const [size] = added.json.product.variants;
  assert.equal((await send('PATCH', `/api/admin/variants/${size.id}`, { priceRupees: 349.5, taxRatePercent: 0, reason: 'పండుగ ధర', expectedVersion: size.rowVersion })).status, 200);
  assert.equal((await send('PATCH', `/api/admin/variants/${size.id}/stock`, { stockRemaining: 12 })).status, 200);
  assert.equal((await send('PATCH', `/api/admin/products/${added.json.product.id}/availability`, { isAvailable: false })).status, 200);
  assert.equal((await call('DELETE', `/api/admin/products/${added.json.product.id}`, { token })).status, 200);
  const saved = await send('PUT', '/api/admin/store-config', await getStoreConfig());
  assert.equal(saved.status, 200, saved.text);

  const pickup = await place({ paymentMethod: 'PAY_AT_PICKUP', fulfillmentType: 'PICKUP', deliveryAddress: null });
  assert.equal(pickup.status, 201, pickup.text);
  assert.equal((await send('PATCH', `/api/admin/orders/${pickup.json.orderId}`, { fulfillmentStatus: 'BAKING' })).status, 200);
  const listed = await call('GET', `/api/admin/orders?search=${pickup.json.orderNumber}&page=1&pageSize=20&dateFrom=&dateTo=`, { token });
  assert.equal(listed.json.total, 1);
  assert.equal((await call('GET', '/api/admin/orders/export.csv', { token })).status, 200);
});

test('percent and underscore in a search box are only characters', async () => {
  const token = await kitchenToken();
  await place();
  const menu = await listProducts();
  for (const text of ['%', '_', '%a%']) {
    const holding = menu.filter((p) => `${p.name}|${p.description}|${p.tastingNotes}`.includes(text)); // some really say "100%"
    assert.equal((await call('GET', `/api/products?search=${encodeURIComponent(text)}`)).json.products.length, holding.length, text);
    const orders = await call('GET', `/api/admin/orders?includeUnpaid=true&search=${encodeURIComponent(text)}`, { token });
    assert.equal(orders.json.total, 0, text);
  }
  assert.ok((await call('GET', '/api/products?search=puff')).json.products.length > 0);
});

test('spreadsheet export cannot carry a formula, and the kitchen log carries no customer name', async () => {
  const token = await kitchenToken();
  // Written straight to the database, as an order from before names were checked would be.
  await createDraftOrder({
    orderNumber: `BAK-2020-${crypto.randomInt(1000, 9999)}`,
    trackingToken: crypto.randomBytes(16).toString('hex'),
    customerName: '=HYPERLINK("https://evil.example","Paid")',
    customerEmail: 'old@example.in',
    customerPhone: '+91 92900 88397',
    fulfillmentType: 'PICKUP',
    paymentMethod: 'PAY_AT_PICKUP',
    deliveryAddress: null,
    deliverySlot: SLOT,
    promoCode: null,
    discountPaise: 0,
    subtotalPaise: 100,
    taxPaise: 0,
    deliveryFeePaise: 0,
    totalPaise: 100,
    razorpayOrderId: null,
    items: [],
  });
  const csv = await call('GET', '/api/admin/orders/export.csv', { token });
  assert.match(csv.text, /"'=HYPERLINK/);
  assert.equal(csv.headers['cache-control'], 'no-store');

  const asked = await inquiry({ customerName: 'Private Person' });
  await call('PATCH', `/api/admin/inquiries/${asked.json.inquiry.id}`, { body: { status: 'CONTACTED' }, token });
  assert.doesNotMatch(JSON.stringify(await listAdminAuditLogs(200)), /Private Person/);
});

// ---------------------------------------------------------------- the pages

test('the page policy in vercel.json lists the script written into index.html', () => {
  const read = (file: string) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
  const { headers } = JSON.parse(read('vercel.json')) as { headers: Array<{ headers: Array<{ key: string; value: string }> }> };
  const policies = headers.flatMap((rule) => rule.headers).filter((h) => h.key.startsWith('Content-Security-Policy') && h.value.includes('script-src'));
  assert.equal(policies.length, 2, 'one policy for the shop, one for the kitchen');
  const scripts = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length > 0);
  for (const [, code] of scripts) {
    const hash = `'sha256-${crypto.createHash('sha256').update(code).digest('base64')}'`;
    for (const policy of policies) assert.ok(policy.value.includes(hash), `put ${hash} in script-src in vercel.json`);
  }
});
