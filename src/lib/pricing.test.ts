import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCustomerWhatsAppUrl,
  calculateOrderPricing,
  computeAdjustedPricePaise,
  computeVariantFinalPricePaise,
  computeVariantTaxPaise,
  DEFAULT_STORE_CONFIG,
  DELIVERY_FEE_PAISE,
  describePromoScope,
  formatINR,
  getAvailableDeliverySlots,
  isDeliverySlotValid,
  matchesWeightToken,
  sanitizeInscription,
  validatePinCode,
} from './pricing';

test('formatINR formats integer paise cleanly in Indian numbering system', () => {
  assert.equal(formatINR(37500), '₹375');
  assert.equal(formatINR(39375), '₹393.75');
  assert.equal(formatINR(125000, { showDecimals: true }), '₹1,250.00');
  assert.equal(formatINR(12500000), '₹1,25,000');
});

test('variant tax helpers default to zero GST and still compute explicit tax rates when provided', () => {
  // Default direct bakery pricing (0% GST)
  assert.equal(computeVariantTaxPaise(37500), 0);
  assert.equal(computeVariantFinalPricePaise(37500), 37500);

  // Explicit tax rate calculation still works cleanly when supplied
  assert.equal(computeVariantTaxPaise(37500, 500), 1875);
  assert.equal(computeVariantFinalPricePaise(37500, 500), 39375);
});

test('computeAdjustedPricePaise supports bulk percentage and flat INR rate updates with rounding', () => {
  // +10% on ₹375 rounded to nearest ₹5 -> ₹412.50 -> ₹415
  assert.equal(
    computeAdjustedPricePaise({
      currentPricePaise: 37500,
      mode: 'percent',
      amount: 10,
      roundToNearestRupee: 5,
    }),
    41500
  );

  // +₹15 flat on ₹40 Paneer Puff -> ₹55
  assert.equal(
    computeAdjustedPricePaise({
      currentPricePaise: 4000,
      mode: 'flat_rupees',
      amount: 15,
      roundToNearestRupee: 1,
    }),
    5500
  );

  // Floor protection: never drops below ₹5 (500 paise)
  assert.equal(
    computeAdjustedPricePaise({
      currentPricePaise: 1500,
      mode: 'flat_rupees',
      amount: -50,
      roundToNearestRupee: 1,
    }),
    500
  );
});

test('calculateOrderPricing enforces integer paise math, zero default GST, promo codes, and free delivery threshold', () => {
  // Below ₹499 threshold with DELIVERY -> ₹40 delivery fee applies, ₹0 GST
  const smallDelivery = calculateOrderPricing({
    items: [{ unitPricePaise: 37500, quantity: 1 }],
    fulfillmentType: 'DELIVERY',
  });
  assert.equal(smallDelivery.subtotalPaise, 37500);
  assert.equal(smallDelivery.discountPaise, 0);
  assert.equal(smallDelivery.taxPaise, 0);
  assert.equal(smallDelivery.deliveryFeePaise, DELIVERY_FEE_PAISE);
  assert.equal(smallDelivery.totalPaise, 37500 + DELIVERY_FEE_PAISE);

  // Above ₹499 threshold with FRESH10 promo -> 10% discount, complimentary delivery, ₹0 GST
  const promoOrder = calculateOrderPricing({
    items: [{ unitPricePaise: 90000, quantity: 1 }],
    fulfillmentType: 'DELIVERY',
    promoCode: 'fresh10',
  });
  assert.equal(promoOrder.appliedPromo, 'FRESH10');
  assert.equal(promoOrder.discountPaise, 9000);
  assert.equal(promoOrder.taxablePaise, 81000);
  assert.equal(promoOrder.taxPaise, 0);
  assert.equal(promoOrder.deliveryFeePaise, 0);
  assert.equal(promoOrder.totalPaise, 81000);

  // Pickup always waives delivery fee
  const pickupOrder = calculateOrderPricing({
    items: [{ unitPricePaise: 5500, quantity: 2 }],
    fulfillmentType: 'PICKUP',
  });
  assert.equal(pickupOrder.deliveryFeePaise, 0);
  assert.equal(pickupOrder.taxPaise, 0);
  assert.equal(pickupOrder.totalPaise, 11000);
});

test('calculateOrderPricing rejects invalid promo codes without crashing', () => {
  const res = calculateOrderPricing({
    items: [{ unitPricePaise: 45000, quantity: 1 }],
    fulfillmentType: 'DELIVERY',
    promoCode: 'FAKE99',
  });
  assert.equal(res.appliedPromo, null);
  assert.equal(res.discountPaise, 0);
  assert.match(res.promoError ?? '', /not valid/i);
});

test('validatePinCode checks 6-digit format and Chirala local delivery zones', () => {
  const valid = validatePinCode('523155');
  assert.equal(valid.serviceable, true);
  assert.equal(valid.area, 'Muntha Vari Centre & Chirala Town');

  const outOfRange = validatePinCode('110001');
  assert.equal(outOfRange.serviceable, false);

  const malformed = validatePinCode('5231');
  assert.equal(malformed.serviceable, false);
});

test('sanitizeInscription trims and enforces 40 character ceiling', () => {
  const longText = 'Happy 30th Birthday to our dearest Ananya Sharma from everyone';
  const cleaned = sanitizeInscription(longText);
  assert.equal(cleaned.length, 40);
  assert.equal(sanitizeInscription('  Happy\nBirthday!  '), 'Happy Birthday!');
});

test('lead time enforcement blocks same-day slots for 24h custom cakes while allowing pastries', () => {
  const morningNow = new Date(2026, 11, 12, 8, 0, 0, 0);
  const pastrySlots = getAvailableDeliverySlots(2, morningNow);
  assert.ok(pastrySlots.some((s) => s.dayLabel === 'Today'));

  const cakeSlots = getAvailableDeliverySlots(24, morningNow);
  assert.equal(cakeSlots.some((s) => s.dayLabel === 'Today'), false);
  assert.ok(cakeSlots.some((s) => s.dayLabel === 'Tomorrow'));

  assert.equal(isDeliverySlotValid(pastrySlots[0].iso, 24, morningNow), false);
  assert.equal(isDeliverySlotValid(cakeSlots[0].iso, 24, morningNow), true);
});

test('QR10 initial welcome offer gives 10% off on any subtotal with zero minimum', () => {
  assert.equal(DEFAULT_STORE_CONFIG.defaultQrPromoCode, 'QR10');
  const res = calculateOrderPricing({
    items: [
      {
        productId: 'p1',
        category: 'cool_cakes',
        variantLabel: '500 Grams',
        unitPricePaise: 37500,
        quantity: 1,
      },
    ],
    fulfillmentType: 'PICKUP',
    promoCode: 'qr10',
  });
  assert.equal(res.appliedPromo, 'QR10');
  assert.equal(res.eligibleSubtotalPaise, 37500);
  assert.equal(res.discountPaise, 3750);
  assert.equal(res.totalPaise, 33750);
});

test('matchesWeightToken normalizes common bakery weight spellings', () => {
  assert.equal(matchesWeightToken('500 Grams', '500g'), true);
  assert.equal(matchesWeightToken('Half Kg Cool', '500g'), true);
  assert.equal(matchesWeightToken('1/2 kg', '500g'), true);
  assert.equal(matchesWeightToken('1 Kg', '1kg'), true);
  assert.equal(matchesWeightToken('1000g', '1kg'), true);
  assert.equal(matchesWeightToken('250 g Pack', '250g'), true);
  assert.equal(matchesWeightToken('1 Kg', '500g'), false);
  assert.equal(matchesWeightToken('Single Piece', '1kg'), false);
});

test('scoped promo discounts only eligible cake categories and weights while excluding puffs', () => {
  const cakeRule = {
    code: 'CAKE10',
    type: 'PERCENT' as const,
    value: 10,
    minSubtotalPaise: 0,
    label: '10% off cakes (500g & 1kg)',
    active: true,
    applicableCategories: ['cool_cakes' as const, 'cakes' as const],
    applicableWeightTokens: ['500g', '1kg'],
  };
  assert.equal(
    describePromoScope(cakeRule),
    'Cool Cakes, Cakes · Half Kg / 500g & 1 Kg'
  );

  // Mixed bag: ₹450 Cool Cake (500g) + ₹50 Egg Puff -> 10% applies ONLY to ₹450 cake (₹45 off)
  const mixed = calculateOrderPricing({
    items: [
      {
        productId: 'cake-1',
        category: 'cool_cakes',
        variantLabel: '500 Grams',
        unitPricePaise: 45000,
        quantity: 1,
      },
      {
        productId: 'puff-1',
        category: 'puffs',
        variantLabel: '1 Piece',
        unitPricePaise: 5000,
        quantity: 1,
      },
    ],
    fulfillmentType: 'PICKUP',
    promoCode: 'CAKE10',
    storeConfig: { promoCodes: [cakeRule] },
  });
  assert.equal(mixed.appliedPromo, 'CAKE10');
  assert.equal(mixed.subtotalPaise, 50000);
  assert.equal(mixed.eligibleSubtotalPaise, 45000);
  assert.equal(mixed.discountPaise, 4500);
  assert.equal(mixed.totalPaise, 45500);

  // Non-matching bag: only Egg Puff -> rejected with scope message
  const puffsOnly = calculateOrderPricing({
    items: [
      {
        productId: 'puff-1',
        category: 'puffs',
        variantLabel: '1 Piece',
        unitPricePaise: 5000,
        quantity: 2,
      },
    ],
    fulfillmentType: 'PICKUP',
    promoCode: 'CAKE10',
    storeConfig: { promoCodes: [cakeRule] },
  });
  assert.equal(puffsOnly.appliedPromo, null);
  assert.equal(puffsOnly.eligibleSubtotalPaise, 0);
  assert.equal(puffsOnly.discountPaise, 0);
  assert.match(puffsOnly.promoError ?? '', /Cool Cakes, Cakes/);
});

test('daily pickup slots run through 8:30 PM – 9:45 PM every day', () => {
  const morning = new Date(2026, 11, 12, 8, 0, 0, 0);
  const slots = getAvailableDeliverySlots(2, morning, 3, {
    minNoticeMinutes: 30,
    allowActiveWindow: true,
  });

  for (const day of ['Today', 'Tomorrow']) {
    const daySlots = slots.filter((s) => s.dayLabel === day);
    assert.ok(daySlots.length > 0, `Expected slots for ${day}`);
    assert.equal(daySlots[daySlots.length - 1].windowLabel, '8:30 PM – 9:45 PM');
  }
});

test('quick walk-in pickup allows active 8:30 PM – 9:45 PM window at 8:45 PM and blocks it at 9:25 PM', () => {
  const quickOpts = { minNoticeMinutes: 30, allowActiveWindow: true };

  // 8:45 PM: 60 minutes left before 9:45 PM -> allowed
  const eveningOpen = new Date(2026, 11, 12, 20, 45, 0, 0);
  const openSlots = getAvailableDeliverySlots(2, eveningOpen, 2, quickOpts);
  const tonightLast = openSlots.find(
    (s) => s.dayLabel === 'Today' && s.windowLabel === '8:30 PM – 9:45 PM'
  );
  assert.ok(tonightLast, 'Expected 8:30 PM – 9:45 PM to remain open at 8:45 PM');
  assert.equal(isDeliverySlotValid(tonightLast.iso, 2, eveningOpen, quickOpts), true);

  // 9:25 PM: only 20 minutes left before 9:45 PM (below 30m notice - 10m grace boundary check at 9:26) -> closed
  const lateClosed = new Date(2026, 11, 12, 21, 26, 0, 0);
  assert.equal(isDeliverySlotValid(tonightLast.iso, 2, lateClosed, quickOpts), false);
  const lateSlots = getAvailableDeliverySlots(2, lateClosed, 2, quickOpts);
  assert.equal(
    lateSlots.some((s) => s.dayLabel === 'Today'),
    false,
    'No same-day pickup slot should remain open past notice cutoff'
  );
});

test('buildCustomerWhatsAppUrl targets normalized customer number instead of shop number', () => {
  const tenDigit = buildCustomerWhatsAppUrl('9848055123', 'Hello!');
  assert.equal(tenDigit, 'https://wa.me/919848055123?text=Hello!');

  const plusFormatted = buildCustomerWhatsAppUrl('+91 98480 77412', 'Order ready');
  assert.equal(plusFormatted, 'https://wa.me/919848077412?text=Order%20ready');

  const leadingZero = buildCustomerWhatsAppUrl('09876543210', 'Hi');
  assert.equal(leadingZero, 'https://wa.me/919876543210?text=Hi');

  const emptyFallback = buildCustomerWhatsAppUrl('', 'Hi');
  assert.equal(emptyFallback, 'https://wa.me/919290088397?text=Hi');
});
