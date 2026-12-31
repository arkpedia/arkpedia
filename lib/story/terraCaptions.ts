import { TERRA_LANDMARKS, TERRA_SITES, terraYaw, type TerraSite } from './terraAtlas';
import type { Frame, Point } from './terraLayout';

// World-space gaps between authored rooflines. Center on the gap, or
// stay a fixed number of screen pixels from a roof as it magnifies.
// Width zero preserves the original pilot typography.
type Anchor = [x: number, y: number, min: number, width: number, ox?: number, oy?: number];
const originalAnchors: Record<string, Anchor> = {
  iberia: [637.81, 539.99, 1.7, 0, 0, 0],
  'abandoned-mine': [840, 122.98, 2, 0, 0, -18],
  'under-tides': [645, 666.57, 2, 0, 0, 18],
  'who-is-real': [937.31, 346.21, 2, 0, 0, 18],
  lungmen: [796.01, 295.96, 2.3, 0, 0, 0],
  'shangshu-inn': [895, 345.5, 2.2, 0, 0, 0],
  sui: [939.29, 244.2, 2.3, 0, 0, 0],
  'stultifera-navis': [599.89, 726.24, 2.3, 0, 0, 18],
  'dahuang-weir': [1001.96, 209.42, 3.1, 86],
  'forgotten-lighthouse': [562.31, 588.38, 2.8, 0, 0, 18],
  'district-five': [820.56, 183.03, 3, 0, 21, -42],
  'sky-mirror-pavilion': [1018.81, 260.99, 3.1, 0, 0, 0],
  'luo-park': [862.5, 163.5, 3.1, 0, 63, -18],
  'yishan-temple': [927.45, 291.63, 3.1, 0, 0, 18],
  'mangshan-market': [1056.6, 203.29, 3.4, 0, 0, 0],
  'sui-garden': [1027.31, 361.42, 3.7, 0, 0, 25],
  'yu-restaurant': [968.49, 301.71, 3.8, 0, 43.8, 25],
  'frost-rings': [836.18, 195.11, 3.9, 0, 0, 0],
  'sauin-lungmen': [887.97, 266.13, 3.9, 0, 0, 18],
  'lungmen-new-year': [854.81, 305.27, 4.2, 0, -32.4, 18],
  'no-sequel': [747.79, 253.3, 4.5, 0, 0, 0],
  sami: [306.81, 174.99, 1.95, 108],
  ursus: [630, 99, 1.95, 126],
  bolivar: [210, 239, 1.95, 66],
  'rim-billiton': [831.63, 513.98, 1.95, 136],
  temple: [378.63, 581.98, 1.95, 96],
  aegir: [666.81, 821.99, 1.95, 76],
  columbia: [272.8, 355.09, 2.2, 136],
  victoria: [543, 391, 2.72, 86],
  hillock: [475.99, 427.1, 2.4, 86],
  leithania: [625, 367, 2.4, 76],
  laterano: [666.81, 487.99, 2.4, 86],
  minos: [369.19, 465.01, 2.4, 136],
  'ideal-city': [427, 607, 2.4, 176],
  'catastrophe-avenue': [705, 100, 2.4, 108],
  'extinguished-flames': [798, 131, 2.4, 86],
  'long-spring': [225, 492, 2.4, 161],
  'galeria-krysztauowa': [165, 314, 2.4, 176],
  higashi: [1014.81, 134.99, 2.6, 66],
  'karlan-pass': [442, 375, 3.5, 76],
  'white-volcano': [524, 547, 2.6, 136],
  chernobog: [710.17, 222.33, 2.72, 66],
  sargon: [314, 465, 2.72, 146],
  siesta: [441.48, 544.34, 3.85, 66],
  darknights: [746, 321, 3.1, 76],
  kazimierz: [522.99, 228.1, 3.1, 76],
  siracusa: [709, 311, 3.1, 86],
  'rhine-lab': [326, 229, 3.1, 66],
  'caerula-arbor': [742.19, 724.01, 3.1, 146],
  wolumonde: [564, 330, 3.5, 146],
  'hortus-de-escapismo': [628.99, 479.1, 3.1, 76],
  'shrine-of-nurtury': [704.8, 537.09, 3.1, 86],
  mansfield: [360, 386, 3.1, 108],
  'nuova-volsinii': [757, 423, 3.1, 126],
  'crossing-cellar': [715.79, 436.3, 3.1, 66],
  'roka-lake': [960, 110, 3.1, 136],
  'command-tower': [674.81, 258.99, 3.1, 86],
  peterheim: [659.79, 173.2, 3.1, 108],
  katorga: [562, 129, 3.1, 108],
  zelgrad: [645, 30, 3.1, 161],
  'test-site-359': [397, 264, 3.1, 108],
  destroyer: [757, 95, 3.1, 146],
  'pinus-sylvestris': [455, 212, 3.1, 108],
  'propeller-paradise': [270.19, 219.01, 3.1, 126],
  'todays-kitchen': [742, 549, 3.1, 126],
  'wanderer-hamlet': [592, 240, 3.1, 136],
  'reefsteep-market': [299.81, 617.99, 3.1, 118],
  'crisscrossing-shadows': [773.79, 478.2, 3.1, 76],
  dewville: [495, 179, 3.1, 118],
  'sand-oasis': [232, 612, 3.1, 126],
  'azure-dream': [269.79, 575.3, 3.1, 96],
  'siesta-farewell': [471.81, 584.99, 3.1, 108],
  furnaceside: [855, 390, 3.1, 126],
  'castle-of-dreams': [405.99, 357.1, 3.1, 108],
  'babel-council': [810, 407, 3.1, 66],
  highbury: [490, 336, 3.1, 66],
  'blackflow-plantation': [216.81, 380.99, 3.1, 118],
  'wrankwood-studio': [329, 352, 3.1, 66],
  'sami-trail-supper': [375.19, 81.01, 3.1, 118],
  'joklumarkar-gate': [397, -23, 3.1, 176],
  'glasgow-gym': [548, 376, 3.1, 96],
  'green-spark': [403, 487, 3.1, 86],
  gaeil: [569.81, 526.99, 3.1, 96],
  'rhodes-landship': [732.63, 448.98, 3.1, 96],
  'vigilo-bridge': [677.99, 317.1, 3.1, 66],
  'lake-silberneherze': [387, 296, 3.5, 118],
  'core-city': [712.16, 287.32, 3.5, 76],
  'qualifiers-bar': [524, 339, 3.5, 76],
  'the-shard': [594.97, 359.31, 3.5, 96],
  kjerag: [431.61, 261.19, 3.1, 66],
  gastrell: [594.17, 442.22, 3.85, 96],
  'na-saoirsi': [512.16, 454.32, 4.4, 96],
  'spine-waystation': [619.97, 398.31, 4.4, 96],
  kazdel: [799, 363, 4.75, 126],
  westhaleg: [462.98, 378.21, 4.75, 66],
  zwillingsturme: [650, 415, 4.75, 108],
  'crimson-castle': [445.98, 441.21, 4.75, 108],
};

// Ground gaps move with the map. Pixel offsets and lettering stay upright.
export const CAPTION_ANCHORS: Record<string, Anchor> = Object.fromEntries(
  Object.entries(originalAnchors).map(([id, [u, v, ...layout]]) => {
    const { x, y } = terraYaw(u, v);
    return [id, [x, y, ...layout] as Anchor];
  }),
);

export interface Box { left: number; top: number; right: number; bottom: number }
export interface Slot extends Frame, Point { id: string; dx: number; dy: number; min: number; place?: Frame & { min: number; above: boolean } }

export function crossesBox(a: Box, b: Box) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

// Test the separating axes of the actual hull. In the tight alleys of
// Lungmen, conservative tile bounding boxes would discard usable corners.
export function coversModel(box: Box, { bounds: [left, top, right, bottom], outline }: TerraSite) {
  if (!crossesBox(box, { left, top, right, bottom })) return false;
  return outline.every(([x, y], i) => {
    const [u, v] = outline[(i + 1) % outline.length];
    const a = u > x ? box.bottom : box.top;
    const b = v > y ? box.left : box.right;
    return (u - x) * (a - y) >= (v - y) * (b - x);
  });
}

// Reserve the envelope from the first eligible zoom through to the
// anchor. A title can only shrink inside it in world space, so nearby
// labels never trade places between zoom steps or during a pan.
export function planCaptions(sizes: Map<string, Frame>, pins: (Point & Frame)[], details = new Map<string, Frame>()) {
  const planned: Slot[] = [];
  const reserved: Box[] = [];
  function fit(slot: Slot, width: number, height: number, offset: number, min: number, ignore = -1) {
    const { x, y, dx, dy, id } = slot;
    const ox = dx + slot.width / 2;
    const oy = dy + slot.height / 2 + offset;
    for (let step = 0; min + step / 10 <= 7.5; step++) {
      const k = min + step / 10;
      const box = {
        left: x + (Math.min(ox - width / 2, 0) - 2) / k, top: y + (Math.min(oy - height / 2, 0) - 2) / k,
        right: x + (Math.max(ox + width / 2, 0) + 2) / k, bottom: y + (Math.max(oy + height / 2, 0) + 2) / k,
      };
      if (reserved.some((b, i) => i !== ignore && crossesBox(box, b)) || pins.some(p => crossesBox(box, {
        left: p.x - (p.width / 2 + 3) / k, top: p.y - (p.height / 2 + 3) / k,
        right: p.x + (p.width / 2 + 3) / k, bottom: p.y + (p.height / 2 + 3) / k,
      }))) continue;
      // Pilot offsets start on the model edge. Their ink remains outside
      // its hull, though their padded envelope includes the anchor itself.
      if (TERRA_SITES.some(site => (site.key !== id || !CAPTION_ANCHORS[id][5]) && coversModel(box, site))) continue;
      reserved.push(box);
      return k;
    }
  }
  for (const [id, [x, y, min, , ox = 0, oy = 0]] of Object.entries(CAPTION_ANCHORS)) {
    const size = sizes.get(id);
    if (!size) continue;
    const slot = { id, x, y, min, ...size, dx: ox - size.width / 2, dy: oy - size.height / 2 };
    const zoom = fit(slot, slot.width, slot.height, 0, min);
    if (zoom) planned.push({ ...slot, min: zoom });
  }
  // Secondary place names take only the space left over after all stories.
  for (const [i, slot] of planned.entries()) {
    const detail = details.get(slot.id);
    if (!detail) continue;
    const above = slot.y < TERRA_LANDMARKS[slot.id].focus.y;
    const offset = (above ? -1 : 1) * ((slot.height + detail.height) / 2 + 1);
    const min = fit(slot, detail.width, detail.height, offset, Math.max(slot.min + .35, 3.5), i);
    if (min) slot.place = { ...detail, min, above };
  }
  return planned;
}
