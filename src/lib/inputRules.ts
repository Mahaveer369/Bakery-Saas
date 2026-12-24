/**
 * What each input may hold, and how typed text is cleaned.
 * The server enforces this. The pages only repeat it as attributes (maxLength, min, max), so the two never disagree.
 * Cake messages have their own rule: sanitizeInscription in pricing.ts.
 */

/** Longest text, counted the way the maxLength attribute counts. */
export const MAX = {
  name: 100,
  email: 120,
  phone: 30, // roomy, because a browser cuts a pasted number off here without saying so
  address: 220,
  landmark: 120,
  city: 60,
  promo: 20,
  notes: 500,
  occasion: 60,
  orderNumber: 30,
  search: 80,
  password: 128,
  reason: 120,
  closedMessage: 240,
  productName: 90,
  description: 400,
  tastingNotes: 140,
  sizeLabel: 40,
  imageUrl: 500,
} as const;

/** Smallest and largest number. Spread one into a number input: <input type="number" {...RANGE.stock} /> */
export const RANGE = {
  cakeKg: { min: 0.5, max: 50 },
  stock: { min: 0, max: 999 },
  priceRupees: { min: 1, max: 50000 },
  newPriceRupees: { min: 5, max: 50000 },
  taxPercent: { min: 0, max: 28 },
  leadHours: { min: 1, max: 72 },
  bulkPercent: { min: -50, max: 100 },
  bulkRupees: { min: -500, max: 2000 },
  deliveryFeeRupees: { min: 0, max: 500 },
  freeDeliveryRupees: { min: 0, max: 10000 },
  promoPercent: { min: 1, max: 80 },
  promoRupees: { min: 1, max: 2000 },
  promoMinRupees: { min: 0, max: 10000 },
} as const;

export function inRange(value: number, range: { min: number; max: number }): boolean {
  return value >= range.min && value <= range.max;
}

/**
 * Control and direction characters, broken halves of characters, and everything else that draws nothing.
 * U+200C and U+200D are spared here: Telugu spelling needs them.
 */
const UNSEEN = /(?![\t\n\u200C\u200D])[\p{C}\p{Default_Ignorable_Code_Point}]/gu;
/** Those two belong straight after a letter or its sign, one at a time. Anywhere else they only hide. */
const STRAY_JOINERS = /([\p{L}\p{M}][\u200C\u200D]|[^\p{L}\p{M}\u200C\u200D]|^)[\u200C\u200D]+/gu;

/** Typed text as we keep it: nothing invisible, one spelling per letter (NFC), single spaces. `max` cuts, never through a character. */
export function cleanText(raw: unknown, options?: { lines?: boolean; max?: number }): string {
  if (typeof raw !== 'string') return '';
  const text = raw
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(UNSEEN, '')
    .replace(STRAY_JOINERS, '$1')
    .normalize('NFC');
  return (options?.lines ? text.replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n') : text.replace(/\s+/g, ' '))
    .trim()
    .slice(0, options?.max)
    .replace(/[\uD800-\uDBFF]$/, '');
}

const PICTURES = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]/gu;
/** Any script, and the marks real names use: D'Souza, M/s. Rao & Sons, Ravi (Chirala). At least one letter. */
const NAME = /^(?=.*\p{L})[\p{L}\p{M}\p{N}\u200C\u200D .,'’‘"“”&()/@#+_:-]+$/u;

/** A name goes on the kitchen's slip, so emoji are left out. Addresses and notes keep them. */
export function cleanName(raw: unknown): string {
  return cleanText(cleanText(raw).replace(PICTURES, ''));
}

export function isName(text: string): boolean {
  return text.length >= 2 && text.length <= MAX.name && NAME.test(text);
}

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@[\p{L}\p{M}\p{N}-]+(?:\.[\p{L}\p{M}\p{N}-]+)+$/u;

/** The length is looked at first, so the pattern never runs over a long text. */
export function isEmail(text: string): boolean {
  return text.length <= MAX.email && EMAIL.test(text);
}

/** "+91 92900-88397", "092900 88397", a landline with its town code, or a number abroad: 10 to 15 digits. */
export function isPhone(text: string): boolean {
  const digits = text.replace(/\D/g, '').length;
  return text.length <= MAX.phone && /^[+\d\s().-]+$/.test(text) && digits >= 10 && digits <= 15;
}

/** A day that exists, written 2026-12-25. */
export function isCalendarDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const day = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text);
}

/** A number, or a plain number as a form field sends it. Lists, yes/no values, blanks and "1e9" are not numbers here. */
export function toNumber(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  return typeof raw === 'string' && /^-?\d{1,9}(?:\.\d{1,4})?$/.test(raw.trim()) ? Number(raw) : NaN;
}
