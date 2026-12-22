import assert from 'node:assert/strict';
import test from 'node:test';
import { CATEGORY_ORDER, SERVICEABLE_PIN_ZONES } from './pricing.js';
import {
  buildLiveJsonLdGraph,
  buildPageMeta,
  escapeHtml,
  getCategoryPath,
  injectSeoIntoHtmlTemplate,
  parseCategorySlugFromPath,
  renderPrerenderBodyHtml,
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
    variants: [
      {
        id: 'var-1',
        productId: 'prod-1',
        label: '1 Piece',
        pricePaise: 4000,
        taxRateBps: 0,
        stockRemaining: 20,
        updatedAt: '',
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

test('buildPageMeta sets noindex-safe copy for admin and SEO-bounded copy for all public routes', () => {
  const adminMeta = buildPageMeta(null, true);
  assert.equal(adminMeta.canonicalPath, '/adminmama');

  const homeMeta = buildPageMeta(null, false);
  assert.equal(homeMeta.canonicalPath, '/');
  assert.ok(homeMeta.title.length >= 30 && homeMeta.title.length <= 60, homeMeta.title);
  assert.ok(homeMeta.description.length >= 120 && homeMeta.description.length <= 160, homeMeta.description);

  for (const cat of CATEGORY_ORDER) {
    const meta = buildPageMeta(cat, false);
    assert.ok(meta.title.length >= 30 && meta.title.length <= 60, `${cat} title len=${meta.title.length}`);
    assert.ok(meta.description.length >= 100 && meta.description.length <= 160, `${cat} desc len=${meta.description.length}`);
    assert.match(meta.title, /Chirala/);
  }
});

test('serializeJsonLdSafely escapes < so script breakout is impossible', () => {
  const graph = buildLiveJsonLdGraph(SAMPLE_PRODUCTS, 'puffs');
  const serialized = serializeJsonLdSafely(graph);
  assert.equal(serialized.includes('<'), false);
  assert.equal(serialized.includes('\\u003c/script>'), true);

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

  // Category pages omit duplicate FAQPage node
  assert.equal(parsed['@graph'].some((n) => n['@type'] === 'FAQPage'), false);
});

test('homepage JSON-LD includes all 7 Chirala PIN zones, alternateName, contactPoint, and FAQPage', () => {
  const graph = buildLiveJsonLdGraph(SAMPLE_PRODUCTS, null);
  const nodes = graph['@graph'] as Array<Record<string, unknown>>;
  const bakery = nodes.find((n) => n['@id'] === 'https://gurukrupabakery.in/#bakery') as {
    alternateName: string[];
    hasMap: string;
    contactPoint: { telephone: string };
    areaServed: Array<{ address: { postalCode: string } }>;
  };
  assert.ok(bakery);
  assert.ok(bakery.alternateName.includes('Gurukrupa Bakery Chirala'));
  assert.match(bakery.hasMap, /^https:\/\/www\.google\.com\/maps\/search\//);
  assert.equal(bakery.contactPoint.telephone, '+91-92900-88397');

  const schemaPins = new Set(bakery.areaServed.map((p) => p.address.postalCode));
  for (const pin of Object.keys(SERVICEABLE_PIN_ZONES)) {
    assert.equal(schemaPins.has(pin), true, `Missing PIN ${pin} in areaServed`);
  }

  assert.equal(nodes.some((n) => n['@type'] === 'FAQPage'), true);
});

test('escapeHtml and renderPrerenderBodyHtml escape XSS and emit internal category links', () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  const html = renderPrerenderBodyHtml(SAMPLE_PRODUCTS, 'puffs');
  assert.equal(html.includes('<script>alert(1)</script>'), false);
  assert.equal(html.includes('&lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt;'), true);
  assert.equal(html.includes('href="/cool-cakes"'), true);
  assert.equal(html.includes('href="/puffs"'), true);
  assert.equal(html.includes('₹40'), true);
  assert.equal(html.includes('523156'), true);
  assert.equal(html.includes('523165'), true);
  assert.equal(html.includes('523187'), true);
});

test('injectSeoIntoHtmlTemplate rewrites canonical, meta, JSON-LD, and root cleanly', () => {
  const template = `<!doctype html><html><head>
    <title>Old</title>
    <meta name="description" content="Old desc" />
    <link rel="canonical" href="https://gurukrupabakery.in/" />
    <meta property="og:url" content="https://gurukrupabakery.in/" />
    <meta property="og:title" content="Old" />
    <meta property="og:description" content="Old desc" />
    <meta name="twitter:title" content="Old" />
    <meta name="twitter:description" content="Old desc" />
    <script id="gurukrupa-live-jsonld" type="application/ld+json">{}</script>
  </head><body>
    <div id="root"><p>placeholder</p></div>
    <script type="module" src="/src/main.tsx"></script>
  </body></html>`;

  const meta = buildPageMeta('puffs', false);
  const jsonLdSerialized = serializeJsonLdSafely(buildLiveJsonLdGraph(SAMPLE_PRODUCTS, 'puffs'));
  const bodyHtml = renderPrerenderBodyHtml(SAMPLE_PRODUCTS, 'puffs');
  const out = injectSeoIntoHtmlTemplate(template, { meta, jsonLdSerialized, bodyHtml });

  assert.equal(out.includes('<link rel="canonical" href="https://gurukrupabakery.in/puffs" />'), true);
  assert.equal(out.includes('<meta property="og:url" content="https://gurukrupabakery.in/puffs" />'), true);
  assert.equal(out.includes(`<title>${escapeHtml(meta.title)}</title>`), true);
  assert.equal(out.includes('<script type="module" src="/src/main.tsx"></script>'), true);
  assert.equal((out.match(/id="gurukrupa-live-jsonld"/g) ?? []).length, 1);

  const viteProdTemplate = template
    .replace('</head>', '<script type="module" crossorigin src="/assets/index-abc.js"></script></head>')
    .replace('<script type="module" src="/src/main.tsx"></script>', '');
  const prodOut = injectSeoIntoHtmlTemplate(viteProdTemplate, { meta, jsonLdSerialized, bodyHtml });
  assert.equal(prodOut.includes('<script type="module" crossorigin src="/assets/index-abc.js"></script>'), true);
  assert.equal(prodOut.includes('</body>'), true);
  assert.equal(prodOut.includes('<link rel="canonical" href="https://gurukrupabakery.in/puffs" />'), true);

  assert.throws(
    () => injectSeoIntoHtmlTemplate('<html></html>', { meta, jsonLdSerialized, bodyHtml }),
    /missing required marker/i
  );
});
