/** The stock keys the kitchen console offers for a new item. bakePhoto turns a key into the photo. */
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
  { key: 'pastry_slice_choco', label: 'Chocolate, Red Velvet & Black Forest Pastry Slices' },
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

import { bakePhoto } from './counterImages';

export function resolveProductImage(imageUrl: string): string {
  return bakePhoto({ name: '', imageUrl })?.src ?? imageUrl;
}
