import { INITIAL_STATIC_CATALOG } from './staticCatalog';
import type { Product } from './types';

/**
 * Photographs in /public/bake, three sizes each (320, 640 and 960 px). Every screen gets an item's photo from bakePhoto,
 * so they all show the same one: the owner's own upload, or else a photo for its stock key.
 * One key stands for several bakes ("Mango & Orange"), so the name chooses among the photos the menu shows under that key, never outside them.
 */
const FLAVOURS = [
  'red velvet', 'black forest', 'blackcurrant', 'blueberry', 'butterscotch', 'chocolate', 'green apple',
  'kiwi', 'mango', 'orange', 'pineapple', 'strawberry', 'vanilla',
];

const PHOTOS = new Set([
  ...['red_velvet', 'black_forest', 'chocolate', 'chocolate_eggless', 'blueberry', 'green_apple', 'green_apple_eggless', 'vanilla', 'mango', 'orange', 'kiwi', 'pineapple', 'pineapple_eggless', 'butterscotch', 'butterscotch_eggless', 'strawberry', 'strawberry_eggless', 'blackcurrant'].map((f) => `cc_${f}`),
  ...['vanilla', 'pineapple', 'pineapple_eggless', 'butterscotch', 'butterscotch_eggless', 'strawberry', 'strawberry_eggless', 'chocolate', 'chocolate_eggless', 'kiwi', 'blackcurrant', 'mango', 'orange', 'green_apple', 'blueberry'].map((f) => `ck_${f}`),
  ...['red_velvet', 'black_forest', 'strawberry', 'chocolate', 'blueberry', 'blackcurrant', 'butterscotch', 'pineapple'].map((f) => `ps_${f}`),
  ...['vanilla', 'chocolate', 'pineapple', 'strawberry', 'butterscotch'].map((f) => `pp_${f}`),
]);

const BY_WORD: Array<[RegExp, string]> = [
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

/** The usual photo for each stock key. */
const PHOTO_BY_KEY: Record<string, string> = {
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

/** Each stock key with every photo the menu shows under it. */
const MENU_PHOTOS = new Set(INITIAL_STATIC_CATALOG.map((p) => `${p.imageUrl} ${photosByName(p.name)[0]}`));

/** Every photo the words in a name could mean, best match first. */
function photosByName(name: string): string[] {
  const n = name.toLowerCase();
  const flavours = FLAVOURS.filter((f) => n.includes(f)).map((f) => f.replace(' ', '_'));
  const families = /pastry/.test(n) ? ['ps', 'pp', 'ck', 'cc'] : /\[1 piece\]/.test(n) ? ['pp', 'ps', 'ck'] : /cool cake/.test(n) ? ['cc', 'ck'] : ['ck', 'cc'];
  const endings = /eggless/.test(n) ? ['_eggless', ''] : [''];
  return [
    ...BY_WORD.filter(([pattern]) => pattern.test(name)).map(([, photo]) => photo),
    ...flavours.flatMap((flavour) => families.flatMap((family) => endings.map((ending) => `${family}_${flavour}${ending}`))).filter((photo) => PHOTOS.has(photo)),
  ];
}

export interface BakePhoto {
  src: string;
  srcSet?: string;
}

export function bakePhoto(product: Pick<Product, 'name' | 'imageUrl'>): BakePhoto | null {
  const { name, imageUrl } = product;
  if (/^(data:|https?:|\/)/i.test(imageUrl)) return { src: imageUrl };
  const named = photosByName(name);
  const id = named.find((photo) => MENU_PHOTOS.has(`${imageUrl} ${photo}`)) ?? PHOTO_BY_KEY[imageUrl] ?? named[0];
  return id ? photoOf(id) : null;
}

export function photoOf(id: string): BakePhoto {
  return { src: `/bake/${id}-640.webp`, srcSet: [320, 640, 960].map((w) => `/bake/${id}-${w}.webp ${w}w`).join(', ') };
}

/**
 * Cool cakes lifted off their background, in public/hero/cake-*.webp. In a festival scene the chosen one stands in the banner.
 * Each is on a frame of 1000 x 800 px, in the middle, and stands on y = 720. The number is the height its top is at: candles go there.
 */
const CUT_OUTS: Record<string, number> = {
  red_velvet: 260, black_forest: 260, chocolate: 347, blueberry: 258, green_apple: 260, vanilla: 260, mango: 337, orange: 267,
  kiwi: 420, pineapple: 313, butterscotch: 260, strawberry: 260, strawberry_eggless: 260, blackcurrant: 301,
};

export interface CutOut extends Required<BakePhoto> {
  id: string;
  top: number;
}

/** The cut-out of the flavour in this photo. An eggless cake without one of its own borrows the classic's; the owner's own upload has none. */
export function cutOutOf(photo: BakePhoto | null): CutOut | null {
  const flavour = photo?.src.match(/^\/bake\/cc_(\w+)-640\.webp$/)?.[1] ?? '';
  const id = [flavour, flavour.replace('_eggless', '')].find((f) => f in CUT_OUTS);
  return id ? { id, top: CUT_OUTS[id], src: `/hero/cake-${id}-640.webp`, srcSet: [160, 640, 1000].map((w) => `/hero/cake-${id}-${w}.webp ${w}w`).join(', ') } : null;
}
