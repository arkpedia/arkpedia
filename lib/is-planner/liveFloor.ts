import { floorSnapshot, flagObservedMove, chooseLayout, defaultFloorDraft, setNode, type FloorDraft } from './floorDraft';
import { floorData, type FieldGuide } from './guide';
import type { RoadSurvey } from './visionRoads';
import { readFloorNumber, readFloorObservation, type FloorObservation, type Frame } from './mapCapture';

const level = (reading: FloorObservation) => reading.layout.floor ?? 2;

export function scanBoard(frame: Frame, guide: FieldGuide, floor: number,
  active?: FloorObservation['layout'], anchor?: FloorObservation | number, setup = false, survey?: RoadSurvey | false) {
  const hud = readFloorNumber(frame);
  const indicated = hud ?? floor;
  const local = floorData(guide, indicated);
  if (!local || (typeof anchor === 'number' && indicated !== floor)) return { hud };
  const found = readFloorObservation(frame, local.layouts, indicated === floor ? active : undefined, anchor, setup, survey);
  if (found || hud || typeof anchor === 'number') return { hud, found };
  // A cropped HUD alone is never evidence of progression. Only consider
  // globally unambiguous opening positions once the current map stops fitting.
  const all = [...local.layouts, ...[1, 2, 3, 4, 5, 6].filter(n => n !== floor)
    .flatMap(n => floorData(guide, n)?.layouts ?? [])];
  return { hud, found: readFloorObservation(frame, all, undefined, undefined, false, false) };
}

type Sample = ReturnType<typeof scanBoard>;

// Require the next floor, its geometry and its marker to agree. When the
// numeral is missing, require another independently matched opening frame.
export function stableBoard(floor: number, live: boolean, current?: Sample, last?: Sample, older?: Sample) {
  const reading = stableObservation(last?.found, current?.found);
  if (!reading || !live || level(reading) === floor) return reading;
  if (level(reading) !== floor + 1 || reading.current !== reading.layout.start) return;
  if (current?.hud && last?.hud) return reading;
  if (!current?.hud && !last?.hud && !older?.hud && stableObservation(older?.found, reading)) return reading;
}

// Require two adjacent readings. A transient HUD digit, a partially revealed
// icon or an intervening battle frame must not change the user's map.
export function stableObservation(previous?: FloorObservation, sample?: FloorObservation): FloorObservation | undefined {
  if (!previous || !sample || level(previous) !== level(sample) || previous.layout.id !== sample.layout.id || previous.current !== sample.current) return;
  const nodes = Object.fromEntries(Object.entries(sample.nodes).filter(([id, kind]) => previous.nodes[Number(id)] === kind));
  return { layout: sample.layout, current: sample.current, nodes, ...(sample.grid && { grid: sample.grid }),
    energy: previous.energy === sample.energy ? sample.energy : undefined };
}

// Retain only confirmed visual landmarks within a single sharing session.
// A user's manual changes are never used as evidence for a camera match.
export function cameraReference(reading: FloorObservation, last?: FloorObservation): FloorObservation {
  if (!last || level(reading) !== level(last) || reading.layout.id !== last.layout.id) return reading;
  const nodes = { ...last.nodes, ...reading.nodes };
  // The departure may take the old tile off screen. Do not preserve a
  // spent event as a permanent landmark if it wasn't visible on departure.
  if (last.current !== reading.current && !reading.nodes[last.current]) delete nodes[last.current];
  return { ...reading, nodes };
}

// Camera readings are absolute values. Never call moveFloor here: the player
// may have used an item, received Energy or skipped a tile between samples.
export function applyObservation(observation: FloorObservation, draft?: FloorDraft, protectedTiles?: ReadonlySet<number>, reposition = false): FloorDraft {
  const { layout, current, energy, nodes } = observation;
  const before = draft ?? chooseLayout(defaultFloorDraft(), layout);
  if (before.floor !== level(observation) || before.layout !== layout.id || !layout.nodes.includes(current)) return before;
  let next = before;
  for (const [key, kind] of Object.entries(nodes)) {
    const id = Number(key);
    if (!layout.nodes.includes(id) || before.nodes[id] || protectedTiles?.has(id)) continue;
    // The confirmed graph is authoritative, even if the detector misreads a tile.
    if (before.exits.includes(id) !== (kind === 'FINAL' || kind === 'EVACUATE')) continue;
    if (!/^[A-Z_]+$/.test(kind)) continue;
    next = setNode(next, id, kind);
  }
  if (energy !== undefined && Number.isInteger(energy) && energy >= 0 && energy <= 999 && energy !== before.energy) {
    next = { ...next, energy };
  }
  // Manually correcting the marker is not evidence of a completed tile.
  if ((!draft || reposition) && before.current !== current) return { ...next, current };
  if (before.current !== current) {
    // Leaving a tile is evidence that it was resolved. Only an observed
    // position is recorded, never a guessed path or an item debit.
    const { current: from, resolved } = before;
    next = { ...next, current,
      resolved: from !== null && !resolved.includes(from) ? [...resolved, from] : resolved,
      history: [...before.history.slice(-31), floorSnapshot(before)] };
    next = flagObservedMove(before, next);
  }
  return next;
}
