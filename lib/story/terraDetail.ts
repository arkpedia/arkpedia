import { closeEffect, TERRA_LANDMARKS, TERRA_SITES, type TerraSite } from './terraAtlas';
import type { TerraSettings } from './terraSettings';
import type { Frame, Point } from './terraLayout';

export interface Camera extends Point { scale: number }
export interface Tile { id: string; level: 'medium' | 'full' }
export interface Layer extends Tile { state: 'loading' | 'ready' | 'failed' }

// Hysteresis keeps local models stable when a gesture crosses the threshold.
export const localZoom = (zoom: number, open: boolean) => zoom >= (open ? 1.82 : 2.05);

export function intersects(frame: Frame, center: Point, magnification: number, camera: Camera,
  point: Point, radius = 0, halfHeight = radius) {
  const scale = magnification * camera.scale;
  return Math.abs((point.x - center.x) * scale + camera.x) < frame.width / 2 + radius * scale &&
    Math.abs((point.y - center.y) * scale + camera.y) < frame.height / 2 + halfHeight * scale;
}

type DetailCue = 'glint' | 'flicker' | 'scan' | 'dust' | 'signal';
type Accent = TerraSite['effects'][number] & { cascade?: boolean; secondPuff?: boolean; cue?: DetailCue };

// Use the existing projected light and mist anchors in terraSites.json.
// At close range a reflection can cross a screen, a lamp can flicker,
// etc. Replacing a pulse costs no additional layer. Indices refer to
// the producer's effect order, before secondary puffs and water strips.
const detailCues: Record<string, Record<number, DetailCue>> = {
  'stultifera-navis': { 1: 'flicker' },
  kazimierz: { 0: 'scan', 1: 'scan' }, // stadium floodlights
  leithania: { 1: 'glint' },
  sui: { 1: 'dust' },
  laterano: { 0: 'glint' },
  temple: { 0: 'flicker', 1: 'flicker' },
  iberia: { 0: 'dust' },
  'rhine-lab': { 0: 'glint' },
  'hortus-de-escapismo': { 0: 'glint' },
  mansfield: { 0: 'signal', 1: 'signal', 2: 'signal' },
  'crossing-cellar': { 0: 'flicker' },
  'yishan-temple': { 0: 'flicker', 1: 'dust' },
  'lungmen-new-year': { 2: 'scan' },
  'sauin-lungmen': { 1: 'scan', 2: 'glint' },
  'qualifiers-bar': { 0: 'scan', 1: 'scan' },
  zelgrad: { 0: 'glint' },
  'test-site-359': { 0: 'signal', 1: 'signal', 3: 'glint' },
  'pinus-sylvestris': { 0: 'scan', 1: 'scan' },
  'reefsteep-market': { 0: 'flicker', 1: 'flicker', 2: 'flicker' },
  'crisscrossing-shadows': { 1: 'flicker', 2: 'flicker' },
  dewville: { 0: 'glint' }, // brass lock on the buried chest
  'no-sequel': { 0: 'glint' },
  'crimson-castle': { 0: 'glint' }, // sword hilt
  hillock: { 0: 'flicker', 2: 'dust' },
  'blackflow-plantation': { 0: 'scan' },
  'wrankwood-studio': { 3: 'scan' },
  'glasgow-gym': { 1: 'scan' },
  'spine-waystation': { 0: 'scan', 1: 'scan' },
  'the-shard': { 0: 'glint' },
  'green-spark': { 0: 'flicker' },
  westhaleg: { 0: 'glint' },
  'vigilo-bridge': { 0: 'scan', 1: 'scan' },
};

// Secondary fallback lights and water use model-space offsets from the
// producer's nearest marker. The front view foreshortens depth but keeps height vertical.
function projected(anchor: Point, scale: number, u: number, v: number, h: number) {
  return {
    x: anchor.x + scale * u,
    y: anchor.y + scale * (.75 * v - h),
  };
}

function accentsFor(site: TerraSite) {
  const extra: Accent[] = [];
  const k = .875;
  if (site.key === 'laterano') {
    // The reflecting pool is centred at (3.47, 11.32, .64), below the door.
    const pool = projected(site.effects[1], k * 1.13, 3.47, 11.32 - 5.87, .64 - 4.34);
    extra.push({ kind: 'water', ...pool, width: k * 16, height: k * 2.45, angle: 0, color: '#e7ffff' });
  } else if (site.key === 'kjerag') {
    const roof = site.effects[0];
    extra.push({ kind: 'snow', x: roof.x, y: roof.y, width: k * 34, height: k * 28, angle: 0, color: '#f5fbff' });
  } else if (site.key === 'crimson-castle') {
    // Each bank of candles is forward of the hilt and lower on the stage.
    for (const side of [-1, 1]) extra.push({
      kind: 'glow', cue: 'flicker', ...projected(site.effects[0], k * .97, side * 10, 6.3 - 2.17, 2.5 - 9),
      width: k * 4.2, height: k * 5.3, angle: 0, color: '#ffc471',
    });
  }
  const base: Accent[] = site.effects.map((effect, index) => {
    const cue = detailCues[site.key]?.[index];
    if (cue) return { ...effect, cue };
    if (effect.kind === 'steam') extra.push({ ...effect, secondPuff: true });
    if (effect.kind !== 'water') return effect;
    const strip = (dx: number, dy: number, width: number, height: number, angle: number) => ({
      ...effect, x: effect.x + dx * k, y: effect.y + dy * k, width, height: height * k, angle, cascade: true,
    });
    if (site.key === 'sami') {
      // Follow the centre line from the upper branches to the pool.
      const point = (u: number, v: number, h: number) => projected(effect, k * 1.01, u - .87, v - .27, h - 7.01);
      const stream = (a: Point, b: Point, width: number) => ({
        ...effect, cascade: true, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, width: k * width,
        height: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(a.x - b.x, b.y - a.y) * 180 / Math.PI,
      });
      const a = point(-3.11, -3.33, 22.1), b = point(-3, -2.7, 16.3), c = point(-2.15, -1.71, 14.3);
      const d = point(.7, -.73, 12.2), e = point(.6, 1.4, .94);
      extra.push(stream(a, b, 1.78), stream(b, c, 1.19), stream(c, d, 1.24));
      return stream(d, e, 1.76);
    }
    if (site.key === 'under-tides') {
      // The right-hand chute disappears behind the foreground cliff.
      if (effect.height < 2 * k) return strip(0, -.32, effect.width, 1.85, 0);
      if (index === 2) return strip(0, -5.04, effect.width, 2.31, 0);
      return strip(-.08, -.42, effect.width * 1.19, 11, 0);
    }
    if (site.key === 'ideal-city') {
      // The cutaway scales the entire resort, including the waterfall.
      // Its visible strands run from z=27.77 to z=8.44 above the lake floor.
      const scale = effect.height / 14.82;
      return { ...effect, cascade: true, y: effect.y + .875 * scale, height: 16.55 * scale };
    }
    if (site.key === 'dahuang-weir') {
      // The lock runs down the model's depth axis, from (-3.8, 3.39) to (2.2, .96).
      const midpoint = projected(effect, k * 1.11, 0, -.8 - 7.32, 2.175 - 1.03);
      extra.push({ ...effect, ...midpoint, width: k * 3.95, height: k * 6.48, angle: 0, cascade: true });
    }
    return effect;
  });
  return [...base, ...extra];
}

export const LANDMARK_ACCENTS: Record<string, Accent[]> = Object.fromEntries(TERRA_SITES.map(site => [site.key, accentsFor(site)]));

// Pick one accent per world settlement. Long falls and pairs of chimneys
// read clearly at fit scale even though their painted area is small.
const accents = TERRA_SITES.filter(site => !site.localOnly && site.effects.length).map(site => {
  const weight = (i: number) => {
    const { kind, width, height, cascade } = LANDMARK_ACCENTS[site.key][i];
    if (closeEffect(kind)) return 0;
    if (cascade || (kind === 'steam' && site.effects.filter(item => item.kind === kind).length > 1)) return height * height * 2;
    return width * height * (kind === 'steam' ? .71 : 1);
  };
  const index = site.effects.reduce((best, _, i) => weight(i) > weight(best) ? i : best, 0);
  return { key: site.key + ':' + index, point: site.effects[index], size: weight(index) };
}).filter(accent => accent.size > 0).sort((a, b) => b.size - a.size);

export function overviewEffects(frame: Frame, center: Point, magnification: number, camera: Camera) {
  const chosen: typeof accents = [];
  for (const accent of accents) {
    const { point } = accent;
    if (!intersects(frame, center, magnification, camera, point)) continue;
    if (chosen.some(({ point: p }) => Math.hypot(point.x - p.x, point.y - p.y) * magnification * camera.scale < 113)) continue;
    chosen.push(accent);
    if (chosen.length === 5) break;
  }
  return chosen.map(a => a.key);
}

/** Exact visible silhouettes for both hit targets and uncapped detail.
 * The atlas contains the world cities at every zoom. Story-only models
 * appear at regional zoom or when selected, never as route neighbors. */
export function visibleLandmarks(frame: Frame, center: Point, magnification: number, camera: Camera,
  regional: boolean, selected?: string) {
  return TERRA_SITES.filter(site => {
    if (site.localOnly && !(regional || selected === site.key)) return false;
    const [left, top, right, bottom] = site.bounds;
    return intersects(frame, center, magnification, camera, { x: (left + right) / 2, y: (top + bottom) / 2 },
      (right - left) / 2, (bottom - top) / 2);
  }).map(site => site.key);
}

export function fullTiles(ids: string[], selected?: string): Tile[] {
  // Decode the selection first even when a long row of nearby cities
  // needs refinement. The decode queue limits concurrent work, not reach.
  const order = selected && ids.includes(selected) ? [selected, ...ids.filter(id => id !== selected)] : ids;
  return order.map(id => ({ id, level: 'full' }));
}

/** Project the actual model silhouettes, including a sliver at the viewport
 * edge. Reserve a small outgoing margin so panning across a boundary does
 * not repeatedly fetch the same tile. The atlas alone covers initial fit. */
export function visibleTiles(frame: Frame, center: Point, magnification: number, camera: Camera,
  previous: Tile[], pixelRatio: number, limited: boolean, local = localZoom(camera.scale, previous.some(t => TERRA_LANDMARKS[t.id]?.localOnly)),
  shared = false, selected?: string, quality: Exclude<TerraSettings['quality'], 'ultra'> = 'auto'): Tile[] {
  const high = quality === 'high';
  const zoom = camera.scale;
  if (!selected && zoom < (previous.length ? 1.58 : 1.9)) return [];
  const scale = magnification * zoom;
  const density = scale * Math.min(1.5, pixelRatio);
  const candidates = TERRA_SITES.flatMap(({ key: id, focus, size, localOnly }) => {
    // The route camera already magnifies the relief at zoom 1. Always
    // reserve its selected tile, and sharpen the cities baked into the
    // background without introducing unrelated story-only miniatures.
    if (id === selected) return [{ id, size, distance: -1, localOnly, full: true, priority: -1 }];
    if (selected ? localOnly || density < 2.4 : localOnly && !local) return [];
    const dx = Math.abs((focus.x - center.x) * scale + camera.x);
    const dy = Math.abs((focus.y - center.y) * scale + camera.y);
    const edge = Math.max(dx - frame.width / 2, dy - frame.height / 2) - focus.radius * scale;
    const was = previous.find(tile => tile.id === id);
    const overscan = 6;
    if (edge > (was ? 64 : overscan)) return [];
    const distance = Math.hypot(dx, dy);
    const full = quality !== 'low' && density >= (was?.level === 'full' ? 4 : 4.8) * (high ? .7 : 1);
    // The sheet supplies 3 pixels per map unit. Once that would blur,
    // upgrade visible buildings even at the far edge of a phone screen.
    if (limited && shared && localOnly && density < (was ? 2.5 : 3)) return [];
    const outside = edge > 0 ? 10000 : 0;
    // Visible sites outrank offscreen retainers. For a crowded view prefer
    // whole silhouettes to clipped slivers, and resist swapping resolution
    // at each small movement when the screen is already full of detail.
    // A wider hex can move the measured centre by a pixel or two.
    // Apply the same overscan before demoting a half-visible city.
    const clipped = dx > frame.width / 2 + overscan || dy > frame.height / 2 + overscan;
    const priority = outside + (clipped ? 2000 : 0) + Math.max(0, distance - (was?.level === 'full' ? 64 : 0));
    return [{ id, size, distance: distance + outside, localOnly, full, priority }];
  });
  const limit = selected ? (limited ? 4 : 7) : limited ? 12 : high ? 28 : 20;
  // With no sheet, prioritise local art over prepainted cities. Measure
  // distance to the nearest visible edge so a broad city near the camera
  // still sharpens alongside its neighbours.
  const rank = (item: typeof candidates[number]) => shared ? item.priority / item.size
    : item.priority - TERRA_LANDMARKS[item.id].focus.radius * scale + (!item.localOnly && item.distance > 135 ? 130 : 0);
  const chosen = candidates.sort((a, b) => rank(a) - rank(b)).slice(0, limit);
  // One 1152px image costs four 576px images. Reuse the spare capacity
  // of a sparse viewport for full tiles. High allows 56 units (~71 MiB).
  const fullSlots = Math.floor(((limited ? 21 : high ? 56 : 38) - chosen.length) / 3);
  const promote = chosen.filter(t => t.full)
    .sort((a, b) => a.priority / a.size - b.priority / b.size).slice(0, fullSlots);
  return chosen.sort((a, b) => a.distance - b.distance)
    .map(tile => ({ id: tile.id, level: promote.includes(tile) ? 'full' : 'medium' }));
}

// Each 200-unit cell of the native raster has a four-unit apron with
// feathered edges. Reuse the tile queue, with a separate two-image budget.
export const GROUND_SPAN = 208;
export const GROUND = Array.from({ length: 30 }, (_, i) => {
  const col = i % 6, row = Math.floor(i / 6);
  return { id: col + '-' + row, x: 100 + 200 * col, y: 200 * row };
});

export function visibleGround(frame: Frame, center: Point, magnification: number, camera: Camera,
  previous: Tile[], limited: boolean, world: boolean): Tile[] {
  const scale = magnification * camera.scale;
  const threshold = frame.width <= 700 ? 2.1 : 2.85;
  if (limited || (world && !localZoom(camera.scale, previous.length > 0)) ||
    scale < threshold - (previous.length ? .28 : 0)) return [];
  const candidates = GROUND.flatMap(({ id, x, y }) => {
    const dx = Math.abs((x - center.x) * scale + camera.x), dy = Math.abs((y - center.y) * scale + camera.y);
    const edge = Math.max(dx - frame.width / 2, dy - frame.height / 2) - GROUND_SPAN * scale / 2;
    const keep = previous.some(tile => tile.id === id);
    if (edge > (keep ? 48 : 0)) return [];
    return [{ id, distance: Math.hypot(dx, dy) + (edge > 0 ? 10000 : keep ? -36 : 0) }];
  });
  return candidates.sort((a, b) => a.distance - b.distance).slice(0, 6).map(({ id }) => ({ id, level: 'full' }));
}

/** Retain the rendered level during a promotion or a failed replacement.
 * Admit more images only as decode slots free up. */
export function reconcileLayers(current: Layer[], targets: Tile[], limit: number): Layer[] {
  const keep = current.filter(layer => {
    const target = targets.find(t => t.id === layer.id);
    if (!target) return false;
    if (target.level === layer.level) return true;
    return layer.state === 'ready' && !current.some(t =>
      t.id === target.id && t.level === target.level && t.state === 'ready');
  });
  let slots = limit - keep.filter(t => t.state === 'loading').length;
  for (const target of targets) {
    if (slots <= 0) break;
    if (keep.some(t => t.id === target.id && t.level === target.level)) continue;
    keep.push({ ...target, state: 'loading' });
    slots--;
  }
  return keep;
}
