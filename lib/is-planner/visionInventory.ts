import { readCharges, readStars } from './visionInventoryCharges';
import type { Frame } from './mapCapture';
import { inventoryReferences } from './visionInventoryReferences';

type Kind = 'movement' | 'collectible';
export interface InventoryHit {
  kind: Kind;
  id: string;
  charges?: number;
  // Identical artwork cannot distinguish these IDs. Explicit choice required.
  variants?: string[];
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

function buildReferences(background: number[]) {
  return inventoryReferences.map(([ids, maximum, raw]) => {
    const packed = atob(raw);
    const icon = new Float32Array(432), small = new Float32Array(108);
    for (let i = 0; i < 144; i++) {
      const rg = packed.charCodeAt(2 * i), ba = packed.charCodeAt(2 * i + 1);
      const alpha = (ba & 15) / 15;
      const k = (Math.floor(i / 24) * 6 + Math.floor((i % 12) / 2)) * 3;
      for (const [c, v] of [rg >> 4, rg & 15, ba >> 4].entries()) {
        const value = v * 17 * alpha + background[c] * (1 - alpha);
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
    const n = out.length === 108 ? 6 : 12;
    if (x < size / 2 || y < size / 2 || x + size / 2 > width || y + size / 2 > height) return false;
    let index = 0;
    for (let j = 0; j < n; j++) {
      const top = Math.round(y + size * (j / n - .5)), bottom = Math.round(y + size * ((j + 1) / n - .5));
      for (let i = 0; i < n; i++) {
        const left = Math.round(x + size * (i / n - .5)), right = Math.round(x + size * ((i + 1) / n - .5));
        const area = (bottom - top) * (right - left);
        const a = (top * stride + left) * 3, b = (top * stride + right) * 3;
        const c = (bottom * stride + left) * 3, d = (bottom * stride + right) * 3;
        for (let k = 0; k < 3; k++) out[index++] = (sums[a + k] + sums[d + k] - sums[b + k] - sums[c + k]) / area;
      }
    }
    return normalize(out);
  };
}

function correlation(a: Float32Array, b: Float32Array) {
  let score = 0;
  for (let i = 0; i < a.length; i++) score += a[i] * b[i];
  return score;
}

type Match = Box & { ref: Reference; score: number };
function recognize(box: Box, sample: ReturnType<typeof sampler>, refs: Reference[]): Match | undefined {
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
  if (!best || best.score < (best.ref.maximum ? .85 : .90) || best.score - (top[1]?.score ?? 0) < .04) return;
  // A second comparison at identical alignment catches nearly identical
  // item families that didn't make the shortlist on a subtle colour change.
  sample(best.x, best.y, best.size, fine);
  if (refs.some(ref => ref !== best.ref && correlation(fine, ref.icon) >= best.score - .04)) return;
  return best;
}

function scan(frame: Frame, kind?: Kind, hud = false): InventoryHit[] {
  const { width, height, data } = frame;
  if (width < 24 || height < 24 || width * height > 1_300_000 || data.length !== 4 * width * height) return [];
  const candidates = boxes(frame);
  if (!candidates.length) return [];
  const sample = sampler(frame);
  const refs = references.filter(ref => !kind || !!ref.maximum === (kind === 'movement'));
  const bright = light.filter(ref => !kind || !!ref.maximum === (kind === 'movement'));
  const found: Match[] = [];
  for (const box of candidates) {
    const corners = [-1, 1].flatMap(u => [-1, 1].map(v => {
      const x = Math.round(box.x + box.size * .42 * u), y = Math.round(box.y + box.size * .42 * v);
      const i = 4 * (y * width + x);
      return x < 0 || y < 0 || x >= width || y >= height ? 0 : (data[i] + data[i + 1] + data[i + 2]) / 3;
    }));
    const match = recognize(box, sample, corners.filter(x => x > 100).length >= 2 ? bright : refs);
    if (match && (!hud || match.score >= .92 && match.size >= height * .40 && match.size <= height * .73)) found.push(match);
  }
  const hits: InventoryHit[] = [];
  for (const match of found.sort((a, b) => b.score - a.score)) {
    const { ids, maximum } = match.ref;
    if (hits.some(h => h.id === ids[0])) continue;
    const charges = maximum ? readCharges(frame, match.x, match.y, match.size, maximum) : undefined;
    hits.push({ ...(charges ? { charges } : {}), kind: maximum ? 'movement' : 'collectible', id: ids[0], ...(ids.length > 1 ? { variants: [...ids] } : {}) });
  }
  return hits;
}

export function readInventory(frame: Frame, kind?: Kind): InventoryHit[] {
  return scan(frame, kind);
}

// Only called after an independently confirmed live map. Restrict passive
// suggestions to the bottom-left row of visible collected icons.
export function readMapCollectibles(frame: Frame): InventoryHit[] {
  const { width, height, data } = frame;
  if (height < 300 || width < height * 1.4 || width > height * 3 || data.length !== 4 * width * height) return [];
  const rows = Math.round(height * .13), left = Math.floor(.132 * width), span = Math.floor(.37 * width);
  const strip = new Uint8ClampedArray(span * rows * 4);
  for (let y = 0; y < rows; y++) {
    const start = ((y + height - rows) * width + left) * 4;
    strip.set(data.subarray(start, start + span * 4), y * span * 4);
  }
  return scan({ data: strip, width: span, height: rows }, 'collectible', true);
}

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
