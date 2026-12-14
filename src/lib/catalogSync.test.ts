import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyProductPatch,
  applyVariantPatch,
  buildCatalogUrl,
  removeProductFromList,
} from './catalogSync';
import type { Product } from './types';

const sampleProducts: Product[] = [
  {
    id: 'prod-boost-puff',
    slug: 'boost-puff',
    name: 'Boost Puff',
    description: 'Flaky puff dusted with malted chocolate.',
    category: 'puffs',
    imageUrl: 'boost_puff',
    isEgglessAvailable: true,
    isVegan: false,
    isGlutenFree: false,
    leadTimeHours: 2,
    isAvailable: true,
    tastingNotes: 'Crispy & sweet',
    rowVersion: 1,
    variants: [
      {
        id: 'var-boost-puff-1',
        productId: 'prod-boost-puff',
        label: '1 Piece',
        pricePaise: 1500,
        taxRateBps: 0,
        stockRemaining: null,
        rowVersion: 1,
      },
    ],
  },
];

test('buildCatalogUrl generates version-addressed, fresh, and default catalog URLs', () => {
  assert.equal(buildCatalogUrl(), '/api/products');
  assert.equal(buildCatalogUrl({ version: 12 }), '/api/products?v=12');
  assert.equal(buildCatalogUrl({ version: 0 }), '/api/products');
  assert.equal(buildCatalogUrl({ fresh: true, version: 12 }), '/api/products?fresh=1');
});

test('applyProductPatch updates existing product and appends new product immutably', () => {
  const soldOut = { ...sampleProducts[0], isAvailable: false, rowVersion: 2 };
  const updated = applyProductPatch(sampleProducts, soldOut);
  assert.equal(updated.length, 1);
  assert.equal(updated[0].isAvailable, false);
  assert.equal(updated[0].rowVersion, 2);
  // Original array untouched
  assert.equal(sampleProducts[0].isAvailable, true);

  const brandNew: Product = { ...sampleProducts[0], id: 'prod-new', name: 'New Bake' };
  const appended = applyProductPatch(updated, brandNew);
  assert.equal(appended.length, 2);
});

test('applyVariantPatch updates matching variant price/stock/rowVersion without mutating input', () => {
  const patched = applyVariantPatch(sampleProducts, {
    ...sampleProducts[0].variants[0],
    pricePaise: 2200,
    stockRemaining: 5,
    rowVersion: 2,
  });
  assert.equal(patched[0].variants[0].pricePaise, 2200);
  assert.equal(patched[0].variants[0].stockRemaining, 5);
  assert.equal(patched[0].variants[0].rowVersion, 2);
  assert.equal(sampleProducts[0].variants[0].pricePaise, 1500);
});

test('removeProductFromList drops deleted product cleanly', () => {
  const remaining = removeProductFromList(sampleProducts, 'prod-boost-puff');
  assert.equal(remaining.length, 0);
});
