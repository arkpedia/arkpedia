import { peopleCenterY, type PeopleNetwork, type PeopleNode } from '@/lib/story/peopleNetwork';
import { isChapterSpeaker, type Connection } from '@/lib/story/storyConnections';
import type { Lens } from './usePeopleCamera';

type Point = { x: number; y: number };
type Frame = { width: number; height: number };
type Anchor = Point & { id: string; size: number; active: boolean; direct: boolean; contextual: boolean; direction?: number };
type Thread = Point & { a: Anchor; b: Anchor; count: number; direct: boolean; path: string };
type Box = Point & { w: number; h: number };
const overlaps = (box: Box, x: number, y: number, w: number, h: number) =>
  Math.abs(box.x - x) < box.w + w && Math.abs(box.y - y) < box.h + h;

/** This pass draws only what's in the lens. Portrait boxes and the actual
 * dialogue counts use screen pixels and never scale into one another. */
export function projectPeople(network: PeopleNetwork, links: Connection[], selected: string, lens: Lens, { width, height }: Frame) {
  const centerY = peopleCenterY({ width, height });
  const z = lens.zoom, x0 = width / 2 - lens.x * z, y0 = centerY - lens.y * z;
  const projected = (node: PeopleNode) => ({ x: x0 + node.x * z, y: y0 + node.y * z });
  const compact = width < 520 || height < 400;
  const overview = z < 1.04;
  const margin = compact ? 39 : 53;
  const top = height < 360 ? 32 : compact ? 74 : 88;
  const bottom = height - (height < 360 ? 53 : compact ? 103 : 110);
  const visible = new Map<string, Anchor>();
  const threads: Thread[] = [];
  const boxes: Box[] = [];
  const names = new Set<string>(), repeated = new Set<string>(), scoped = new Set<string>();
  for (const { speaker } of links) {
    if (names.has(speaker.name)) repeated.add(speaker.name);
    names.add(speaker.name);
  }
  for (const { speaker } of links) if (repeated.has(speaker.name) && isChapterSpeaker(speaker)) scoped.add(speaker.id);
  const excluded = (x: number, y: number, w: number, h: number) =>
    x < w || x > width - w || y < h || y > height - h
    || (y + h > height - 54 && x + w > width - 207)
    || (height >= 360 && y - h < 49 && x - w < 225)
    || (height < 360 && y - h < 42 && x - w < 46)
    || (height >= 360 && width > 520 && y + h > height - 55 && x - w < 400);
  const add = (node: PeopleNode, direct: boolean, pin = false) => {
    const active = node.id === selected;
    let { x, y } = projected(node);
    let direction: number | undefined;
    const center = visible.get(selected);
    if (pin && center && (x < margin || x > width - margin || y < top || y > bottom)) {
      const dx = x - center.x, dy = y - center.y;
      const ratio = Math.min(dx ? ((dx > 0 ? width - margin : margin) - center.x) / dx : Infinity,
        dy ? ((dy > 0 ? bottom : top) - center.y) / dy : Infinity);
      if (ratio <= 0) return;
      direction = Math.atan2(dy, dx);
      x = center.x + dx * ratio;
      y = center.y + dy * ratio;
    }
    // A vertically clipped first contact on a landscape phone would sit
    // on top of the subject. Use the side gutter and retain its bearing.
    if (height < 360 && pin && center && node.id === links[0]?.speaker.id
        && (direction !== undefined || excluded(x, y + 11, 37, 35))) {
      direction ??= Math.atan2(y - center.y, x - center.x);
      const offset = (x < center.x ? -1 : 1) * Math.max(124, Math.abs(x - center.x));
      x = Math.max(margin, Math.min(width - margin, center.x + offset));
      y = Math.max(66, Math.min(height - 98, y));
    }
    const size = overview ? (active ? 46 : compact ? 29 : 38) : active ? (compact ? 62 : 84) : direction !== undefined ? (compact ? 32 : 40)
      : direct ? (compact ? 42 : 56) : compact ? 32 : node.rank < 100 ? 46 : 38;
    const w = overview ? (compact ? active ? 32 : 28 : 42) : compact ? 37 : direction !== undefined ? 44 : 49;
    const h = size / 2 + (active ? 18 : 14);
    if (excluded(x, y + (active ? 13 : 11), w, h) || boxes.some(box => overlaps(box, x, y + (active ? 13 : 11), w + 2, h))) return;
    const contextual = !overview && scoped.has(node.id)
      && !excluded(x, y + 18, w, h + 7) && !boxes.some(box => overlaps(box, x, y + 18, w + 2, h + 7));
    visible.set(node.id, { id: node.id, x, y, size, active, direct, direction, contextual });
    boxes.push({ x, y: y + (contextual ? 18 : active ? 13 : 11), w, h: contextual ? h + 7 : h });
  };
  add(network.byId.get(selected)!, true);
  // At first focus, leave room for the selected speaker's strongest
  // exchanges. Expand the set of off-screen contacts as the reader zooms.
  const pins = z < 1 ? Math.ceil(z * 1.7) : Math.floor(3 * (z - 1));
  const limit = Math.min(links.length, Math.max(z > .75 ? 3 : 0, pins));
  // Protect the count on the strongest exchange before filling in the
  // rest of a dense cluster. This matters for a short, isolated scene.
  const center = visible.get(selected);
  let reserved = false;
  for (let i = 0; i < limit; i++) {
    const id = links[i].speaker.id;
    add(network.byId.get(id)!, true, true);
    const other = visible.get(id);
    if (i === 0 && center && other && Math.hypot(center.x - other.x, center.y - other.y) < 210) {
      boxes.push({ x: (center.x + other.x) / 2, y: (center.y + other.y) / 2, w: 38, h: 38 });
      reserved = true;
    }
  }
  // Several contacts can project onto the same phone edge. If fewer than
  // two of every three candidates fit, try the next eligible contacts on
  // the edge too. The selected speaker already occupies one visible slot.
  const target = compact && center ? 1 + Math.floor(pins * 2 / 3) : 0;
  for (let i = limit; i < links.length; i++) {
    const node = network.byId.get(links[i].speaker.id)!;
    if (node.minZoom <= z * 1.4) add(node, true, visible.size < target);
  }
  // Gradually fill the space between contacts with incidental neighbours.
  // The full-detail threshold and every underlying exchange are unchanged.
  const detail = Math.max(.94, Math.min(1.45, .45 + z / 8) * z);
  let revealed = 0;
  for (const node of network.nodes) {
    if (node.minZoom > detail) break;
    revealed++;
    if (!visible.has(node.id)) add(node, false);
  }

  // A gap at high magnification must leave a way back into the population.
  // As with a pinned contact, the arrow points to the real off-screen node.
  if (!visible.size && width >= 160 && height >= 150) {
    let nearest = network.nodes[0], best = Infinity;
    for (const node of network.nodes) {
      const gap = (lens.x - node.x) ** 2 + (lens.y - node.y) ** 2;
      if (gap < best) { nearest = node; best = gap; }
    }
    const point = projected(nearest);
    const dx = point.x - width / 2, dy = point.y - centerY;
    const k = Math.min(1, (width / 2 - 45) / (Math.abs(dx) || 1), Math.max(0, height / 2 - 105) / (Math.abs(dy) || 1));
    visible.set(nearest.id, { id: nearest.id, size: 32, active: nearest.id === selected,
      direct: false, contextual: false, x: width / 2 + dx * k, y: centerY + dy * k, direction: Math.atan2(dy, dx) });
  }

  // Keep labels on the exact connection. Bend only when the centre is
  // blocked, trying alternate sides before hiding a less important tie.
  const anchors = [...visible.values()];
  const connect = (a: Anchor | undefined, b: Anchor | undefined, count: number, direct: boolean) => {
    if (!a || !b || (!direct && (a.direction !== undefined || b.direction !== undefined))) return;
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    if (!direct && length > Math.max(250, width * .48) && count < 100) return;
    const w = count >= 100 ? 18 : 15;
    for (const bend of [0, -22, 22, -43, 43, -64, 64, -85, 85]) {
      const cx = (a.x + b.x) / 2 - 2 * dy * bend / length;
      const cy = (a.y + b.y) / 2 + 2 * dx * bend / length;
      // Reject a strand through an unrelated portrait: otherwise an
      // exchange between two neighbours can look like a third direct tie.
      let blocked = false;
      const steps = Math.ceil(length / 18);
      for (let i = 1; i < steps; i++) {
        const t = i / steps, k = 2 * t * (1 - t);
        const x = a.x + dx * t + k * (cx - (a.x + b.x) / 2);
        const y = a.y + dy * t + k * (cy - (a.y + b.y) / 2);
        if (anchors.some(other => other !== a && other !== b &&
          (other.x - x) ** 2 + (other.y - y) ** 2 < (other.size / 2 + 7) ** 2)
          || threads.some(tag => Math.abs(x - tag.x) < 18 && Math.abs(y - tag.y) < 13)) {
          blocked = true; break;
        }
      }
      if (blocked) continue;
      for (const t of [.5, .61, .39, .7, .3]) {
        const x = a.x + dx * t + 2 * t * (1 - t) * (cx - (a.x + b.x) / 2);
        const y = a.y + dy * t + 2 * t * (1 - t) * (cy - (a.y + b.y) / 2);
        if (excluded(x, y, w, 15) || boxes.some(box => overlaps(box, x, y, w, 15))) continue;
        boxes.push({ x, y, w: w + 4, h: 17 });
        threads.push({ x, y, a, b, count, direct, path: 'M' + a.x + ' ' + a.y + ' Q' + cx + ' ' + cy + ' ' + b.x + ' ' + b.y });
        return;
      }
    }
  };
  if (reserved) boxes.splice(2, 1);
  if (center) for (const { speaker, count } of links) connect(center, visible.get(speaker.id), count, true);
  let unlocked = 0;
  for (const edge of network.edges) {
    if (edge.minZoom > detail) continue;
    unlocked++;
    if (edge.a !== selected && edge.b !== selected && threads.length < visible.size) {
      connect(visible.get(edge.a), visible.get(edge.b), edge.count, false);
    }
  }
  return { nodes: anchors, threads, revealed, unlocked, x0, y0 };
}
