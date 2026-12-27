import { readFloorDraft, type FloorDraft, type Floor2Layout, type FloorTwoData } from './floorDraft';
import type { Ending, RunData } from './runTypes';

export type Localized = Record<'en' | 'jp' | 'kr', string>;
export type GuideSection = 'endings' | 'basics' | 'encounters' | 'bosses';
export interface Encounter {
  id: string;
  name: Localized;
  description: Localized;
  art?: string;
  nodeId?: string;
  choices: {
    id: string;
    title: Localized;
    outcome?: Localized;
    cost?: Localized;
    requirement?: Localized;
    availability?: 'conditional' | 'follow-up';
    artifactIds?: string[];
    routes?: { endingId: string; step: number; kind: 'required' | 'alternative' | 'optional' | 'avoid' }[];
  }[];
}
export interface FieldGuide {
  floor2?: FloorTwoData;
  floorLayouts?: Record<string, Floor2Layout[]>;
  floorLayoutSource?: { url: string; credit: string; observationsUrl: string };
  season: 7;
  encounters: Encounter[];
  beginner: {title: string; tip: string}[];
  nodes: {id: string; icon?: string; name: Localized; tip: string}[];
  bosses: {stageId: string; icon?: string; endingId?: string; tip: string}[];
}

export type FloorMaps = Partial<Record<number, FloorDraft>>;

// The Floor 2 payload also supplies movement item definitions and the licence
// shared by all six boards. The late floor uses its stage book name in URLs.
export function floorData(guide: FieldGuide | undefined, floor: number): FloorTwoData | undefined {
  const base = guide?.floor2;
  if (!base?.layouts?.length) return;
  if (floor === 2) return base;
  const layouts = guide?.floorLayouts?.[floor];
  if (!layouts?.length) return;
  return { ...base, floor, layouts, width: Math.max(...layouts.map(row => row.width ?? base.width)),
    height: Math.max(...layouts.map(row => row.height ?? base.height)) };
}
export function floorName(guide: FieldGuide | undefined, floor: number) {
  return guide?.floorLayouts?.[floor]?.[0]?.label ?? String(floor);
}
export function floorNumber(guide: FieldGuide | undefined, name: string) {
  return name === floorName(guide, 6) ? 6 : Number(name);
}
// A reset floor must not inherit the previous floor's spent charges again
// after reload. JSON otherwise drops keys with an undefined value.
export function storedFloorMaps(maps: FloorMaps) {
  return Object.fromEntries(Object.entries(maps).map(([floor, draft]) => [floor, draft ?? null]));
}
export function readFloorMaps(input: unknown, legacyFloor2?: unknown): FloorMaps {
  const maps: FloorMaps = {};
  for (let floor = 1; floor <= 6; floor++) {
    const entry = input && typeof input === 'object' ? (input as FloorMaps)[floor] : undefined;
    if (entry === null) { maps[floor] = undefined; continue; }
    const raw = entry ?? (floor === 2 ? legacyFloor2 : undefined);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    if (('floor' in raw ? raw.floor : 2) !== floor) continue;
    maps[floor] = readFloorDraft(raw, floor);
  }
  return maps;
}

// The optional field guide can arrive after the playable season.
export function withGuide(run: RunData, guide?: FieldGuide | null): RunData {
  return guide?.season === 7 && run.season === 7 &&
    [guide.beginner, guide.encounters, guide.nodes, guide.bosses].every(Array.isArray)
    ? { ...run, guide } : run;
}

export function stepKeys(ending: Ending) {
  return ending.stepKeys?.length === ending.steps.length ? ending.stepKeys : ending.steps;
}

// Only IS7 has this contract. Its alternative Terrain Models both qualify.
// Inventory-derived checks never enter the manual list. Removing an item
// restores the pending step unless the reader independently confirmed it.
export function routeStatus(ending: Ending, checked: string[], owned: string[]) {
  const keys = stepKeys(ending);
  const steps = ending.steps.map((title, index) => {
    const items = ending.stepItems?.[index] ?? [];
    const needed = items.filter(item => !item.kind);
    const conflict = items.find(item => item.kind === 'avoid' && owned.includes(item.id));
    const optional = !!items.length && items.every(item => item.kind === 'optional');
    const automatic = needed.some(item => owned.includes(item.id));
    const manual = checked.includes(keys[index]);
    return { title, key: keys[index], items, needed, optional, index, conflict, automatic, manual,
      done: !conflict && (manual || automatic) };
  });
  const required = steps.filter(step => !step.optional);
  const conflict = steps.find(step => step.conflict)?.conflict;
  return { ending, steps, required, conflict, next: required.find(step => !step.done),
    completed: required.filter(step => step.done).length };
}

export type RouteStatus = ReturnType<typeof routeStatus>;

export function searchEncounters(rows: Encounter[], query: string) {
  const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\s’']/g, '');
  const term = normalize(query);
  if (!term) return rows;
  const match = (field?: Localized) => field && Object.values(field).some(value => normalize(value).includes(term));
  return rows.filter(row => match(row.name) || row.choices.some(choice =>
    match(choice.title) || match(choice.outcome) || match(choice.requirement) || match(choice.cost)));
}

// Multiple scenes can share a node or even an ending step. An optional
// detour must never displace the decision that actually advances the run.
export function routePriority(scene: Encounter, endingId?: string, step?: number) {
  if (!endingId) return 0;
  const matches = scene.choices.flatMap(choice => choice.routes ?? [])
    .filter(edge => edge.endingId === endingId && (step === undefined || edge.step === step));
  if (!matches.length) return 0;
  const rank = { required: 3, alternative: 2, optional: 1, avoid: -1 };
  return Math.max(...matches.map(edge => rank[edge.kind]));
}

export function routeEncounter(rows: Encounter[], endingId: string, step: number) {
  return rows.map(scene => ({ scene, rank: routePriority(scene, endingId, step) }))
    .filter(entry => entry.rank > 0).sort((a, b) => b.rank - a.rank)[0]?.scene;
}

export function nodePriorities(guide: FieldGuide, endingId?: string) {
  return guide.nodes.map(node => {
    const best = guide.encounters.filter(scene => scene.nodeId === node.id)
      .map(scene => ({ scene, rank: routePriority(scene, endingId) }))
      .filter(entry => entry.rank >= 0)
      .sort((a, b) => b.rank - a.rank)[0];
    return { node, scene: best?.scene, rank: best?.rank ?? 0 };
  }).sort((a, b) => b.rank - a.rank);
}
