import { displayName, type Lang } from './display';

export interface PhotoCredit {
  /** File name in public/bake or public/hero. */
  id: string;
  shows: Record<Lang, string>;
  by: string;
  licence: keyof typeof LICENCES;
  source: string;
}

export const LICENCES = {
  'CC BY 2.0': 'https://creativecommons.org/licenses/by/2.0/',
  'CC BY 3.0': 'https://creativecommons.org/licenses/by/3.0/',
  'CC BY-SA 2.0': 'https://creativecommons.org/licenses/by-sa/2.0/',
  'CC BY-SA 2.5': 'https://creativecommons.org/licenses/by-sa/2.5/',
  'CC BY-SA 3.0': 'https://creativecommons.org/licenses/by-sa/3.0/',
  'CC BY-SA 4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
};

const item = (name: string) => ({ en: displayName(name), te: displayName(name, 'te') });

/** Photos whose licence asks for a credit; the foot of every page lists them. public/bake/SOURCES.md has every other photo. */
export const PHOTO_CREDITS: PhotoCredit[] = [
  { id: 'muggu', shows: { en: 'Sankranti muggu, Kakinada', te: 'సంక్రాంతి ముగ్గు, కాకినాడ' }, by: 'Adityamadhav83', licence: 'CC BY-SA 3.0', source: 'https://commons.wikimedia.org/wiki/File:Rangoli_at_Kakinada.jpg' },
  { id: 'cc_kiwi', shows: item('Kiwi Cool Cake'), by: 'allochka22ru', licence: 'CC BY-SA 2.0', source: 'https://www.flickr.com/photos/132295774@N05/30279093063/' },
  { id: 'cc_pineapple', shows: item('Pineapple Cool Cake'), by: 'Hannes Grobe', licence: 'CC BY 3.0', source: 'https://commons.wikimedia.org/wiki/File:Pineapple-cake2_hg.jpg' },
  { id: 'cc_butterscotch_eggless', shows: item('Butterscotch Eggless Cool Cake'), by: 'Cloud2225', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Butterscotch_cake_with_caramel_dripping_down.jpg' },
  { id: 'ck_pineapple', shows: item('Pineapple Cake'), by: 'Mark Pellegrini', licence: 'CC BY-SA 2.5', source: 'https://commons.wikimedia.org/wiki/File:Pineapple_upsidedown_cake_9.jpg' },
  { id: 'tc_fruit', shows: item('Fruit Cake [250 grams]'), by: 'Billjones94', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:A_photo_of_fruit_cake,_taken_by_Yogabrata_Chakraborty,_on_the_day_of_Christmas,_December_25,_2022.jpg' },
  { id: 'ps_pineapple', shows: item('Pineapple Cake Pastry [1 Piece]'), by: 'Biswarup Ganguly', licence: 'CC BY 3.0', source: 'https://commons.wikimedia.org/wiki/File:Pineapple_Pastry_-_Rajarhat_-_North_24_Parganas_2013-06-15_0632.JPG' },
  { id: 'pp_pineapple', shows: item('Pineapple Cake [1 Piece]'), by: 'Gpkp', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Pineapple_pastry_cake_(2026).jpg' },
  { id: 'pa_jam_roll', shows: item('Jam Roll'), by: 'dreamcat115', licence: 'CC BY-SA 2.0', source: 'https://commons.wikimedia.org/wiki/File:Cake_roll.jpg' },
  { id: 'puff_paneer', shows: item('Paneer Puff'), by: 'Vis M', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Kerala_puffs_02.jpg' },
  { id: 'puff_egg', shows: item('Egg Puff'), by: 'Gaurav Dhwaj Khadka', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Egg_Puffs.jpg' },
  { id: 'puff_curry', shows: item('Curry Puff'), by: 'Upendra Kanda', licence: 'CC BY 2.0', source: 'https://commons.wikimedia.org/wiki/File:Curry_puffs_(1862141216).jpg' },
  { id: 'puff_sweet', shows: item('Sweet Puff'), by: 'LukaszKatlewa', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Puff_pastry_with_sugar.jpg' },
  { id: 'puff_boost', shows: item('Boost Puff'), by: 'Timothy A. Gonsalves', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Sweet_Puff_National_Bakery_Ooty_Aug25_A7CR_07152.jpg' },
  { id: 'br_dilpasand', shows: item('Dilpasand [1 Piece]'), by: 'Sanket Oswal', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Cheese_%26_Coconut_stuffed_Tutti_Frutti_Puff.jpg' },
  { id: 'br_fruit_rusk', shows: item('Fruit Rusk [200 g]'), by: 'فيصل العدناني', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:%D9%82%D8%B1%D8%B4%D9%84%D8%A9%D8%8C_%D8%A8%D9%82%D8%B3%D9%85%D8%A7%D8%B7%D8%8C_Cake_Rusk.jpg' },
  { id: 'bi_osmania', shows: item('Osmania Biscuits [250 grams]'), by: 'మురళీకృష్ణ ముసునూరి', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Irani_chai,_osmania_biscuit.jpg' },
  { id: 'bi_karachi', shows: item('Karachi Biscuits [250 grams]'), by: 'Triv.rao', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Fruit_Biscuit.jpg' },
  { id: 'bi_chandamama', shows: item('Chandamama Biscuit [250 g]'), by: 'Jyothivalaboju', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Chand_biscuits.jpg' },
  { id: 'bi_ragi', shows: item('Ragi Biscuit [250 g]'), by: 'Medhi jyoti', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Multi_millet_biscuits.jpg' },
  { id: 'bi_coconut_cookie', shows: item('Coconut Cookie [250 grams]'), by: 'Bluescan sv.wiki', licence: 'CC BY-SA 3.0', source: 'https://commons.wikimedia.org/wiki/File:Coconut_cookies.jpg' },
  { id: 'bi_kara', shows: item('Kara Biscuits [100 g]'), by: 'Vis M', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Masala_cookies.jpg' },
  { id: 'sn_wheels', shows: item('Wheels Chips [75 g]'), by: 'Nandhinikandhasamy', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Wheel_chips.JPG' },
  { id: 'sn_finger', shows: item('Finger Papad (Gottalu) [75 g]'), by: 'Udhayaprakash.M', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Snacks_in_India_(2021).jpg' },
  { id: 'sn_onion', shows: item('Onion Chips [75 g]'), by: 'MOs810', licence: 'CC BY-SA 3.0', source: 'https://commons.wikimedia.org/wiki/File:Onion_snacks_from_Germany.jpg' },
  { id: 'sn_bat', shows: item('Bat Chips [75 g]'), by: 'Shilpabindu', licence: 'CC BY-SA 4.0', source: 'https://commons.wikimedia.org/wiki/File:Pappad.JPG' },
];
