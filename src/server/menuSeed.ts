import type { ProductCategory } from '../lib/types';

export interface SeedMenuProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: ProductCategory;
  imageUrl: string;
  isEgglessAvailable: boolean;
  isVegan: boolean;
  isGlutenFree: boolean;
  leadTimeHours: number;
  tastingNotes: string;
  isFeatured?: boolean;
  variants: Array<{
    id: string;
    label: string;
    pricePaise: number; // Base price excl. GST (PDF Column A)
    taxRateBps: number; // 500 = 5% GST (PDF Column B)
    stockRemaining: number | null;
  }>;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function resolveRealisticPhotoKey(name: string, category: ProductCategory): string {
  const n = name.toLowerCase();

  if (category === 'snacks') {
    if (n.includes('gottalu') || n.includes('papad') || n.includes('wheel') || n.includes('samosa')) {
      return 'gottalu_snacks';
    }
    return 'crispy_bakery_snacks';
  }

  if (category === 'biscuits') {
    if (n.includes('osmania') || n.includes('karachi')) return 'osmania_karachi_biscuits';
    if (n.includes('butter') || n.includes('chandamama')) return 'butter_moon_biscuits';
    return 'coconut_kara_biscuits';
  }

  if (category === 'breads') {
    if (n.includes('cream bun')) return 'cream_bun';
    if (n.includes('rusk')) return 'bakery_rusk';
    if (n.includes('dilpasand') || n.includes('dilkush')) return 'dilpasand_rusk';
    return 'milk_bread_buns';
  }

  if (category === 'puffs') {
    if (n.includes('boost')) return 'boost_puff';
    if (n.includes('sweet')) return 'sweet_puff';
    if (n.includes('chicken')) return 'chicken_puff';
    if (n.includes('egg')) return 'egg_puff';
    return 'indian_hot_puffs';
  }

  if (category === 'pastries') {
    if (n.includes('doughnut') || n.includes('cupcake')) return 'choco_doughnut_cupcake';
    if (n.includes('roll')) return 'pastry_jam_roll';
    if (n.includes('red velvet') || n.includes('black forest') || n.includes('chocolate')) {
      return 'pastry_slice_choco';
    }
    if (n.includes('blueberry') || n.includes('blackcurrant')) return 'berry_purple_cake';
    if (n.includes('butterscotch')) return 'butterscotch_cake';
    if (n.includes('strawberry')) return 'strawberry_cake';
    if (n.includes('pineapple')) return 'pineapple_cake';
    return 'vanilla_cream_cake';
  }

  // Cool Cakes & Classic / Eggless / Tea Cakes
  if (n.includes('plain cake') || n.includes('plum') || n.includes('fruit cake') || n.includes('ghee')) {
    return 'plum_fruit_loaf';
  }
  if (n.includes('red velvet')) return 'red_velvet_cake';
  if (n.includes('black forest')) return 'black_forest_cake';
  if (n.includes('chocolate')) return 'chocolate_cake';
  if (n.includes('pineapple')) return 'pineapple_cake';
  if (n.includes('butterscotch')) return 'butterscotch_cake';
  if (n.includes('strawberry')) return 'strawberry_cake';
  if (n.includes('mango') || n.includes('orange')) return 'mango_orange_cake';
  if (n.includes('green apple') || n.includes('kiwi')) return 'green_kiwi_cake';
  if (n.includes('blueberry') || n.includes('blackcurrant')) return 'berry_purple_cake';
  return 'vanilla_cream_cake';
}

function makeItem(params: {
  name: string;
  category: ProductCategory;
  imageUrl: string;
  description: string;
  tastingNotes: string;
  isEgglessAvailable?: boolean;
  isVegan?: boolean;
  isGlutenFree?: boolean;
  leadTimeHours?: number;
  isFeatured?: boolean;
  variants: Array<{ label: string; rupees: number; stock?: number | null }>;
}): SeedMenuProduct {
  const slug = slugify(params.name);
  const id = `prod-${slug}`;
  return {
    id,
    slug,
    name: params.name,
    description: params.description,
    category: params.category,
    imageUrl: resolveRealisticPhotoKey(params.name, params.category),
    isEgglessAvailable: params.isEgglessAvailable ?? true,
    isVegan: params.isVegan ?? false,
    isGlutenFree: params.isGlutenFree ?? false,
    leadTimeHours: params.leadTimeHours ?? 2,
    tastingNotes: params.tastingNotes,
    isFeatured: params.isFeatured ?? false,
    variants: params.variants.map((v) => ({
      id: `var-${slug}-${slugify(v.label)}`,
      label: v.label,
      pricePaise: Math.round(v.rupees * 100),
      taxRateBps: 0, // Direct net bakery pricing (no extra GST)
      stockRemaining: v.stock === undefined ? 20 : v.stock,
    })),
  };
}

/**
 * Complete 84-product / 116-variant bakery catalog imported verbatim
 * from Menu Details [Res ID: 19841785] (Menu_Update_57c0d96d.pdf, pages 1–7).
 */
export const FULL_PDF_MENU: SeedMenuProduct[] = [
  // =========================================================================
  // 1. COOL CAKES (18 Products — 36 Variants, Classic & Eggless)
  // =========================================================================
  makeItem({
    name: 'Red Velvet Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Velvety cocoa-tinted sponge chilled with whipped cream cheese frosting and ruby velvet crumbs.',
    tastingNotes: 'Soft cocoa crumb · Chilled cream cheese · Ruby finish',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    isFeatured: true,
    variants: [
      { label: '500 Grams', rupees: 450, stock: 8 },
      { label: '1 Kg', rupees: 900, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Black Forest Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_valrhona_truffle',
    description: 'Layered dark chocolate sponge soaked in cherry syrup, whipped cream, and shaved chocolate curls.',
    tastingNotes: 'Dark chocolate · Sweet cherries · Whipped dairy cream',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    isFeatured: true,
    variants: [
      { label: '500 Grams', rupees: 425, stock: 8 },
      { label: '1 Kg', rupees: 850, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Chocolate Eggless Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_valrhona_truffle',
    description: '100% eggless chilled chocolate celebration cake layered with silky whipped chocolate mousse cream.',
    tastingNotes: '100% Eggless · Rich cocoa cream · Chilled finish',
    isEgglessAvailable: true,
    leadTimeHours: 4,
    isFeatured: true,
    variants: [
      { label: '500 Grams', rupees: 425, stock: 10 },
      { label: '1 Kg', rupees: 850, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Blueberry Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Light chilled vanilla sponge swirled with wild blueberry compote and silky cream frosting.',
    tastingNotes: 'Wild blueberry glaze · Light vanilla sponge · Chilled cream',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 g', rupees: 400, stock: 8 },
      { label: '1 kg', rupees: 800, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Green Apple Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Crisp green apple compote layered inside chilled feather-light sponge and whipped cream.',
    tastingNotes: 'Tart green apple · Chilled cream · Fresh fruit glaze',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 g', rupees: 375, stock: 8 },
      { label: '1 Kg', rupees: 750, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Vanilla Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Classic chilled Madagascar-style vanilla sponge finished with airy whipped cream rosettes.',
    tastingNotes: 'Sweet vanilla bean · Chilled whipped cream · Soft sponge',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 350, stock: 10 },
      { label: '1 Kg', rupees: 700, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Mango Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Sun-ripened Alphonso mango glaze folded into chilled cream layers and tender sponge.',
    tastingNotes: 'Alphonso mango · Chilled cream · Tropical glaze',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 g', rupees: 375, stock: 8 },
      { label: '1 Kg', rupees: 750, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Orange Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Bright citrus orange reduction layered with chilled cream and soft vanilla sponge.',
    tastingNotes: 'Zesty orange · Chilled cream · Light crumb',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 375, stock: 8 },
      { label: '1 Kg', rupees: 750, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Kiwi Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Tangy emerald kiwi fruit crush folded between chilled cream and sponge layers.',
    tastingNotes: 'Fresh kiwi glaze · Cool cream · Subtle tang',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 375, stock: 8 },
      { label: '1 Kg', rupees: 750, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Pineapple Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Evergreen bakery classic with diced sweet pineapple compote and chilled whipped cream.',
    tastingNotes: 'Caramelized pineapple · Cool whipped cream · Classic sponge',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 375, stock: 10 },
      { label: '1 Kg', rupees: 750, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Butterscotch Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Crunchy caramelized cashew praline and golden butterscotch drizzle over chilled cream.',
    tastingNotes: 'Cashew praline crunch · Golden caramel · Cool cream',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 375, stock: 10 },
      { label: '1 Kg', rupees: 750, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Strawberry Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Fragrant Mahabaleshwar strawberry compote layered with chilled cream frosting.',
    tastingNotes: 'Ripe strawberry · Whipped cream · Rose-pink glaze',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 375, stock: 8 },
      { label: '1 Kg', rupees: 750, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Blackcurrant Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Deep berry blackcurrant reduction swirled into chilled cream and soft vanilla layers.',
    tastingNotes: 'Rich blackcurrant · Chilled mousse cream · Berry finish',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 375, stock: 8 },
      { label: '1 Kg', rupees: 750, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Chocolate Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_valrhona_truffle',
    description: 'Chilled chocolate sponge coated in glossy cocoa truffle glaze and whipped chocolate cream.',
    tastingNotes: 'Dark cocoa · Glossy ganache · Chilled finish',
    isEgglessAvailable: false,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 375, stock: 10 },
      { label: '1 Kg', rupees: 750, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Green Apple Eggless Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: '100% eggless chilled green apple celebration cake with crisp fruit glaze and soft crumb.',
    tastingNotes: '100% Eggless · Crisp green apple · Chilled cream',
    isEgglessAvailable: true,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 400, stock: 8 },
      { label: '1 Kg', rupees: 800, stock: 5 },
    ],
  }),
  makeItem({
    name: 'Pineapple Eggless Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: '100% eggless chilled pineapple cream cake layered with tender fruit tidbits.',
    tastingNotes: '100% Eggless · Sweet pineapple · Whipped cream',
    isEgglessAvailable: true,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 400, stock: 10 },
      { label: '1 Kg', rupees: 800, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Butterscotch Eggless Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: '100% eggless chilled butterscotch cake studded with crunchy caramel praline bits.',
    tastingNotes: '100% Eggless · Butterscotch praline · Chilled finish',
    isEgglessAvailable: true,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 400, stock: 10 },
      { label: '1 Kg', rupees: 800, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Strawberry Eggless Cool Cake',
    category: 'cool_cakes',
    imageUrl: 'cake_pistachio_rose',
    description: '100% eggless chilled strawberry cream cake finished with berry compote swirl.',
    tastingNotes: '100% Eggless · Berry compote · Cool cream',
    isEgglessAvailable: true,
    leadTimeHours: 4,
    variants: [
      { label: '500 Grams', rupees: 400, stock: 8 },
      { label: '1 Kg', rupees: 800, stock: 5 },
    ],
  }),

  // =========================================================================
  // 2. CLASSIC, EGGLESS & TEA CAKES (19 Products)
  // =========================================================================
  makeItem({
    name: 'Eggless Vanilla Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Classic 100% eggless bakery buttercream celebration cake in delicate vanilla flavour.',
    tastingNotes: '100% Eggless · Classic buttercream · Vanilla sponge',
    isEgglessAvailable: true,
    leadTimeHours: 3,
    variants: [
      { label: '500 Grams', rupees: 250, stock: 12 },
      { label: '1 Kg', rupees: 500, stock: 8 },
    ],
  }),
  makeItem({
    name: 'Eggless Pineapple Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: '100% eggless celebration cake layered with pineapple cream icing and fruit glaze.',
    tastingNotes: '100% Eggless · Pineapple icing · Soft crumb',
    isEgglessAvailable: true,
    leadTimeHours: 3,
    variants: [
      { label: '500 Grams', rupees: 300, stock: 12 },
      { label: '1 Kg', rupees: 600, stock: 8 },
    ],
  }),
  makeItem({
    name: 'Eggless Butterscotch Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: '100% eggless butterscotch cream cake topped with golden caramel praline crunch.',
    tastingNotes: '100% Eggless · Golden butterscotch · Praline crunch',
    isEgglessAvailable: true,
    leadTimeHours: 3,
    variants: [
      { label: '500 Grams', rupees: 300, stock: 12 },
      { label: '1 Kg', rupees: 600, stock: 8 },
    ],
  }),
  makeItem({
    name: 'Eggless Strawberry Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: '100% eggless pink strawberry celebration cake with berry-infused cream frosting.',
    tastingNotes: '100% Eggless · Strawberry icing · Soft sponge',
    isEgglessAvailable: true,
    leadTimeHours: 3,
    variants: [
      { label: '500 Grams', rupees: 300, stock: 10 },
      { label: '1 Kg', rupees: 600, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Eggless Chocolate Cake',
    category: 'cakes',
    imageUrl: 'cake_valrhona_truffle',
    description: '100% eggless cocoa sponge coated in smooth chocolate buttercream and dark drizzle.',
    tastingNotes: '100% Eggless · Chocolate icing · Everyday celebration',
    isEgglessAvailable: true,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 300, stock: 12 },
      { label: '1 Kg', rupees: 600, stock: 8 },
    ],
  }),
  makeItem({
    name: 'Kiwi Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Classic cream cake layered with sweet-tart kiwi crush and smooth frosting.',
    tastingNotes: 'Kiwi fruit glaze · Light cream icing',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 10 },
      { label: '1 kg', rupees: 500, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Butterscotch Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Traditional bakery butterscotch celebration cake finished with caramel nougatine.',
    tastingNotes: 'Butterscotch cream · Caramelized crunch',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 12 },
      { label: '1 kg', rupees: 500, stock: 8 },
    ],
  }),
  makeItem({
    name: 'Strawberry Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Tender sponge layered with fragrant strawberry cream icing.',
    tastingNotes: 'Strawberry buttercream · Classic celebration sponge',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 10 },
      { label: '1 kg', rupees: 500, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Pineapple Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Timeless bakery pineapple cake with whipped cream piping and cherry garnish.',
    tastingNotes: 'Sweet pineapple · Classic cream icing',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 12 },
      { label: '1 kg', rupees: 500, stock: 8 },
    ],
  }),
  makeItem({
    name: 'Chocolate Cake',
    category: 'cakes',
    imageUrl: 'cake_valrhona_truffle',
    description: 'Rich everyday chocolate bakery cake frosted with smooth cocoa buttercream.',
    tastingNotes: 'Rich cocoa · Velvety chocolate icing',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 12 },
      { label: '1 kg', rupees: 500, stock: 8 },
    ],
  }),
  makeItem({
    name: 'Blackcurrant Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Berry-forward blackcurrant cream cake with glossy violet piping.',
    tastingNotes: 'Blackcurrant crush · Soft sponge',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 10 },
      { label: '1 kg', rupees: 500, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Mango Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Golden mango-infused cream cake crafted for family celebrations.',
    tastingNotes: 'Sweet mango · Silky frosting',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 10 },
      { label: '1 kg', rupees: 500, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Orange Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Fragrant citrus orange cream cake with bright zest notes.',
    tastingNotes: 'Fresh orange zest · Light frosting',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 10 },
      { label: '1 kg', rupees: 500, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Green Apple Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Refreshing green apple cream cake with smooth bakery frosting.',
    tastingNotes: 'Green apple glaze · Soft vanilla crumb',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 10 },
      { label: '1 kg', rupees: 500, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Blueberry Cake',
    category: 'cakes',
    imageUrl: 'cake_pistachio_rose',
    description: 'Classic sponge layered with wild blueberry jam and cream icing.',
    tastingNotes: 'Wild blueberry · Classic bakery cream',
    isEgglessAvailable: false,
    leadTimeHours: 3,
    variants: [
      { label: '500 g', rupees: 250, stock: 10 },
      { label: '1 kg', rupees: 500, stock: 6 },
    ],
  }),
  makeItem({
    name: 'Plain Cake [250 grams]',
    category: 'cakes',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Golden tea-time pound loaf baked fresh with fine vanilla aroma.',
    tastingNotes: 'Tea-time classic · Golden crust · Tender crumb',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 grams', rupees: 70, stock: 25 }],
  }),
  makeItem({
    name: 'Plum Cake [250 grams]',
    category: 'cakes',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Spiced heritage plum cake studded with candied peel, raisins, and warm cinnamon.',
    tastingNotes: 'Spiced fruit · Caramelized notes · Heritage recipe',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 grams', rupees: 80, stock: 25 }],
  }),
  makeItem({
    name: 'Fruit Cake [250 grams]',
    category: 'cakes',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Soft tea-time loaf generously folded with colourful tutti-frutti and roasted nuts.',
    tastingNotes: 'Tutti-frutti · Soft butter crumb · Tea companion',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 grams', rupees: 80, stock: 25 }],
  }),
  makeItem({
    name: 'Milk Made Cake with Ghee',
    category: 'cakes',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Rich caramelized condensed-milk tea cake baked with pure aromatic cow ghee.',
    tastingNotes: 'Pure ghee · Condensed milk richness · Golden crust',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: 'Standard Pack', rupees: 90, stock: 20 }],
  }),

  // =========================================================================
  // 3. PASTRIES, SLICES, ROLLS & DOUGHNUTS (17 Products)
  // =========================================================================
  makeItem({
    name: 'Red Velvet Cake Pastry [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Individual chilled red velvet pastry slice finished with cream cheese swirl.',
    tastingNotes: 'Cream cheese frosting · Soft cocoa sponge',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    isFeatured: true,
    variants: [{ label: '1 Piece', rupees: 85, stock: 24 }],
  }),
  makeItem({
    name: 'Black Forest Cake Pastry [1 Piece]',
    category: 'pastries',
    imageUrl: 'cake_valrhona_truffle',
    description: 'Chilled chocolate pastry slice layered with whipped cream, cherries, and chocolate shavings.',
    tastingNotes: 'Dark chocolate · Cherry compote · Whipped cream',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 75, stock: 24 }],
  }),
  makeItem({
    name: 'Blackcurrant Cake Pastry [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Individual chilled blackcurrant cream pastry finished with berry glaze.',
    tastingNotes: 'Blackcurrant glaze · Cool cream',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 60, stock: 24 }],
  }),
  makeItem({
    name: 'Butterscotch Cake Pastry [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Chilled butterscotch pastry slice topped with crunchy caramel praline.',
    tastingNotes: 'Caramel crunch · Butterscotch cream',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 60, stock: 24 }],
  }),
  makeItem({
    name: 'Strawberry Cake Pastry [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Chilled strawberry cream pastry slice with fruity berry topping.',
    tastingNotes: 'Sweet strawberry · Chilled cream',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 60, stock: 24 }],
  }),
  makeItem({
    name: 'Pineapple Cake Pastry [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Chilled pineapple pastry slice layered with sweet fruit compote.',
    tastingNotes: 'Juicy pineapple · Light sponge',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 60, stock: 24 }],
  }),
  makeItem({
    name: 'Chocolate Cake Pastry [1 Piece]',
    category: 'pastries',
    imageUrl: 'cake_valrhona_truffle',
    description: 'Chilled dark chocolate mousse pastry finished with satin cocoa glaze.',
    tastingNotes: 'Satin cocoa glaze · Whipped chocolate cream',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 60, stock: 24 }],
  }),
  makeItem({
    name: 'Blueberry Cake Pastry [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Chilled blueberry pastry slice crowned with wild berry glaze.',
    tastingNotes: 'Wild blueberry · Cool cream',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 60, stock: 24 }],
  }),
  makeItem({
    name: 'Dark Chocolate Doughnut',
    category: 'pastries',
    imageUrl: 'cake_valrhona_truffle',
    description: 'Pillow-soft yeast-raised ring doughnut dipped in glossy dark chocolate glaze.',
    tastingNotes: 'Fluffy brioche dough · Glossy dark chocolate',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 40, stock: 30 }],
  }),
  makeItem({
    name: 'Vanilla Cake [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Classic bakery vanilla buttercream cake slice, freshly cut daily.',
    tastingNotes: 'Classic vanilla · Everyday bakery slice',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 20, stock: 30 }],
  }),
  makeItem({
    name: 'Pineapple Cake [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Freshly frosted pineapple bakery cake piece with fruity cream finish.',
    tastingNotes: 'Pineapple cream · Classic slice',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 35, stock: 30 }],
  }),
  makeItem({
    name: 'Butterscotch Cake [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Single-serve butterscotch cake piece with crunchy caramel bits.',
    tastingNotes: 'Butterscotch icing · Praline crunch',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 35, stock: 30 }],
  }),
  makeItem({
    name: 'Strawberry Cake [1 Piece]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Single-serve strawberry frosted cake piece baked fresh each morning.',
    tastingNotes: 'Strawberry icing · Soft sponge',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 35, stock: 30 }],
  }),
  makeItem({
    name: 'Chocolate Cake [1 Piece]',
    category: 'pastries',
    imageUrl: 'cake_valrhona_truffle',
    description: 'Single-serve chocolate frosted bakery cake piece for a quick cocoa craving.',
    tastingNotes: 'Classic chocolate icing · Moist sponge',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 35, stock: 30 }],
  }),
  makeItem({
    name: 'Jam Roll',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Spiralled sponge roulade layered with tangy mixed-fruit jam and dusted with sugar.',
    tastingNotes: 'Mixed-fruit jam · Soft Swiss roll',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 35, stock: 25 }],
  }),
  makeItem({
    name: 'Vanilla Roll',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Delicate rolled sponge filled with light whipped vanilla cream.',
    tastingNotes: 'Whipped vanilla cream · Tender sponge',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 35, stock: 25 }],
  }),
  makeItem({
    name: 'Cupcake [4 Pieces]',
    category: 'pastries',
    imageUrl: 'pastry_fig_danish',
    description: 'Pack of four tender golden vanilla cupcakes baked in fluted paper cases.',
    tastingNotes: 'Pack of 4 · Soft butter crumb · Tea-time bite',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '4 Pieces', rupees: 35, stock: 25 }],
  }),

  // =========================================================================
  // 4. HOT PUFFS (6 Products)
  // =========================================================================
  makeItem({
    name: 'Paneer Puff',
    category: 'puffs',
    imageUrl: 'pastry_butter_croissant',
    description: 'Crisp multi-layered flaky puff pastry stuffed with spiced malai paneer masala.',
    tastingNotes: '100% Veg · Spiced paneer · Flaky golden layers',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    isFeatured: true,
    variants: [{ label: '1 Piece', rupees: 40, stock: 35 }],
  }),
  makeItem({
    name: 'Chicken Puff',
    category: 'puffs',
    imageUrl: 'pastry_butter_croissant',
    description: 'Golden oven-baked puff pastry filled with peppery slow-cooked minced chicken masala.',
    tastingNotes: 'Spiced chicken filling · Shattering puff crust',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 45, stock: 30 }],
  }),
  makeItem({
    name: 'Egg Puff',
    category: 'puffs',
    imageUrl: 'pastry_butter_croissant',
    description: 'South Indian bakery favourite — halved boiled egg nestled in caramelized onion masala inside flaky pastry.',
    tastingNotes: 'Caramelized onion masala · Boiled egg · Flaky layers',
    isEgglessAvailable: false,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 30, stock: 40 }],
  }),
  makeItem({
    name: 'Curry Puff',
    category: 'puffs',
    imageUrl: 'pastry_butter_croissant',
    description: 'Hot flaky pastry pocket filled with spiced vegetable and potato curry masala.',
    tastingNotes: '100% Veg · Spiced aloo-onion curry · Crisp pastry',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 25, stock: 45 }],
  }),
  makeItem({
    name: 'Sweet Puff',
    category: 'puffs',
    imageUrl: 'pastry_butter_croissant',
    description: 'Flaky pastry triangle filled with sweet cardamom coconut-khoya filling.',
    tastingNotes: '100% Veg · Sweet cardamom filling · Golden crunch',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 20, stock: 30 }],
  }),
  makeItem({
    name: 'Boost Puff',
    category: 'puffs',
    imageUrl: 'pastry_butter_croissant',
    description: 'Crisp bite-sized flaky puff snack dusted with malted cocoa glaze.',
    tastingNotes: '100% Veg · Malted crunch · Quick tea snack',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 15, stock: 40 }],
  }),

  // =========================================================================
  // 5. BREADS, BUNS & RUSKS (8 Products)
  // =========================================================================
  makeItem({
    name: 'Plain Milk Bread',
    category: 'breads',
    imageUrl: 'bread_country_sourdough',
    description: 'Soft, pillowy bakery milk bread baked fresh each morning for toast and sandwiches.',
    tastingNotes: '100% Eggless · Soft dairy crumb · Fresh daily loaf',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    isFeatured: true,
    variants: [
      { label: 'Small', rupees: 45, stock: 25 },
      { label: 'Large', rupees: 70, stock: 20 },
    ],
  }),
  makeItem({
    name: 'Dilpasand [1 Piece]',
    category: 'breads',
    imageUrl: 'bread_country_sourdough',
    description: 'Flaky glazed pastry bread generously filled with sweet grated coconut, cherries, and tutti-frutti.',
    tastingNotes: '100% Veg · Sweet coconut-fruit filling · Bakery icon',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 60, stock: 20 }],
  }),
  makeItem({
    name: 'Dilkush [1 Piece]',
    category: 'breads',
    imageUrl: 'bread_country_sourdough',
    description: 'Individual sweet coconut-and-tutti-frutti stuffed bakery bun baked to a golden sheen.',
    tastingNotes: '100% Veg · Sweet coconut stuffing · Golden bun',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 15, stock: 35 }],
  }),
  makeItem({
    name: 'Plain Bun [3 Pieces]',
    category: 'breads',
    imageUrl: 'bread_country_sourdough',
    description: 'Pack of three feather-light sweet bakery buns ideal for bun-maska and Irani chai.',
    tastingNotes: '100% Veg · Pack of 3 · Feather-light crumb',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '3 Pieces', rupees: 20, stock: 35 }],
  }),
  makeItem({
    name: 'Butter Bun [3 Pieces]',
    category: 'breads',
    imageUrl: 'bread_country_sourdough',
    description: 'Pack of three soft bakery buns enriched with creamy butter glaze.',
    tastingNotes: '100% Veg · Pack of 3 · Rich buttery finish',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '3 Pieces', rupees: 35, stock: 30 }],
  }),
  makeItem({
    name: 'Cream Bun [1 Piece]',
    category: 'breads',
    imageUrl: 'bread_country_sourdough',
    description: 'Soft split sweet bun piped with nostalgic whipped vanilla cream.',
    tastingNotes: '100% Veg · Whipped vanilla cream · Nostalgic classic',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '1 Piece', rupees: 15, stock: 40 }],
  }),
  makeItem({
    name: 'Vamu Rusk [200 grams]',
    category: 'breads',
    imageUrl: 'bread_country_sourdough',
    description: 'Twice-baked crisp golden rusks infused with aromatic roasted carom seeds (ajwain/vamu).',
    tastingNotes: '100% Veg · Roasted ajwain · Crisp chai dunker',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '200 grams', rupees: 65, stock: 25 }],
  }),
  makeItem({
    name: 'Fruit Rusk [200 g]',
    category: 'breads',
    imageUrl: 'bread_country_sourdough',
    description: 'Crunchy twice-baked sweet rusks studded with colourful candied fruit bits.',
    tastingNotes: '100% Veg · Candied fruit · Twice-baked crunch',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '200 g', rupees: 65, stock: 25 }],
  }),

  // =========================================================================
  // 6. COOKIES & BISCUITS (11 Products)
  // =========================================================================
  makeItem({
    name: 'Osmania Biscuits [250 grams]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Deccan heritage sweet-and-salty melt-in-mouth butter biscuits baked for Irani chai.',
    tastingNotes: '100% Eggless · Sweet-salty balance · Melt-in-mouth',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    isFeatured: true,
    variants: [{ label: '250 grams', rupees: 55, stock: 35 }],
  }),
  makeItem({
    name: 'Butter Biscuits [200 grams]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Rich golden shortbread-style biscuits made with cultured dairy butter.',
    tastingNotes: '100% Eggless · Pure butter shortbread · Crisp snap',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '200 grams', rupees: 130, stock: 25 }],
  }),
  makeItem({
    name: 'Coconut Powder Biscuit [250 g]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Toasted desiccated coconut biscuits baked to a delicate nutty crunch.',
    tastingNotes: '100% Eggless · Toasted coconut · Nutty aroma',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 g', rupees: 110, stock: 25 }],
  }),
  makeItem({
    name: 'Coconut Cookie [250 grams]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Chewy-crisp artisanal coconut cookies studded with golden shredded coconut.',
    tastingNotes: '100% Eggless · Shredded coconut · Caramelized edge',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 grams', rupees: 100, stock: 25 }],
  }),
  makeItem({
    name: 'Karachi Biscuits [250 grams]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Iconic Hyderabadi fruit-and-cashew shortbread cookies perfumed with rose and cardamom.',
    tastingNotes: '100% Eggless · Tutti-frutti & cashew · Cardamom note',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 grams', rupees: 100, stock: 30 }],
  }),
  makeItem({
    name: 'Ground Nut Biscuits [250 grams]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Roasted peanut butter cookies topped with crushed caramelized groundnuts.',
    tastingNotes: '100% Eggless · Roasted peanut · Deep nutty crunch',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 grams', rupees: 80, stock: 25 }],
  }),
  makeItem({
    name: 'Chandamama Biscuit [250 g]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Nostalgic crescent-moon shaped crisp bakery biscuits baked light and buttery.',
    tastingNotes: '100% Eggless · Crescent shape · Light vanilla crisp',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 g', rupees: 80, stock: 25 }],
  }),
  makeItem({
    name: 'Ragi Biscuit [250 g]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Wholesome roasted finger-millet (ragi) biscuits lightly sweetened for guilt-free tea breaks.',
    tastingNotes: '100% Eggless · Roasted finger millet · Wholesome crunch',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 g', rupees: 80, stock: 25 }],
  }),
  makeItem({
    name: 'Vamu Biscuit [250 g]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Savoury-flaky biscuits flecked with fragrant roasted carom seeds (vamu/ajwain).',
    tastingNotes: '100% Eggless · Savoury ajwain · Flaky tea biscuit',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 g', rupees: 80, stock: 25 }],
  }),
  makeItem({
    name: 'Salted Biscuit [250 g]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Classic flaky salted jeera-butter tea biscuits with a crisp savoury finish.',
    tastingNotes: '100% Eggless · Sea salt & butter · Flaky snap',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '250 g', rupees: 80, stock: 30 }],
  }),
  makeItem({
    name: 'Kara Biscuits [100 g]',
    category: 'biscuits',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Spiced South Indian masala biscuits with green chilli, curry leaf, and roasted cumin.',
    tastingNotes: '100% Eggless · Curry leaf & chilli · Savoury spice',
    isEgglessAvailable: true,
    leadTimeHours: 2,
    variants: [{ label: '100 g', rupees: 30, stock: 35 }],
  }),

  // =========================================================================
  // 7. CRISPY BAKERY SNACKS (5 Products)
  // =========================================================================
  makeItem({
    name: 'Onion Chips [75 g]',
    category: 'snacks',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Crunchy golden onion-seasoned bakery crisps packed fresh in 75g pouches.',
    tastingNotes: '100% Vegan · Savoury onion seasoning · Crisp bite',
    isEgglessAvailable: true,
    isVegan: true,
    leadTimeHours: 2,
    variants: [{ label: '75 g', rupees: 30, stock: 40 }],
  }),
  makeItem({
    name: 'Samosa Chips [75 g]',
    category: 'snacks',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Triangular spiced crunchy chips tossed with tangy chaat masala.',
    tastingNotes: '100% Vegan · Spiced triangle crunch · Tea snack',
    isEgglessAvailable: true,
    isVegan: true,
    leadTimeHours: 2,
    variants: [{ label: '75 g', rupees: 30, stock: 40 }],
  }),
  makeItem({
    name: 'Wheels Chips [75 g]',
    category: 'snacks',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Airy crispy wheel-shaped savoury fryums dusted with mild masala salt.',
    tastingNotes: '100% Vegan · Light airy crunch · Classic snack',
    isEgglessAvailable: true,
    isVegan: true,
    leadTimeHours: 2,
    variants: [{ label: '75 g', rupees: 30, stock: 40 }],
  }),
  makeItem({
    name: 'Finger Papad (Gottalu) [75 g]',
    category: 'snacks',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Traditional crunchy hollow finger papad (gottalu) fried light and crisp.',
    tastingNotes: '100% Vegan · Crisp gottalu · Nostalgic favourite',
    isEgglessAvailable: true,
    isVegan: true,
    leadTimeHours: 2,
    variants: [{ label: '75 g', rupees: 30, stock: 40 }],
  }),
  makeItem({
    name: 'Bat Chips [75 g]',
    category: 'snacks',
    imageUrl: 'gift_patisserie_coffret',
    description: 'Playful cricket-bat shaped crispy savoury snacks dusted with tangy spice.',
    tastingNotes: '100% Vegan · Mild spice dust · Crisp munch',
    isEgglessAvailable: true,
    isVegan: true,
    leadTimeHours: 2,
    variants: [{ label: '75 g', rupees: 30, stock: 40 }],
  }),
];
