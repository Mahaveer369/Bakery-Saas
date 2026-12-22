import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { renderToString } from 'react-dom/server';
import { App } from './App';
import { AP_PHOTOS, type BakePhoto, bakePhoto, photoOf } from './lib/counterImages';
import { closesAt, dayOf, FESTIVALS, festivalsAt, festiveSlot, openSlots } from './lib/occasions';
import { CATEGORY_META, CATEGORY_ORDER, getAvailableDeliverySlots, isDeliverySlotValid, MAX_INSCRIPTION_LENGTH } from './lib/pricing';
import { INITIAL_STATIC_CATALOG } from './lib/staticCatalog';

const MINUTE = 60_000;
const at = (india: string) => new Date(`${india}:00+05:30`);
/** The page as the build writes it. */
const page = (route: string, india: string) => renderToString(<App initialPath={route} builtAt={at(india).getTime()} />);
const shown = (now: Date) => festivalsAt(now, INITIAL_STATIC_CATALOG).map((o) => o.festival.id);

test('every item shows a photo that exists, and the Andhra Pradesh photos are credited on every page', () => {
  const files = (photo: BakePhoto) => [photo.src, ...(photo.srcSet ?? '').split(', ').map((s) => s.split(' ')[0])].filter(Boolean);
  for (const bake of INITIAL_STATIC_CATALOG) {
    const photo = bakePhoto(bake);
    assert.ok(photo, `${bake.name} has a photo`);
    for (const file of files(photo)) assert.ok(fs.existsSync(`public${file}`), `${bake.name}: ${file}`);
  }
  const proven = Object.values(AP_PHOTOS);
  for (const photo of proven) for (const file of files(photoOf(photo.id))) assert.ok(fs.existsSync(`public${file}`), file);
  for (const route of ['/', ...CATEGORY_ORDER.map((c) => `/${CATEGORY_META[c].slug}`)]) {
    const html = page(route, '2026-12-23T05:00');
    for (const [, src] of html.matchAll(/<img[^>]* src="([^"]+)"/g)) assert.ok(fs.existsSync(`public${src}`), `${route}: ${src}`);
    for (const photo of proven) assert.ok(html.includes(photo.author) && html.includes(photo.licenceUrl), `${photo.id} is credited on ${route}`);
  }
  const upload = 'data:image/webp;base64,AAAA';
  assert.equal(bakePhoto({ name: 'Pineapple Cool Cake', imageUrl: upload })?.src, upload, 'an upload from the kitchen console always wins');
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
    for (const greeting of Object.values(festival.greeting)) assert.ok(greeting.length + 10 < MAX_INSCRIPTION_LENGTH, `${greeting} leaves room for a name`);
  }

  const december = page('/', '2026-12-23T05:00');
  for (const part of ['id="slide-christmas"', 'id="slide-new-year"', 'id="slide-birthday"', 'Whose birthday is it?']) assert.ok(december.includes(part), part);
  const february = page('/', '2027-02-10T11:00');
  assert.ok(february.includes('Whose birthday is it?') && !february.includes('role="tab"'));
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
