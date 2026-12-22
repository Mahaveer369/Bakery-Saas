import { displayName, type Lang } from './display';
import type { Product } from './types';

const TELUGU: Array<[RegExp, string]> = [
  [/red velvet/i, 'రెడ్ వెల్వెట్'], [/black forest/i, 'బ్లాక్ ఫారెస్ట్'], [/blackcurrant/i, 'బ్లాక్ కరెంట్'], [/blueberry/i, 'బ్లూ బెర్రీ'],
  [/butterscotch/i, 'బటర్ స్కాచ్'], [/chocolate/i, 'చాక్లెట్'], [/green apple/i, 'గ్రీన్ ఆపిల్'], [/kiwi/i, 'కివీ'], [/mango/i, 'మ్యాంగో'],
  [/orange/i, 'ఆరెంజ్'], [/pineapple/i, 'పైనాపిల్'], [/strawberry/i, 'స్ట్రాబెర్రీ'], [/vanilla/i, 'వెనీలా'],
];

/** "Red Velvet Cool Cake" reads as "Red Velvet", or its Telugu name when there is one. */
export function flavourName({ name }: Pick<Product, 'name'>, lang: Lang): string {
  const telugu = lang === 'te' && TELUGU.find(([pattern]) => pattern.test(name));
  return telugu ? telugu[1] : displayName(name).replace(/\s*(eggless\s*)?cool cake/i, '');
}
