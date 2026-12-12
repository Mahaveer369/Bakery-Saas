import cakeValrhonaImg from '../assets/images/cake_valrhona_truffle_1797072452143.jpg';
import redVelvetCakeImg from '../assets/images/red_velvet_cake_1797075244530.jpg';
import blackForestCakeImg from '../assets/images/black_forest_cake_1797075245096.jpg';
import pineappleVanillaCakeImg from '../assets/images/pineapple_vanilla_cake_1797075246911.jpg';
import vanillaCreamCakeImg from '../assets/images/vanilla_cream_cake_1797075324277.jpg';
import butterscotchCakeImg from '../assets/images/butterscotch_cake_1797075247685.jpg';
import strawberryPinkCakeImg from '../assets/images/strawberry_pink_cake_1797075247117.jpg';
import mangoOrangeCakeImg from '../assets/images/mango_orange_cake_1797075249374.jpg';
import greenKiwiCakeImg from '../assets/images/green_kiwi_cake_1797075271105.jpg';
import berryPurpleCakeImg from '../assets/images/berry_purple_cake_1797075274838.jpg';
import pastrySliceChocoImg from '../assets/images/pastry_slice_choco_1797075274775.jpg';
import pastryJamRollImg from '../assets/images/pastry_jam_roll_1797075273127.jpg';
import chocoDoughnutCupcakeImg from '../assets/images/choco_doughnut_cupcake_1797075274789.jpg';
import plumFruitLoafImg from '../assets/images/plum_fruit_loaf_1797075272620.jpg';
import indianHotPuffsImg from '../assets/images/indian_hot_puffs_1797075297322.jpg';
import eggPuffImg from '../assets/images/egg_chicken_puff_1797075323040.jpg';
import chickenMasalaPuffImg from '../assets/images/chicken_masala_puff_1797077485933.jpg';
import boostPuffImg from '../assets/images/boost_puff_snack_1797077482641.jpg';
import sweetCoconutPuffImg from '../assets/images/sweet_coconut_puff_1797077483603.jpg';
import milkBreadBunsImg from '../assets/images/milk_bread_buns_1797075298821.jpg';
import indianCreamBunImg from '../assets/images/indian_cream_bun_1797077486589.jpg';
import dilpasandImg from '../assets/images/dilpasand_rusk_1797075298585.jpg';
import indianTeaRuskImg from '../assets/images/indian_tea_rusk_1797077486074.jpg';
import osmaniaKarachiImg from '../assets/images/osmania_karachi_biscuits_1797075298831.jpg';
import coconutKaraBiscuitsImg from '../assets/images/coconut_kara_biscuits_1797075300815.jpg';
import butterMoonBiscuitsImg from '../assets/images/butter_moon_biscuits_1797075324404.jpg';
import crispyBakerySnacksImg from '../assets/images/crispy_bakery_snacks_1797075300785.jpg';
import andhraGottaluSnacksImg from '../assets/images/andhra_gottalu_snacks_1797077486498.jpg';

export const PRODUCT_IMAGE_MAP: Record<string, string> = {
  // Cakes & Cool Cakes (flavor-matched realistic photos)
  red_velvet_cake: redVelvetCakeImg,
  black_forest_cake: blackForestCakeImg,
  chocolate_cake: cakeValrhonaImg,
  pineapple_cake: pineappleVanillaCakeImg,
  vanilla_cream_cake: vanillaCreamCakeImg,
  butterscotch_cake: butterscotchCakeImg,
  strawberry_cake: strawberryPinkCakeImg,
  mango_orange_cake: mangoOrangeCakeImg,
  green_kiwi_cake: greenKiwiCakeImg,
  berry_purple_cake: berryPurpleCakeImg,
  plum_fruit_loaf: plumFruitLoafImg,

  // Pastries, Slices, Rolls & Doughnuts
  pastry_slice_choco: pastrySliceChocoImg,
  pastry_jam_roll: pastryJamRollImg,
  choco_doughnut_cupcake: chocoDoughnutCupcakeImg,

  // Hot Oven Puffs (individually matched!)
  indian_hot_puffs: indianHotPuffsImg,
  egg_chicken_puff: eggPuffImg,
  egg_puff: eggPuffImg,
  chicken_puff: chickenMasalaPuffImg,
  boost_puff: boostPuffImg,
  sweet_puff: sweetCoconutPuffImg,

  // Breads, Buns, Cream Bun, Dilpasand & Rusks
  milk_bread_buns: milkBreadBunsImg,
  cream_bun: indianCreamBunImg,
  dilpasand_rusk: dilpasandImg,
  bakery_rusk: indianTeaRuskImg,

  // Biscuits & Cookies
  osmania_karachi_biscuits: osmaniaKarachiImg,
  coconut_kara_biscuits: coconutKaraBiscuitsImg,
  butter_moon_biscuits: butterMoonBiscuitsImg,

  // Crispy Snacks & Andhra Gottalu
  crispy_bakery_snacks: crispyBakerySnacksImg,
  gottalu_snacks: andhraGottaluSnacksImg,

  // Backward-compatible legacy keys
  cake_valrhona_truffle: cakeValrhonaImg,
  cake_pistachio_rose: vanillaCreamCakeImg,
  pastry_butter_croissant: indianHotPuffsImg,
  pastry_fig_danish: pastrySliceChocoImg,
  bread_country_sourdough: milkBreadBunsImg,
  gift_patisserie_coffret: osmaniaKarachiImg,
};

export const PRODUCT_IMAGE_CHOICES: Array<{ key: string; label: string }> = [
  { key: 'red_velvet_cake', label: 'Red Velvet Cool Cake' },
  { key: 'black_forest_cake', label: 'Black Forest Cool Cake' },
  { key: 'chocolate_cake', label: 'Rich Chocolate Ganache Cake' },
  { key: 'pineapple_cake', label: 'Pineapple Cream Cake' },
  { key: 'vanilla_cream_cake', label: 'Classic Vanilla Cream Cake' },
  { key: 'butterscotch_cake', label: 'Butterscotch Caramel Praline Cake' },
  { key: 'strawberry_cake', label: 'Strawberry Glazed Cool Cake' },
  { key: 'mango_orange_cake', label: 'Mango & Orange Cool Cake' },
  { key: 'green_kiwi_cake', label: 'Green Apple & Kiwi Cool Cake' },
  { key: 'berry_purple_cake', label: 'Blueberry & Blackcurrant Cool Cake' },
  { key: 'plum_fruit_loaf', label: 'Plum & Tutti-Frutti Tea Loaf' },
  { key: 'pastry_slice_choco', label: 'Chilled Cake Pastry Slices' },
  { key: 'pastry_jam_roll', label: 'Jam Roll & Vanilla Swiss Roll' },
  { key: 'choco_doughnut_cupcake', label: 'Chocolate Doughnut & Cupcakes' },
  { key: 'indian_hot_puffs', label: 'Hot Veg & Paneer Oven Puffs' },
  { key: 'egg_puff', label: 'Boiled Egg Masala Puff' },
  { key: 'chicken_puff', label: 'Spiced Chicken Masala Puff' },
  { key: 'boost_puff', label: 'Malted Cocoa Boost Puff Khari' },
  { key: 'sweet_puff', label: 'Sweet Coconut-Cardamom Puff' },
  { key: 'milk_bread_buns', label: 'Milk Bread & Butter Buns' },
  { key: 'cream_bun', label: 'Whipped Vanilla Cream Bun' },
  { key: 'dilpasand_rusk', label: 'Dilpasand & Dilkush' },
  { key: 'bakery_rusk', label: 'Vamu & Fruit Tea Rusks' },
  { key: 'osmania_karachi_biscuits', label: 'Osmania & Karachi Biscuits' },
  { key: 'butter_moon_biscuits', label: 'Pure Butter & Chandamama Biscuits' },
  { key: 'coconut_kara_biscuits', label: 'Coconut, Groundnut, Ragi & Kara Biscuits' },
  { key: 'gottalu_snacks', label: 'Finger Papad (Gottalu), Wheels & Samosa Chips' },
  { key: 'crispy_bakery_snacks', label: 'Onion & Bat Crispy Snacks' },
];

export function resolveProductImage(imageUrlOrKey: string): string {
  if (PRODUCT_IMAGE_MAP[imageUrlOrKey]) {
    return PRODUCT_IMAGE_MAP[imageUrlOrKey];
  }
  return imageUrlOrKey;
}

export const HERO_FEATURE_IMAGES = {
  primary: redVelvetCakeImg,
  secondary: indianHotPuffsImg,
  biscuits: osmaniaKarachiImg,
};
