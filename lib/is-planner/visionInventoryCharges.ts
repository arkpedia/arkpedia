import type { Frame } from './mapCapture';

// Only the single-digit counters supported by movement items. Compare all
// shapes before checking the item's maximum to avoid bias towards one use.
const samples = [
  [1, '....### ...#### ..##### ####### ###.### ....### ....### ....### ....### ....### ....###'],
  [1, '...##.. ..###.. .####.. ..###.. ...##.. ...##.. ...##.. ...##.. ...##.. .###### .######'],
  [2, '..###.. .#####. ##..### ##...## ....### ...###. ..###.. .###... ###.... ####### #######'],
  [3, '..###.. .#####. ##...## ....### ..####. ..####. ....### .....## ##...## .#####. ..###..'],
] as const;

function classify(pixels: number[], stride: number, left: number, top: number, w: number, h: number) {
  const patch = new Uint8Array(77);
  for (const p of pixels) {
    const x = Math.floor(((p % stride) - left + .5) * 7 / w);
    const y = Math.floor((Math.floor(p / stride) - top + .5) * 11 / h);
    patch[7 * y + x]++;
  }
  const scores = [0, 0, 0, 0];
  for (const [digit, shape] of samples) {
    if (digit === 1 ? w / h > .59 : w / h < .48) continue;
    let union = 0, overlap = 0;
    for (let i = 0; i < patch.length; i++) {
      const seen = patch[i] > .30 * w * h / 77;
      const expected = shape[i + Math.floor(i / 7)] === '#';
      if (seen || expected) union++;
      if (seen && expected) overlap++;
    }
    scores[digit] = Math.max(scores[digit], overlap / union);
  }
  const best = Math.max(...scores);
  if (best >= .61 && scores.filter(v => best - v < .07).length === 1) return scores.indexOf(best);
}

export function readCharges({ data, width, height }: Frame, x: number, y: number, side: number, maximum: number) {
  const left = Math.floor(x + side * .12), top = Math.floor(y + side * .1);
  const stride = Math.min(width - left, Math.round(side * .64));
  const rows = Math.min(height - top, Math.round(side * .85));
  if (stride < 8 || rows < 11) return;
  const mask = new Uint8Array(stride * rows);
  for (let j = 1; j < rows - 1; j++) for (let i = 1; i < stride - 1; i++) {
    const k = ((top + j) * width + left + i) * 4;
    if (Math.min(data[k], data[k + 1], data[k + 2]) >= 155) mask[j * stride + i] = 1;
  }
  const offsets = [-stride - 1, -stride, -stride + 1, -1, 1, stride - 1, stride, stride + 1];
  let value: number | undefined;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const pixels = [i];
    mask[i] = 0;
    let x0 = i % stride, x1 = x0, y1 = Math.floor(i / stride);
    const y0 = y1;
    for (const p of pixels) {
      x0 = Math.min(x0, p % stride); x1 = Math.max(x1, p % stride);
      y1 = Math.max(y1, Math.floor(p / stride));
      for (const offset of offsets) {
        if (!mask[p + offset]) continue;
        pixels.push(p + offset);
        mask[p + offset] = 0;
      }
    }
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (h < Math.max(10, side * .13) || h > side * .4 || w < h * .25 || w > h * .85) continue;
    const u = (left + (x0 + x1) / 2 - x) / side, v = (top + (y0 + y1) / 2 - y) / side;
    if (u < .25 || u > .62 || v < .24 || v > .79) continue;
    if (x0 < 2 || y0 < 2 || x1 >= stride - 2 || y1 >= rows - 2 || value !== undefined) return;
    const digit = classify(pixels, stride, x0, y0, w, h);
    if (!digit || digit > maximum) return;
    value = digit;
  }
  return value;
}

// A Receptacle card uses a larger arc than the equipped icon. The
// sale price on the right and the item description do not indicate uses.
export function cardStars({ width, height, data }: Frame, x: number, y: number, maximum: number) {
  if (maximum === 1) return 1;
  let count = 0;
  for (const [index, [dx, dy]] of [[22, -33.5], [29.5, -28], [35, -20]].slice(0, maximum).entries()) {
    const cx = Math.round(x + dx), cy = Math.round(y + dy);
    if (cx < 4 || cy < 4 || cx + 4 >= width || cy + 4 >= height) return;
    let white = 0, red = 0, dark = 0;
    for (let v = cy - 4; v <= cy + 4; v++) for (let u = cx - 4; u <= cx + 4; u++) {
      const k = (v * width + u) * 4;
      const r = data[k], g = data[k + 1], b = data[k + 2];
      if (Math.min(r, g, b) > 170) white++;
      if (r > g + 25 && r > b + 20) red++;
      if (Math.max(r, g, b) < 65) dark++;
    }
    if (white >= 8 && white <= 42 && red >= 6 && count === index) count++;
    else if (white > 2 || dark < 5 || dark > 55 || red < 4) return;
  }
  if (count) return count;
}

// Three-use equipment has three small stars in an arc. Count only visible
// lit stars followed by clearly drawn dark stars. Missing art is unknown.
export function readStars({ width, height, data }: Frame, x: number, y: number, scale: number) {
  let count = 0;
  for (const [index, [dx, dy]] of [[19, -30], [26, -25], [31, -17]].entries()) {
    let lit = 0, dark = 0, red = 0;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const u = Math.round(x + (dx + i) * scale), v = Math.round(y + (dy + j) * scale);
      if (u < 0 || v < 0 || u >= width || v >= height) return;
      const k = (v * width + u) * 4;
      const r = data[k], g = data[k + 1], b = data[k + 2];
      if (Math.min(r, g, b) > 180) lit++;
      if (Math.max(r, g, b) < 62) dark++;
      if (r > g + 30 && r > b + 25) red++;
    }
    if (lit >= 6 && lit <= 28 && dark <= 3 && count === index) count++;
    else if (lit || dark < 5 || dark > 28 || red < 4) return;
  }
  if (count) return count;
}
