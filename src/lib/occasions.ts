import { clockHour, firstInStock, type Lang } from './display';
import type { Ink } from './heroArt';
import { isDeliverySlotValid } from './pricing';
import type { Product } from './types';

type Words = Record<Lang, string>;
export type FestivalId = 'christmas' | 'new-year' | 'sankranti';

export interface Festival {
  id: FestivalId;
  name: Words;
  /** Goes on the cake, so greeting + space + name has to fit in 40 characters. */
  greeting: Words;
  scene: Scene;
  /** Delivery days in India, best day first. */
  days: string[];
  /** Delivery hour offered first. */
  hour: number;
  /** Cool cakes to show first, and what goes well with one. The best match comes first. */
  cakes: string[];
  extras: string[];
}

/** The photo behind a greeting, and how the greeting is lettered on it. */
export interface Scene {
  /** Each line of the greeting, and its size against the biggest one. */
  lines: Record<Lang, [text: string, size: number][]>;
  /** The widest line, in ems of the biggest one, measured in the scene's lettering. */
  wide: Record<Lang, number>;
  ink: Ink;
  /** In public/fonts and public/hero. The build fetches both first. */
  font: string;
  photo: string;
  widths: [small: number, large: number];
  sizes: string;
  alt: Words;
  /** Where sparklers burn in the photo, as parts of its width and height. */
  embers: [x: number, y: number][];
}

/** In date order. Christmas and New Year never move; Sankranti 2027 is from drikpanchang.com. Add the next festival here. */
export const FESTIVALS: Festival[] = [
  {
    id: 'christmas',
    name: { en: 'Christmas', te: 'క్రిస్మస్' },
    greeting: { en: 'Merry Christmas', te: 'క్రిస్మస్ శుభాకాంక్షలు' },
    scene: {
      lines: { en: [['Merry', 1], ['Christmas', 1]], te: [['క్రిస్మస్', 1], ['శుభాకాంక్షలు', 0.64]] },
      wide: { en: 3.3, te: 3.6 },
      ink: 'sugar',
      font: 'great-vibes',
      photo: 'berry-cake',
      widths: [760, 1400],
      sizes: '(min-width: 64rem) min(95vh, 58vw), 96vw',
      alt: { en: 'A red velvet cake seen from above: white cream, one half heaped with berries, the other half left plain for a name', te: 'పైనుంచి చూసిన రెడ్ వెల్వెట్ కేక్: తెల్లని క్రీమ్, ఒక వైపు బెర్రీలు, మరో వైపు పేరు కోసం ఖాళీ' },
      embers: [],
    },
    days: ['2026-12-25', '2026-12-24'],
    hour: 10,
    cakes: ['red-velvet-cool-cake', 'black-forest-cool-cake'],
    extras: ['plum-cake-250-grams', 'fruit-cake-250-grams'],
  },
  {
    id: 'new-year',
    name: { en: 'New Year', te: 'న్యూ ఇయర్' },
    greeting: { en: 'Happy New Year 2027', te: 'నూతన సంవత్సర శుభాకాంక్షలు' },
    scene: {
      lines: { en: [['Happy New Year', 0.42], ['2027', 1]], te: [['నూతన సంవత్సర శుభాకాంక్షలు', 0.24], ['2027', 1]] },
      wide: { en: 3.04, te: 3.04 },
      ink: 'light',
      font: 'sacramento',
      photo: 'sparklers',
      widths: [1000, 2200],
      sizes: '(min-width: 64rem) min(142vh, 88vw), 110vw',
      alt: { en: 'A strawberry cream cake at night, with sparklers and tall candles burning on it', te: 'రాత్రి వేళ స్ట్రాబెర్రీ క్రీమ్ కేక్ మీద వెలుగుతున్న మతాబులు, పొడవాటి కొవ్వొత్తులు' },
      embers: [[0.337, 0.505], [0.443, 0.545], [0.63, 0.54], [0.697, 0.435], [0.312, 0.63], [0.445, 0.72]],
    },
    days: ['2026-12-31', '2027-01-01'],
    hour: 19,
    cakes: ['strawberry-cool-cake', 'black-forest-cool-cake', 'pineapple-cool-cake', 'butterscotch-cool-cake', 'chocolate-cool-cake'],
    extras: [],
  },
  {
    id: 'sankranti',
    name: { en: 'Sankranti', te: 'సంక్రాంతి' },
    greeting: { en: 'Happy Sankranti', te: 'సంక్రాంతి శుభాకాంక్షలు' },
    scene: {
      lines: { en: [['Happy', 0.8], ['Sankranti', 1]], te: [['సంక్రాంతి', 1], ['శుభాకాంక్షలు', 0.68]] },
      wide: { en: 3.45, te: 3.85 },
      ink: 'sugar',
      font: 'great-vibes',
      photo: 'muggu',
      widths: [1000, 1840],
      sizes: '(min-width: 64rem) min(135vh, 84vw), 110vw',
      alt: { en: 'A muggu of six lotuses in coloured powder, drawn on the ground in Kakinada', te: 'కాకినాడలో నేల మీద రంగులతో వేసిన ఆరు తామరల ముగ్గు' },
      embers: [],
    },
    days: ['2027-01-15', '2027-01-14', '2027-01-16'],
    hour: 10,
    cakes: ['pineapple-cool-cake', 'strawberry-cool-cake', 'butterscotch-cool-cake'],
    extras: ['milk-made-cake-with-ghee'],
  },
];

/** A festival the shop can still deliver for, with everything its slide needs. */
export interface OpenFestival {
  festival: Festival;
  /** Cool cakes that can still arrive in time. Only a cool cake can carry a name. */
  cakes: Product[];
  extra: Product | null;
  /** The best delivery slot still open. */
  slot: string;
}

const HOUR = 3_600_000;
/** The start of each delivery window, as in pricing.ts. */
const STARTS = [10, 13, 16, 19];

// Made once, because building a formatter is slow. Always Indian time, wherever this runs.
const inIndia = (locale: string, options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Kolkata', ...options });
  return (when: Date | string) => format.format(new Date(when));
};
/** Calendar day in India, as 2026-12-25. */
export const dayOf = inIndia('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
const hourText = inIndia('en-GB', { hour: '2-digit' });
const hourOf = (when: Date | string) => Number(hourText(when));
const WEEKDAY = { en: inIndia('en-IN', { weekday: 'short' }), te: inIndia('te-IN', { weekday: 'short' }) };
const MONTH = { en: inIndia('en-IN', { month: 'short' }), te: inIndia('te-IN', { month: 'short' }) };

const slotAt = (day: string, hour: number) => new Date(`${day}T${hour}:00:00+05:30`).toISOString();
/** Last minute to order for a slot: its start, minus the notice the kitchen asks for. */
const orderBy = (slot: string, leadHours: number) => new Date(Date.parse(slot) - Math.max(2, Math.floor(leadHours)) * HOUR);

/** Slots on these days that the checkout shows and the server accepts, earliest first. */
export function openSlots(days: string[], leadHours: number, now: Date): string[] {
  return [...days]
    .sort()
    .flatMap((day) => STARTS.map((hour) => slotAt(day, hour)))
    .filter((slot) => orderBy(slot, leadHours) >= now && isDeliverySlotValid(slot, leadHours, now));
}

/** The festival's main day at its usual hour, or the nearest thing to it that is still open. */
export function bestSlot(festival: Festival, leadHours: number, now: Date): string | null {
  const slots = openSlots(festival.days, leadHours, now);
  const day = festival.days.find((d) => slots.some((slot) => dayOf(slot) === d));
  const sameDay = slots.filter((slot) => dayOf(slot) === day);
  return sameDay.find((slot) => hourOf(slot) === festival.hour) ?? sameDay[0] ?? null;
}

const quickest = (cakes: Product[]) => Math.min(...cakes.map((p) => p.leadTimeHours));

/** A festival opens once its main day can be ordered, and closes when no cake can arrive any more. Nearest first. */
export function festivalsAt(now: Date, products: Product[]): OpenFestival[] {
  return FESTIVALS.flatMap((festival) => {
    const inTime = (p: Product) => firstInStock(p) !== null && openSlots(festival.days, p.leadTimeHours, now).length > 0;
    const named = (slugs: string[]) => slugs.flatMap((slug) => products.find((p) => p.slug === slug) ?? []);
    const cool = products.filter((p) => p.category === 'cool_cakes');
    const cakes = [...new Set([...named(festival.cakes), ...cool])].filter(inTime);
    const slot = cakes.length > 0 ? bestSlot(festival, quickest(cakes), now) : null;
    if (!slot || (dayOf(now) < festival.days[0] && dayOf(slot) !== festival.days[0])) return [];
    return [{ festival, cakes, extra: named(festival.extras).find(inTime) ?? null, slot }];
  });
}

/** The moment a festival's slide closes. */
export const closesAt = ({ festival, cakes }: OpenFestival): Date =>
  orderBy(slotAt([...festival.days].sort().at(-1)!, STARTS.at(-1)!), quickest(cakes));

/** The slot the checkout starts on when a cake in the bag carries a festival's greeting. */
export function festiveSlot(messages: string[], leadHours: number, now: Date): string | null {
  const festival = FESTIVALS.find((f) => messages.some((m) => m.startsWith(f.greeting.en) || m.startsWith(f.greeting.te)));
  return festival ? bestSlot(festival, leadHours, now) : null;
}

/** "Fri 25" */
export const shortDay = (when: Date | string, lang: Lang) => `${WEEKDAY[lang](when)} ${Number(dayOf(when).slice(8))}`;

/** "Order by 3 PM on Fri 25 Dec.", for the last slot of the best day still open. */
export function orderByWords(festival: Festival, leadHours: number, now: Date, lang: Lang): string {
  const best = bestSlot(festival, leadHours, now);
  if (!best) return '';
  const last = orderBy(openSlots([dayOf(best)], leadHours, now).at(-1)!, leadHours);
  const time = clockHour(hourOf(last), lang);
  const gap = Math.round((Date.parse(dayOf(last)) - Date.parse(dayOf(now))) / (24 * HOUR));
  const date = `${shortDay(last, lang)} ${MONTH[lang](last)}`;
  if (lang === 'te') return `${['ఈ రోజు', 'రేపు'][gap] ?? date} ${time} లోపు ఆర్డర్ చేయండి.`;
  return `Order by ${time} ${['today', 'tomorrow'][gap] ?? `on ${date}`}.`;
}
