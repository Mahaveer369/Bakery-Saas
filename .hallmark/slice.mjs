// Rebuilds the hero pair from the original still: a clean plate (the pink wall with the slice removed)
// and the lifted slice with a colour-keyed alpha and decontaminated edges.
import sharp from '/tmp/gurukrupa-review/design-krEiMd/tools/node_modules/sharp/dist/index.cjs';
const SRC = '/Users/saiineeli/.cursor/projects/Users-saiineeli-Library-CloudStorage-GoogleDrive-nanu71868-gmail-com-My-Drive-Bakery-Saas/assets/gurukrupa-first-cut.jpg';
const OUT = 'public/counter';
const PEEK = process.argv[2];
const W = 1280, H = 720, N = W * H;
const one = (buf, f) => f(sharp(buf, { raw: { width: W, height: H, channels: 1 } })).extractChannel(0).raw().toBuffer();
const I = await sharp(SRC).removeAlpha().raw().toBuffer();
const poly = `M517 295L523 287L535 282L577 266L578 239L573 211L580 169L573 127L579 104L596 97L614 75L641 77L648 57L669 61L677 44L701 54L741 54L756 40L776 50L808 32L815 40L837 45L849 55L869 56L890 79L895 107L902 129L902 202L935 212L951 200L985 176L1026 164L1026 221L998 228L980 257L978 272L965 284L925 291L888 293L877 304L845 301L804 298L769 298L730 301L638 302L558 304L524 301Z`;
const spots = '<circle cx="732" cy="50" r="9" fill="white"/><circle cx="928" cy="208" r="9" fill="white"/>';
const svgMask = (stroke) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 1024 576"><rect width="1024" height="576" fill="black"/><path d="${poly}" fill="white" stroke="white" stroke-width="${stroke}" stroke-linejoin="round"/>${spots}</svg>`)).removeAlpha().extractChannel(0).raw().toBuffer();
const region = await svgMask(10);   // where the slice may be
const hole = await svgMask(26);     // excluded from the wall estimate

// 1. Wall pixels: outside the hole and pink-wall-like (rough quadratic fit on obvious wall first).
const fitPts = [];
for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) {
  const n = y * W + x;
  if (x < 520 || y < 36) fitPts.push(n);
}
function fit(ch) { // least squares on [1,x,y,x2,xy,y2]
  const A = Array.from({ length: 6 }, () => Array(6).fill(0)), b = Array(6).fill(0);
  for (const n of fitPts) {
    const x = (n % W) / W, y = Math.floor(n / W) / H, f = [1, x, y, x * x, x * y, y * y], v = I[n * 3 + ch];
    for (let i = 0; i < 6; i++) { b[i] += f[i] * v; for (let j = 0; j < 6; j++) A[i][j] += f[i] * f[j]; }
  }
  for (let i = 0; i < 6; i++) { // gauss-jordan
    let p = i; for (let r = i + 1; r < 6; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = 0; r < 6; r++) if (r !== i) { const k = A[r][i] / A[i][i]; for (let c = i; c < 6; c++) A[r][c] -= k * A[i][c]; b[r] -= k * b[i]; }
  }
  return b.map((v, i) => v / A[i][i]);
}
const coef = [0, 1, 2].map(fit);
const poly2 = (n, ch) => { const x = (n % W) / W, y = Math.floor(n / W) / H, c = coef[ch]; return c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * x * y + c[5] * y * y; };
const M = Buffer.alloc(N);
for (let n = 0; n < N; n++) {
  let d = 0; for (let ch = 0; ch < 3; ch++) d += (I[n * 3 + ch] - poly2(n, ch)) ** 2;
  M[n] = !hole[n] && Math.sqrt(d) < 34 ? 255 : 0;
}
// Refit on every wall pixel with cubic terms so the right edge is not extrapolated.
const feats = (n) => { const x = (n % W) / W, y = Math.floor(n / W) / H; return [1, x, y, x * x, x * y, y * y, x * x * x, x * x * y, x * y * y, y * y * y]; };
const K = 10, wallPts = [];
for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const n = y * W + x; if (M[n]) wallPts.push(n); }
function fit3(ch) {
  const A = Array.from({ length: K }, () => Array(K).fill(0)), b = Array(K).fill(0);
  for (const n of wallPts) { const f = feats(n), v = I[n * 3 + ch]; for (let i = 0; i < K; i++) { b[i] += f[i] * v; for (let j = 0; j < K; j++) A[i][j] += f[i] * f[j]; } }
  for (let i = 0; i < K; i++) {
    let p = i; for (let r = i + 1; r < K; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = 0; r < K; r++) if (r !== i) { const k = A[r][i] / A[i][i]; for (let c = i; c < K; c++) A[r][c] -= k * A[i][c]; b[r] -= k * b[i]; }
  }
  return b.map((v, i) => v / A[i][i]);
}
let coef3 = [0, 1, 2].map(fit3);
const smooth = (n, ch) => feats(n).reduce((sum, f, i) => sum + f * coef3[ch][i], 0);
for (let pass = 0; pass < 2; pass++) { // re-admit wall the first fit rejected (the darker right corner), refit
  for (let n = 0; n < N; n++) {
    let d = 0; for (let ch = 0; ch < 3; ch++) d += (I[n * 3 + ch] - smooth(n, ch)) ** 2;
    M[n] = !hole[n] && Math.sqrt(d) < 26 ? 255 : 0;
  }
  wallPts.length = 0;
  for (let y = 0; y < H; y += 3) for (let x = 0; x < W; x += 3) { const n = y * W + x; if (M[n]) wallPts.push(n); }
  coef3 = [0, 1, 2].map(fit3);
}
// Grain of the real wall, to match in the filled area.
const fine = await sharp(I, { raw: { width: W, height: H, channels: 3 } }).blur(2).raw().toBuffer();
let gs = 0, gc = 0;
for (let n = 0; n < N; n += 7) if (M[n]) { const v = I[n * 3] - fine[n * 3]; gs += v * v; gc++; }
const grainStd = Math.sqrt(gs / gc);
console.log('wall grain std', grainStd.toFixed(2));
// 2. Plate = smooth fit + locally averaged wall residual (normalized convolution).
const sigma = 30, R = Buffer.alloc(N * 3);
for (let n = 0; n < N; n++) for (let ch = 0; ch < 3; ch++) R[n * 3 + ch] = M[n] ? Math.max(0, Math.min(255, Math.round(I[n * 3 + ch] - smooth(n, ch) + 128))) : 0;
const bR = await sharp(R, { raw: { width: W, height: H, channels: 3 } }).blur(sigma).raw().toBuffer();
const bM = await one(M, (s) => s.blur(sigma));
const plate = new Float32Array(N * 3);
for (let n = 0; n < N; n++) for (let ch = 0; ch < 3; ch++) {
  const w = bM[n] / 255, res = w > 0.01 ? (bR[n * 3 + ch] / w) - 128 : 0;
  plate[n * 3 + ch] = smooth(n, ch) + res * Math.min(1, w * 4);
}
// 3. Alpha from distance to plate, inside the slice region only.
let alpha = Buffer.alloc(N);
for (let n = 0; n < N; n++) {
  if (!region[n]) continue;
  let d = 0; for (let ch = 0; ch < 3; ch++) d += (I[n * 3 + ch] - plate[n * 3 + ch]) ** 2;
  d = Math.sqrt(d);
  const t = Math.min(1, Math.max(0, (d - 16) / 24));
  alpha[n] = Math.round(255 * t * t * (3 - 2 * t));
}
const core = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="black"/><path d="M727 150L1106 148L1117 236L1119 350L1100 365L730 366Z" fill="white"/></svg>`)).removeAlpha().extractChannel(0).raw().toBuffer();
for (let n = 0; n < N; n++) alpha[n] = Math.max(alpha[n], core[n]);
// Close pinholes inside the object, then a 1px feather.
alpha = await one(alpha, (s) => s.dilate(1).erode(1).blur(0.6));
// 4. Decontaminated slice, and a backdrop with the slice replaced by the plate.
const slice = Buffer.alloc(N * 4), back = Buffer.alloc(N * 3);
const cover = await one(region, (s) => s.dilate(4).blur(2.5));
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
for (let n = 0; n < N; n++) {
  const a = alpha[n] / 255, c = cover[n] / 255;
  const grain = (rnd() + rnd() + rnd() - 1.5) * 1.3 * grainStd; // luminance only, shared by all channels
  for (let ch = 0; ch < 3; ch++) {
    const i = I[n * 3 + ch], p = plate[n * 3 + ch];
    slice[n * 4 + ch] = a > 0.04 ? Math.max(0, Math.min(255, Math.round((i - (1 - a) * p) / a))) : 0;
    back[n * 3 + ch] = Math.max(0, Math.min(255, Math.round(i * (1 - c) + (p + grain) * c)));
  }
  slice[n * 4 + 3] = alpha[n];
}
await sharp(back, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 88 }).toFile(`${OUT}/first-cut.webp`);
await sharp(slice, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 92, alphaQuality: 100 }).toFile(`${OUT}/slice.webp`);
if (PEEK) {
  await sharp({ create: { width: W, height: H, channels: 3, background: '#1d2b3a' } }).composite([{ input: `${OUT}/slice.webp` }]).jpeg().toFile(`${PEEK}/slice-dark.jpg`);
  await sharp(`${OUT}/first-cut.webp`).composite([{ input: `${OUT}/slice.webp`, top: 80, left: 0 }]).jpeg().toFile(`${PEEK}/slice-mid.jpg`);
  await sharp(`${OUT}/first-cut.webp`).jpeg().toFile(`${PEEK}/plate.jpg`);
}
console.log('done');
