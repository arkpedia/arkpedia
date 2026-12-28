import { digit } from './visionEnergy';
import type { Frame } from './mapCapture';
import type { FloorDraft } from './floorDraft';
import type { InventoryHit } from './visionInventory';

// Only reconcile a short list when the independent HUD count agrees.
// A clipped row, scroll, animation or unmatched icon remains additive.
function footerCount({ width, data }: Frame, centre: number) {
  const pixels = [];
  for (let y = 496; y <= 514; y++) for (let x = centre - 12; x <= centre + 12; x++) {
    const p = y * width + x;
    if (Math.min(data[4 * p], data[4 * p + 1], data[4 * p + 2]) > 175) pixels.push(p);
  }
  if (!pixels.length) return;
  const xs = pixels.map(p => p % width);
  const left = Math.min(...xs), w = Math.max(...xs) - left + 1;
  const top = Math.floor(pixels[0] / width);
  const h = Math.floor(pixels[pixels.length - 1] / width) - top + 1;
  if (h < 10 || h > 16 || w > 11 || w < 3 || Math.abs(left + w / 2 - centre) > 2) return;
  if (w <= 5 && pixels.length >= 18) return 1;
  return digit(pixels, width, left, top, w, h);
}

// The open Operator drawer dims its count behind the Hide control.
// Split separate digits so a cropped page of eight cannot stand for 18.
export function operatorCount({ width, height, data }: Frame) {
  if (height !== 540 || width !== 960) return;
  let left = 0;
  const digits: number[] = [];
  let points: number[] = [];
  for (let x = 771; x <= 801; x++) {
    const before = points.length;
    for (let y = 501; y <= 523; y++) {
      const p = y * width + x;
      const value = Math.min(data[p * 4], data[p * 4 + 1], data[p * 4 + 2]);
      if (value > 65) return;
      if (value >= 33) points.push(p);
    }
    if (!before && points.length) left = x;
    if (!before || before !== points.length) continue;
    const rows = points.map(p => Math.floor(p / width));
    const top = Math.min(...rows), h = Math.max(...rows) - top + 1, w = x - left;
    if (h < 12 || h > 17 || w < 3 || w > 12 || left === 771 || digits.length > 1) return;
    const value = digit(points, width, left, top, w, h);
    if (value === undefined) return;
    digits.push(value);
    points = [];
  }
  if (points.length || !digits[0] || Math.abs(left - (digits.length === 1 ? 781 : 787)) > 4) return;
  return Number(digits.join(''));
}

export type RosterPage = { total?: number; visible: string[]; confirmed: string[] };

// Only retain identities seen twice during one continuous drawer visit.
// A full page or a series of overlapping pages can verify the total.
export function scanRoster(total: number | undefined, team: InventoryHit[], held: string[], prior?: RosterPage) {
  const visible = team.map(hit => hit.id);
  const same = total && prior?.total === total ? prior : undefined;
  const confirmed = new Set(same?.confirmed);
  for (const id of visible) if (same?.visible.includes(id)) confirmed.add(id);
  const hits: InventoryHit[] = team.map(hit => ({ ...hit, ownedView: true }));
  if (total && confirmed.size === total && visible.length && visible.every(id => confirmed.has(id))) {
    for (const id of held) if (!confirmed.has(id)) hits.push({ kind: 'operator', id, ownedView: true, removed: true });
  }
  return { hits, page: { total, visible, confirmed: [...confirmed] } };
}

function occupiedSlots(frame: Frame) {
  return slotCounts(frame).slots;
}

function slotCounts({ data, width }: Frame) {
  let slots = 0, blue = 0;
  for (const x of [82, 104, 127, 149]) for (const y of [328, 349, 370]) {
    if (x === 149 && y !== 328) continue;
    const i = (y * width + x) * 4;
    if (Math.max(data[i], data[i + 1], data[i + 2]) < 110) continue;
    slots++;
    const k = i - 5 * 4;
    if (data[k + 2] > 130 && data[k + 2] > data[k + 1] + 30) blue++;
  }
  return { slots, blue };
}

function allParts(frame: Frame, hits: InventoryHit[]) {
  const { slots, blue } = slotCounts(frame);
  const { width, data } = frame;
  // Unscrolled inventory, include the last partially visible column. Check both the
  // lit indicator lights and the category symbols on the cards.
  let cards = 0;
  for (const x of [256, 548, 839]) for (const y of [114, 223, 332]) {
    let white = 0;
    for (let u = x - 10; u <= x + 10; u++) for (let v = y - 10; v <= y + 10; v++) {
      const i = (v * width + u) * 4;
      if (Math.min(data[i], data[i + 1], data[i + 2]) > 180) white++;
    }
    if (white > 25) cards++;
  }
  return slots > 0 && slots === cards && blue === hits.reduce((n, hit) => n + (hit.material ? 0 : hit.copies ?? 1), 0);
}

export function reconcileView(frame: Frame, kind: InventoryHit['kind'], hits: InventoryHit[], held: string[]) {
  if (frame.height !== 540 || frame.width !== 960) return hits;
  const full = kind === 'movement' ? allParts(frame, hits) :
    kind === 'collectible' && hits.length > 0 && hits.length <= 6 && !hits.some(hit => hit.similar) && footerCount(frame, 121) === hits.length;
  const partial = kind === 'movement' && (!full ||
    hits.reduce((n, hit) => n + (hit.copies ?? 1), 0) !== occupiedSlots(frame));
  const result: InventoryHit[] = hits.map(hit => ({ ...hit, ownedView: true, ...(partial && { partial: true }) }));
  if (full && !partial) for (const id of held) {
    if (hits.some(hit => hit.id === id || hit.variants?.includes(id))) continue;
    if (/^rogue_6_scrap_[GP]_/.test(id)) {
      result.push({ kind, id, material: true, copies: 0, ownedView: true, removed: true });
    } else result.push({ kind, id, ownedView: true, removed: true, ...(kind === 'movement' && { charges: 0 }) });
  }
  return result;
}

export function heldParts(draft: FloorDraft, materials?: Record<string, number>) {
  return [...Object.keys(materials ?? {}), ...Object.keys(draft.uses).filter(id => draft.uses[id] > 0), ...draft.unknownUses ?? []];
}
