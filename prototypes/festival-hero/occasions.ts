import { displayName, firstInStock } from '../../src/lib/display';
import { getAvailableDeliverySlots, isDeliverySlotValid } from '../../src/lib/pricing';
import type { DeliverySlotOption, Product } from '../../src/lib/types';

export type Lang = 'en' | 'te';
export type Words = Record<Lang, string>;
export type OccasionId = 'christmas' | 'new-year' | 'sankranti' | 'birthday';

export interface Occasion {
  id: OccasionId;
  name: Words;
  /** Goes on the cake, so greeting + space + name has to fit in 40 characters. */
  greeting: Words;
  line: Words;
  /** Delivery days in India, best day first. Empty means any day. */
  days: string[];
  /** Delivery hour offered first. */
  hour: number;
  /** Product slugs, best match first. Anything sold out, or too late to arrive in time, is skipped. */
  picks: string[];
}

/** Christmas and New Year never move. Sankranti 2027 is from drikpanchang.com. Add the next festival here. */
const FESTIVALS: Occasion[] = [
  {
    id: 'christmas',
    name: { en: 'Christmas', te: 'క్రిస్మస్' },
    greeting: { en: 'Merry Christmas', te: 'క్రిస్మస్ శుభాకాంక్షలు' },
    line: { en: 'Plum cake for after church.', te: 'చర్చి నుంచి రాగానే ప్లమ్ కేక్.' },
    days: ['2026-12-25', '2026-12-24'],
    hour: 10,
    picks: ['plum-cake-250-grams', 'fruit-cake-250-grams', 'red-velvet-cool-cake', 'black-forest-cool-cake'],
  },
  {
    id: 'new-year',
    name: { en: 'New Year', te: 'న్యూ ఇయర్' },
    greeting: { en: 'Happy New Year 2027', te: 'నూతన సంవత్సర శుభాకాంక్షలు' },
    line: { en: 'The first cake of 2027.', te: '2027లో మొదటి కేక్.' },
    days: ['2026-12-31', '2027-01-01'],
    hour: 19,
    picks: ['black-forest-cool-cake', 'pineapple-cool-cake', 'butterscotch-cool-cake', 'chocolate-cool-cake'],
  },
  {
    id: 'sankranti',
    name: { en: 'Sankranti', te: 'సంక్రాంతి' },
    greeting: { en: 'Happy Sankranti', te: 'సంక్రాంతి శుభాకాంక్షలు' },
    line: { en: 'Everyone is home. Get the 1 kg.', te: 'అందరూ ఇంటికొచ్చారు. 1 కేజీ తీసుకోండి.' },
    days: ['2027-01-15', '2027-01-14', '2027-01-16'],
    hour: 10,
    picks: ['pineapple-cool-cake', 'strawberry-cool-cake', 'milk-made-cake-with-ghee', 'butterscotch-cool-cake'],
  },
];

/** Always there, always last. Its slide is the shop's own "Whose birthday is it?" hero. */
const BIRTHDAY: Occasion = {
  id: 'birthday',
  name: { en: 'Birthday', te: 'పుట్టినరోజు' },
  greeting: { en: 'Happy Birthday', te: 'Happy Birthday' },
  line: { en: '', te: '' },
  days: [],
  hour: 19,
  picks: [],
};

/** The server refuses anything later than 14 days, so 15 calendar days cover every slot it can accept. */
const DAYS_SHOWN = 15;
const HOUR = 3_600_000;

// Made once: building a formatter is slow, and slots are read hundreds of times.
const inIndia = (locale: string, options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Kolkata', ...options });
  return (when: Date | string) => format.format(new Date(when));
};
/** Calendar day in India, as 2026-12-25. */
export const dayOf = inIndia('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
const hourText = inIndia('en-GB', { hour: '2-digit' });
export const hourOf = (when: Date | string): number => Number(hourText(when));

/** Every slot the server would accept right now, from the same helper the checkout uses. */
export function openSlots(leadHours: number, now: Date, days: string[] = []): DeliverySlotOption[] {
  return getAvailableDeliverySlots(leadHours, now, DAYS_SHOWN).filter(
    (slot) => isDeliverySlotValid(slot.iso, leadHours, now) && (days.length === 0 || days.includes(dayOf(slot.iso)))
  );
}

/** What is in stock and can still arrive on one of the occasion's days. */
export function inTimeFor(occasion: Occasion, products: Product[], now: Date): Product[] {
  const byNotice = new Map<number, boolean>();
  return products.filter((p) => {
    if (!firstInStock(p)) return false;
    if (!byNotice.has(p.leadTimeHours)) byNotice.set(p.leadTimeHours, openSlots(p.leadTimeHours, now, occasion.days).length > 0);
    return byNotice.get(p.leadTimeHours);
  });
}

export function picksFor(occasion: Occasion, products: Product[], now: Date): Product[] {
  const listed = occasion.picks.flatMap((slug) => products.find((p) => p.slug === slug) ?? []);
  return inTimeFor(occasion, listed, now);
}

/** What the "Icing" slides sell: only a cool cake can carry a name. */
export const isCoolCake = (p: Product) => p.category === 'cool_cakes';

/** A festival opens once its main day can be ordered, and closes when nothing on its list can arrive any more. */
function firstSlot(festival: Occasion, products: Product[], now: Date): string | null {
  const picks = picksFor(festival, products, now);
  if (picks.length === 0) return null;
  const slots = openSlots(Math.min(...picks.map((p) => p.leadTimeHours)), now, festival.days);
  const open = dayOf(now) >= festival.days[0] || slots.some((s) => dayOf(s.iso) === festival.days[0]);
  return open ? slots[0].iso : null;
}

/** Festivals the shop can still deliver for, nearest first, then birthdays. Pass only the products the slides sell. */
export function occasionsAt(now: Date, products: Product[]): Occasion[] {
  const live = FESTIVALS.flatMap((festival) => {
    const first = firstSlot(festival, products, now);
    return first ? [{ festival, first }] : [];
  });
  return [...live.sort((a, b) => a.first.localeCompare(b.first)).map((l) => l.festival), BIRTHDAY];
}

/** The best open slot for an occasion: its main day at its usual hour, or the nearest thing to it. */
export function bestSlot(occasion: Occasion, leadHours: number, now: Date): DeliverySlotOption | null {
  const slots = openSlots(leadHours, now, occasion.days);
  const day = occasion.days.find((d) => slots.some((s) => dayOf(s.iso) === d)) ?? (slots[0] && dayOf(slots[0].iso));
  const sameDay = slots.filter((s) => dayOf(s.iso) === day);
  return sameDay.find((s) => hourOf(s.iso) === occasion.hour) ?? sameDay[0] ?? null;
}

/** Last minute to order for a slot: its start, minus the notice the kitchen asks for. */
export const orderBy = (slotIso: string, leadHours: number): Date =>
  new Date(new Date(slotIso).getTime() - Math.max(2, Math.floor(leadHours)) * HOUR);

/** Last minute to order anything for the occasion's best remaining day. */
export function lastOrder(occasion: Occasion, leadHours: number, now: Date): Date | null {
  const best = bestSlot(occasion, leadHours, now);
  if (!best) return null;
  const sameDay = openSlots(leadHours, now, [dayOf(best.iso)]);
  return orderBy(sameDay[sameDay.length - 1].iso, leadHours);
}

const WEEKDAY = { en: inIndia('en-IN', { weekday: 'short' }), te: inIndia('te-IN', { weekday: 'short' }) };
const MONTH = { en: inIndia('en-IN', { month: 'short' }), te: inIndia('te-IN', { month: 'short' }) };
export const weekday = (when: Date | string, lang: Lang) => WEEKDAY[lang](when);
export const month = (when: Date | string, lang: Lang) => MONTH[lang](when);
export const dayNumber = (when: Date | string) => String(Number(dayOf(when).slice(8)));

export function dayWords(when: Date | string, now: Date, lang: Lang): string {
  const gap = Math.round((Date.parse(dayOf(when)) - Date.parse(dayOf(now))) / (24 * HOUR));
  if (gap === 0) return lang === 'te' ? 'ఈ రోజు' : 'today';
  if (gap === 1) return lang === 'te' ? 'రేపు' : 'tomorrow';
  return `${weekday(when, lang)} ${dayNumber(when)} ${month(when, lang)}`;
}

/** 15 reads as 3 PM. */
export const clock = (hour: number) => `${((hour + 11) % 12) + 1} ${hour < 12 ? 'AM' : 'PM'}`;

export function orderByWords(when: Date, now: Date, lang: Lang): string {
  const time = clock(hourOf(when));
  const day = dayWords(when, now, lang);
  return lang === 'te' ? `${day} ${time} లోపు ఆర్డర్ చేయండి.` : `Order by ${time} ${/^t/.test(day) ? day : `on ${day}`}.`;
}

/** Plain reasons for the prototype's "Why this order?" note. Not part of the design. */
export function reasons(now: Date, products: Product[]): string[] {
  const all = occasionsAt(now, products);
  return all.map((occasion, i) => {
    const pick = picksFor(occasion, products, now)[0];
    if (occasion.id === 'birthday' || !pick) return `Birthday is always there${i === 0 ? ', and leads because no festival can be delivered yet' : ', last in line'}.`;
    const last = lastOrder(occasion, pick.leadTimeHours, now);
    return `${occasion.name.en} ${i === 0 ? 'leads: it is the nearest festival you can still deliver' : 'is next'}. ${displayName(pick.name)} needs ${pick.leadTimeHours} hours. ${last ? orderByWords(last, now, 'en') : ''}`;
  });
}
