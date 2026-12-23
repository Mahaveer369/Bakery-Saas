/**
 * Three pass/fail tests for the festival hero mock-ups. From the project folder:
 *
 *   npx tsx --test prototypes/festival-hero/checks.test.ts
 *
 * 1. Every picture is a proven Andhra Pradesh photo that matches the bake it sits with. The birthday hero is the one exception, kept by request.
 * 2. The hero shows each festival exactly while the kitchen can still deliver for it, and always the birthday slide.
 * 3. The backend and the data pipeline are untouched, and the mock-ups only read from them.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { isDeliverySlotValid } from '../../src/lib/pricing';
import { INITIAL_STATIC_CATALOG } from '../../src/lib/staticCatalog';
import type { Product } from '../../src/lib/types';
import { root, visitAll, type Stop } from './checks.browser';
import { bestSlot, dayOf, isCoolCake, occasionsAt, picksFor } from './occasions';

process.env.TZ = 'Asia/Kolkata';

/** The commit this work started from. */
const BASE = 'b491017';
/** Kept because the shop's owner asked for the old birthday hero unchanged. These are computer-made, not Andhra photos. */
const KEPT = /^\/hero\/(strawberry|red-velvet|sky)-[\w-]+\.(avif|webp)$/;

const CATALOG = INITIAL_STATIC_CATALOG as Product[];
const bake = (slug: string): Product => CATALOG.find((p) => p.slug === slug) ?? assert.fail(`${slug} is not on the menu`);
const at = (time: string) => new Date(`${time}:00+05:30`);

/** What the festival slides of each concept sell. */
const SELLS: Record<number, Product[]> = { 1: CATALOG.filter(isCoolCake), 2: CATALOG };

const DATES = ['2026-12-23T11:00', '2026-12-25T16:00', '2026-12-31T11:00', '2027-01-01T11:00', '2027-01-16T16:00', '2027-02-10T11:00'];
const STOPS: Stop[] = [1, 2].flatMap((concept) => [
  ...DATES.flatMap((time) => [true, false].map((phone) => ({ name: `concept ${concept}, ${time}, ${phone ? 'phone' : 'desktop'}`, concept, query: '', now: `${time}:00+05:30`, phone }))),
  { name: `concept ${concept}, Telugu, phone`, concept, query: '&lang=te', now: '2026-12-23T11:00:00+05:30', phone: true },
]);
let opened: ReturnType<typeof visitAll> | undefined;
const onScreen = () => (opened ??= visitAll(STOPS));

// 1 ------------------------------------------------------------------------------------------------------------------
interface Origin {
  file: string;
  use: string;
  products?: string[];
  occasion?: string;
  shows?: string[];
  doesNotShow?: string[];
  place: string;
  evidence: { from: string; text: string };
  author: string;
  licence: string;
  licenceUrl: string;
  source: string;
  changes: string;
}
const PHOTOS: Origin[] = JSON.parse(readFileSync(new URL('./photos/origin.json', import.meta.url), 'utf8')).photos;

/** Towns in Andhra Pradesh that a photo has been proven from so far, and the shop's own. */
const ANDHRA = ['Chirala', 'Guntur', 'Visakhapatnam', 'Vijayawada', 'Ongole', 'Bapatla', 'Tenali', 'Nellore', 'Tirupati'];
const ELSEWHERE = /bengal|telangana|hyderabad|tamil|chennai|karnataka|bengaluru|bangalore|kerala|odisha|maharashtra|mumbai|delhi|gujarat|pakistan|bangladesh/i;

/** A town in the photo's own title or caption counts. A folder or category someone else filed it under does not. */
const isFromAndhra = ({ place, evidence }: Pick<Origin, 'place' | 'evidence'>) =>
  ANDHRA.includes(place) && ['title', 'caption', 'own counter'].includes(evidence.from) && evidence.text.toLowerCase().includes(place.toLowerCase()) && !ELSEWHERE.test(evidence.text);

/** Everything seen in the photo is in the bake's own words, and nothing those words promise is missing from the photo. */
const matches = (photo: Pick<Origin, 'shows' | 'doesNotShow'>, product: Product) => {
  const words = `${product.name} ${product.description} ${product.tastingNotes}`.toLowerCase();
  return (photo.shows ?? []).length > 0 && photo.shows!.every((seen) => words.includes(seen)) && !photo.doesNotShow?.some((missing) => words.includes(missing));
};

test('1. every picture is a proven Andhra Pradesh photo that matches its bake (birthday hero excepted, kept by request)', async (t) => {
  const files = readdirSync(new URL('./photos/', import.meta.url)).filter((f) => f !== 'origin.json');
  assert.deepEqual(files.sort(), PHOTOS.map((p) => p.file).sort(), 'a photo without a record, or a record without a photo');
  for (const photo of PHOTOS) {
    assert.ok(isFromAndhra(photo), `${photo.file}: nothing proves it is from Andhra Pradesh`);
    for (const slug of photo.products ?? []) assert.ok(matches(photo, bake(slug)), `${photo.file} does not match the words of ${slug}`);
  }

  // The rule has to be able to say no.
  const pineapple = PHOTOS.find((p) => p.products?.includes('pineapple-cool-cake'))!;
  assert.ok(!isFromAndhra({ place: 'Guntur', evidence: { from: 'category', text: 'Cuisine of Andhra Pradesh, Guntur' } }), 'a category must not count as proof');
  assert.ok(!isFromAndhra({ place: 'Guntur', evidence: { from: 'caption', text: 'Dilkhush, sold on trains in West Bengal, like in Guntur' } }), 'another state in the caption must be refused');
  for (const slug of ['pineapple-cake', 'pineapple-eggless-cool-cake', 'black-forest-cool-cake']) assert.ok(!matches(pineapple, bake(slug)), `the pineapple photo must not pass for ${slug}`);

  const { visits, products } = await onScreen();
  const menu = (products as Product[] | null) ?? CATALOG;
  const kept = new Set<string>();
  for (const visit of visits) {
    for (const used of visit.pictures) {
      if (used.inBirthdayHero && KEPT.test(used.path)) {
        kept.add(used.path);
        continue;
      }
      const photo = PHOTOS.find((p) => used.path === `/prototypes/festival-hero/photos/${p.file}`);
      assert.ok(photo, `${visit.name}: ${used.path} is not in photos/origin.json`);
      if (photo.use === 'product') assert.ok(used.slug && photo.products?.includes(used.slug), `${visit.name}: ${photo.file} stands in for ${used.slug}`);
      else assert.ok(!used.slug && used.slide === photo.occasion && used.caption.includes(photo.place), `${visit.name}: ${photo.file} needs its place next to it and must not pass for a product`);
      const credit = visit.credits.find((c) => c.links.includes(photo.source));
      assert.ok(credit && [photo.author, photo.licence, photo.changes].every((part) => credit.text.includes(part)) && credit.links.includes(photo.licenceUrl), `${visit.name}: ${photo.file} is not credited`);
    }
    assert.deepEqual(visit.cards.map((c) => c.slug).sort(), menu.map((p) => p.slug).sort(), `${visit.name}: a bake is missing from the menu`);
    for (const card of visit.cards) assert.equal(card.shows, PHOTOS.some((p) => p.products?.includes(card.slug)) ? 'photo' : 'label', `${visit.name}: ${card.slug}`);
  }
  const withPhoto = visits[0].cards.filter((c) => c.shows === 'photo').length;
  t.diagnostic(`${visits.length} screens. ${withPhoto} of ${menu.length} bakes have a proven photo, ${menu.length - withPhoto} show their counter label.`);
  t.diagnostic(`Kept at the owner's request, not Andhra photos: ${[...new Set([...kept].map((path) => KEPT.exec(path)![1]))].join(', ')} in the birthday hero.`);
});

// 2 ------------------------------------------------------------------------------------------------------------------
test('2. the hero shows each festival exactly while the kitchen can still deliver for it', async (t) => {
  // Worked out by hand. Orders open 14 days before a slot. The last slot is at 7 PM, so cool cakes (4 hours) close at 3 PM and plum cake (2 hours) at 5 PM.
  // Concept 1 sells only cool cakes, concept 2 also plum cake at Christmas and milk cake at Sankranti.
  const timetable: Array<[time: string, concept1: string, concept2?: string]> = [
    ['2026-12-11T09:59', 'birthday'],
    ['2026-12-11T10:00', 'christmas birthday'],
    ['2026-12-17T09:59', 'christmas birthday'],
    ['2026-12-17T10:00', 'christmas new-year birthday'],
    ['2026-12-25T15:00', 'christmas new-year birthday'],
    ['2026-12-25T15:01', 'new-year birthday', 'christmas new-year birthday'],
    ['2026-12-25T17:00', 'new-year birthday', 'christmas new-year birthday'],
    ['2026-12-25T17:01', 'new-year birthday'],
    ['2027-01-01T09:59', 'new-year birthday'],
    ['2027-01-01T10:00', 'new-year sankranti birthday'],
    ['2027-01-01T15:00', 'new-year sankranti birthday'],
    ['2027-01-01T15:01', 'sankranti birthday'],
    ['2027-01-16T15:00', 'sankranti birthday'],
    ['2027-01-16T15:01', 'birthday', 'sankranti birthday'],
    ['2027-01-16T17:01', 'birthday'],
    ['2027-02-10T11:00', 'birthday'],
  ];
  const shown = (time: Date, products: Product[]) => occasionsAt(time, products).map((o) => o.id).join(' ');
  for (const [time, one, two] of timetable) {
    assert.equal(shown(at(time), SELLS[1]), one, `concept 1, ${time}`);
    assert.equal(shown(at(time), SELLS[2]), two ?? one, `concept 2, ${time}`);
  }

  // Hour by hour, a festival that shows has something to sell, and all of it arrives on a day of that festival by the shop's own server rule.
  let offers = 0;
  for (const concept of [1, 2])
    for (let now = +at('2026-12-10T00:30'); now < +at('2027-01-20T00:00'); now += 3_600_000)
      for (const occasion of occasionsAt(new Date(now), SELLS[concept]).filter((o) => o.id !== 'birthday')) {
        const picks = picksFor(occasion, SELLS[concept], new Date(now));
        const when = `concept ${concept}, ${occasion.id}, ${new Date(now).toISOString()}`;
        assert.ok(picks.length > 0, `${when}: nothing to sell`);
        for (const notice of new Set(picks.map((p) => p.leadTimeHours))) {
          const slot = bestSlot(occasion, notice, new Date(now));
          assert.ok(slot && isDeliverySlotValid(slot.iso, notice, new Date(now)) && occasion.days.includes(dayOf(slot.iso)), `${when}, ${notice} h notice: ${slot?.iso}`);
          offers++;
        }
      }
  assert.ok(offers > 1000, `only ${offers} offers checked`);

  // It follows the stock too: with nothing left to sell for Christmas, Christmas goes.
  const soldOut = CATALOG.map((p) => (occasionsAt(at('2026-12-23T11:00'), CATALOG)[0].picks.includes(p.slug) ? { ...p, isAvailable: false } : p));
  assert.equal(shown(at('2026-12-23T11:00'), soldOut).includes('christmas'), false, 'a festival with nothing to sell must not show');

  const { visits, products } = await onScreen();
  const menu = (products as Product[] | null) ?? CATALOG;
  for (const visit of visits) {
    const expected = occasionsAt(new Date(visit.now), visit.concept === 1 ? menu.filter(isCoolCake) : menu);
    assert.deepEqual(visit.slides.map((s) => s.id), expected.map((o) => o.id), visit.name);
    assert.deepEqual(visit.tabs, expected.length > 1 ? expected.map((o) => o.id) : [], `${visit.name}: tabs`);
    for (const [i, slide] of visit.slides.entries()) {
      const words = slide.id === 'birthday' ? ['Whose birthday is it?', 'ఎవరి పుట్టినరోజు?'] : [...Object.values(expected[i].greeting), ...Object.values(expected[i].name)];
      assert.ok(words.includes(slide.heading), `${visit.name}: ${slide.id} says "${slide.heading}"`);
      assert.match(slide.deadline, /Order|ఆర్డర్/, `${visit.name}: ${slide.id} sells without a deadline`);
    }
    assert.deepEqual(visit.errors, [], visit.name);
  }
  t.diagnostic(`${timetable.length} cut-off times, ${offers} offered slots, ${visits.length} screens.`);
});

// 3 ------------------------------------------------------------------------------------------------------------------
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

/** Every project file these files load, followed all the way down. */
function loadedBy(entries: string[]): string[] {
  const seen = new Set<string>();
  const queue = entries.map((e) => resolve(root, e));
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, from] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      const base = resolve(dirname(file), from.replace(/\.js$/, ''));
      const found = [`${base}.ts`, `${base}.tsx`, base, join(base, 'index.ts')].find((p) => existsSync(p) && /\.\w+$/.test(p));
      if (found && /\.tsx?$/.test(found)) queue.push(found);
    }
  }
  return [...seen].map((f) => relative(root, f)).sort();
}

test('3. the backend and the data pipeline are untouched', async (t) => {
  const backend = [...loadedBy(['server.ts', 'api/index.ts', 'src/lib/catalogSync.ts', 'src/lib/staticCatalog.ts', 'scripts/migrate-postgres.ts']), 'src/server', 'api', 'db', 'schema.sql', 'package.json', 'package-lock.json'];
  assert.ok(['src/server/app.ts', 'src/lib/pricing.ts', 'src/lib/staticCatalog.ts'].every((f) => backend.includes(f)), 'the list of backend files looks wrong');
  assert.equal(git('diff', '--name-only', BASE, '--', ...backend), '', 'changed since this work started');
  assert.equal(git('status', '--porcelain', '--', ...backend), '', 'changed or added, not committed');

  const live = git('ls-files', '--', 'src', 'api', 'scripts', 'server.ts', 'index.html', 'vite.config.ts').split('\n').filter((f) => /\.(tsx?|html|css)$/.test(f) && existsSync(join(root, f)));
  assert.deepEqual(live.filter((f) => readFileSync(join(root, f), 'utf8').includes('prototypes/')), [], 'the live shop must not load the mock-ups');

  const { visits } = await onScreen();
  assert.deepEqual([...new Set(visits.flatMap((v) => v.api))], ['GET /api/products'], 'the mock-ups may only read the menu');
  t.diagnostic(`${backend.length - 6} backend files and 6 backend paths identical to ${BASE}. The mock-ups made one kind of call: GET /api/products.`);
  const other = git('diff', '--name-only', BASE).split('\n').filter(Boolean);
  if (other.length) t.diagnostic(`Changed elsewhere since ${BASE}: ${other.join(', ')}.`);
});
