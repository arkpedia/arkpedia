import type { StoryPeople } from './nativeStory';

export interface PeopleNode {
  id: string;
  x: number;
  y: number;
  rank: number;
  minZoom: number;
}
export interface PeopleEdge {
  a: string;
  b: string;
  count: number;
  minZoom: number;
}
export interface PeopleNetwork {
  width: number;
  height: number;
  nodes: PeopleNode[];
  edges: PeopleEdge[];
  byId: Map<string, PeopleNode>;
}

export const PEOPLE_MAX_ZOOM = 28;

// On a short phone graph, the center can intersect the bottom-right
// buttons. Reserve their 54px strip and the 62px below the portrait center
// occupied by the active label. Pointer zoom uses this same origin.
export function peopleCenterY({ width, height }: { width: number; height: number }) {
  return width < 488 ? Math.max(40, Math.min(height / 2, height - 120)) : height / 2;
}

/** Keep button zoom centred on the chosen person. Two speakers from a
 * short scene may be only six world units apart, so allow enough space
 * for their portraits, names and a clickable count even at first focus. */
export function peopleHome(network: PeopleNetwork, id: string, strongest: string | undefined,
  { width, height }: { width: number; height: number }) {
  const a = network.byId.get(id)!;
  const b = strongest && network.byId.get(strongest);
  const limit = width < 520 ? 2.65 : 3.15;
  if (!b) return { x: a.x, y: a.y, zoom: limit };
  const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
  const nearest = Math.min(PEOPLE_MAX_ZOOM, (width < 520 ? 132 : 165) / Math.hypot(dx, dy));
  const zoom = Math.max(.85, nearest, Math.min(limit, (width - 106) / Math.max(1, dx), (height - 154) / Math.max(1, dy)));
  return { x: a.x, y: a.y, zoom };
}

// Keep the collision check local as the spacing decreases. Each rebuild
// covers about four times as many speakers as the previous one.
function occupancy(width: number, nodes: PeopleNode[]) {
  let cell = 0, columns = 0;
  let grid: PeopleNode[][] = [];
  function add(point: PeopleNode) {
    const i = Math.floor(point.y / cell) * columns + Math.floor(point.x / cell);
    (grid[i] ??= []).push(point);
  }
  function prepare(gap: number) {
    if (cell && gap * 2 >= cell) return;
    cell = gap;
    columns = Math.ceil(width / cell) + 2;
    grid = [];
    nodes.forEach(add);
  }
  function clear(x: number, y: number, gap: number) {
    const center = Math.floor(y / cell) * columns + Math.floor(x / cell);
    for (let row = center - columns; row <= center + columns; row += columns) {
      for (let i = row - 1; i <= row + 1; i++) {
        const bucket = grid[i];
        if (bucket) for (const p of bucket) {
          if ((x - p.x) ** 2 + (y - p.y) ** 2 < gap ** 2) return false;
        }
      }
    }
    return true;
  }
  return { prepare, clear, add };
}

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const goldenAngle = Math.PI * (3 - Math.sqrt(5));

/** Build once per People index. Positions are independent of selection,
 * viewport and zoom. Zoom is measured in screen pixels per world unit. */
export function buildPeopleNetwork(index: Pick<StoryPeople, 'cast' | 'pairs'>): PeopleNetwork {
  // Expand the plane for a growing index, retaining at least five world
  // units per pair of speakers (120px at the 24× full-detail threshold).
  const scale = Math.max(1, Math.sqrt(index.cast.length / 9600));
  const width = 1200 * scale, height = 800 * scale;
  const nodes: PeopleNode[] = [], byId = new Map<string, PeopleNode>();
  const occupied = occupancy(width, nodes);
  const speakers = new Map(index.cast.map(({ id, lines }) => [id, { id, lines, total: 0, strongest: 0, contacts: [] as string[] }]));
  const pairs = index.pairs.filter(({ a, b, count }) => a !== b && count > 0 && speakers.has(a) && speakers.has(b))
    .sort((l, r) => r.count - l.count || compare(l.a, r.a) || compare(l.b, r.b));
  for (const { a, b, count } of pairs) {
    const left = speakers.get(a)!, right = speakers.get(b)!;
    left.contacts.push(b);
    right.contacts.push(a);
    left.total += count;
    right.total += count;
    left.strongest ||= count;
    right.strongest ||= count;
  }
  // Promote both ends of frequent exchanges alongside prolific speakers.
  const ranked = [...speakers.values()].sort((a, b) =>
    b.total - a.total + 3 * (b.strongest - a.strongest) || b.lines - a.lines || compare(a.id, b.id));
  for (const { id, contacts } of ranked) {
    const rank = nodes.length;
    // Keep a consistent area per newly visible speaker as the lens moves
    // closer. A twofold zoom can reveal four times as many on the plane.
    const gap = Math.min(340, 500 * scale / Math.sqrt(rank + 1));
    occupied.prepare(gap);
    const parent = contacts.find(other => byId.has(other));
    const anchor = parent && byId.get(parent);
    // Start fresh components in different parts of the same plane. A
    // position never creates a relationship between unrelated speakers.
    const cx = anchor ? anchor.x : width * (.5 + (rank ? .35 * Math.cos(rank * goldenAngle) : 0));
    const cy = anchor ? anchor.y : height * (.5 + .35 * Math.sin(rank * goldenAngle));
    let x = cx, y = cy;
    for (let i = 0; !occupied.clear(x, y, gap); i++) {
      // Try the nearest open space around the strongest earlier contact.
      // If a hub fills, sample the whole plane instead of scanning its crowd.
      if (i < 128) {
        const angle = rank * 1.73 + i * goldenAngle;
        const radius = gap * Math.sqrt(1.02 + i / 7);
        x = cx + radius * Math.cos(angle);
        y = cy + radius * Math.sin(angle);
      } else {
        x = width * ((rank * .53 + i * Math.SQRT2) % 1);
        y = height * ((rank * .37 + i * Math.sqrt(3)) % 1);
      }
      if (x < 32 || x > width - 32 || y < 32 || y > height - 32) { x = cx; y = cy; }
    }
    const node = { id, rank, x, y, minZoom: rank ? 120 / gap : 0 };
    nodes.push(node);
    byId.set(id, node);
    occupied.add(node);
  }
  const edges = pairs.map(({ a, b, count }) => {
    // A speaker's strongest exchange can appear as soon as both endpoints
    // are in view. Thinner ties unlock progressively down to one exchange.
    const strongest = Math.min(speakers.get(a)!.strongest, speakers.get(b)!.strongest);
    const detail = count === strongest ? 0 : 22 / count ** .75;
    const minZoom = Math.max(byId.get(a)!.minZoom, byId.get(b)!.minZoom, detail);
    return { a, b, count, minZoom };
  });
  return { width, height, nodes, edges, byId };
}
