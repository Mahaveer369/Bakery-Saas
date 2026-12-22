import { resolveProductImage } from './productImages';
import type { Product } from './types';

// Storefront-only stills photographed on the Strawberry Whip set. The admin console keeps using
// PRODUCT_IMAGE_MAP; owner uploads (data: or http URLs) always win over these.
const BY_KEY: Record<string, string> = {
  red_velvet_cake: 'red_velvet_cake',
  black_forest_cake: 'black_forest_cake',
  chocolate_cake: 'chocolate_cake',
  cake_valrhona_truffle: 'chocolate_cake',
  berry_purple_cake: 'berry_purple_cake',
  green_kiwi_cake: 'green_apple_cake',
  vanilla_cream_cake: 'vanilla_cake',
  mango_orange_cake: 'mango_cake',
  pineapple_cake: 'pineapple_cake',
  butterscotch_cake: 'butterscotch_cake',
  strawberry_cake: 'strawberry_cake',
  milk_bread_buns: 'milk_bread_buns',
  osmania_karachi_biscuits: 'osmania_karachi_biscuits',
};

// A still that shows one specific product is matched by name, never by a shared key.
const BY_NAME: Array<[RegExp, string]> = [
  [/^red velvet cake pastry/i, 'red_velvet_pastry'],
  [/^paneer puff/i, 'paneer_puff'],
  [/^kiwi/i, 'kiwi_cake'],
  [/^orange/i, 'orange_cake'],
];

const SHARED_KEYS_WITH_OTHER_SUBJECTS = new Set(['pastry_slice_choco', 'indian_hot_puffs']);

function isOwnerImage(imageUrl: string): boolean {
  return /^(data:|https?:|\/)/i.test(imageUrl);
}

/** The counter still for a product, or null when the counter set has none for it. */
export function counterStill(product: Pick<Product, 'name' | 'imageUrl'>): string | null {
  if (isOwnerImage(product.imageUrl)) return product.imageUrl;
  const named = BY_NAME.find(([pattern]) => pattern.test(product.name));
  if (named) return `/counter/${named[1]}.webp`;
  if (SHARED_KEYS_WITH_OTHER_SUBJECTS.has(product.imageUrl)) return null;
  const key = BY_KEY[product.imageUrl];
  return key ? `/counter/${key}.webp` : null;
}

/** Always returns a picture: the counter still, else the catalog photograph. */
export function counterImage(product?: Pick<Product, 'name' | 'imageUrl'>): string {
  if (!product) return '/counter/red_velvet_cake.webp';
  return counterStill(product) ?? resolveProductImage(product.imageUrl);
}
