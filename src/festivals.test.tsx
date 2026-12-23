import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { renderToString } from 'react-dom/server';
import { App } from './App';
import { MenuPhoto } from './components/KitchenAdminView';
import { ProductCard } from './components/ProductCard';
import { type BakePhoto, bakePhoto, cutOutOf, photoOf } from './lib/counterImages';
import { closesAt, dayOf, FESTIVALS, festivalsAt, festiveSlot, openSlots } from './lib/occasions';
import { CATEGORY_META, CATEGORY_ORDER, getAvailableDeliverySlots, isDeliverySlotValid, MAX_INSCRIPTION_LENGTH } from './lib/pricing';
import { LICENCES, PHOTO_CREDITS } from './lib/photoCredits';
import { PRODUCT_IMAGE_CHOICES } from './lib/productImages';
import { INITIAL_STATIC_CATALOG } from './lib/staticCatalog';
import type { ProductCategory } from './lib/types';
import { useCartStore } from './store/useCartStore';

const MINUTE = 60_000;
const at = (india: string) => new Date(`${india}:00+05:30`);
/** The page as the build writes it. */
const page = (route: string, india: string) => renderToString(<App initialPath={route} builtAt={at(india).getTime()} />);
const shown = (now: Date) => festivalsAt(now, INITIAL_STATIC_CATALOG).map((o) => o.festival.id);
/** A photo's file name starts with what it shows, so biscuits can never stand in for a cake. */
const KINDS: Record<ProductCategory, RegExp> = {
  cool_cakes: /\/(cc|ap)_/, cakes: /\/(ck|tc)_/, pastries: /\/(ps|pp|pa|ck)_/, puffs: /\/puff_/, breads: /\/br_/, biscuits: /\/bi_/, snacks: /\/sn_/,
};

test('every item shows a photo that exists, and photos that ask for a credit get one on every page', () => {
  const files = (photo: BakePhoto) => [photo.src, ...(photo.srcSet ?? '').split(', ').map((s) => s.split(' ')[0])].filter(Boolean);
  for (const bake of INITIAL_STATIC_CATALOG) {
    const photo = bakePhoto(bake);
    assert.ok(photo, `${bake.name} has a photo`);
    assert.match(photo.src, KINDS[bake.category], `${bake.name} is in ${bake.category}`);
    for (const file of files(photo)) assert.ok(fs.existsSync(`public${file}`), `${bake.name}: ${file}`);
  }
  for (const route of ['/', ...CATEGORY_ORDER.map((c) => `/${CATEGORY_META[c].slug}`)]) {
    const html = page(route, '2026-12-23T05:00');
    const pictures = [...html.matchAll(/ (?:src|srcSet)="([^"]+)"/g)].flatMap(([, list]) => list.split(', ').map((part) => part.split(' ')[0]));
    for (const src of pictures) assert.ok(fs.existsSync(`public${src}`), `${route}: ${src}`);
    for (const photo of PHOTO_CREDITS) assert.ok(html.includes(photo.source) && html.includes(photo.by) && html.includes(LICENCES[photo.licence]), `${photo.id} is credited on ${route}`);
  }
  const upload = 'data:image/webp;base64,AAAA';
  assert.equal(bakePhoto({ name: 'Pineapple Cool Cake', imageUrl: upload })?.src, upload, 'an upload from the kitchen console always wins');
});

test('every cool cake can stand in a festival banner, and an upload stands there as it is', () => {
  const files = (list: string) => list.split(', ').map((part) => part.split(' ')[0]);
  for (const bake of INITIAL_STATIC_CATALOG.filter((p) => p.category === 'cool_cakes')) {
    const cut = cutOutOf(bakePhoto(bake));
    assert.ok(cut, bake.name);
    for (const file of [cut.src, ...files(cut.srcSet)]) assert.ok(fs.existsSync(`public${file}`), `${bake.name}: ${file}`);
  }
  assert.equal(cutOutOf(bakePhoto({ name: 'Pineapple Cool Cake', imageUrl: 'data:image/webp;base64,AAAA' })), null);
  // From 26 December the page opens on the New Year, with its cake already in the HTML.
  assert.match(page('/', '2026-12-28T05:00'), /<img[^>]*class="ic-cake"[^>]*src="\/hero\/cake-strawberry-640\.webp"/);
});

test('the kitchen console shows the same photo as the shop for every item', () => {
  const pictureIn = (html: string) => html.match(/<img[^>]* src="([^"]+)"/)?.[1];
  const nothing = () => {};
  const different = INITIAL_STATIC_CATALOG.flatMap((bake) => {
    const shop = pictureIn(renderToString(<ProductCard product={bake} lang="en" onSelect={nothing} onQuickAdd={nothing} />));
    const kitchen = pictureIn(renderToString(<MenuPhoto product={bake} />));
    return shop && shop === kitchen ? [] : [`${bake.name}: shop ${shop}, kitchen ${kitchen}`];
  });
  assert.deepEqual(different, []);
});

test('the photo picked for a new item decides, and its name only chooses among the bakes that photo stands for', () => {
  const wrong = PRODUCT_IMAGE_CHOICES.flatMap(({ key, label }) => {
    const own = INITIAL_STATIC_CATALOG.filter((p) => p.imageUrl === key).map((p) => bakePhoto(p)?.src);
    return INITIAL_STATIC_CATALOG.flatMap(({ name }) => {
      const src = bakePhoto({ name: `Festive ${name}`, imageUrl: key })?.src;
      return own.includes(src) ? [] : [`Festive ${name}, picked "${label}": ${src}`];
    });
  });
  assert.deepEqual(wrong, []);

  const photo = (name: string, imageUrl: string) => bakePhoto({ name, imageUrl })?.src;
  assert.equal(photo('Salted Caramel Cool Cake', 'butterscotch_cake'), photoOf('cc_butterscotch').src);
  assert.equal(photo('Kiwi Delight Cool Cake', 'green_kiwi_cake'), photoOf('cc_kiwi').src);
  assert.equal(photo('Vanilla Cupcake', 'choco_doughnut_cupcake'), photoOf('pa_cupcakes').src);
  assert.equal(photo('Onion Samosa', 'gottalu_snacks'), photoOf('sn_samosa').src);
});

test('a new photo reaches the bag as well as the shop', () => {
  const puff = INITIAL_STATIC_CATALOG.find((p) => p.slug === 'paneer-puff')!;
  const [variant] = puff.variants;
  const bag = useCartStore.getState;
  bag().addItem({
    productId: puff.id, productSlug: puff.slug, productName: puff.name, category: puff.category, imageUrl: puff.imageUrl, leadTimeHours: puff.leadTimeHours,
    variantId: variant.id, variantLabel: variant.label, unitPricePaise: variant.pricePaise, taxRateBps: variant.taxRateBps, stockRemaining: variant.stockRemaining,
    quantity: 1, isEggless: true, customMessage: '',
  });
  bag().syncCatalogPrices([puff]);
  const upload = 'data:image/webp;base64,AAAA';
  bag().syncCatalogPrices([{ ...puff, imageUrl: upload }]);
  assert.equal(bag().items[0].imageUrl, upload);
  bag().clearCart();
});

test('the hero shows each festival while a cake can still arrive for it, and always birthdays', () => {
  assert.deepEqual(shown(at('2026-12-11T09:59')), []);
  assert.deepEqual(shown(at('2026-12-23T05:00')), ['christmas', 'new-year']);
  assert.deepEqual(shown(at('2026-12-25T15:01')), ['new-year']);
  assert.deepEqual(shown(at('2027-01-01T10:00')), ['new-year', 'sankranti']);
  assert.deepEqual(shown(at('2027-01-16T15:01')), []);

  for (const festival of FESTIVALS) {
    const offer = festivalsAt(at(`${festival.days[0]}T05:00`), INITIAL_STATIC_CATALOG).find((o) => o.festival === festival);
    assert.ok(offer, festival.id);
    const close = closesAt(offer).getTime();
    assert.ok(shown(new Date(close)).includes(festival.id) && !shown(new Date(close + MINUTE)).includes(festival.id), `${festival.id} closes on time`);
    for (const slug of [...festival.cakes, ...festival.extras]) assert.ok(INITIAL_STATIC_CATALOG.some((p) => p.slug === slug), slug);
    const { font, photo } = festival.scene;
    for (const file of [`fonts/${font}.woff2`, ...(photo ? [`hero/${photo.name}.webp`, ...photo.widths.map((w) => `hero/${photo.name}-${w}.avif`)] : []), `hero/door-${festival.id}-tall.webp`, `hero/door-${festival.id}-wide.webp`]) assert.ok(fs.existsSync(`public/${file}`), file);
    for (const greeting of Object.values(festival.greeting)) assert.ok(greeting.length + 10 < MAX_INSCRIPTION_LENGTH, `${greeting} leaves room for a name`);
  }

  const december = page('/', '2026-12-23T05:00');
  for (const part of ['id="slide-christmas"', 'id="slide-new-year"', 'id="slide-birthday"', 'Whose birthday is it?']) assert.ok(december.includes(part), part);
  const february = page('/', '2027-02-10T11:00');
  assert.ok(february.includes('Whose birthday is it?') && !february.includes('class="door"'));
});

test('a festival only promises slots that the checkout offers and the server accepts, in any time zone', () => {
  const zone = process.env.TZ;
  try {
    for (const now of [at('2026-12-23T04:20'), at('2026-12-25T12:05'), at('2026-12-31T14:59'), at('2027-01-14T08:30')]) {
      for (const lead of [2, 4, 24]) {
        for (const { days } of FESTIVALS) {
          process.env.TZ = 'Asia/Kolkata';
          const checkout = getAvailableDeliverySlots(lead, now, 15).map((s) => s.iso).filter((iso) => isDeliverySlotValid(iso, lead, now));
          const expected = checkout.filter((iso) => days.includes(dayOf(iso)));
          assert.deepEqual(openSlots(days, lead, now), expected);
          process.env.TZ = 'UTC';
          assert.deepEqual(openSlots(days, lead, now), expected);
        }
      }
    }
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
  const now = at('2026-12-23T04:20');
  assert.equal(festiveSlot(['Happy New Year 2027 Lakshmi'], 4, now), at('2026-12-31T19:00').toISOString());
  assert.equal(festiveSlot(['Happy Birthday Meera', ''], 4, now), null);
});
