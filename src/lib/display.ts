import { CATEGORY_META } from './pricing';
import type { Product, ProductVariant } from './types';

export type Lang = 'en' | 'te';

/** "Osmania Biscuits [250 grams]" reads as "Osmania Biscuits"; the size is shown next to the price. */
export function displayName(name: string): string {
  return name.replace(/\s*\[[^\]]*\]\s*$/, '');
}

export function sizeLabel(label: string): string {
  return label
    .replace(/(\d)\s*(?:grams?|gms?|g)\b/i, '$1 g')
    .replace(/(\d)\s*(?:kilograms?|kgs?)\b/i, '$1 kg')
    .replace(/(\d)\s*(pieces?)\b/i, (_m, n: string, word: string) => `${n} ${word.toLowerCase()}`)
    .replace(/^standard(?:\s+pack)?$/i, '1 pack')
    .trim();
}

export function sizesLine(product: Product): string {
  return product.variants.map((v) => sizeLabel(v.label)).join(' or ');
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

/** 15 becomes "3 PM". */
export function clockHour(hour: number): string {
  return `${((hour + 11) % 12) + 1} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** Every word typed has to appear somewhere in the product: name, description, size, category or diet. */
export function searchProducts(products: Product[], query: string): Product[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return products;
  const scored = products.flatMap((product) => {
    const meta = CATEGORY_META[product.category];
    const name = product.name.toLowerCase();
    const text = [name, product.description, product.tastingNotes, meta?.label, meta?.teLabel, dietOf(product).label, ...product.variants.map((v) => v.label)]
      .join(' ')
      .toLowerCase();
    if (!words.every((w) => text.includes(w))) return [];
    return [{ product, score: words.filter((w) => name.includes(w)).length }];
  });
  return scored.sort((a, b) => b.score - a.score).map((s) => s.product);
}
