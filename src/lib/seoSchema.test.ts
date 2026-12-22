import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLiveJsonLdGraph,
  buildPageMeta,
  getCategoryPath,
  parseCategorySlugFromPath,
  serializeJsonLdSafely,
} from './seoSchema.js';
import type { Product } from './types.js';

const SAMPLE_PRODUCTS: Product[] = [
  {
    id: 'prod-1',
    slug: 'paneer-puff',
    name: 'Paneer Puff </script><script>alert(1)</script>',
    description: 'Crispy puff pastry filled with spiced paneer.',
    category: 'puffs',
    imageUrl: 'paneer_puff',
    isFeatured: true,
    isAvailable: true,
    isEgglessAvailable: true,
    isVegan: false,
    isGlutenFree: false,
    leadTimeHours: 2,
    tastingNotes: 'Warm & flaky',
    rowVersion: 1,
    variants: [
      {
        id: 'var-1',
        productId: 'prod-1',
        label: '1 Piece',
        pricePaise: 4000,
        taxRateBps: 0,
        stockRemaining: 20,
        rowVersion: 1,
      },
    ],
  },
];

test('parseCategorySlugFromPath resolves root and /menu/ aliases', () => {
  assert.equal(parseCategorySlugFromPath('/puffs'), 'puffs');
  assert.equal(parseCategorySlugFromPath('/cool-cakes/'), 'cool_cakes');
  assert.equal(parseCategorySlugFromPath('/menu/biscuits'), 'biscuits');
  assert.equal(parseCategorySlugFromPath('/'), null);
  assert.equal(parseCategorySlugFromPath('/unknown-route'), null);
  assert.equal(parseCategorySlugFromPath('/adminmama'), null);
});

test('getCategoryPath returns canonical clean URLs', () => {
  assert.equal(getCategoryPath('all'), '/');
  assert.equal(getCategoryPath('cool_cakes'), '/cool-cakes');
  assert.equal(getCategoryPath('puffs'), '/puffs');
});

test('buildPageMeta sets noindex-safe copy for admin and local copy for category', () => {
  const adminMeta = buildPageMeta(null, true);
  assert.equal(adminMeta.canonicalPath, '/adminmama');
  const catMeta = buildPageMeta('puffs', false);
  assert.equal(catMeta.canonicalPath, '/puffs');
  assert.match(catMeta.title, /Hot Oven Puffs/);
  assert.match(catMeta.title, /Chirala/);
});

test('serializeJsonLdSafely escapes < so script breakout is impossible', () => {
  const graph = buildLiveJsonLdGraph(SAMPLE_PRODUCTS, 'puffs');
  const serialized = serializeJsonLdSafely(graph);
  assert.equal(serialized.includes('<'), false);
  assert.equal(serialized.includes('\\u003c/script>'), true);

  // Parsed JSON still preserves valid Schema.org structure and live INR price
  const parsed = JSON.parse(serialized) as { '@graph': Array<Record<string, unknown>> };
  const menuNode = parsed['@graph'].find((n) => n['@type'] === 'Menu') as {
    hasMenuSection: Array<{
      name: string;
      hasMenuItem: Array<{ offers: { price: string; priceCurrency: string } }>;
    }>;
  };
  assert.ok(menuNode);
  assert.equal(menuNode.hasMenuSection.length, 1);
  assert.equal(menuNode.hasMenuSection[0].hasMenuItem[0].offers.price, '40');
  assert.equal(menuNode.hasMenuSection[0].hasMenuItem[0].offers.priceCurrency, 'INR');
});
