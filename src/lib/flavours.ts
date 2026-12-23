import { displayName, type Lang } from './display';
import type { Product } from './types';

/** "Red Velvet Cool Cake" reads as "Red Velvet", in the customer's language. */
export function flavourName({ name }: Pick<Product, 'name'>, lang: Lang): string {
  return displayName(displayName(name).replace(/\s*(eggless\s*)?cool cake/i, ''), lang);
}
