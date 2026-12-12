import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeHmacSha256,
  getNextFulfillmentStatus,
  isValidAdminTransition,
  sanitizeCsvCell,
  verifyRazorpayCheckoutSignature,
  verifyRazorpayWebhookSignature,
} from './razorpay';

test('verifyRazorpayWebhookSignature validates raw payload HMAC-SHA256 using timingSafeEqual', () => {
  const secret = 'whsec_test_bakery_secret_123';
  const rawBody = JSON.stringify({ event: 'order.paid', payload: { order: { entity: { id: 'order_123' } } } });
  const validSig = computeHmacSha256(rawBody, secret);

  assert.equal(verifyRazorpayWebhookSignature(rawBody, validSig, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(rawBody + ' ', validSig, secret), false);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, 'deadbeef', secret), false);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, undefined, secret), false);
});

test('verifyRazorpayCheckoutSignature verifies order_id|payment_id digest', () => {
  const keySecret = 'rzp_test_secret_abc';
  const orderId = 'order_MC_9001';
  const paymentId = 'pay_MC_5555';
  const validSig = computeHmacSha256(`${orderId}|${paymentId}`, keySecret);

  assert.equal(verifyRazorpayCheckoutSignature(orderId, paymentId, validSig, keySecret), true);
  assert.equal(verifyRazorpayCheckoutSignature(orderId, 'pay_tampered', validSig, keySecret), false);
});

test('kitchen fulfillment state machine advances sequentially and prevents skipping or mutating terminal orders', () => {
  assert.equal(getNextFulfillmentStatus('CONFIRMED'), 'BAKING');
  assert.equal(getNextFulfillmentStatus('BAKING'), 'OUT_FOR_DELIVERY');
  assert.equal(getNextFulfillmentStatus('OUT_FOR_DELIVERY'), 'DELIVERED');
  assert.equal(getNextFulfillmentStatus('DELIVERED'), null);

  assert.equal(isValidAdminTransition('CONFIRMED', 'BAKING'), true);
  assert.equal(isValidAdminTransition('CONFIRMED', 'DELIVERED'), false);
  assert.equal(isValidAdminTransition('AWAITING_PAYMENT', 'BAKING'), false);
  assert.equal(isValidAdminTransition('DELIVERED', 'CANCELLED'), false);
  assert.equal(isValidAdminTransition('BAKING', 'CANCELLED'), true);
});

test('sanitizeCsvCell neutralizes spreadsheet formula injection and escapes quotes/commas', () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`);
  assert.equal(sanitizeCsvCell('+SUM(A1:A5)'), `'+SUM(A1:A5)`);
  assert.equal(sanitizeCsvCell('Indiranagar, 100ft Rd'), '"Indiranagar, 100ft Rd"');
  assert.equal(sanitizeCsvCell('Happy Birthday'), 'Happy Birthday');
});
