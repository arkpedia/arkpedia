import type { TerraArc, TerraEdge, TerraNode } from './terraGraph';

export interface Point { x: number; y: number }
export interface StoryPoint extends Point { node: TerraNode }
export interface Frame { width: number; height: number }

// A phone needs room for the previous branch and the selected model
// after the site navigation and Story toolbar take their rows.
export function storyDetailScale({ width, height }: Frame) {
  return width < 560 ? Math.min(1, width / 412, Math.max(.9, height / 660))
    : Math.min(1, Math.max(.78, (height - 24) / 508));
}

/** Use the original picture centres so parallel branches retain their own lanes.
 * On a phone the reading axis runs down the longer side of the display. */
export function storyline(arc: TerraArc, active: TerraNode, compact: boolean, all: TerraNode[], edges: TerraEdge[], frame: Frame) {
  const width = compact ? 98 : 132;
  const height = compact ? 100 : 120;
  const dx = compact ? 152 : 188;
  const dy = compact ? 140 : 168;
  const board = arc.nodes.filter(node => !node.manga);
  const start = board[0];
  const end = Math.max(-dx, ...board.map(node => (node.x + node.width / 2 - start.x - start.width / 2) / 450 * dx));
  const points: StoryPoint[] = [];
  const along = compact ? 'y' : 'x';
  const across = compact ? 'x' : 'y';
  // Wide banners on the board take less vertical space than a story card.
  // Leave a full arrow's length between them and the neighbouring row.
  const clear = (a: Point, b: Point) => Math.abs(a.x - b.x) >= width + 34 || Math.abs(a.y - b.y) >= height + 34;
  let extra = 0;
  for (const node of arc.nodes) {
    const u = node.manga ? end + dx * ++extra : (node.x + node.width / 2 - start.x - start.width / 2) / 450 * dx;
    const v = node.manga ? 0 : (node.y + node.height / 2 - start.y - start.height / 2) / 540 * dy;
    const point = { node, x: compact ? v : u, y: compact ? u : v };
    for (const other of points) {
      if (clear(point, other)) continue;
      const axis = Math.abs(point.x - other.x) > Math.abs(point.y - other.y) ? 'x' : 'y';
      const distance = (axis === 'x' ? width : height) + 34;
      point[axis] = other[axis] + (point[axis] < other[axis] ? -distance : distance);
    }
    points.push(point);
  }
  const current = points.find(p => p.node === active)!;

  // Attach exits to the active cover's own lane. Centring on the whole
  // frame can place an exit behind a different branch of the story.
  for (const edge of edges) {
    const next = edge.from === active.id;
    if (!next && edge.to !== active.id) continue;
    const target = all.find(node => node.id === (next ? edge.to : edge.from));
    if (!target || points.some(point => point.node === target)) continue;
    const sign = next ? 1 : -1;
    const exit = { ...current, node: target };
    for (let i = 0; ; i++) {
      exit[along] = current[along] + sign * dx * (i < 3 ? 1 : 0);
      exit[across] = current[across] + dy * ([0, -1, 1, -1, 1][i] ?? i - 3);
      if (points.every(p => clear(exit, p))) break;
    }
    points.push(exit);
  }

  // Show neighbouring covers where space permits. On a short viewport or
  // narrow branch, protect the selected cover and its focus ring first.
  const related = points.filter(p => p === current || edges.some(edge =>
    (edge.from === active.id && edge.to === p.node.id) || (edge.to === active.id && edge.from === p.node.id)));
  const focus = (axis: 'x' | 'y', size: number, viewport: number) => {
    const coords = points.map(point => point[axis]);
    const low = Math.min(...coords), high = Math.max(...coords);
    // Reserve the active lane, then expose as many complete neighbours as
    // the long axis permits. Opening on the first story no longer wastes the
    // left half of a wide screen, or the upper half of a tall one.
    const steps = Math.max(2, Math.floor((viewport - size - 110) / dx));
    const inset = Math.min(axis === along ? steps * dx / 2 : dy, (high - low) / 2);
    let preferred = Math.max(low + inset, Math.min(high - inset, current[axis]));
    // Keep the whole path in view when there's room, including a long
    // diagonal's destination beyond the next chapter.
    const reach = (viewport - size) / 2 - 16;
    const linked = related.map(point => point[axis]);
    const near = Math.max(...linked) - reach, far = Math.min(...linked) + reach;
    if (near <= far) preferred = Math.max(near, Math.min(preferred, far));
    const room = Math.max(0, (viewport - size) / 2 - 64);
    return Math.max(current[axis] - room, Math.min(preferred, current[axis] + room));
  };
  const center = { x: focus('x', width, frame.width), y: focus('y', height, frame.height) };
  // When the picker and the zoom bar leave too little height between
  // them, keep the cover below the picker and to the left of mobile zoom.
  if (frame.height < height + 128) {
    if (compact) {
      center.y = current.y + (frame.height - height) / 2 - Math.min(64, frame.height - height - 8);
      center.x = Math.max(center.x, current.x - (frame.width - width) / 2 + 156);
    } else {
      center.x = Math.min(center.x, current.x + (frame.width - width) / 2 - 280);
    }
  }
  const segments: [Point, Point][] = [];
  const byId = new Map(points.map(p => [p.node.id, p]));
  for (const edge of edges) {
    const a = byId.get(edge.from), b = byId.get(edge.to);
    if (!a || !b) continue;
    const line = vertices(a, b, { points, width, height });
    if (line) for (let i = 1; i < line.length; i++) segments.push([line[i - 1], line[i]]);
  }
  return { points, center, current, related, width, height, segments };
}

// The two intervals along the segment must overlap for it to cross a box.
export function crosses(from: Point, to: Point, point: Point, halfW: number, halfH: number) {
  let start = 0, end = 1;
  for (const axis of ['x', 'y'] as const) {
    const gap = point[axis] - from[axis], delta = to[axis] - from[axis];
    const radius = axis === 'x' ? halfW : halfH;
    if (!delta) {
      if (Math.abs(gap) > radius) return false;
    } else {
      start = Math.max(start, gap / delta - radius / Math.abs(delta));
      end = Math.min(end, gap / delta + radius / Math.abs(delta));
    }
  }
  return start <= end;
}

/** Trim to the cover edges and leave space for the selection ring. If an
 * intervening story blocks a straight route, bend through the open lane. */
function vertices(a: Point, b: Point, layout: Frame & { points?: Point[] }) {
  const halfW = layout.width / 2, halfH = layout.height / 2;
  if (Math.abs(b.x - a.x) <= layout.width + 12 && Math.abs(b.y - a.y) <= layout.height + 12) return null;
  const trim = (from: Point, to: Point) => {
    const dx = to.x - from.x, dy = to.y - from.y;
    const margin = Math.min((halfW + 6) / Math.abs(dx), (halfH + 6) / Math.abs(dy));
    return { x: from.x + dx * margin, y: from.y + dy * margin };
  };
  const blocked = (from: Point, to: Point) => layout.points?.some(point =>
    point !== a && point !== b && crosses(from, to, point, halfW + 10, halfH + 10));
  if (blocked(a, b)) {
    for (const bend of [{ x: b.x, y: a.y }, { x: a.x, y: b.y }]) {
      if (blocked(a, bend) || blocked(bend, b)) continue;
      return [trim(a, bend), bend, trim(b, bend)];
    }
  }
  return [trim(a, b), trim(b, a)];
}

// The SVG marker anchors at its rear notch. The shaft, dark outline and
// animated trace must all end there, not under the narrowing point.
export const ROUTE_ARROW = { notch: 6, tip: 18 } as const;

export function connector(a: Point, b: Point, layout: Frame & { points?: Point[] }, directed = false) {
  const path = vertices(a, b, layout);
  if (path && directed) {
    const start = path[path.length - 2];
    const dx = b.x - start.x, dy = b.y - start.y;
    const length = Math.hypot(dx, dy);
    // Trim along the final leg only, including on elbow routes. Eleven
    // units outside the cover clears the six-unit keyboard focus ring.
    const clearance = Math.min((layout.width / 2 + 11) / Math.abs(dx), (layout.height / 2 + 11) / Math.abs(dy));
    const back = clearance + (ROUTE_ARROW.tip - ROUTE_ARROW.notch) / length;
    path[path.length - 1] = { x: b.x - dx * back, y: b.y - dy * back };
  }
  return path && 'M' + path.map(p => `${p.x},${p.y}`).join('L');
}

/** Look for open space between the actual covers, then move the route and
 * landmark together. The picture, caption and connected paths must fit at
 * once. Coordinates here are in screen pixels relative to the map centre. */
export function focusLandmark(frame: Frame, layout: ReturnType<typeof storyline>, scale: number, compact: boolean, place = '') {
  const multi = place === 'walk-in-the-dust' || place === 'chernobog-lungmen';
  const long = ['rhodes-island', 'castle-of-dreams', 'ursus-yan-border'].includes(place);
  const captionWidth = compact ? 156 : multi ? 268 : long ? 212 : 188;
  const captionHeight = compact ? multi ? 54 : 40 : 48;
  const { width, height } = frame;
  const preferred = compact ? Math.min(114, width * .24, height * .26) : Math.min(152, height * .213, width * .185);
  const project = (p: Point) => ({ x: (p.x - layout.center.x) * scale, y: (p.y - layout.center.y) * scale });
  const covers = layout.points.map(project);
  const active = covers[layout.points.indexOf(layout.current)];
  const halfW = layout.width * scale / 2, halfH = layout.height * scale / 2;
  const routes = layout.segments.map(([a, b]) => [project(a), project(b)]);
  const w = width / 2, h = height / 2;
  const zoomLeft = w - (width <= 520 || height < 360 ? 148 : 68);
  const zoomTop = width > 440 && width <= 885 && height < 330 ? h : h - (width <= 520 ? 58 : 144);
  const zoom = (right: number, bottom: number) => right > zoomLeft && bottom > zoomTop;
  const visible = covers.filter(p => Math.abs(p.x) + halfW <= w && Math.abs(p.y) + halfH <= h);
  const linked = layout.related.map(p => covers[layout.points.indexOf(p)]).filter(p => visible.includes(p));
  let best: { x: number; y: number; radius: number; horizontal: boolean; dx: number; dy: number } | undefined;
  let score = Infinity;
  // Preserve whole rows if possible, then prioritise the direct links.
  const groups = [visible];
  if (linked.length < visible.length) groups.push(linked);
  if (linked.length > 1) groups.push([active]);
  for (const keep of groups) {
    const minX = Math.max(...keep.map(p => -w + halfW + 10 - p.x));
    const maxX = Math.min(...keep.map(p => w - halfW - 10 - p.x));
    const minY = Math.max(...keep.map(p => -h + halfH + 10 - p.y));
    const maxY = Math.min(...keep.map(p => h - halfH - 10 - p.y));
    if (minX > maxX || minY > maxY) continue;
    for (const radius of [preferred, preferred * .9, preferred * .8, preferred * .68, preferred * .52, 28, 24]) {
      const shrink = (1 - radius / preferred) * .48;
      if (score < shrink) break;
      for (const horizontal of [!compact, compact]) {
        const left = horizontal ? radius : Math.max(radius, captionWidth / 2);
        const right = horizontal ? radius + 14 + captionWidth : left;
        const top = horizontal ? Math.max(radius, captionHeight / 2) : radius;
        const bottom = horizontal ? top : radius + captionHeight;
        // A free interval begins or ends at a padded card edge. Check
        // those boundaries as well as the ideal centred position.
        const xs = new Set([0]), ys = new Set([0]);
        for (const p of covers) {
          xs.add(p.x - halfW - right - 11).add(p.x + halfW + left + 11);
          ys.add(p.y - halfH - bottom - 11).add(p.y + halfH + top + 11);
        }
        for (const x of xs) for (const y of ys) {
          const dx = Math.min(maxX, w - 8 - right - x, Math.max(minX, left + 8 - w - x, -x * .87));
          const dy = Math.min(maxY, h - 8 - bottom - y, Math.max(minY, top + 10 - h - y, -y * .87));
          if (dx < minX || dy < minY) continue;
          const cx = x + dx, cy = y + dy;
          if (cx - left < 8 - w || cx + right > w - 8 || cy - top < 10 - h || cy + bottom > h - 8) continue;
          if (zoom(cx + radius, cy + radius) || zoom(cx + right, cy + (horizontal ? captionHeight / 2 : bottom))) continue;
          let cost = shrink + Math.hypot(cx / width, cy / height) + .22 * Math.hypot(dx / width, dy / height);
          // Prefer a short pan to a neighboring row over parking the selected
          // landmark at an edge. On phones also protect its reading size.
          const offset = Math.max(Math.abs(cx) / width, Math.abs(cy) / height);
          cost += 16 * Math.max(0, offset - (compact ? .15 : .27));
          if (compact) cost += 2 * Math.max(0, .75 - radius / preferred);
          if (cost >= score) continue;
          if (covers.some(p => p.x > x - left - halfW - 10 && p.x < x + right + halfW + 10 &&
              p.y > y - top - halfH - 10 && p.y < y + bottom + halfH + 10)) continue;
          const box = { x: x + (right - left) / 2, y: y + (bottom - top) / 2 };
          if (routes.some(([a, b]) => crosses(a, b, box, (left + right) / 2 + 10, (top + bottom) / 2 + 10))) continue;
          if (zoom(active.x + dx + halfW, active.y + dy + halfH)) continue;
          // Losing an entire branch costs more than panning one card away.
          let hidden = 0;
          for (const p of visible) {
            if (Math.abs(p.x + dx) + halfW > w - 5 || Math.abs(p.y + dy) + halfH > h - 5 || zoom(p.x + dx + halfW, p.y + dy + halfH)) {
              if (linked.includes(p)) cost += .27;
              else hidden++;
            }
          }
          cost += hidden * hidden * .06;
          if (cost < score) {
            score = cost;
            best = { x: cx, y: cy, radius, horizontal, dx, dy };
          }
        }
      }
    }
  }
  if (!best) return;
  const { x, y, radius, horizontal, dx, dy } = best;
  layout.center.x -= dx / scale;
  layout.center.y -= dy / scale;
  return { x, y, radius, horizontal };
}

/** Keep a border of terrain around the selected model. On narrow screens
 * the name sits below it, with a free strip for the zoom controls. */
export function inspectLandmark({ width, height }: Frame, referencePanel = false) {
  if (referencePanel) {
    // Match the desktop art tray and leave room for the map controls.
    const reserved = Math.min(360, Math.max(252, width * .28)) + 74;
    const radius = Math.min(302, Math.max(44, Math.min(width - reserved - 32, height - 88) * .46));
    return { x: -reserved / 2, y: -24, horizontal: false, radius };
  }
  const beside = Math.min(width - 294, height - 18);
  const below = Math.min(width - 18, height - 110);
  const horizontal = beside >= below;
  const available = Math.max(beside, below);
  const radius = Math.min(302, Math.max(44, available * .42));
  return { x: horizontal ? -100 : 0, y: horizontal ? 0 : -43, horizontal, radius };
}
