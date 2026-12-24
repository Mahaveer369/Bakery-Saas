// Crops the orchard and cream contact sheets (2 x 2) into single counter stills.
import sharp from '/tmp/gurukrupa-review/design-krEiMd/tools/node_modules/sharp/dist/index.cjs';
const input = '/Users/saiineeli/.cursor/projects/Users-saiineeli-Library-CloudStorage-GoogleDrive-nanu71868-gmail-com-My-Drive-Bakery-Saas/assets/gurukrupa-';
for (const [sheet, keys] of [
  ['orchard', ['green_apple_cake', 'vanilla_cake', 'mango_cake', 'orange_cake']],
  ['cream', ['kiwi_cake', 'pineapple_cake', 'butterscotch_cake', 'strawberry_cake']],
]) {
  const image = sharp(input + sheet + '.jpg');
  const { width, height } = await image.metadata();
  const w = Math.floor(width / 2), h = Math.floor(height / 2);
  for (const [index, key] of keys.entries()) {
    await image.clone()
      .extract({ left: (index % 2) * w + 4, top: Math.floor(index / 2) * h + 4, width: w - 8, height: h - 8 })
      .webp({ quality: 88 }).toFile(`public/counter/${key}.webp`);
  }
}
console.log('ok');
