import type { Product } from '../../src/lib/types';
import type { OccasionId } from './occasions';
import origin from './photos/origin.json';
import newYear from './photos/new-year-visakhapatnam.webp';
import pineapple from './photos/pineapple-guntur.webp';

export type Photo = (typeof origin.photos)[number] & { src: string };

const FILES: Record<string, string> = { 'new-year-visakhapatnam.webp': newYear, 'pineapple-guntur.webp': pineapple };
const withFile = (photo: (typeof origin.photos)[number] | undefined): Photo | null =>
  photo && FILES[photo.file] ? { ...photo, src: FILES[photo.file] } : null;

/** The one place a product picture can come from. No record, no picture: the card shows its label instead. */
export const productPhoto = (product: Pick<Product, 'slug'>): Photo | null =>
  withFile(origin.photos.find((p) => p.use === 'product' && p.products?.includes(product.slug)));

export const occasionPhoto = (id: OccasionId): Photo | null => withFile(origin.photos.find((p) => p.use === 'occasion' && p.occasion === id));

export const allPhotos = (): Photo[] => origin.photos.flatMap((p) => withFile(p) ?? []);
