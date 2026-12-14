import { FULL_PDF_MENU } from '../server/menuSeed.js';
import type { Product } from './types.js';

/**
 * Bundled instant-paint catalog matching the canonical 84-item / 118-variant
 * Gurukrupa Bakery menu. Rendered immediately on first paint (0ms, zero serverless pressure),
 * then silently hydrated with live Supabase prices, stock, and availability from /api/products.
 */
export const INITIAL_STATIC_CATALOG: Product[] = FULL_PDF_MENU.map((item) => ({
  id: item.id,
  slug: item.slug,
  name: item.name,
  description: item.description,
  category: item.category,
  imageUrl: item.imageUrl,
  isEgglessAvailable: item.isEgglessAvailable,
  isVegan: item.isVegan,
  isGlutenFree: item.isGlutenFree,
  leadTimeHours: item.leadTimeHours,
  isAvailable: true,
  isFeatured: Boolean(item.isFeatured),
  tastingNotes: item.tastingNotes,
  variants: item.variants.map((v) => ({
    id: v.id,
    productId: item.id,
    label: v.label,
    pricePaise: v.pricePaise,
    taxRateBps: v.taxRateBps,
    stockRemaining: v.stockRemaining,
    updatedAt: '',
  })),
}));
