import { floorData, floorName, floorNumber, readFloorMaps, storedFloorMaps, type FloorMaps, stepKeys as keysFor, type GuideSection } from './guide';
import { parseTeamMember, type TeamPresetMember } from '@/lib/ccb/teamPreset';
import { boundedInt } from '@/lib/planner/untrusted';
import type { StageBook } from './stageTypes';
import type { RunData, RunState } from './runTypes';
import { allowedSquads, selectedOptions } from './runs';
import { stagesForFloor, hasOpeningBonus, hasEmergency, minDifficulty } from './stages';
import { themeSeason, type Theme } from './themes';

// A tab remembers each expedition independently. No account snapshot or generated stats.
const prefix = 'arkpedia:is-planner:v1:';
const key = (season: number) => prefix + season;
export const lateFloor = (name: string, book: Pick<StageBook, 'lateFloors'>) =>
  (book.lateFloors ?? ['Dust of Eternity', 'Endless Rest', 'Laiqu Point']).includes(name);
export const initialOperation = { index: 0, emergency: false, opening: false };

// A browser link identifies a specific layout, including DLC replacements.
// Prefer the existing run's context on a return from Stage details.
export function stageDestination(book: StageBook, slug: unknown,
  current: Pick<Expedition, 'difficulty' | 'floor' | 'depth' | 'selected' | 'operation'>) {
  if (typeof slug !== 'string' || !slug) return;
  const stage = book.stages.find(row => row.variants.some(variant => variant.slug === slug));
  if (!stage) return;
  const index = stage.variants.findIndex(variant => variant.slug === slug);
  if (current.selected === stage.id && current.operation.index === index) return current;
  const floor = stage.floors[0];
  return {
    selected: stage.id,
    floor,
    depth: Number(floor) || (lateFloor(floor, book) ? 6 : Math.min(current.depth, 6)),
    difficulty: Math.max(current.difficulty, minDifficulty(stage) ?? -1),
    operation: { ...initialOperation, index },
  };
}

/** What a planner address can name, in the order it is written. */
export interface PlannerLink {
  season: string;
  floor?: string;
  stage?: string;
  view?: 'guide' | 'archive' | 'route';
  example?: '1';
  ending?: string;
  section?: GuideSection;
  encounter?: string;
}
const LINK_KEYS = ['season', 'floor', 'stage', 'view', 'ending', 'section', 'encounter', 'example'] as const;

/** Compares two addresses by the parts the planner reads, ignoring anything else in the query. */
export function linkKey(query: Record<string, unknown>) {
  return LINK_KEYS.map(name => typeof query[name] === 'string' ? `${name}=${query[name]}` : '').join('&');
}

/** The address of what the reader sees: a stage only on the map view, an ending only in the guide. */
export function plannerLink(view: { season: number; floor: string; stage?: string; surface: 'planner' | 'guide' | 'archive' | 'route'; example?: boolean; ending?: string; section?: GuideSection; encounter?: string }): PlannerLink {
  const link: PlannerLink = { season: String(view.season), floor: view.floor };
  if (view.surface === 'planner') {
    if (view.stage) link.stage = view.stage;
  } else {
    link.view = view.surface;
    if (view.surface === 'route' && view.floor === '2' && view.example) link.example = '1';
    if (view.surface === 'guide' && view.section && view.section !== 'endings') {
      link.section = view.section;
      if (view.section === 'encounters' && view.encounter) link.encounter = view.encounter;
    }
    else if (view.surface === 'guide' && view.ending) link.ending = view.ending;
  }
  return link;
}

/** The parts of an incoming address this season can open; unknown values are dropped. */
export function readPlannerLink(query: Record<string, unknown>, book: Pick<StageBook, 'floors'>, run: Pick<RunData, 'endings' | 'guide'>): Omit<PlannerLink, 'season'> {
  const text = (name: string) => typeof query[name] === 'string' && query[name] ? query[name] as string : undefined;
  const requested = text('floor');
  const floor = requested === '6' ? floorName(run.guide, 6) : requested;
  const view = text('view');
  const route = view === 'route' && floor && book.floors.includes(floor) && !!floorData(run.guide, floorNumber(run.guide, floor));
  const id = text('ending');
  const ending = view === 'guide' && id && run.endings.some(row => row.id === id) ? id : undefined;
  const section = !ending && view === 'guide' && run.guide ? text('section') : undefined;
  const encounter = section === 'encounters' && run.guide?.encounters.find(row => row.id === text('encounter'))?.id;
  return {
    stage: text('stage'),
    floor: floor && book.floors.includes(floor) ? floor : undefined,
    view: view === 'guide' || view === 'archive' || route ? view : undefined,
    ...(route && floor === '2' && text('example') === '1' && { example: '1' }),
    ending,
    ...(section === 'encounters' || section === 'basics' || section === 'bosses' ? { section } : {}),
    ...(encounter && { encounter }),
  };
}

export type GuideProgress = Record<string, { open: boolean; checked: string[] }>;

interface Expedition {
  progress: GuideProgress;
  pinned?: string;
  beginner?: string[];
  floorMaps?: FloorMaps;
  difficulty: number;
  floor: string;
  depth: number;
  selected: string;
  operation: typeof initialOperation;
  state: RunState;
  members: (Partial<TeamPresetMember> & { name: string })[];
}

function read(name: string) {
  try { return sessionStorage.getItem(name); }
  catch { return null; }
}

/** A bare visit always starts with the newest Global theme. Each run remains independent. */
export function preferredSeason(query: unknown, themes: readonly Pick<Theme, 'id' | 'cnOnly'>[]) {
  const global = themes.filter(theme => !theme.cnOnly);
  return themeSeason(query, themes) ?? (global.at(-1) ?? themes[themes.length - 1]).id;
}

function restoreTeam(raw: unknown, operators: string[]) {
  const members: Expedition['members'] = [];
  const available = new Set(operators);
  if (Array.isArray(raw)) {
    for (const row of raw) {
      if (!available.delete(row?.name)) continue;
      members.push(parseTeamMember(row) ?? { name: row.name });
      // Bound automatic stat requests even for a manually edited save.
      if (members.length === 32) break;
    }
  }
  return members;
}

export function restoreRun(book: StageBook, run: RunData, operators: string[]): Expedition {
  const raw = read(key(book.season));
  let saved: Partial<Expedition> & { variant?: string; floorMap?: unknown } = {};
  if (raw && raw.length <= (book.season === 7 ? 196608 : 65536)) {
    try { saved = JSON.parse(raw) ?? {}; } catch { /* Local edits are optional. */ }
  }
  const difficulty = book.difficulties.find(tier => tier.level === saved.difficulty)?.level ?? 0;
  const floor = book.floors.find(name => name === saved.floor) ?? book.floors[0];
  const depth = Number(floor) || (lateFloor(floor, book) ? (book.lateFloors ? 6 : boundedInt(saved.depth, 6, 7) ?? 6) : boundedInt(saved.depth, 1, 6) ?? 1);
  const stage = stagesForFloor(book, floor, depth, difficulty).find(row => row.id === saved.selected);
  // Resolve by stable slug. A reordered or retired variant must never silently
  // turn on another version's Emergency rules.
  const index = stage?.variants.findIndex(v => v.slug === saved.variant) ?? -1;
  const variant = stage?.variants[index];
  const operation = {
    index: Math.max(0, index),
    emergency: saved.operation?.emergency === true && !!variant && hasEmergency(variant),
    opening: saved.operation?.opening === true && !!variant && hasOpeningBonus(book, difficulty),
  };
  const data = saved.state;
  const owned = new Set(Array.isArray(data?.artifacts) ? data.artifacts : []);
  const state: RunState = {
    artifacts: run.artifacts.filter(item => owned.has(item.id)).map(item => item.id),
    ingots: boundedInt(data?.ingots, 0, 9999) ?? undefined,
    squad: allowedSquads(run, difficulty).find(row => row.id === data?.squad)?.id ?? '',
    choices: Object.fromEntries(run.mechanics.map(control => {
      const ids = data?.choices?.[control.id];
      return [control.id, selectedOptions(control, Array.isArray(ids) ? ids : [], difficulty).map(item => item.id)];
    })),
  };
  // Match checked steps by their content, so inserting a new step doesn't mark it complete.
  const progress: GuideProgress = {};
  for (const ending of run.endings) {
    const { id } = ending;
    const entry = saved.progress?.[id];
    const open = entry?.open === true;
    const keys = keysFor(ending);
    const checked = Array.isArray(entry?.checked) ? keys.filter(step => entry.checked.includes(step)) : [];
    if (open || checked.length) progress[id] = { open, checked };
  }
  const pinned = book.season === 7 && run.endings.find(row => row.id === saved.pinned)?.id;
  const beginner = run.guide?.beginner.map(row => row.title).filter(title => Array.isArray(saved.beginner) && saved.beginner.includes(title));
  const floorMaps = book.season === 7 ? readFloorMaps(saved.floorMaps, saved.floorMap) : {};
  return { ...(Object.keys(floorMaps).length && { floorMaps }), ...(pinned && { pinned }), ...(beginner?.length && { beginner }), progress, difficulty, floor, depth, selected: stage?.id ?? '', operation, state, members: restoreTeam(saved.members, operators) };
}

export function rememberRun(book: StageBook, expedition: Expedition) {
  const { difficulty, floor, depth, selected, state, operation, members, progress, pinned, beginner } = expedition;
  const floorMaps = expedition.floorMaps && Object.keys(expedition.floorMaps).length ? storedFloorMaps(expedition.floorMaps) : undefined;
  const { emergency, opening, index } = operation;
  const variant = book.stages.find(entry => entry.id === selected)?.variants[index]?.slug;
  try {
    if (!floorMaps && !pinned && !beginner?.length && !selected && !difficulty && floor === book.floors[0] && !members.length && !state.artifacts.length &&
        !Object.values(progress).some(route => route.open || route.checked.length) &&
        !state.squad && !state.ingots && !Object.values(state.choices).some(ids => ids.length)) {
      sessionStorage.removeItem(key(book.season));
      return;
    }
    sessionStorage.setItem(key(book.season), JSON.stringify({
      difficulty, floor, depth, selected, variant, operation: { emergency, opening }, state, members, progress, pinned, beginner, floorMaps,
    }));
  } catch { /* Keep the in-memory run usable if storage is denied or full. */ }
}
