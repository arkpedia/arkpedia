import { terraYaw, type TerraSite } from '../../lib/story/terraAtlas';
import type { Point } from '../../lib/story/terraLayout';

type Pair = [number, number];
type Box = Point & { w: number; h: number };
export type Outline = { key: string; bounds: [number, number, number, number]; hull: Point[] };

// English label widths including crest and padding, in CSS pixels.
// Compact widths omit the crest and use a 12 px label.
const widths: Record<string, Pair> = {
  chernobog: [108, 64], lungmen: [94, 63], kazdel: [76, 47], sui: [54, 34],
  kazimierz: [98, 66], 'rim-billiton': [105, 73], leithania: [101, 70],
  'rhine-lab': [97, 65], columbia: [95, 64], bolivar: [76, 48], ursus: [69, 41],
  victoria: [83, 48], siesta: [71, 43], higashi: [81, 52], sargon: [78, 50],
  aegir: [61, 34], minos: [71, 43], laterano: [90, 60], siracusa: [89, 59],
  sami: [63, 36], kjerag: [74, 46], iberia: [67, 39],
};
const names: Record<string, Pair> = {
  lungmen: [767, 289], chernobog: [751, 144], ursus: [660, 163], sui: [938, 169], kazdel: [802, 297],
  iberia: [631, 604], aegir: [665, 734], victoria: [511, 444], siesta: [463, 534],
  kjerag: [429, 332], bolivar: [193, 324], higashi: [1012, 122], kazimierz: [518, 217],
  'rhine-lab': [334, 218], leithania: [612, 281],
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const point = ([x, y]: Pair) => terraYaw(x, y);
const pair = ({ x, y }: Point): Pair => [x, y];
// Convex model silhouettes exclude surrounding transparent pixels and
// ground shadows. A separating edge keeps each label clear of nearby art.
function silhouette({ hull, bounds: [left, top, right, bottom] }: Outline) {
  const normals = hull.map((p, i) => {
    const q = hull[(i + 1) % hull.length];
    const length = distance(p, q);
    const x = (q.y - p.y) / length, y = (p.x - q.x) / length;
    return { x, y, c: p.x * x + p.y * y };
  });
  return {
    covers(b: Box, gap: number) {
      if (b.x + b.w + gap < left || b.x - b.w - gap > right || b.y + b.h + gap < top || b.y - b.h - gap > bottom) return false;
      return !normals.some(n => b.x * n.x + b.y * n.y - b.w * Math.abs(n.x) - b.h * Math.abs(n.y) > n.c + gap);
    },
  };
}
const offsets: Point[] = [{ x: 0, y: 0 }];
for (let r = 3; r <= 240; r += 3) for (let i = 0; i < 96; i++) {
  offsets.push({ x: Math.round(r * Math.cos(i * Math.PI / 48)), y: Math.round(r * Math.sin(i * Math.PI / 48)) });
}

/** Compute once at art sync time, never during a pan. The boxes cover
 * the largest footprint of an inverse-scaled region name in map units. */
export function planLabels(sites: TerraSite[], metrics: Outline[]) {
  const outlines = sites.map(site => silhouette(metrics.find(m => m.key === site.key)!));
  const labels: Record<string, Pair> = {};
  const compact: string[] = [];
  const boxes: Box[] = [];
  const free = (b: Box, margin: number) =>
    !outlines.some(shape => shape.covers(b, margin)) &&
    !boxes.some(a => Math.abs(b.x - a.x) < b.w + a.w + margin && Math.abs(b.y - a.y) < b.h + a.h + margin);
  const choose = (preferred: Point, w: number, h: number, limit: number, margin: number, near?: Point) => {
    for (const offset of offsets) {
      if (Math.hypot(offset.x, offset.y) > limit + 1) break;
      const b = { x: Math.round(preferred.x + offset.x), y: Math.round(preferred.y + offset.y), w, h };
      if (near && distance(b, near) >= 54.9) continue;
      if (b.x > 37 && b.x < 1163 && free(b, margin)) {
        boxes.push(b);
        return b;
      }
    }
  };
  for (const { key, focus, localOnly } of sites) {
    if (localOnly || key === 'temple') continue;
    const p = names[key] ? point(names[key]) : { x: focus.x, y: focus.y + focus.radius + 15 };
    const [wide, narrow] = widths[key] ?? [106, 74];
    const scale = .9 * 1.82;
    let slot = choose(p, wide / (2 * scale), 14 / scale, 112, 1.5, focus);
    if (!slot) {
      compact.push(key);
      const half = narrow / (2 * scale);
      // Allow the compact label a narrower clear margin between tall
      // rooflines before moving it beyond its own neighbourhood.
      slot = choose(p, half, 7.5 / scale, 112, .5, focus) ??
        choose(p, half, 7.5 / scale, 112, .25, focus) ?? choose(focus, half, 7.5 / scale, 240, 1);
    }
    if (!slot) throw new Error('No clear label position for ' + key);
    labels[key] = pair(slot);
  }
  return { labels, compact };
}
