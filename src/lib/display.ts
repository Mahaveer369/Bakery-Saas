import { CATEGORY_META } from './pricing';
import { describe, notesLine, SHELF_WORDS, teluguName, teluguSize } from './telugu';
import type { Product, ProductVariant } from './types';

export type Lang = 'en' | 'te';

/** "Osmania Biscuits [250 grams]" reads as "Osmania Biscuits"; the size is shown next to the price. */
export function displayName(name: string, lang: Lang = 'en'): string {
  return lang === 'te' ? teluguName(name) : name.replace(/\s*\[[^\]]*\]\s*$/, '');
}

export function sizeLabel(label: string, lang: Lang = 'en'): string {
  const size = label
    .replace(/(\d)\s*(?:grams?|gms?|g)\b/i, '$1 g')
    .replace(/(\d)\s*(?:kilograms?|kgs?)\b/i, '$1 kg')
    .replace(/(\d)\s*(pieces?)\b/i, (_m, n: string, word: string) => `${n} ${word.toLowerCase()}`)
    .replace(/^standard(?:\s+pack)?$/i, '1 pack')
    .trim();
  return lang === 'te' ? teluguSize(size) : size;
}

export function sizesLine(product: Product, lang: Lang = 'en'): string {
  return product.variants.map((v) => sizeLabel(v.label, lang)).join(lang === 'te' ? ' / ' : ' or ');
}

export function isVariantInStock(product: Product, variant: ProductVariant): boolean {
  return product.isAvailable && (variant.stockRemaining === null || variant.stockRemaining > 0);
}

export function firstInStock(product: Product): ProductVariant | null {
  return product.variants.find((v) => isVariantInStock(product, v)) ?? null;
}

export function lowestPrice(product: Product): number {
  return product.variants.length ? Math.min(...product.variants.map((v) => v.pricePaise)) : 0;
}

export function dietOf(product: Pick<Product, 'name' | 'isVegan' | 'isEgglessAvailable'>): {
  veg: boolean;
  label: string;
  te: string;
} {
  if (/chicken/i.test(product.name)) return { veg: false, label: 'Non-veg', te: 'నాన్ వెజ్' };
  if (product.isVegan) return { veg: true, label: 'Vegan', te: 'వీగన్' };
  if (product.isEgglessAvailable) return { veg: true, label: 'Eggless', te: 'ఎగ్‌లెస్' };
  return { veg: false, label: 'With egg', te: 'ఎగ్‌తో' };
}

export function takesInscription(product: Pick<Product, 'category'>): boolean {
  return product.category === 'cool_cakes' || product.category === 'cakes';
}

/** 15 becomes "3 PM", or "మధ్యాహ్నం 3". */
export function clockHour(hour: number, lang: Lang = 'en'): string {
  const twelve = ((hour + 11) % 12) + 1;
  if (lang === 'en') return `${twelve} ${hour < 12 ? 'AM' : 'PM'}`;
  const part = hour < 4 || hour >= 19 ? 'రాత్రి' : hour < 6 ? 'తెల్లవారుజామున' : hour < 12 ? 'ఉదయం' : hour < 16 ? 'మధ్యాహ్నం' : 'సాయంత్రం';
  return `${part} ${twelve}`;
}

/** Telugu keyboards leave out the invisible joiner in ఎగ్‌లెస్, so a search ignores it. */
const plain = (text: string) => text.toLowerCase().normalize('NFC').replace(/[\u200B-\u200D]/g, '');

/** Every word typed has to appear somewhere in the product, in English or Telugu: name, description, size, category or diet. */
export function searchProducts(products: Product[], query: string): Product[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return products;
  const scored = products.flatMap((product) => {
    const meta = CATEGORY_META[product.category];
    const diet = dietOf(product);
    const name = plain(`${product.name} ${displayName(product.name, 'te')}`);
    const text = plain(
      [
        name, product.description, product.tastingNotes, meta?.label, diet.label, ...product.variants.map((v) => v.label),
        describe(product, 'te'), notesLine(product, 'te'), meta?.teLabel, SHELF_WORDS[product.category], diet.te, sizesLine(product, 'te'),
      ].join(' ')
    );
    if (!words.every((w) => text.includes(w))) return [];
    return [{ product, score: words.filter((w) => name.includes(w)).length }];
  });
  return scored.sort((a, b) => b.score - a.score).map((s) => s.product);
}
