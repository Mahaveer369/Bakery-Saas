import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { BagBar } from '../components/BagBar';
import { BulkInquiryModal } from '../components/BulkInquiryModal';
import { CartDrawer } from '../components/CartDrawer';
import { CheckoutView } from '../components/CheckoutView';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { HeroSlider } from '../components/HeroSlider';
import { OrderTrackingView } from '../components/OrderTrackingView';
import { ProductSheet } from '../components/ProductCustomizerModal';
import { RateCard } from '../components/RateCard';
import { StorefrontView } from '../components/StorefrontView';
import { useCartStore } from '../store/useCartStore';
import { PHOTO_CREDITS } from './photoCredits';
import { displayName, searchProducts, sizeLabel } from './display';
import { calculateOrderPricing, CATEGORY_META, CATEGORY_ORDER, DEFAULT_STORE_CONFIG, SERVICEABLE_PIN_ZONES, SHOP_INFO, validatePinCode } from './pricing';
import { buildPageMeta, homepageFaq, teluguTitle } from './seoSchema';
import { INITIAL_STATIC_CATALOG } from './staticCatalog';
import { AREAS, describe, fieldError, formWords, notesLine, say, teluguName } from './telugu';
import type { FulfillmentStatus, OrderRecord, Product, RecentOrderSummary } from './types';

const LATIN = /\p{Script=Latin}/u;
const nothing = () => {};
const bake = (slug: string) => INITIAL_STATIC_CATALOG.find((p) => p.slug === slug)!;

/* ------------------------------------------------- What a customer reads or hears */

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };
const decode = (html: string) => html.replace(/&(amp|lt|gt|quot|#x27);/g, (_m, name: string) => NAMED[name]);

/** Every piece of text on the page, and the words a screen reader or a tooltip takes from attributes. */
function wordsIn(view: ReactElement): string[] {
  const html = renderToString(view).replace(/<!--.*?-->/g, '');
  const text = [...html.matchAll(/>([^<]+)/g), ...html.matchAll(/ (?:placeholder|aria-label|aria-description|aria-valuetext|alt|title)="([^"]*)"/g)];
  return text.map(([, words]) => decode(words).trim()).filter(Boolean);
}

/** Only these may stay in English: coupon codes, order numbers, and the names on a photo credit. */
const ALLOWED = [
  ...DEFAULT_STORE_CONFIG.promoCodes.map((p) => p.code),
  ...PHOTO_CREDITS.flatMap((p) => [p.by, p.licence]),
];

/** `typed` is what the customer wrote themselves in this state. `expected` proves the state was drawn at all. */
function inTelugu(state: string, view: () => ReactElement, expected: string, typed: string[] = []) {
  test(`no English: ${state}`, () => {
    const words = wordsIn(view());
    assert.ok(words.some((w) => w.includes(expected)), `"${expected}" is on the page:\n${words.slice(0, 40).join('\n')}`);
    const left = words.filter((w) => LATIN.test([...ALLOWED, ...typed].reduce((rest, own) => rest.replaceAll(own, ''), w)));
    assert.deepEqual([...new Set(left)], []);
  });
}

/* ------------------------------------------------------------------ The things on sale */

/** An item the owner added in the kitchen console: nobody translated it. */
const ADDED: Product = {
  ...bake('red-velvet-cool-cake'),
  id: 'added', slug: 'kunafa-chocolate-cool-cake-9f3a', name: 'Kunafa Chocolate Cool Cake [Festival Special]',
  description: 'Crispy kunafa over dark chocolate.', tastingNotes: 'Crispy · Rich',
};
const MENU = [...INITIAL_STATIC_CATALOG, ADDED];
const PAUSED_SHOP = { ...DEFAULT_STORE_CONFIG, isOpen: false };

test('every item has a Telugu name, description, tasting notes and sizes, and English is unchanged', () => {
  for (const p of INITIAL_STATIC_CATALOG) {
    for (const words of [displayName(p.name, 'te'), describe(p, 'te'), notesLine(p, 'te'), ...p.variants.map((v) => sizeLabel(v.label, 'te'))]) {
      assert.ok(words && !LATIN.test(words), `${p.name}: "${words}"`);
    }
    // Written by hand, not spelled out by the fallback for new items.
    assert.ok(describe(p, 'te').length > 20, p.name);
    assert.equal(displayName(p.name), p.name.replace(/\s*\[.*\]$/, ''));
    assert.equal(describe(p, 'en'), p.description);
    if (/egg/i.test(p.name)) assert.match(displayName(p.name, 'te'), /ఎగ్/, `${p.name} still says egg or eggless`);
  }
  assert.deepEqual(Object.keys(AREAS).sort(), Object.keys(SERVICEABLE_PIN_ZONES).sort());
});

test('an item the owner adds gets a Telugu name by sound, and no English description', () => {
  assert.equal(displayName(ADDED.name, 'te'), 'కునఫా చాక్లెట్ కూల్ కేక్');
  assert.equal(describe(ADDED, 'te'), '');
  assert.equal(describe({ ...ADDED, description: 'కరకరలాడే కునఫా.' }, 'te'), 'కరకరలాడే కునఫా.', 'one typed in Telugu is shown');
  assert.equal(notesLine(ADDED, 'te'), '');
  for (const name of ['BBQ Chicken Pizza', 'Café Mocha', 'M&M Cookies', '7up', "Mother's Day Cake", 'Xylo Quiche', 'పనీర్ Roll', 'Ooty Varki', 'Zzz']) {
    assert.ok(teluguName(name) && !LATIN.test(teluguName(name)), `${name}: ${teluguName(name)}`);
  }
});

/* ------------------------------------------------------------------------------- Views */

const slider = (india: string) => (
  <HeroSlider products={MENU} isOpen lang="te" builtAt={new Date(`${india}+05:30`).getTime()} onAdd={nothing} onQuickAdd={nothing} onMoreCakes={nothing} />
);
inTelugu('hero before Christmas', () => slider('2026-12-23T10:00'), 'క్రిస్మస్');
inTelugu('hero before Sankranti', () => slider('2027-01-10T10:00'), 'సంక్రాంతి');
inTelugu('hero with no festival', () => slider('2027-02-10T11:00'), 'పుట్టినరోజు');

const RECENT: RecentOrderSummary = {
  orderNumber: 'BAK-2026-0042', trackingToken: 't', customerName: 'Lakshmi', fulfillmentType: 'PICKUP', paymentMethod: 'ONLINE', totalPaise: 45000, createdAt: '2026-12-20T05:00:00Z',
  items: [{ productId: 'p', variantId: 'v', productName: 'Red Velvet Cool Cake', variantLabel: '500 Grams', quantity: 1, isEggless: false, customMessage: '' }],
};
const shop = (over: Partial<Parameters<typeof StorefrontView>[0]> = {}) => (
  <StorefrontView
    products={MENU} loading={false} error={null} storeConfig={DEFAULT_STORE_CONFIG} category={null} query="" lang="te" builtAt={new Date('2027-02-10T11:00+05:30').getTime()} recentOrders={[RECENT]}
    onQueryChange={nothing} onCategoryChange={nothing} onReorder={nothing} onTrackOrder={nothing} onOpenBulkInquiry={nothing} onRetryLoad={nothing} onHeroAdd={nothing} onSelect={nothing} onQuickAdd={nothing}
    {...over}
  />
);
inTelugu('home page', () => shop(), 'మళ్లీ అదేనా?', ['BAK-2026-0042']);
for (const category of CATEGORY_ORDER) inTelugu(`${category} page`, () => shop({ category }), CATEGORY_META[category].teShortLabel);
inTelugu('paused shop', () => shop({ storeConfig: PAUSED_SHOP }), 'ఆర్డర్లు కాసేపు ఆపాం', ['BAK-2026-0042']);
inTelugu('paused shop with a message the owner typed', () => shop({ category: 'puffs', storeConfig: { ...PAUSED_SHOP, closedMessage: 'Closed for a wedding' } }), 'ప్రస్తుతం ఆర్డర్లు తీసుకోవడం లేదు');
inTelugu('menu loading', () => shop({ loading: true }), 'ఈరోజు మెనూ వస్తోంది');
inTelugu('menu did not load', () => shop({ error: 'Unable to load the menu right now.' }), 'మెనూ లోడ్ కాలేదు');
inTelugu('search with one result', () => shop({ query: 'kunafa' }), 'ఒకటి దొరికింది', ['kunafa']);
inTelugu('search with no result', () => shop({ query: 'biryani' }), 'ఉస్మానియా', ['biryani']);
inTelugu('price list', () => <RateCard products={MENU} lang="te" grouped onSelect={nothing} onQuickAdd={nothing} />, 'కునఫా చాక్లెట్ కూల్ కేక్');

for (const product of [bake('red-velvet-cool-cake'), bake('egg-puff'), bake('chocolate-eggless-cool-cake'), ADDED]) {
  inTelugu(`item sheet, ${product.slug}`, () => <ProductSheet product={product} origin={null} lang="te" onClose={nothing} onAdd={nothing} />, displayName(product.name, 'te'));
}

const header = (count: number) => (
  <Header activeView="storefront" pathname="/" cartItemCount={count} bagTotalPaise={count * 4000} lang="te" query="" onQueryChange={nothing} onLangChange={nothing} onNavigate={nothing} onOpenCart={nothing} />
);
inTelugu('header', () => header(0), 'ఇంగ్లీష్');
inTelugu('header with a full bag', () => header(3), '3 ఐటమ్స్');
inTelugu('footer', () => <Footer lang="te" onNavigate={nothing} onOpenBulkInquiry={nothing} />, 'గురుకృప బేకరీ');
inTelugu('bag bar', () => <BagBar lang="te" totalPaise={4000} freeOverPaise={49900} onOpen={nothing} />, 'బ్యాగ్ చూడండి');

/* ------------------------------------------------------------------- Bag and checkout */

const bag = useCartStore.getState;
for (const [product, quantity, words] of [[bake('red-velvet-cool-cake'), 2, 'Happy Birthday Meera'], [bake('paneer-puff'), 1, ''], [ADDED, 1, '']] as const) {
  const [variant] = product.variants;
  bag().addItem({
    productId: product.id, productSlug: product.slug, productName: product.name, category: product.category, imageUrl: product.imageUrl, leadTimeHours: product.leadTimeHours,
    variantId: variant.id, variantLabel: variant.label, unitPricePaise: variant.pricePaise, taxRateBps: variant.taxRateBps, stockRemaining: variant.stockRemaining,
    quantity, isEggless: true, customMessage: words,
  });
}
const FULL = bag().items;
/** renderToString reads the store's first state, so that is the one to fill. */
const withBag = (state: Partial<ReturnType<typeof bag>>, view: ReactElement) => {
  Object.assign(useCartStore.getInitialState(), { items: FULL, isDrawerOpen: true, fulfillmentType: 'DELIVERY', promoCode: '', pinCode: '', lastRateSyncNotice: null, ...state });
  return view;
};
const MEERA = ['Happy Birthday Meera'];
const drawer = <CartDrawer storeConfig={DEFAULT_STORE_CONFIG} lang="te" onProceedToCheckout={nothing} />;
const smallest = { ...FULL[1], quantity: 1 };

inTelugu('empty bag', () => withBag({ items: [] }, drawer), 'ఇంకా ఏమీ లేదు');
inTelugu('full bag', () => withBag({ promoCode: DEFAULT_STORE_CONFIG.promoCodes[0].code }, drawer), 'తగ్గింపు', MEERA);
inTelugu('bag with a wrong coupon', () => withBag({ promoCode: 'NOPE' }, drawer), 'కోడ్ పనిచేయదు', [...MEERA, 'NOPE']);
inTelugu('bag too small for the coupon', () => withBag({ items: [smallest], promoCode: DEFAULT_STORE_CONFIG.promoCodes[0].code }, drawer), 'వాడాలంటే కనీసం');
inTelugu('bag of a paused shop', () => withBag({ fulfillmentType: 'PICKUP' }, <CartDrawer storeConfig={PAUSED_SHOP} lang="te" onProceedToCheckout={nothing} />), 'ఆర్డర్లు కాసేపు ఆపాం', MEERA);
inTelugu(
  'bag after items sold out and prices changed',
  () => {
    const sold = { ...ADDED, isAvailable: false };
    const dearer = { ...bake('paneer-puff'), variants: bake('paneer-puff').variants.map((v) => ({ ...v, pricePaise: v.pricePaise + 500 })) };
    bag().syncCatalogPrices([...INITIAL_STATIC_CATALOG.filter((p) => p.id !== dearer.id), dearer, sold]);
    const { items, lastRateSyncNotice } = bag();
    assert.match(lastRateSyncNotice ?? '', /sold-out.*Updated live/, 'the store still writes both notices');
    return withBag({ items, lastRateSyncNotice }, drawer);
  },
  'కునఫా చాక్లెట్ కూల్ కేక్ అయిపోయింది',
  MEERA
);

const checkout = (over: Partial<Parameters<typeof CheckoutView>[0]> = {}) => {
  // The view asks how wide the screen is, to open its summary.
  Object.assign(globalThis, { window: { matchMedia: () => ({ matches: true }) } });
  return <CheckoutView lang="te" storeConfig={DEFAULT_STORE_CONFIG} onBackToMenu={nothing} onOrderConfirmed={nothing} {...over} />;
};
inTelugu('checkout with an empty bag', () => withBag({ items: [] }, checkout()), 'మీ బ్యాగ్ ఖాళీగా ఉంది');
inTelugu('checkout, delivery', () => withBag({ pinCode: '523155' }, checkout()), 'ఈ ఏరియాకి డెలివరీ ఉంది', MEERA);
inTelugu('checkout, too far away', () => withBag({ pinCode: '500001' }, checkout()), '500001 పిన్ కోడ్‌కి మేము డెలివరీ చేయడం లేదు', MEERA);
inTelugu('checkout, pickup', () => withBag({ fulfillmentType: 'PICKUP' }, checkout()), 'ఇక్కడికి వచ్చి తీసుకోండి', MEERA);
inTelugu('checkout of a paused shop', () => withBag({}, checkout({ storeConfig: PAUSED_SHOP })), 'ఆర్డర్లు ఆపాం', MEERA);
inTelugu('checkout with an error from the server', () => withBag({}, checkout({ initialError: 'Please enter a valid 10-digit mobile number.' })), '10 అంకెల మొబైల్ నంబర్ ఇవ్వండి', MEERA);
inTelugu('checkout with an error nobody translated', () => withBag({}, checkout({ initialError: 'Something new went wrong.' })), 'ఏదో తేడా వచ్చింది', MEERA);

/* ---------------------------------------------------------------- Tracking, big orders */

const order = (over: Partial<OrderRecord> = {}): OrderRecord => ({
  id: 'o', orderNumber: 'BAK-2026-0042', customerName: 'Lakshmi', customerEmail: 'lakshmi@example.com', customerPhone: '9876543210', fulfillmentType: 'DELIVERY', paymentMethod: 'ONLINE',
  deliveryAddress: { line1: '12-3 Church Street', landmark: 'Near temple', city: SHOP_INFO.city, pinCode: '523155' }, deliverySlot: '2026-12-25T04:30:00.000Z', promoCode: null, discountPaise: 0, subtotalPaise: 45000,
  taxPaise: 0, deliveryFeePaise: 4000, totalPaise: 49000, razorpayOrderId: null, razorpayPaymentId: null, paymentStatus: 'PAID', fulfillmentStatus: 'BAKING', createdAt: '2026-12-23T05:00:00Z', updatedAt: '2026-12-23T05:00:00Z',
  items: FULL.map((item) => ({
    id: item.key, productId: item.productId, variantId: item.variantId, productNameSnapshot: item.productName, variantLabelSnapshot: item.variantLabel, unitPricePaise: item.unitPricePaise,
    taxRateBps: item.taxRateBps, quantity: item.quantity, isEggless: item.isEggless, customMessage: item.customMessage,
  })),
  ...over,
});
const LAKSHMI = ['BAK-2026-0042', 'Lakshmi', 'lakshmi@example.com', '12-3 Church Street', 'Near temple', ...MEERA];
const track = (over: Partial<Parameters<typeof OrderTrackingView>[0]> = {}) => <OrderTrackingView lang="te" onBackToMenu={nothing} {...over} />;
// The field shows how every order number starts.
const BAK = 'BAK-';

inTelugu('tracking', () => track(), 'నా కేక్ ఎక్కడ?', [BAK]);
inTelugu('tracking, not found', () => track({ initialError: 'We could not find an order with that number and that phone or email.' }), 'ఆర్డర్ దొరకలేదు', [BAK]);
for (const fulfillmentStatus of ['AWAITING_PAYMENT', 'CONFIRMED', 'BAKING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'] satisfies FulfillmentStatus[]) {
  inTelugu(`tracking, found, ${fulfillmentStatus}`, () => track({ initialOrder: order({ fulfillmentStatus }) }), '25 డిసెంబర్, శుక్రవారం', [...LAKSHMI, BAK]);
}
inTelugu(
  'tracking, found, pay at pickup',
  () => track({ initialOrder: order({ fulfillmentType: 'PICKUP', paymentMethod: 'PAY_AT_PICKUP', paymentStatus: 'PAY_AT_COUNTER', deliveryAddress: null, fulfillmentStatus: 'OUT_FOR_DELIVERY' }) }),
  'కౌంటర్‌లో రెడీగా ఉంది',
  [...LAKSHMI, BAK]
);

const big = (over: Partial<Parameters<typeof BulkInquiryModal>[0]> = {}) => <BulkInquiryModal open lang="te" onClose={nothing} {...over} />;
inTelugu('big order form', () => big(), 'పెద్ద ఆర్డర్ ప్లాన్ చేయండి');
inTelugu('big order form with an error', () => big({ initialError: 'Please enter a valid phone / WhatsApp number.' }), 'నంబర్ సరిగ్గా ఇవ్వండి');
inTelugu('big order sent', () => big({ initialReference: 'A1B2C3D4' }), 'అందింది. మేమే కాల్ చేస్తాం.', ['A1B2C3D4']);
test('the big order form lists its days itself, because the browser’s calendar speaks the browser’s language', () => {
  const html = renderToString(big());
  assert.doesNotMatch(html, /type="date"/);
  assert.equal(html.match(/<option value="\d{4}-\d\d-\d\d"/g)?.length, 180);
});

/* ------------------------------------------------------------- Titles, errors, search */

test('the browser tab reads Telugu after switching, and search engines keep the English title', () => {
  for (const category of [null, ...CATEGORY_ORDER]) {
    assert.ok(!LATIN.test(teluguTitle(category)), teluguTitle(category));
    assert.match(buildPageMeta(category, false).title, /Gurukrupa Bakery/);
  }
  assert.match(homepageFaq()[0].question, /^Where is Gurukrupa Bakery/);
});

test('errors written elsewhere in the code still have a Telugu sentence of their own', () => {
  const price = (promoCode: string, promoCodes = DEFAULT_STORE_CONFIG.promoCodes) =>
    calculateOrderPricing({ items: [smallest], fulfillmentType: 'PICKUP', promoCode, storeConfig: { ...DEFAULT_STORE_CONFIG, promoCodes } }).promoError ?? 'none';
  const from = [
    DEFAULT_STORE_CONFIG.closedMessage, validatePinCode('12').message, validatePinCode('500001').message,
    price('NOPE'), price('NOPE', []), price(DEFAULT_STORE_CONFIG.promoCodes[0].code),
    // From App.tsx, where they are written with numbers inside.
    '1 of those bakes is sold out today. The rest are in your bag.', '2 of those bakes are sold out today. The rest are in your bag.', 'Everything from BAK-2026-0042 is sold out today.',
  ];
  for (const text of from) assert.notEqual(say(text, 'te', ''), '', text);
  assert.equal(say(from[0], 'en'), from[0]);
  assert.equal(say('Only 1 left today for Red Velvet Cool Cake (500 Grams).', 'te'), 'రెడ్ వెల్వెట్ కూల్ కేక్ (500 గ్రా) ఈరోజు ఒకటే మిగిలింది.');
});

test('every error the server can answer a customer’s form with has a Telugu sentence of its own', () => {
  const server = readFileSync(new URL('../server/app.ts', import.meta.url), 'utf8');
  const between = (from: string, to: string) => server.slice(server.indexOf(from), server.indexOf(to));
  const routes = between("'/api/checkout/create-order'", "'/api/checkout/verify'") + between("'/api/orders/:orderNumber'", "'/api/admin/auth/status'");
  const errors = [...routes.matchAll(/error\s*[=:,]\s*(['"`])(.+?)\1/g)].map(([, , text]) => text.replace(/\$\{.+?\}/g, '3'));
  assert.ok(errors.length > 20, `${errors.length} errors found`);
  // Without one the customer still reads Telugu, but only that something went wrong.
  assert.deepEqual(errors.filter((text) => say(text, 'te', '') === ''), []);
});

test('the browser’s own form errors are worded in Telugu', () => {
  const field = (type: string, wrong: Partial<ValidityState>) => fieldError({ type, min: '0.5', max: '50', validity: wrong as ValidityState });
  const all = [field('text', { valueMissing: true }), field('email', { typeMismatch: true }), field('tel', { patternMismatch: true }), field('number', { rangeUnderflow: true }), field('number', { rangeOverflow: true }), field('text', { tooShort: true })];
  assert.equal(new Set(all).size, all.length);
  assert.ok(!all.some((words) => LATIN.test(words)));
});

test('a Telugu form stops itself when a field is wrong, and lets a good one through', () => {
  const stopped = (lang: 'en' | 'te', valid: boolean) => {
    let stops = 0;
    const stop = () => (stops += 1);
    formWords(lang).onSubmitCapture({ currentTarget: { reportValidity: () => valid }, preventDefault: stop, stopPropagation: stop } as never);
    return stops > 0;
  };
  assert.deepEqual([stopped('te', false), stopped('te', true)], [true, false]);
  // In English the browser does all of it.
  assert.deepEqual([formWords('en').noValidate, stopped('en', false)], [false, false]);
});

test('search finds items by their Telugu names and by Telugu words for the shelf', () => {
  const found = (query: string) => searchProducts(INITIAL_STATIC_CATALOG, query);
  for (const p of INITIAL_STATIC_CATALOG) assert.ok(found(displayName(p.name, 'te')).includes(p), p.name);
  assert.equal(found('రెడ్ వెల్వెట్')[0].slug, 'red-velvet-cool-cake');
  assert.deepEqual(found('ఎగ్లెస్'), found('ఎగ్‌లెస్'), 'typed without the invisible joiner');
  assert.ok(found('ఎగ్‌లెస్').length > 10);
  for (const [word, category] of [['బిస్కట్లు', 'biscuits'], ['పప్స్', 'puffs'], ['పేస్ట్రీలు', 'pastries'], ['రొట్టె', 'breads'], ['చిరుతిళ్లు', 'snacks']] as const) {
    assert.deepEqual(found(word).map((p) => p.category), INITIAL_STATIC_CATALOG.filter((p) => p.category === category).map(() => category), word);
  }
  for (const quick of ['చాక్లెట్', 'ఎగ్‌లెస్', 'పఫ్', 'ఉస్మానియా', 'Chocolate', 'Eggless', 'Puff', 'Osmania']) assert.ok(found(quick).length > 0, quick);
  assert.ok(searchProducts(MENU, 'కునఫా').includes(ADDED));
});

test('the bag and its WhatsApp message keep the English names the kitchen works with', () => {
  assert.deepEqual(FULL.map((i) => i.productName), ['Red Velvet Cool Cake', 'Paneer Puff', ADDED.name]);
  const html = decode(renderToString(withBag({}, drawer)));
  const message = decodeURIComponent(html.match(/wa\.me\/[^"]*text=([^"]*)/)![1]);
  for (const { productName, variantLabel } of FULL) assert.ok(message.includes(`${productName} (${variantLabel}`), message);
});
