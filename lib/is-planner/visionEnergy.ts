import type { Frame } from './mapCapture';

// A small, deliberately narrow OCR vocabulary for the white Energy counter.
// Match the shape of each connected glyph, independent of its position or size.
const digits = [
  '..###.. .#...#. ##...## #.....# #.....# #.....# #.....# #.....# ##...## .#...#. ..###..',
  '...##.. .####.. ...##.. ...##.. ...##.. ...##.. ...##.. ...##.. ...##.. ...##.. .######',
  '.#####. ##...## ......# .....## .....#. ....##. ...##.. ..##... .##.... ##..... #######',
  '.#####. ##...## ......# .....## ....##. ..###.. .....## ......# ......# ##...## .#####.',
  '....##. ...###. ...###. ..#.##. .#..##. .#..##. #...##. ####### ....##. ....##. ...####',
  '.###### .#..... .#..... .#..... .#####. .....## ......# ......# ......# ##...## .#####.',
  '..####. .#...#. ##..... #..##.. #.####. ###..## #....## #.....# ##...## .#...#. .#####.',
  '####### #....#. .....#. ....##. ....#.. ...##.. ...#... ..##... ..##... ..##... ..##...',
  '..###.. .#...#. .##..#. .##.##. ..###.. ##..##. #....## #.....# #.....# ##...## .#####.',
  '..###.. .#...#. ##...## #....## #....## ##...## .##.### ..##.## .....## ....##. .####..',
].map(text => text.replaceAll(' ', ''));

// The PC HUD uses a flat top with a diagonal stroke on 3.
const flatThree = '####### .....## ....##. ...##.. ..####. .....## ......# ......# #.....# ##...## .#####.'.replaceAll(' ', '');

const curvedThree = '.#####. .#..##. ...##.. ..###.. ..####. .....## ......# #.....# #....## ##..##. .####..'.replaceAll(' ', '');

// In the PC counter the upper stem of 5 is inset and the bowl slopes left.
const pcFive = '..####. ..#.... ..#.... .####.. .##..## .....## ......# .....## .....#. #...##. .####..'.replaceAll(' ', '');

export function digit(pixels: number[], stride: number, left: number, top: number, w: number, h: number) {
  const patch = new Uint16Array(77);
  for (const point of pixels) {
    const col = Math.floor(((point % stride) - left + .5) * 7 / w);
    const row = Math.floor((Math.floor(point / stride) - top + .5) * 11 / h);
    patch[row * 7 + col]++;
  }
  // Interior loops separate similarly shaped glyphs (0, 6, 8, 9).
  const interior = new Uint8Array(w * h);
  for (const point of pixels) interior[(Math.floor(point / stride) - top) * w + point % stride - left] = 1;
  const loops = [];
  for (let start = 0; start < interior.length; start++) {
    if (interior[start]) continue;
    const queue = [start];
    interior[start] = 1;
    let outside = false, y = 0;
    for (const point of queue) {
      const row = Math.floor(point / w), col = point % w;
      y += row;
      if (!row || !col || row === h - 1 || col === w - 1) outside = true;
      for (const next of [point - w, point + w, point - 1, point + 1]) {
        if (interior[next] !== 0) continue;
        queue.push(next);
        interior[next] = 1;
      }
    }
    if (!outside && queue.length > w * h * .025) loops.push(y / queue.length / h);
  }
  let result = 0, best = 0, runnerUp = 0;
  for (let n = 0; n < digits.length; n++) {
    if ((n === 1) !== (w < h * .46)) continue;
    if (loops.length >= 2 && n !== 8) continue;
    if (loops.length === 1 && n !== 4) {
      const centre = loops[0];
      if (n !== (centre < .39 ? 9 : centre > .57 ? 6 : 0)) continue;
    }
    if (!loops.length && (n === 8 || n === 0)) continue;
    let score = 0;
    const templates = [digits[n]];
    if (n === 3) templates.push(flatThree);
    // 5 has a left stem between the top bar and bowl. A PC 3 has
    // a diagonal on the right in that band, even at half resolution.
    if (n === 3 && h >= 18 && patch[14] + patch[15] + patch[16] < 2) templates.push(curvedThree);
    if (n === 5 && h >= 18) templates.push(pcFive);
    for (const glyph of templates) {
      let overlap = 0, area = 0;
      for (let i = 0; i < 77; i++) {
        const on = patch[i] > .29 * w * h / 77;
        const reference = glyph[i] === '#';
        if (on || reference) area++;
        if (on && reference) overlap++;
      }
      score = Math.max(score, overlap / area);
    }
    if (score > best) { result = n; runnerUp = best; best = score; }
    else runnerUp = Math.max(runnerUp, score);
  }
  // The game typeface uses open 6 and 9. Require stronger evidence when
  // there is no loop to distinguish them from other shapes.
  const threshold = !loops.length && (result === 6 || result === 9) ? .63 : .50;
  if (best >= threshold && best - runnerUp >= .065) return result;
}

export function readEnergy({ width, height, data }: Frame): number | undefined {
  // Limit work to the top-right HUD. The border permits neighbour lookups
  // without wrapping rows while tracing connected white pixels.
  const stride = Math.ceil(height * .46), rows = Math.ceil(height * .16);
  const mask = new Uint8Array(stride * rows);
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < stride - 1; x++) {
    const i = ((y + Math.floor(height * .11)) * width + x + width - stride) * 4;
    if (Math.min(data[i], data[i + 1], data[i + 2]) > 155) mask[y * stride + x] = 1;
  }
  const glyphs = [];
  const offsets = [-stride - 1, -stride, -stride + 1, -1, 1, stride - 1, stride, stride + 1];
  for (let point = 0; point < mask.length; point++) {
    if (!mask[point]) continue;
    const pixels = [point];
    mask[point] = 0;
    const top = Math.floor(point / stride);
    let left = point % stride, right = left, bottom = top;
    for (const pixel of pixels) {
      left = Math.min(left, pixel % stride);
      right = Math.max(right, pixel % stride);
      bottom = Math.max(bottom, Math.floor(pixel / stride));
      for (const delta of offsets) {
        const next = pixel + delta;
        if (!mask[next]) continue;
        mask[next] = 0;
        pixels.push(next);
      }
    }
    const w = right - left + 1, h = bottom - top + 1;
    if (h < .036 * height || h > .055 * height || w < h * .14 || w > h * .93 || left > stride - .11 * height) continue;
    glyphs.push({ left, right, top, h, value: digit(pixels, stride, left, top, w, h) });
  }
  glyphs.sort((a, b) => a.left - b.left);
  // A right-hand emulator toolbar can move the adjacent item artwork
  // inside the search area. Ignore isolated, unrecognized parts of that
  // artwork, but never discard a possible digit beside the counter.
  if (glyphs.length === 2 && glyphs[1].value === undefined &&
      glyphs[1].left - glyphs[0].right > glyphs[0].h) glyphs.pop();
  if (!glyphs.length || glyphs.length > 3) return;
  let total = 0;
  for (const [i, glyph] of glyphs.entries()) {
    if (glyph.value === undefined) return;
    if (i && (glyph.left - glyphs[i - 1].right > .45 * glyph.h || Math.abs(glyph.top - glyphs[0].top) > glyph.h * .13)) return;
    total = total * 10 + glyph.value;
  }
  return total;
}
