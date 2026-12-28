import { readTitle, rewardSlots, type TitleEntry } from './visionTitle';
import { titleVariant } from './visionVariant';
import { cardStars, readCharges, readStars } from './visionInventoryCharges';
import type { Frame } from './mapCapture';
import { bookReferences, inventoryReferences, partReferences } from './visionInventoryReferences';

type Kind = 'movement' | 'collectible';
export interface InventoryHit {
  kind: Kind | 'operator';
  suggested?: string;
  // Seen in an owned view, not a reward or a deployment preview.
  ownedView?: boolean;
  removed?: boolean;
  copies?: number;
  material?: boolean;
  // A partial drawer only gives a lower bound on duplicate counts.
  partial?: boolean;
  id: string;
  charges?: number;
  // Identical artwork cannot distinguish these IDs. Explicit choice required.
  variants?: string[];
  // Separate pieces of artwork with indistinguishable thumbnail details.
  similar?: boolean;
}

type Box = { x: number; y: number; size: number };

function normalize(values: Float32Array, minimum = 8) {
  // Mask the bottom-right charge badge in both the reference and the slot.
  const side = values.length === 108 ? 6 : 12;
  let fill = 0;
  for (let i = 0; i < values.length * 2 / 3; i++) fill += values[i];
  fill /= values.length * 2 / 3;
  for (let row = side * 2 / 3; row < side; row++) {
    values.fill(fill, row * side * 3 + 2 * side, (row + 1) * side * 3);
  }
  let sum = 0, squares = 0;
  for (const v of values) { sum += v; squares += v * v; }
  const mean = sum / values.length;
  const length = Math.sqrt(Math.max(0, squares - mean * sum));
  if (length < minimum * Math.sqrt(values.length)) return false;
  for (let i = 0; i < values.length; i++) values[i] = (values[i] - mean) / length;
  return true;
}

function buildReferences(background: number[], ring = false, entries = inventoryReferences) {
  return entries.map(([ids, maximum, raw]) => {
    const packed = atob(raw);
    const icon = new Float32Array(432), small = new Float32Array(108);
    for (let i = 0; i < 144; i++) {
      const rg = packed.charCodeAt(2 * i), ba = packed.charCodeAt(2 * i + 1);
      const alpha = (ba & 15) / 15;
      const radius = Math.round(Math.hypot(i % 12 - 5.5, Math.floor(i / 12) - 5.5) * 5);
      const bg = ring && entries === partReferences ? (radius < 10 ? [72, 78, 93] :
        radius < 17 ? [169, 148, 199] : radius < 20 ? [145, 192, 207] :
        radius < 25 ? [86, 213, 187] : radius < 28 ? [113, 106, 134] : [59, 39, 50]) : ring ? (radius < 8 ? [163, 108, 100] : radius < 15 ? [173, 161, 143] :
        radius < 18 ? [111, 132, 172] : radius < 23 ? [50, 82, 181] :
        radius < 27 ? [94, 105, 172] : [57, 30, 105]) : background;
      const k = (Math.floor(i / 24) * 6 + Math.floor((i % 12) / 2)) * 3;
      for (const [c, v] of [rg >> 4, rg & 15, ba >> 4].entries()) {
        const value = v * 17 * alpha + bg[c] * (1 - alpha);
        icon[3 * i + c] = value;
        small[k + c] += value * .25;
      }
    }
    normalize(icon, 1);
    normalize(small, 1);
    return { ids, maximum, icon, small };
  });
}
const references = buildReferences([32, 32, 32]), light = buildReferences([177, 177, 177]);
type Reference = typeof references[number];

// Locate compact clusters of detail at two contrast thresholds. A single
// rectangular slot at any scale is enough. No assumptions about grid order.
function boxes({ data, width, height }: Frame): Box[] {
  const stride = Math.floor(width / 2), rows = Math.floor(height / 2);
  const edge = new Uint8Array(stride * rows);
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < stride - 1; x++) {
    const i = 8 * (y * width + x);
    let high = 0, low = 765;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const k = i + 4 * (dy * width + dx);
      const value = data[k] + data[k + 1] + data[k + 2];
      high = Math.max(high, value);
      low = Math.min(low, value);
    }
    edge[y * stride + x] = (high - low) / 3;
  }
  const offsets = [-stride - 1, -stride, -stride + 1, -1, 1, stride - 1, stride, stride + 1];
  const result: Box[] = [];
  const queue = new Int32Array(edge.length);
  for (const threshold of [12, 32]) {
    const visited = new Uint8Array(edge.length);
    for (let i = 0; i < edge.length; i++) {
      if (edge[i] < threshold || visited[i]) continue;
      let minX = stride, minY = rows, maxX = 0, maxY = 0, length = 1;
      queue[0] = i;
      visited[i] = 1;
      for (let j = 0; j < length; j++) {
        const p = queue[j], x = p % stride, y = Math.floor(p / stride);
        minX = Math.min(x, minX); minY = Math.min(y, minY);
        maxX = Math.max(x, maxX); maxY = Math.max(y, maxY);
        for (const offset of offsets) {
          const next = p + offset;
          if (visited[next] || edge[next] < threshold) continue;
          queue[length++] = next;
          visited[next] = 1;
        }
      }
      const w = maxX - minX + 1, h = maxY - minY + 1;
      const size = 2 * Math.max(w, h);
      if (size < 22 || size > 134 || length < 40 || Math.min(w, h) < .20 * size) continue;
      const x = maxX + minX, y = maxY + minY;
      if (!result.some(b => Math.abs(b.x - x) + Math.abs(b.y - y) + Math.abs(b.size - size) <= 3)) {
        result.push({ x, y, size });
      }
      if (result.length >= 130) return result;
    }
  }
  return result;
}

function sampler({ data, width, height }: Frame) {
  const stride = width + 1;
  const sums = new Uint32Array(stride * (height + 1) * 3);
  for (let y = 0; y < height; y++) {
    let r = 0, g = 0, b = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, k = ((y + 1) * stride + x + 1) * 3;
      sums[k] = sums[k - stride * 3] + (r += data[i]);
      sums[k + 1] = sums[k + 1 - stride * 3] + (g += data[i + 1]);
      sums[k + 2] = sums[k + 2 - stride * 3] + (b += data[i + 2]);
    }
  }
  return (x: number, y: number, size: number, out: Float32Array) => {
    const n = out.length === 108 ? 6 : out.length === 576 ? 24 : 12;
    if (x < size / 2 || y < size / 2 || x + size / 2 > width || y + size / 2 > height) return false;
    let index = 0;
    for (let j = 0; j < n; j++) {
      const top = Math.round(y + size * (j / n - .5)), bottom = Math.round(y + size * ((j + 1) / n - .5));
      for (let i = 0; i < n; i++) {
        const left = Math.round(x + size * (i / n - .5)), right = Math.round(x + size * ((i + 1) / n - .5));
        const area = (bottom - top) * (right - left);
        const a = (top * stride + left) * 3, b = (top * stride + right) * 3;
        const c = (bottom * stride + left) * 3, d = (bottom * stride + right) * 3;
        if (n === 24) {
          let grey = 0;
          for (let k = 0; k < 3; k++) grey += (sums[a + k] + sums[d + k] - sums[b + k] - sums[c + k]) *
            (k === 0 ? .213 : k === 1 ? .715 : .072);
          out[index++] = grey / area;
          continue;
        }
        for (let k = 0; k < 3; k++) out[index++] = (sums[a + k] + sums[d + k] - sums[b + k] - sums[c + k]) / area;
      }
    }
    return n === 24 ? normalizeBook(out) : normalize(out);
  };
}

function correlation(a: Float32Array, b: Float32Array) {
  let score = 0;
  for (let i = 0; i < a.length; i++) score += a[i] * b[i];
  return score;
}

type Match = Box & { ref: Reference; score: number; alternatives?: string[]; stars?: number };
function recognize(box: Box, sample: ReturnType<typeof sampler>, refs: Reference[], blueCard = false): Match | undefined {
  const small = new Float32Array(108), fine = new Float32Array(432);
  const scores = refs.map(ref => ({ ...box, ref, score: 0 }));
  for (const scale of [.75, .94, 1.08]) for (const dx of [-.05, 0, .05]) for (const dy of [-.05, 0, .05]) {
    const x = box.x + box.size * dx, y = box.y + box.size * dy, size = box.size * scale;
    if (!sample(x, y, size, small)) continue;
    for (const match of scores) {
      const score = correlation(small, match.ref.small);
      if (score > match.score) {
        match.x = x; match.y = y; match.size = size; match.score = score;
      }
    }
  }
  const top = scores.filter(m => m.score > .64).sort((a, b) => b.score - a.score).slice(0, 4);
  for (const m of top) {
    const { x, y, size } = m;
    m.score = 0;
    for (const scale of [.93, 1, 1.07]) for (const dx of [-.03, 0, .03]) for (const dy of [-.03, 0, .03]) {
      const u = x + dx * size, v = y + dy * size, side = size * scale;
      if (!sample(u, v, side, fine)) continue;
      const score = correlation(fine, m.ref.icon);
      if (score > m.score) {
        m.x = u; m.y = v; m.size = side; m.score = score;
      }
    }
  }
  top.sort((a, b) => b.score - a.score);
  const best = top[0];
  if (!best || best.score < (blueCard ? .78 : best.ref.maximum ? .85 : .90) ||
      best.score - (top[1]?.score ?? 0) < (blueCard ? .06 : .04)) return;
  // A second comparison at identical alignment catches nearly identical
  // item families that didn't make the shortlist on a subtle colour change.
  sample(best.x, best.y, best.size, fine);
  if (refs.some(ref => ref !== best.ref && correlation(fine, ref.icon) >= best.score - .04)) return;
  return best;
}

// Card text and sale prices move with the grid. Anchor on the bright
// category badges just above and left of each icon, even mid-scroll.
function partBoxes({ width, data }: Frame): Box[] {
  const boxes: Box[] = [];
  for (const y of [143, 252, 361]) {
    const centres = [289.5, 580.5, 872].map(x => x * width / 960);
    let start = 0, last = 0, white = 0;
    for (let x = Math.round(width / 4); x < width - 60; x++) {
      let ink = 0;
      for (let v = y - 39; v <= y - 19; v++) {
        const i = (v * width + x) * 4;
        if (Math.min(data[i], data[i + 1], data[i + 2]) > 183) ink++;
      }
      if (ink >= 2) {
        if (!white) start = x;
        last = x;
        white += ink;
      } else if (white && x - last > 3) {
        const centre = (start + last) / 2 + 33;
        if (last - start >= 10 && last - start <= 24 && white > 38 &&
            centres.every(c => Math.abs(c - centre) > 7)) centres.push(centre);
        white = 0;
      }
    }
    for (const x of centres) boxes.push({ x, y, size: 65 });
  }
  return boxes;
}

// The Edge sharing bar can overlap the top third of the last few
// icons in the Operator footer. Compare only the unobscured pixels.
function lowerIcon(icon: Float32Array) {
  const lower = icon.slice(4 * 36);
  let sum = 0, squares = 0;
  for (const v of lower) { sum += v; squares += v * v; }
  const mean = sum / lower.length, norm = Math.sqrt(Math.max(0, squares - sum * mean));
  if (!norm) return lower.fill(0);
  for (let i = 0; i < lower.length; i++) lower[i] = (lower[i] - mean) / norm;
  return lower;
}
// Sparse, dark artwork exposes much more of the black PC footer than
// opaque collectibles do. Compare against its actual backing as a fallback.
const footerRefs = buildReferences([21, 21, 21]).filter(ref => !ref.maximum);
const lowerRefs = references.filter(ref => !ref.maximum).map(ref => ({ ...ref, icon: lowerIcon(ref.icon) }));

function normalizeBook(pixels: Float32Array) {
  let sum = 0, squares = 0;
  for (const value of pixels) { sum += value; squares += value * value; }
  const mean = sum / pixels.length, norm = Math.sqrt(Math.max(0, squares - sum * mean));
  if (norm < 8 * Math.sqrt(pixels.length)) return false;
  for (let i = 0; i < pixels.length; i++) pixels[i] = (pixels[i] - mean) / norm;
  return true;
}

const books = bookReferences.map(([id, raw]) => {
  const grey = Float32Array.from(atob(raw), c => c.charCodeAt(0));
  normalizeBook(grey);
  return { id, grey };
});

// Compare the fine insignia across the whole book family, even if only
// a subset tied at the first pass. Never split identical variant artwork.
function resolveBook(box: Box, sample: ReturnType<typeof sampler>, ids: string[]) {
  const patch = new Float32Array(576);
  const scores = books.map(book => ({ ...book, score: 0 }));
  for (let size = box.size - 3; size <= box.size + 3; size++) {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!sample(box.x + dx, box.y + dy, size, patch)) continue;
      for (const row of scores) row.score = Math.max(row.score, correlation(row.grey, patch));
    }
  }
  scores.sort((a, b) => b.score - a.score);
  if (scores[0].score > .94 && scores[0].score - scores[1].score > (scores[0].score > .98 ? .0017 : .006) && ids.includes(scores[0].id)) {
    return footerRefs.find(ref => ref.ids[0] === scores[0].id);
  }
}

// Match a known slot directly at full signature resolution. Keep the
// runner-up across scales so that near-identical families stay ambiguous.
export function rewardArtwork(frame: Frame, x: number, obtain: boolean) {
  const hit = hudSlot({ x, y: obtain ? 154 : 174, size: 112 }, sampler(frame), footerRefs);
  return hit?.alternatives ?? hit?.ref.ids;
}

function hudSlot(box: Box, sample: ReturnType<typeof sampler>, refs: Reference[], covered = false): Match | undefined {
  const patch = new Float32Array(432);
  const scores = refs.map(ref => ({ ...box, ref, score: 0 }));
  const footer = refs === footerRefs;
  const sizes = box.size === 112 ? [96, 100, 104, 108, 112, 116, 120, 124] : box.size === 58 ? [54, 56, 58, 60, 62] : footer ? [38, 40, 42, 44] : [40, 42, 44, 46, 48];
  for (const size of sizes) for (const offset of [-1, 0, 1]) {
    for (const dy of footer ? [-1, 0, 1] : [0]) {
      if (!sample(box.x + offset, box.y + dy, size, patch)) continue;
      const pixels = covered ? lowerIcon(patch) : patch;
      for (const m of scores) {
        const score = correlation(pixels, m.ref.icon);
        if (score > m.score) { m.score = score; m.size = size; }
      }
    }
  }
  scores.sort((a, b) => b.score - a.score);
  // Books and class vouchers share most of their artwork. Accept a
  // tighter margin only for a near-perfect match at a known HUD slot.
  if (covered) return scores[0].score >= .90 && scores[0].score - scores[1].score >= .07 ? scores[0] : undefined;
  const margin = scores[0].score >= .96 ? .015 : .06;
  const best = scores[0];
  if (best.score >= .88 && best.score - scores[1].score >= margin) return best;
  // In the expanded drawer, even a dim class book can constrain the
  // text search. A family match alone never establishes the class.
  if (box.size === 58 && best.score >= .80 && best.score < .95 && /^rogue_6_relic_assign_[1-8]$/.test(best.ref.ids[0])) {
    return { ...best, alternatives: books.map(book => book.id).filter(id => /^rogue_6_relic_assign_[1-8]$/.test(id)) };
  }
  if (best.score >= .95) {
    const alternatives = scores.filter(row => best.score - row.score < margin).flatMap(row => row.ref.ids);
    if (books.some(book => book.id === best.ref.ids[0])) {
      const ref = resolveBook(best, sample, alternatives);
      if (ref) return { ...best, ref };
    }
    if (alternatives.length <= 12) return { ...best, alternatives };
  }
}

function scan(frame: Frame, kind?: Kind, hud = false, grid = false, offers?: Box[]): InventoryHit[] {
  const { width, height, data } = frame;
  if (width < 24 || height < 24 || width * height > 1_300_000 || data.length !== 4 * width * height) return [];
  const candidates = grid ? partBoxes(frame) : boxes(frame);
  const slotsToRead: Box[] = [];
  // Adjacent HUD icons can merge into one edge cluster. Probe each
  // slot separately as well, keeping the same confidence threshold.
  if (hud && height === 70 && [288, 384].some(span => Math.abs(width - span) <= 4)) {
    for (let i = 0; i < (width > 300 ? 8 : 6); i++) slotsToRead.push({ x: 50 + Math.round(i * 41.875), y: 41, size: 44 });
  }
  if (!candidates.length && !slotsToRead.length) return [];
  const sample = sampler(frame);
  const refs = references.filter(ref => !kind || !!ref.maximum === (kind === 'movement'));
  const bright = light.filter(ref => !kind || !!ref.maximum === (kind === 'movement'));
  const found: Match[] = [];
  for (const slot of slotsToRead) {
    // Some wide artwork sits lower in the slot. Try the alternate
    // alignment only after the normal centre fails its margin check.
    const match = hudSlot(slot, sample, refs) ?? hudSlot(slot, sample, footerRefs) ?? (slot.x > 240 ?
      hudSlot(slot, sample, lowerRefs, true) ?? hudSlot({ ...slot, y: slot.y + 5 }, sample, lowerRefs, true) : undefined);
    if (match) found.push(match);
  }
  for (const box of candidates) {
    const corners = [-1, 1].flatMap(u => [-1, 1].map(v => {
      const x = Math.round(box.x + box.size * .42 * u), y = Math.round(box.y + box.size * .42 * v);
      const i = 4 * (y * width + x);
      return x < 0 || y < 0 || x >= width || y >= height ? 0 : (data[i] + data[i + 1] + data[i + 2]) / 3;
    }));
    // Only relax the score on blue Receptacle cards. Green native
    // materials and the numeric sale value are not movement charges.
    let blue = 0;
    if (grid) for (let y = -27; y <= 27; y++) for (let x = -27; x <= 27; x++) {
      const i = 4 * ((box.y + y) * width + Math.round(box.x) + x);
      if (data[i + 2] > 130 && data[i + 2] > Math.max(data[i], data[i + 1]) + 46) blue++;
    }
    const match = grid ? [refs, equipped, ...(blue > 250 ? [ringParts] : [nativeParts, plainParts])]
      .map(group => recognize(box, sample, group, group === ringParts || group === nativeParts))
      .filter((m): m is Match => !!m).sort((a, b) => b.score - a.score)[0] :
      recognize(box, sample, corners.filter(x => x > 100).length >= 2 ? bright : refs);
    if (match && grid && match.ref.maximum) {
      // Anchor to the card, since the artwork itself can be off-centre.
      match.stars = cardStars(frame, box.x, box.y, match.ref.maximum);
    }
    if (match && (!hud || match.score >= .92 && match.size >= height * .40 && match.size <= height * .73)) found.push(match);
  }
  const hits: InventoryHit[] = [];
  const slots: Match[] = [];
  for (const match of found.sort((a, b) => b.score - a.score)) {
    if ((grid || hud) && slots.some(other => Math.abs(match.x - other.x) < (grid ? 65 : 24) && Math.abs(match.y - other.y) < 65)) continue;
    slots.push(match);
  }
  // A comparison follows the screen, while ownership readers keep the
  // highest-scoring match first. Preserve one position per emitted item.
  if (offers) slots.sort((a, b) => Math.abs(a.y - b.y) < 25 ? a.x - b.x : a.y - b.y);
  for (const match of slots) {
    const { ids, maximum } = match.ref;
    if (hits.some(h => h.id === ids[0])) continue;
    offers?.push({ x: match.x, y: match.y, size: match.size });
    if (match.alternatives) {
      hits.push({ kind: 'collectible', id: ids[0], similar: true, variants: match.alternatives });
      continue;
    }
    // Count distinct occupied slots in this frame, never sightings across
    // video frames. Every visible copy needs a readable arc.
    const cards = grid ? slots.filter(m => m.ref.ids[0] === ids[0]) : [match];
    const copies = cards.length;
    if (grid && !maximum) {
      hits.push({ id: ids[0], kind: 'movement', copies, material: true });
      continue;
    }
    const suggested = ids.length > 1 && !hud ? titleVariant(frame, match.x, match.y, match.size, ids) : undefined;
    let charges: number | undefined;
    if (grid) {
      if (copies <= 2 && cards.every(card => card.stars !== undefined)) {
        charges = cards.reduce((total, card) => total + (card.stars ?? 0), 0);
      }
    } else if (maximum) charges = readCharges(frame, match.x, match.y, match.size, maximum);
    hits.push({ ...(suggested && { suggested }), ...(copies > 1 && { copies }), ...(charges ? { charges } : {}), kind: maximum ? 'movement' : 'collectible', id: ids[0], ...(ids.length > 1 ? { variants: [...ids] } : {}) });
  }
  return hits;
}

export function readOfferGrid(frame: Frame) {
  const positions: Box[] = [];
  const hits = scan(frame, undefined, false, false, positions);
  return { positions, hits };
}

export function readInventory(frame: Frame, kind?: Kind): InventoryHit[] {
  if (kind === 'movement' && ownedPanel(frame) === 'movement') return scan(frame, kind, false, true);
  return scan(frame, kind);
}

// Only called after an independently confirmed live map. Restrict passive
// suggestions to the bottom-left row of visible collected icons.
export function readMapCollectibles(frame: Frame, wide = false): InventoryHit[] {
  const { width, height, data } = frame;
  if (height < 300 || width < height * 1.4 || width > height * 3 || data.length !== 4 * width * height) return [];
  const rows = Math.round(height * .13), left = Math.floor(.132 * width), span = Math.floor((wide ? .40 : .30) * width);
  const strip = new Uint8ClampedArray(span * rows * 4);
  for (let y = 0; y < rows; y++) {
    const start = ((y + height - rows) * width + left) * 4;
    strip.set(data.subarray(start, start + span * 4), y * span * 4);
  }
  return scan({ data: strip, width: span, height: rows }, 'collectible', true);
}

// PC 16:9 drawers have different Hide controls. Require a second cue
// specific to the panel so a merchant or reward grid is never scanned
// merely because it contains matching artwork.
export function ownedPanel({ width, height, data }: Frame): Kind | undefined {
  if (height !== 540 || Math.abs(width - 960) > 10 || data.length !== 4 * width * height) return;
  function count(x: number, y: number, w: number, h: number, color: 'white' | 'green' | 'cyan') {
    let n = 0;
    for (let v = y; v < y + h; v++) for (let u = x; u < x + w; u++) {
      const i = 4 * (v * width + Math.round(u * width / 960));
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (color === 'white' ? Math.min(r, g, b) > 175 : color === 'cyan' ? g > 120 && b > 150 && b > r + 55 :
        g > 120 && g > r + 55 && g > b + 15 && b > r + 20) n++;
    }
    return n;
  }
  if (count(514, 499, 29, 18, 'white') > 12 && count(505, 517, 48, 16, 'white') > 8 &&
      count(771, 48, 157, 36, 'cyan') > 45) return 'movement';
  if (count(108, 491, 27, 22, 'white') > 12 && count(102, 514, 40, 17, 'white') > 8 &&
      count(158, 373, 762, 27, 'green') > 35 && !rewardSlots({ width, height, data }).length) return 'collectible';
}

export function readDrawer(frame: Frame, entries: TitleEntry[] = []): InventoryHit[] {
  const kind = ownedPanel(frame);
  if (!kind) return [];
  if (kind === 'movement') return scan(frame, kind, false, true);
  const { width, data } = frame;
  // Each expanded row adds 85px above the last one. The previous
  // single-row crop cut the upper cards in half once a fourth item appeared.
  const hits: InventoryHit[] = [];
  const sample = sampler(frame);
  for (let y = 409; y >= 69; y -= 85) {
    let titles = 0;
    for (const anchor of [125, 389, 653]) {
      const x = Math.round(anchor * width / 960);
      let green = 0;
      for (let v = y - 30; v < y - 14; v++) for (let u = x + 39; u < x + 173; u++) {
        const i = (v * width + u) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (g > 105 && g > r + 47 && g > b + 16 && b > r + 20) green++;
      }
      if (green < 25) continue;
      titles++;
      const match = hudSlot({ x, y, size: 58 }, sample, footerRefs);
      const ids = match?.alternatives ?? match?.ref.ids;
      const suggested = match && ids && ids.length > 1 && !match.alternatives ? titleVariant(frame, x, y, match.size, ids) : undefined;
      if (!ids || ids.length > 1) {
        const title = readTitle(frame, x, y, entries, ids, suggested);
        if (title) {
          hits.push({ kind, id: title });
          continue;
        }
      }
      if (!match || !ids) continue;
      hits.push({ kind, id: ids[0], ...(ids.length > 1 && { variants: [...ids] }),
        ...(match.alternatives && { similar: true }), ...(suggested && { suggested }) });
    }
    if (!titles) break;
  }
  // Preserve free-position reads for a partial scroll or shifted panel.
  for (const hit of scan({ width, height: 135, data: data.subarray(340 * width * 4, 475 * width * 4) }, kind)) {
    if (!hits.some(row => row.id === hit.id || row.variants?.includes(hit.id) || hit.variants?.includes(row.id))) hits.push(hit);
  }
  return hits.filter((hit, i) => hits.findIndex(row => row.id === hit.id) === i);
}

// Blue movement cards have a gold centre and a purple outer glow.
const nativeParts = buildReferences([], true, partReferences);
const plainParts = buildReferences([32, 32, 32], false, partReferences);
const ringParts = buildReferences([], true).filter(ref => ref.maximum);
const equipped = buildReferences([96, 122, 211]).filter(ref => ref.maximum);

// The equipped item is displayed over a blue ring near the Energy counter.
// Default walking feet have a white glow. Never read Energy as item uses.
export function readMapEquipment(frame: Frame): InventoryHit | undefined {
  const { width, height, data } = frame;
  if (height < 300 || width < height * 1.4 || width > height * 3 || data.length !== 4 * width * height) return;
  const span = Math.ceil(height * .4), rows = Math.ceil(height * .34);
  const strip = new Uint8ClampedArray(span * rows * 4);
  for (let y = 0; y < rows; y++) {
    const start = ((y + 1) * width - span) * 4;
    strip.set(data.subarray(start, start + span * 4), y * span * 4);
  }
  const sample = sampler({ data: strip, width: span, height: rows });
  const patch = new Float32Array(432), step = Math.max(1, Math.round(height / 540));
  const scores = equipped.map(ref => ({ ref, score: 0, x: 0, y: 0, size: 0 }));
  for (let y = Math.round(height * .13); y < height * .25; y += step) {
    for (let x = Math.round(height * .07); x < span - height * .062; x += step) {
      let glow = 0;
      for (let j = 0; j < 16; j++) {
        const angle = j * Math.PI / 8;
        const u = Math.round(x + height * .046 * Math.cos(angle));
        const v = Math.round(y + height * .046 * Math.sin(angle));
        const i = (v * span + u) * 4;
        if (strip[i + 2] > 120 && strip[i + 2] > Math.max(strip[i], strip[i + 1]) + 38) glow++;
      }
      if (glow < 9) continue;
      for (const ratio of [.082, .09, .094, .098, .106]) {
        const size = height * ratio;
        if (!sample(x, y, size, patch)) continue;
        for (const match of scores) {
          const score = correlation(patch, match.ref.icon);
          if (score > match.score) Object.assign(match, { score, x, y, size });
        }
      }
    }
  }
  scores.sort((a, b) => b.score - a.score);
  const [best, next] = scores;
  if (best.score < .70 || best.score - next.score < .05) return;
  const charges = best.ref.maximum === 3 ? readStars({ data: strip, width: span, height: rows },
    best.x, best.y, height / 540) : undefined;
  // Weak correlations need the distinctive three-star arc as corroboration.
  if (!charges && (best.score < .80 || best.score - next.score < .08)) return;
  return { kind: 'movement', id: best.ref.ids[0], ...(charges ? { charges } : {}) };
}
