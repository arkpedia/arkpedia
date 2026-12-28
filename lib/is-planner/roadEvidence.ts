import { changeRoad, validRoad, type Floor2Layout, type FloorDraft, type Road } from './floorDraft';

export type { Road } from './floorDraft';

type Grid = { x: number; y: number; pitch: number };
interface Reading {
  layout: Floor2Layout;
  current: number;
  grid?: Grid;
  roads?: readonly Road[];
}

// One entry per visible, confidently classified pair. Never persist the
// marker geometry or vote counts, and never retain any image data.
export interface RoadEvidence {
  floor: number;
  layout: number;
  current: number;
  grid: Grid;
  at: number;
  streaks: Map<string, { connected: boolean; count: number }>;
}

interface RoadCheck {
  draft: FloorDraft;
  evidence?: RoadEvidence;
  roads: Road[];
  visible: number;
  confirmed: number;
}

export function settledRoads(draft?: FloorDraft): Road[] {
  return [...draft?.checkedRoads ?? [], ...draft?.autoRoads ?? [], ...draft?.manualRoads ?? []];
}

export function automaticRoads(draft: FloorDraft): Road[] {
  return draft.autoRoads ?? [];
}

export function undoRoad(draft: FloorDraft, a: number, b: number): FloorDraft {
  const road = automaticRoads(draft).find(item => item.a === Math.min(a, b) && item.b === Math.max(a, b));
  return road ? changeRoad(draft, { ...road, connected: !road.connected }, 'manual') : draft;
}

const roadKey = (a: number, b: number) => Math.min(a, b) + '/' + Math.max(a, b);

function sameView(previous: RoadEvidence, draft: FloorDraft, grid: Grid, now: number) {
  // Compare to the start of this observation window, so a slow pan cannot
  // accumulate enough drift to combine readings from different tiles.
  const anchor = previous.grid;
  return previous.floor === draft.floor && previous.layout === draft.layout && previous.current === draft.current &&
    now > previous.at && now - previous.at <= 2500 &&
    Math.abs(grid.pitch / anchor.pitch - 1) <= .03 &&
    Math.hypot(grid.x - anchor.x, grid.y - anchor.y) <= anchor.pitch * .05;
}

/** Call once per raw live reading, including misses. Pass no prior evidence
 * after pausing, realignment or a manual edit. An absent pair is unknown;
 * only explicit, repeated disconnected readings can remove an edge. */
export function verifyRoads(previous: RoadEvidence | undefined, draft: FloorDraft, sample: Reading | undefined, now: number): RoadCheck {
  const result: RoadCheck = { draft, roads: [], visible: 0, confirmed: 0 };
  if (!sample?.grid || !sample.roads?.length || draft.layout === null || !Number.isFinite(now)) return result;
  const { layout, current, grid } = sample;
  if (draft.floor !== (layout.floor ?? 2) || draft.layout !== layout.id ||
      draft.width !== (layout.width ?? 5) || draft.height !== (layout.height ?? 4) ||
      draft.start !== layout.start || draft.current !== current || !layout.nodes.includes(current)) return result;
  if (!(grid.pitch > 0 && grid.pitch < 1 && grid.x >= 0 && grid.x <= 3 && grid.y >= 0 && grid.y <= 1)) return result;

  // One vote per frame, even if a detector reports a pair twice. Opposing
  // labels in the same frame are inconclusive and break that pair's streak.
  const settled = new Set(settledRoads(draft).map(r => roadKey(r.a, r.b)));
  const readings = new Map<string, Road | null>();
  const nodes = new Set(layout.nodes);
  for (const road of sample.roads.slice(0, 2 * draft.width * draft.height)) {
    if (!validRoad(draft, road) || !nodes.has(road.a) || !nodes.has(road.b)) continue;
    const key = roadKey(road.a, road.b);
    if (settled.has(key)) continue;
    const seen = readings.get(key);
    if (seen === undefined || seen?.connected !== road.connected) readings.set(key, seen === undefined ? road : null);
  }

  const prior = previous && sameView(previous, draft, grid, now) ? previous : undefined;
  const streaks: RoadEvidence['streaks'] = new Map();
  const template = new Set(layout.edges.map(([a, b]) => roadKey(a, b)));
  const edges = new Set(draft.edges.map(([a, b]) => roadKey(a, b)));
  const matches: Road[] = [];
  for (const [key, road] of readings) {
    if (!road) continue;
    const last = prior?.streaks.get(key);
    const count = last?.connected === road.connected ? last.count + 1 : 1;
    streaks.set(key, { connected: road.connected, count });
    // A gap needs a nearby visible link in each of five frames. Finish
    // both together before removing the link from the camera survey.
    if (count < 5) continue;
    if (edges.has(key) === road.connected) matches.push(road);
    else {
      // Preserve unexplained edits in legacy saves.
      if (edges.has(key) !== template.has(key)) continue;
      result.draft = changeRoad(result.draft, road, 'automatic');
    }
    result.roads.push(road);
  }
  if (matches.length) result.draft = { ...result.draft, checkedRoads: [...draft.checkedRoads ?? [], ...matches] };
  result.visible = streaks.size;
  result.confirmed = result.roads.length;
  if (streaks.size) {
    result.evidence = { floor: draft.floor, layout: draft.layout, current, grid: prior?.grid ?? { ...grid }, at: now, streaks };
  }
  return result;
}
