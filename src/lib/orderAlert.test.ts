import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatAlertTitle,
  getNextOrderAction,
  getOrderStatusLabel,
  isOrderUnseenByAdmin,
} from './orderAlert';

test('pickup orders use plain counter-friendly labels and actions', () => {
  assert.equal(getOrderStatusLabel('CONFIRMED', 'PICKUP'), 'New Pickup');
  assert.equal(getOrderStatusLabel('BAKING', 'PICKUP'), 'Preparing');
  assert.equal(getOrderStatusLabel('OUT_FOR_DELIVERY', 'PICKUP'), 'Ready for Pickup');
  assert.equal(getOrderStatusLabel('DELIVERED', 'PICKUP'), 'Picked Up');

  assert.deepEqual(getNextOrderAction('CONFIRMED', 'PICKUP'), {
    next: 'BAKING',
    label: 'Start Preparing',
  });
  assert.deepEqual(getNextOrderAction('BAKING', 'PICKUP'), {
    next: 'OUT_FOR_DELIVERY',
    label: 'Ready for Pickup',
  });
  assert.deepEqual(getNextOrderAction('OUT_FOR_DELIVERY', 'PICKUP'), {
    next: 'DELIVERED',
    label: 'Mark Picked Up',
  });
  assert.equal(getNextOrderAction('DELIVERED', 'PICKUP'), null);
});

test('delivery orders keep delivery labels intact', () => {
  assert.equal(getOrderStatusLabel('OUT_FOR_DELIVERY', 'DELIVERY'), 'Out for Delivery');
  assert.deepEqual(getNextOrderAction('BAKING', 'DELIVERY'), {
    next: 'OUT_FOR_DELIVERY',
    label: 'Dispatch Order',
  });
});

test('isOrderUnseenByAdmin flags only unacknowledged confirmed payable/pickup orders', () => {
  assert.equal(
    isOrderUnseenByAdmin({
      fulfillmentStatus: 'CONFIRMED',
      paymentStatus: 'PENDING_PAYMENT',
      paymentMethod: 'PAY_AT_PICKUP',
      adminAcknowledgedAt: null,
    }),
    true
  );
  assert.equal(
    isOrderUnseenByAdmin({
      fulfillmentStatus: 'CONFIRMED',
      paymentStatus: 'PAID',
      paymentMethod: 'ONLINE',
      adminAcknowledgedAt: null,
    }),
    true
  );
  assert.equal(
    isOrderUnseenByAdmin({
      fulfillmentStatus: 'CONFIRMED',
      paymentStatus: 'PAID',
      paymentMethod: 'ONLINE',
      adminAcknowledgedAt: '2026-12-23T10:00:00.000Z',
    }),
    false
  );
  assert.equal(
    isOrderUnseenByAdmin({
      fulfillmentStatus: 'AWAITING_PAYMENT',
      paymentStatus: 'PENDING_PAYMENT',
      paymentMethod: 'ONLINE',
      adminAcknowledgedAt: null,
    }),
    false
  );
  assert.equal(
    isOrderUnseenByAdmin({
      fulfillmentStatus: 'BAKING',
      paymentStatus: 'PAID',
      paymentMethod: 'PAY_AT_PICKUP',
      adminAcknowledgedAt: null,
    }),
    false
  );
});

test('formatAlertTitle flashes count when unseen orders exist and resets cleanly at 0', () => {
  assert.equal(formatAlertTitle(0, true, 'Gurukrupa Admin'), 'Gurukrupa Admin');
  assert.equal(
    formatAlertTitle(2, true, 'Gurukrupa Admin'),
    '(2) NEW ORDER · Tap to check!'
  );
  assert.equal(
    formatAlertTitle(2, false, 'Gurukrupa Admin'),
    '(2) Waiting at Shop Counter'
  );
});
