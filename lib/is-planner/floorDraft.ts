/** Cell IDs are x + width*y, measured from the bottom left. Older Floor 2
 * layouts omit dimensions. A floor can contain boards of different widths. */
export interface Floor2Layout {
  id: number;
  floor?: number;
  width?: number;
  height?: number;
  bosses?: number[];
  label?: string;
  nodes: number[];
  start: number;
  exits: number[];
  edges: [number, number][];
}

export interface MovementArtifact {
  id: string;
  name: string;
  description: string;
  icon?: string;
  uses: number;
  energyCost: number;
  offsets: [number, number][] | null;
  targets: string[];
  random: boolean;
  energyGain: number;
  expires: boolean;
}

// A pair of identical cards contributes both sets of remaining uses.
export const chargeLimit = (item: MovementArtifact) => 2 * item.uses;
const maxStoredUses = 2 * 3;

export interface FloorTwoData {
  floor?: number;
  width: number;
  height: number;
  layouts: Floor2Layout[];
  artifacts: MovementArtifact[];
  source: { url: string; credit: string; notice: string; license: string };
}
export type Floor2Guide = FloorTwoData;

// Undo restores resources and position, leaving observations on the map intact.
export interface FloorSnapshot {
  current: number | null;
  energy: number;
  resolved: number[];
  uses: Record<string, number>;
  unknownUses?: string[];
  checkCharges?: boolean;
}
/** Undirected road, stored once with the smaller endpoint first. */
export interface Road {
  a: number;
  b: number;
  connected: boolean;
}

export interface FloorDraft extends FloorSnapshot {
  // Save final decisions only. Raw observations stay in memory.
  // Confirmed template matches, separate from editable corrections.
  checkedRoads?: Road[];
  autoRoads?: Road[];
  manualRoads?: Road[];
  carriedFrom?: number;
  floor: number;
  width: number;
  height: number;
  layout: number | null;
  edges: [number, number][];
  start: number | null;
  exits: number[];
  nodes: Record<number, string>;
  history: FloorSnapshot[];
}

// Default board dimensions per Global floor. Floor 5 layout 8 is one column narrower.
const sizes = [[5, 3], [5, 4], [7, 5], [8, 5], [10, 5], [6, 5]];
const validFloor = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= sizes.length;

export function defaultFloorDraft(floor = 2, width?: number, height?: number): FloorDraft {
  if (!validFloor(floor)) floor = 2;
  const [columns, rows] = sizes[floor - 1];
  return {
    floor, width: floor === 5 && width === 9 && (height === undefined || height === rows) ? width : columns, height: rows,
    layout: null, edges: [], start: null, exits: [], current: null, energy: 0,
    nodes: {}, resolved: [], uses: {}, history: [],
  };
}

// Only actual guide node IDs count as observations. An invented type must
// neither improve a route's unknown count nor satisfy an artifact restriction.
const kinds = new Set([
  'FINAL', 'DOOR', 'REST', 'LIGHT', 'BATTLE_NORMAL', 'BATTLE_ELITE', 'BATTLE_SAVAGE', 'BATTLE_SHOP',
  'SCRAP_SHOP', 'DUEL', 'EMPLOY', 'INCIDENT', 'EXPEDITION', 'STORY', 'SACRIFICE', 'WISH', 'PORTAL',
  'EVACUATE', 'EMPTY', 'BATTLE_BOSS',
]);

const isExit = (kind: string) => kind === 'EVACUATE' || kind === 'FINAL' || kind === 'BATTLE_BOSS';
const cell = (board: FloorDraft, value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < board.width * board.height;
const cells = (board: FloorDraft, value: unknown): number[] =>
  Array.isArray(value) ? [...new Set(value.slice(0, board.width * board.height).filter(id => cell(board, id)))] : [];
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const adjacent = (width: number, a: number, b: number) =>
  Math.abs(a % width - b % width) + Math.abs(Math.floor(a / width) - Math.floor(b / width)) === 1;
const linked = (edges: FloorDraft['edges'], a: number, b: number) =>
  edges.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export function validRoad(board: FloorDraft, value: unknown): value is Road {
  return record(value) && cell(board, value.a) && cell(board, value.b) && value.a < value.b &&
    adjacent(board.width, value.a, value.b) && typeof value.connected === 'boolean';
}

function readRoadEdits(board: FloorDraft, input: Record<string, unknown>, edges: FloorDraft['edges']) {
  const taken = new Set<string>();
  function read(rows: unknown) {
    const result: Road[] = [];
    if (!Array.isArray(rows)) return result;
    for (const row of rows.slice(0, 2 * board.width * board.height)) {
      if (!validRoad(board, row)) continue;
      const { a, b, connected } = row;
      const key = a + '/' + b;
      if (taken.has(key) || linked(edges, a, b) !== connected) continue;
      taken.add(key);
      result.push({ a, b, connected });
    }
    return result;
  }
  // Manual choices take precedence even if a malformed save claims both.
  const manualRoads = read(input.manualRoads);
  const autoRoads = read(input.autoRoads);
  const checkedRoads = read(input.checkedRoads);
  return { ...(checkedRoads.length && { checkedRoads }), ...(manualRoads.length && { manualRoads }), ...(autoRoads.length && { autoRoads }) };
}

export function floorSnapshot(draft: FloorDraft): FloorSnapshot {
  const { current, energy, resolved, uses, unknownUses, checkCharges } = draft;
  return { current, energy, resolved, uses, ...(unknownUses && { unknownUses }), ...(checkCharges && { checkCharges }) };
}

const itemKey = (value: unknown): value is string =>
  typeof value === 'string' && /^rogue_6_scrap_M_(0[1-9]|1[0-2])$/.test(value);

export function setCharges(draft: FloorDraft, id: string, count: number | undefined): FloorDraft {
  if (!itemKey(id) || (count !== undefined && (!Number.isInteger(count) || count < 0 || count > maxStoredUses))) return draft;
  const { unknownUses = [], ...rest } = draft;
  const unread = unknownUses.filter(key => key !== id);
  const uses = { ...draft.uses };
  if (count === undefined) {
    unread.push(id);
    delete uses[id];
  } else uses[id] = count;
  return { ...rest, uses, ...(unread.length && { unknownUses: unread }) };
}

/** A camera jump could be an item, a passage, or missed frames. Keep the
 * observed counts intact, but suspend recommendations until reviewed. */
export function flagObservedMove(before: FloorDraft, after: FloorDraft): FloorDraft {
  const from = before.current, to = after.current;
  if (before.floor !== after.floor || before.layout !== after.layout || from === null || to === null ||
      from === to || linked(after.edges, from, to) || !Object.values(before.uses).some(n => n > 0)) return after;
  return { ...after, checkCharges: true };
}

export function confirmCharges(draft: FloorDraft): FloorDraft {
  const next = { ...draft };
  delete next.checkCharges;
  return next;
}

/** Only a fresh forward transition can seed the destination. Reopening a
 * saved map never merges inventories or restores charges already spent. */
export function carryCharges(previous: FloorDraft | undefined, next: FloorDraft, data: FloorTwoData): FloorDraft {
  if (!previous || previous.floor + 1 !== next.floor || previous.checkCharges || next.checkCharges ||
      next.history.length || next.carriedFrom || next.unknownUses?.length || Object.keys(next.uses).length) return next;
  const uses: Record<string, number> = {};
  for (const item of data.artifacts) {
    const count = previous.uses[item.id];
    if (!item.expires && !item.random && !previous.unknownUses?.includes(item.id) &&
        Number.isInteger(count) && count > 0 && count <= chargeLimit(item)) uses[item.id] = count;
  }
  return Object.keys(uses).length ? { ...next, uses, carriedFrom: previous.floor } : next;
}

function snapshot(board: FloorDraft, input: Record<string, unknown>): FloorSnapshot {
  const uses: Record<string, number> = {};
  if (record(input.uses)) {
    for (const [id, count] of Object.entries(input.uses).slice(0, 32)) {
      if (itemKey(id) &&
          typeof count === 'number' && Number.isInteger(count) && count >= 0 && count <= maxStoredUses) uses[id] = count;
    }
  }
  const unknownUses = Array.isArray(input.unknownUses) ? [...new Set(input.unknownUses.slice(0, 32).filter(itemKey))] : [];
  for (const id of unknownUses) delete uses[id];
  const energy = input.energy;
  return { current: cell(board, input.current) ? input.current : null, resolved: cells(board, input.resolved), uses,
    ...(unknownUses.length && { unknownUses }), ...(input.checkCharges === true && { checkCharges: true }),
    energy: typeof energy === 'number' && Number.isInteger(energy) && energy >= 0 && energy <= 999 ? energy : 0 };
}

export function readFloorDraft(input: unknown, expectedFloor?: number): FloorDraft {
  if (!record(input)) return defaultFloorDraft(expectedFloor);
  const floor = input.floor === undefined ? 2 : input.floor;
  if (!validFloor(floor) || (expectedFloor !== undefined && floor !== expectedFloor)) return defaultFloorDraft(expectedFloor);
  const board = defaultFloorDraft(floor, input.width === 9 ? 9 : undefined);
  // Dropping dimensions but keeping the IDs would silently relocate every row.
  if ((input.width !== undefined && input.width !== board.width) ||
      (input.height !== undefined && input.height !== board.height)) return defaultFloorDraft(floor);
  const edges: FloorDraft['edges'] = [];
  if (Array.isArray(input.edges)) {
    for (const edge of input.edges.slice(0, 2 * board.width * board.height)) {
      if (!Array.isArray(edge) || edge.length !== 2) continue;
      const [a, b] = edge;
      if (cell(board, a) && cell(board, b) && adjacent(board.width, a, b) && !linked(edges, a, b)) edges.push([a, b]);
    }
  }
  const nodes: FloorDraft['nodes'] = {};
  const exits = cells(board, input.exits);
  if (record(input.nodes)) {
    for (let i = 0; i < board.width * board.height; i++) {
      const kind = input.nodes[i];
      if (typeof kind === 'string' && kinds.has(kind)) {
        nodes[i] = kind;
        if (isExit(kind) && !exits.includes(i)) exits.push(i);
      }
    }
  }
  return {
    ...board, ...snapshot(board, input), ...readRoadEdits(board, input, edges), nodes, edges,
    ...(validFloor(input.carriedFrom) && input.carriedFrom === floor - 1 && { carriedFrom: input.carriedFrom }),
    layout: cell(board, input.layout) && input.layout > 0 && input.layout <= 10 ? input.layout : null,
    start: cell(board, input.start) ? input.start : null, exits,
    history: Array.isArray(input.history) ? input.history.slice(-32).filter(record).map(entry => snapshot(board, entry)).filter(s => s.current != null) : [],
  };
}

/** A start selected on a full-width preview must match the same tile on a
 * narrower candidate. Never wrap an absent column onto the next row. */
export function projectCell(id: number, fromWidth: number, toWidth: number) {
  const x = id % fromWidth;
  return x < toWidth ? Math.floor(id / fromWidth) * toWidth + x : -1;
}

export function matchingLayouts(draft: FloorDraft, data: FloorTwoData): Floor2Layout[] {
  const present = [...Object.keys(draft.nodes).map(Number), ...draft.resolved, draft.current];
  return data.layouts.filter(layout => {
    if (draft.floor !== (layout.floor ?? data.floor ?? 2)) return false;
    const convert = (id: number) => projectCell(id, draft.width, layout.width ?? data.width);
    const ends = [...layout.exits, ...layout.bosses ?? []];
    return (draft.start === null || layout.start === convert(draft.start)) &&
      draft.exits.every(exit => ends.includes(convert(exit))) &&
      present.every(id => id === null || layout.nodes.includes(convert(id))) &&
      draft.edges.every(([a, b]) => linked(layout.edges, convert(a), convert(b)));
  });
}

export function chooseLayout(draft: FloorDraft, layout: Floor2Layout): FloorDraft {
  const board = defaultFloorDraft(layout.floor, layout.width, layout.height);
  const exits = [...new Set([...layout.exits, ...layout.bosses ?? []])];
  if (draft.floor === board.floor) {
    board.energy = draft.energy;
    board.uses = { ...draft.uses };
    if (draft.unknownUses) board.unknownUses = [...draft.unknownUses];
    if (draft.checkCharges) board.checkCharges = true;
    if (draft.carriedFrom) board.carriedFrom = draft.carriedFrom;
    for (const [key, kind] of Object.entries(draft.nodes)) {
      const id = projectCell(Number(key), draft.width, board.width);
      if (layout.nodes.includes(id) && isExit(kind) === exits.includes(id) && kind !== 'BATTLE_BOSS') board.nodes[id] = kind;
    }
  }
  for (const id of layout.bosses ?? []) board.nodes[id] = 'BATTLE_BOSS';
  const start = cell(board, layout.start) && layout.nodes.includes(layout.start) ? layout.start : null;
  return { ...board, layout: layout.id, edges: layout.edges, exits, start, current: start, resolved: start === null ? [] : [start] };
}

/** An edge edit belongs to this run, independently of movement snapshots.
 * The original layout ID remains the camera anchor even after a manual edit. */
export function changeRoad(draft: FloorDraft, road: Road, source: 'manual' | 'automatic'): FloorDraft {
  if (!validRoad(draft, road)) return draft;
  const { a, b, connected } = road;
  const { autoRoads = [], manualRoads = [], checkedRoads = [], ...rest } = draft;
  const same = (item: Road) => item.a === a && item.b === b;
  if (connected === linked(draft.edges, a, b)) return draft;
  if (source === 'automatic' && (manualRoads.some(same) || autoRoads.some(same) || checkedRoads.some(same))) return draft;
  const checked = checkedRoads.filter(item => !same(item));
  const manual = manualRoads.filter(item => !same(item));
  const automatic = autoRoads.filter(item => !same(item));
  if (source === 'manual') manual.push({ a, b, connected });
  if (source === 'automatic') automatic.push({ a, b, connected });
  const edges = draft.edges.filter(([x, y]) => !(x === a && y === b || x === b && y === a));
  if (connected) edges.push([a, b]);
  return { ...rest, edges, ...(checked.length && { checkedRoads }),
    ...(manual.length && { manualRoads: manual }), ...(automatic.length && { autoRoads: automatic }) };
}

export function toggleEdge(draft: FloorDraft, a: number, b: number): FloorDraft {
  return changeRoad(draft, { a: Math.min(a, b), b: Math.max(a, b), connected: !linked(draft.edges, a, b) }, 'manual');
}

const toggle = (values: number[], id: number) => values.includes(id) ? values.filter(x => x !== id) : [...values, id];

export function setNode(draft: FloorDraft, id: number, kind: string): FloorDraft {
  if (!cell(draft, id)) return draft;
  if (kind === 'start' || kind === 'current') {
    const resolved = kind === 'start' ? [] : draft.resolved;
    return { ...draft, current: id, history: [],
      start: kind === 'start' ? id : draft.start ?? id, layout: kind === 'start' ? null : draft.layout,
      resolved: resolved.includes(id) ? resolved : [...resolved, id] };
  }
  const nodes = { ...draft.nodes };
  if (kind === 'unknown' || kind === 'exit') delete nodes[id];
  else if (kinds.has(kind)) nodes[id] = kind;
  else return draft;
  // Bosses, Dreadful End and Dreadful Path all terminate travel. A generic exit
  // can also be marked or removed before the reader knows which it is.
  if (kind === 'exit' || isExit(kind) !== draft.exits.includes(id)) {
    return { ...draft, nodes, exits: toggle(draft.exits, id), layout: null, history: [] };
  }
  return { ...draft, nodes };
}

export function undoFloor(draft: FloorDraft): FloorDraft {
  const previous = draft.history.at(-1);
  if (!previous) return draft;
  const restored = { ...draft, ...previous, history: draft.history.slice(0, -1) };
  if (!previous.checkCharges) delete restored.checkCharges;
  if (!previous.unknownUses) delete restored.unknownUses;
  return restored;
}
