import { INITIAL_STATIC_CATALOG } from './staticCatalog';
import type { Product } from './types';

/** Photos taken in Andhra Pradesh, by the photographer's own title. Both licences ask for the credit shown in the footer. */
export const AP_PHOTOS = {
  pineapple: {
    id: 'ap_pineapple',
    shows: { en: 'Pineapple cake', te: 'పైనాపిల్ కేక్' },
    place: { en: 'Guntur', te: 'గుంటూరు' },
    title: 'Pine apple cake, guntur, andhra pradesh',
    author: 'V Bhavya',
    licence: 'CC BY-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    source: 'https://commons.wikimedia.org/wiki/File:Pine_apple_cake,_guntur,_andhra_pradesh-DSC_0021.jpg',
    changes: 'resized',
  },
  newYear: {
    id: 'ap_new_year',
    shows: { en: 'New Year cake', te: 'న్యూ ఇయర్ కేక్' },
    place: { en: 'Visakhapatnam', te: 'విశాఖపట్నం' },
    title: 'New year cake at Kommadi, Visakhapatnam',
    author: 'Adityamadhav83',
    licence: 'CC BY-SA 3.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-sa/3.0',
    source: 'https://commons.wikimedia.org/wiki/File:New_year_cake_at_Kommadi.JPG',
    changes: 'cropped',
  },
};

/**
 * Storefront photographs in /public/bake, two sizes each (320 and 640 px).
 * Order of preference: the owner's own upload, then the photo of that exact bake,
 * then the photo for the stock key picked in the kitchen console.
 */
const FLAVOURS = [
  'red velvet', 'black forest', 'blackcurrant', 'blueberry', 'butterscotch', 'chocolate', 'green apple',
  'kiwi', 'mango', 'orange', 'pineapple', 'strawberry', 'vanilla',
];

const PHOTOS = new Set([
  ...['red_velvet', 'black_forest', 'chocolate', 'chocolate_eggless', 'blueberry', 'green_apple', 'green_apple_eggless', 'vanilla', 'mango', 'orange', 'kiwi', 'pineapple', 'butterscotch', 'butterscotch_eggless', 'strawberry', 'strawberry_eggless', 'blackcurrant'].map((f) => `cc_${f}`),
  ...['vanilla', 'pineapple', 'butterscotch', 'strawberry', 'strawberry_eggless', 'chocolate', 'chocolate_eggless', 'kiwi', 'blackcurrant', 'mango', 'orange', 'green_apple', 'blueberry'].map((f) => `ck_${f}`),
  ...['red_velvet', 'black_forest', 'strawberry', 'chocolate', 'blueberry', 'butterscotch'].map((f) => `ps_${f}`),
  ...['vanilla', 'chocolate', 'pineapple', 'strawberry'].map((f) => `pp_${f}`),
]);

const BY_WORD: Array<[RegExp, string]> = [
  [/^pineapple cool cake/i, AP_PHOTOS.pineapple.id],
  [/doughnut/i, 'pa_doughnut'], [/jam roll/i, 'pa_jam_roll'], [/vanilla roll/i, 'pa_vanilla_roll'], [/cupcake/i, 'pa_cupcakes'],
  [/paneer puff/i, 'puff_paneer'], [/chicken puff/i, 'puff_chicken'], [/egg puff/i, 'puff_egg'], [/curry puff/i, 'puff_curry'],
  [/sweet puff/i, 'puff_sweet'], [/boost puff/i, 'puff_boost'],
  [/milk bread/i, 'br_milk'], [/dilpasand/i, 'br_dilpasand'], [/dilkush/i, 'br_dilkush'], [/plain bun/i, 'br_plain_bun'],
  [/butter bun/i, 'br_butter_bun'], [/cream bun/i, 'br_cream_bun'], [/vamu rusk/i, 'br_vamu_rusk'], [/fruit rusk/i, 'br_fruit_rusk'],
  [/osmania/i, 'bi_osmania'], [/butter biscuit/i, 'bi_butter'], [/coconut powder/i, 'bi_coconut_powder'], [/coconut cookie/i, 'bi_coconut_cookie'],
  [/karachi/i, 'bi_karachi'], [/ground ?nut/i, 'bi_groundnut'], [/chandamama/i, 'bi_chandamama'], [/ragi/i, 'bi_ragi'],
  [/vamu biscuit/i, 'bi_vamu'], [/salted/i, 'bi_salted'], [/kara biscuit/i, 'bi_kara'],
  [/onion/i, 'sn_onion'], [/samosa/i, 'sn_samosa'], [/wheels/i, 'sn_wheels'], [/gottalu|finger papad/i, 'sn_finger'], [/bat chips/i, 'sn_bat'],
  [/plain cake/i, 'tc_plain'], [/plum cake/i, 'tc_plum'], [/fruit cake/i, 'tc_fruit'], [/milk made/i, 'tc_milk'],
];

export const PHOTO_BY_KEY: Record<string, string> = {
  red_velvet_cake: 'cc_red_velvet', black_forest_cake: 'cc_black_forest', chocolate_cake: 'cc_chocolate', pineapple_cake: 'cc_pineapple',
  vanilla_cream_cake: 'cc_vanilla', butterscotch_cake: 'cc_butterscotch', strawberry_cake: 'cc_strawberry', mango_orange_cake: 'cc_mango',
  green_kiwi_cake: 'cc_green_apple', berry_purple_cake: 'cc_blueberry', plum_fruit_loaf: 'tc_fruit', pastry_slice_choco: 'ps_chocolate',
  pastry_jam_roll: 'pa_jam_roll', choco_doughnut_cupcake: 'pa_doughnut', indian_hot_puffs: 'puff_paneer', egg_chicken_puff: 'puff_egg',
  egg_puff: 'puff_egg', chicken_puff: 'puff_chicken', boost_puff: 'puff_boost', sweet_puff: 'puff_sweet', milk_bread_buns: 'br_milk',
  cream_bun: 'br_cream_bun', dilpasand_rusk: 'br_dilpasand', bakery_rusk: 'br_vamu_rusk', osmania_karachi_biscuits: 'bi_osmania',
  coconut_kara_biscuits: 'bi_coconut_cookie', butter_moon_biscuits: 'bi_butter', crispy_bakery_snacks: 'sn_onion', gottalu_snacks: 'sn_finger',
  cake_valrhona_truffle: 'cc_chocolate', cake_pistachio_rose: 'cc_vanilla', pastry_butter_croissant: 'puff_paneer', pastry_fig_danish: 'ps_chocolate',
  bread_country_sourdough: 'br_milk', gift_patisserie_coffret: 'bi_osmania',
};

const SEED_KEY = new Map(INITIAL_STATIC_CATALOG.map((p) => [p.name, p.imageUrl]));

function photoByName(name: string): string | null {
  const word = BY_WORD.find(([pattern]) => pattern.test(name));
  if (word) return word[1];
  const n = name.toLowerCase();
  const flavour = FLAVOURS.find((f) => n.includes(f))?.replace(' ', '_');
  if (!flavour) return null;
  const families = /pastry/.test(n) ? ['ps', 'pp', 'ck', 'cc'] : /\[1 piece\]/.test(n) ? ['pp', 'ps', 'ck'] : /cool cake/.test(n) ? ['cc', 'ck'] : ['ck', 'cc'];
  for (const family of families) {
    if (/eggless/.test(n) && PHOTOS.has(`${family}_${flavour}_eggless`)) return `${family}_${flavour}_eggless`;
    if (PHOTOS.has(`${family}_${flavour}`)) return `${family}_${flavour}`;
  }
  return null;
}

export interface BakePhoto {
  src: string;
  srcSet?: string;
}

export function bakePhoto(product: Pick<Product, 'name' | 'imageUrl'>): BakePhoto | null {
  const { name, imageUrl } = product;
  if (/^(data:|https?:|\/)/i.test(imageUrl)) return { src: imageUrl };
  const untouched = !SEED_KEY.has(name) || SEED_KEY.get(name) === imageUrl;
  const id = (untouched ? photoByName(name) : null) ?? PHOTO_BY_KEY[imageUrl] ?? photoByName(name);
  return id ? photoOf(id) : null;
}

export function photoOf(id: string): BakePhoto {
  return { src: `/bake/${id}-640.webp`, srcSet: `/bake/${id}-320.webp 320w, /bake/${id}-640.webp 640w` };
}
