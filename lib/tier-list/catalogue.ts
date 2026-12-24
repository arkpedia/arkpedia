/**
 * The art the Tier List maker can rank (pages/polls/tier-list.tsx), as the build compiles it
 * (scripts/build/build-operator-search.ts -> data/tier-list-catalogue.json).
 *
 * Grouped by operator so a path's folder and the operator's name are written once. Every
 * path was resolved against the asset index when the file was built: an operator, outfit or
 * skill whose art is not published is left out, whichever server it comes from, so no tile
 * is a blank square. Nothing here says Global or CN.
 */
import { getBaseSkillIconPath, getSkillIconPath } from '@/lib/operators/operatorIconPaths';

export type TierGame = 'arknights' | 'endfield';
export const TIER_GAMES: readonly TierGame[] = ['arknights', 'endfield'];

export type TierKind =
  | 'icons' | 'e0' | 'e2' | 'skins' | 'skills' | 'baseSkills'
  | 'enemies' | 'factions' | 'stories' | 'archetypes' | 'npcs' | 'gamemodes' | 'events'
  | 'efOperators' | 'efBosses' | 'efMusic' | 'efPatches' | 'efStories' | 'efCharStories' | 'efGamemodes' | 'efMaps';

export const TIER_KINDS: readonly TierKind[] = [
  'icons', 'e0', 'e2', 'skins', 'skills', 'baseSkills',
  'enemies', 'factions', 'stories', 'archetypes', 'npcs', 'gamemodes', 'events',
  'efOperators', 'efBosses', 'efMusic', 'efPatches', 'efStories', 'efCharStories', 'efGamemodes', 'efMaps',
];

/** The kinds that are an operator's, which the rarity checkboxes narrow; the rest have no rarity. */
export const OPERATOR_KINDS: ReadonlySet<TierKind> = new Set(['icons', 'e0', 'e2', 'skins', 'skills', 'baseSkills', 'efOperators']);
/** Arknights operator kinds that localize through the official Arknights record-names catalogue. */
export const ARKNIGHTS_OPERATOR_KINDS: ReadonlySet<TierKind> = new Set(['icons', 'e0', 'e2', 'skins', 'skills', 'baseSkills']);
/** Kinds belonging to Arknights: Endfield. */
export const ENDFIELD_KINDS: ReadonlySet<TierKind> = new Set(['efOperators', 'efBosses', 'efMusic', 'efPatches', 'efStories', 'efCharStories', 'efGamemodes', 'efMaps']);
/** Landscape/banner kinds drawn in 16:9 rectangular tiles instead of 1:1 squares. */
export const WIDE_KINDS: ReadonlySet<TierKind> = new Set([
  'events', 'gamemodes', 'stories',
  'efPatches', 'efStories', 'efMaps', 'efGamemodes', 'efCharStories',
]);
export const WIDE_TILE_RATIO = 16 / 9;
export type TileAspect = 'square' | 'wide';
export const isWideKind = (kind: TierKind): boolean => WIDE_KINDS.has(kind);
export const tileAspect = (kind: TierKind): TileAspect => (WIDE_KINDS.has(kind) ? 'wide' : 'square');

export const TIER_RARITIES: readonly number[] = [6, 5, 4, 3, 2, 1];
export const ENDFIELD_RARITIES: readonly number[] = [6, 5, 4];

export const kindGame = (kind: TierKind): TierGame => (ENDFIELD_KINDS.has(kind) ? 'endfield' : 'arknights');
export const defaultKindsForGame = (game: TierGame): TierKind[] => (game === 'endfield' ? ['efOperators'] : ['icons']);
export const gameFromKinds = (kinds: readonly TierKind[]): TierGame => (kinds.length > 0 && kinds.every((k) => ENDFIELD_KINDS.has(k)) ? 'endfield' : 'arknights');

/** A board made in Arkpedia's maker, for the Endfield one: itself when all it holds is Endfield's (when
 *  it holds nothing, when its filters are), with filters that offer Endfield's items; else null. */
export function endfieldBoard<T extends { kinds: TierKind[]; rarities: number[] }>(board: T, placed: readonly string[]): T | null {
  const own = gameFromKinds(board.kinds) === 'endfield';
  if (placed.length ? !placed.every(id => id.startsWith('ef:')) : !own) return null;
  return { ...board, kinds: own ? board.kinds : defaultKindsForGame('endfield'), rarities: ensureGameRarities('endfield', board.rarities) };
}

/** Ensure switching games never leaves the default operator filter with zero active rarities. */
export function ensureGameRarities(game: TierGame, rarities: readonly number[]): number[] {
  if (game === 'endfield') {
    return rarities.some((r) => ENDFIELD_RARITIES.includes(r)) ? [...rarities] : [...ENDFIELD_RARITIES];
  }
  return rarities.some((r) => TIER_RARITIES.includes(r)) ? [...rarities] : [6, 5];
}

/** Swap the organization prefix of a localized eyebrow when Endfield is active, preserving the trailing section label. */
export function makerEyebrow(eyebrow: string, game: TierGame): string {
  if (game !== 'endfield') return eyebrow;
  const sep = eyebrow.indexOf(' // ');
  return sep >= 0 ? `Endfield Industries${eyebrow.slice(sep)}` : 'Endfield Industries // Community';
}
/** The promotion art the asset repository holds, by its file label. The game draws no
 *  separate Elite 1 illustration, so there is none to offer. */
export const TIER_ART_STAGES = ['Base', 'Elite 2'] as const;
export type TierArtStage = (typeof TIER_ART_STAGES)[number];

export interface TierCatalogueOperator {
  /** The game's character id (char_...), which no translation changes. */
  id: string;
  name: string;
  rarity: number;
  /** The roster portrait, or null while it is unpublished. */
  icon: string | null;
  /** The full illustrations it has, of TIER_ART_STAGES; their paths follow from the name
   *  and rarity (artPath), so only the labels travel. */
  art: TierArtStage[];
  /** Outfits with a full illustration: [skin id, outfit name, illustration path]. In all
   *  three lists the path is left out where it is the one the names give (the usual case). */
  skins: [string, string, string?][];
  /** Skills with an icon: [slot (1-based), skill name, icon path]. */
  skills: [number, string, string?][];
  /** Base skills with an icon: [the game's buff id, skill name, icon path]. */
  baseSkills: [string, string, string?][];
}
export interface TierCatalogue {
  operators: TierCatalogueOperator[];
  /** Enemies with a handbook icon: [the handbook slug (the enemy page's address), name,
   *  icon path where it is not the name's own]. Absent from a catalogue built before they joined. */
  enemies?: [string, string, string?][];
  /** Factions with an emblem, by name (the emblem's file in /faction-icons/). */
  factions?: string[];
  /** Main story chapters, side stories and vignettes with art: [the game's id, title, art path]. */
  stories?: [string, string, string?][];
  /** Operator branches (archetypes) with an emblem in /branch-icons/. */
  archetypes?: string[];
  /** Deduplicated named story NPCs with a portrait in /npc-icons/. */
  npcs?: string[];
  /** Arknights game modes and individual themes/seasons: [id, name, art path]. */
  gamemodes?: [string, string, string][];
  /** Deduplicated Arknights events with poster art: [id, name, poster path]. */
  events?: [string, string, string][];
  /** The matching content release publishes a separate operator detail table. */
  efPreviews?: true;
  /** Endfield operators: [id, name, rarity, icon path?]. */
  efOperators?: [string, string, number, string?][];
  /** Endfield bosses: [id, name, icon path?]. */
  efBosses?: [string, string, string?][];
  /** Endfield music tracks: [songId, songName, albumName, coverFilename]. */
  efMusic?: [string, string, string, string][];
  /** Endfield version patches: [id, version, title, art path]. */
  efPatches?: [string, string, string, string][];
  /** Endfield story arcs: [id, name, art path]. */
  efStories?: [string, string, string][];
  /** Endfield narrative events. Old portrait-only records lack a story title. */
  efCharStories?: [id: string, operator: string, image?: string, title?: string][];
  /** Endfield gamemodes: [id, name, art path?]. */
  efGamemodes?: [string, string, string?][];
  /** Endfield maps: [id, name, art path?]. */
  efMaps?: [string, string, string?][];
}

export type OptionalTierCatalogueKey = Exclude<keyof TierCatalogue, 'operators' | 'efPreviews'>;

const OPTIONAL_TIER_CATALOGUE_KEY_MAP: Record<OptionalTierCatalogueKey, true> = {
  enemies: true, factions: true, stories: true,
  archetypes: true, npcs: true, gamemodes: true, events: true,
  efOperators: true, efBosses: true, efMusic: true, efPatches: true,
  efStories: true, efCharStories: true, efGamemodes: true, efMaps: true,
};

export const OPTIONAL_TIER_CATALOGUE_KEYS = Object.keys(OPTIONAL_TIER_CATALOGUE_KEY_MAP) as OptionalTierCatalogueKey[];

// Older compilers used the same category for portrait cutouts. Only an event
// title and its own picture are usable by the story picker.
type StoryRow = NonNullable<TierCatalogue['efCharStories']>[number];
function hasStoryArt(row: StoryRow): row is [string, string, string, string] {
  return !!row[2] && !!row[3] && !row[2].includes('/character-stories/');
}

export function missingTierCatalogueKeys(catalogue: TierCatalogue): OptionalTierCatalogueKey[] {
  return OPTIONAL_TIER_CATALOGUE_KEYS.filter(key => key === 'efCharStories'
    ? !catalogue.efCharStories?.some(hasStoryArt) : !catalogue[key]?.length);
}

function copyCatalogueKey<K extends OptionalTierCatalogueKey>(target: TierCatalogue, source: TierCatalogue, key: K): void {
  const value = source[key];
  if (value?.length) target[key] = value;
}

/** Fill any optional TierCatalogue keys that an older live content release omitted (or left
 *  unusable) from the deployment's bundled catalogue, preserving every usable live key. */
export function mergeTierCatalogue(live: TierCatalogue, bundled: TierCatalogue): TierCatalogue {
  const missing = missingTierCatalogueKeys(live);
  const needsOperators = !live.operators?.length && Boolean(bundled.operators?.length);
  if (!needsOperators && !missing.length) return live;
  const merged: TierCatalogue = {
    ...live,
    ...(needsOperators ? { operators: bundled.operators } : {}),
  };
  for (const key of missing) copyCatalogueKey(merged, bundled, key);
  return merged;
}

export interface TierItem {
  id: string;
  efPreviews?: true;
  kind: TierKind;
  rarity: number;
  operator: string;
  /** What the tile is called in full: the operator, or "Operator - Outfit / Skill / Elite 2". */
  name: string;
  /** The name plate on the tile: whose it is (the operator, the enemy, the faction, the story)... */
  label: string;
  /** ...and, under it, which of theirs: "Skill 2", "E2", the outfit's or base skill's name. */
  sub?: string;
  /** Rarity 0 is an item that has none (an enemy, a faction, a story). */
  /** The picture's path. A full illustration (kinds e0, e2 and skins) is drawn from its
   *  small rendition (tileImage), never from this file. */
  image: string;
}

const RARITY_WORDS: Record<number, string> = { 6: 'six', 5: 'five', 4: 'four', 3: 'three', 2: 'two', 1: 'one' };
/** The unescaped illustration path from lib/skins/skins.ts. Join once so large
 * catalogues don't retain intermediate strings for each illustration. */
export const artPath = (name: string, rarity: number, label: string) =>
  [`/${RARITY_WORDS[rarity]}-star-skins/`, String(name), ' - ', String(label), '.webp'].join('');
/** The paths the catalogue leaves out, from the names (the same helpers the build compared with). */
export const skillPath = (operator: string, skill: string) => getSkillIconPath(operator, skill)!;
export const baseSkillPath = (operator: string, skill: string) => getBaseSkillIconPath(operator, { name: skill })!;

export const operatorItemId = (id: string) => `op:${id}`;
export const skinItemId = (id: string) => `skin:${id}`;
export const skillItemId = (operatorId: string, slot: number) => `skill:${operatorId}:${slot}`;
export const artItemId = (operatorId: string, stage: TierArtStage) => `art:${operatorId}:${stage === 'Base' ? 0 : 2}`;
export const baseSkillItemId = (operatorId: string, buffId: string) => `base:${operatorId}:${buffId}`;

export const enemyItemId = (id: string) => `enemy:${id}`;
export const factionItemId = (name: string) => `faction:${name}`;
export const storyItemId = (id: string) => `story:${id}`;
export const archetypeItemId = (name: string) => `branch:${name}`;
export const npcItemId = (name: string) => `npc:${name}`;
export const gamemodeItemId = (id: string) => `mode:${id}`;
export const eventItemId = (id: string) => `event:${id}`;

export const efOperatorItemId = (id: string) => `ef:op:${id}`;
export const efBossItemId = (id: string) => `ef:boss:${id}`;
export const efMusicItemId = (id: string) => `ef:music:${id}`;
export const efPatchItemId = (id: string) => `ef:patch:${id}`;
export const efStoryItemId = (id: string) => `ef:story:${id}`;
export const efCharStoryItemId = (id: string) => `ef:cstory:${id}`;
export const efGamemodeItemId = (id: string) => `ef:mode:${id}`;
export const efMapItemId = (id: string) => `ef:map:${id}`;

export const enemyIconPath = (name: string) => `/enemies-icons/${name}.webp`;
export const factionIconPath = (name: string) => `/faction-icons/${name}.webp`;
export const storyArtPath = (id: string) => `/content-art/${id}.webp`;
export const archetypeIconPath = (name: string) => `/branch-icons/${name}.webp`;
export const npcIconPath = (name: string) => `/npc-icons/${name}.webp`;

const efAssetPath = (folder: string, name: string) => `/endfield/${folder}/${name}.webp`;
export const efOperatorIconPath = (name: string) => efAssetPath('operators', name);
export const efBossIconPath = (name: string) => efAssetPath('bosses', name);
export const efAlbumCoverPath = (filename: string) => `/album-covers/${filename}`;
export const efGamemodeArtPath = (name: string) => efAssetPath('gamemodes', name);
export const efMapArtPath = (name: string) => efAssetPath('maps', name);

/** Every rankable item, in pool order: operators by rarity down, then name, each operator's
 *  portrait, illustrations, outfits, skills and base skills together; then the other Arknights
 *  categories; then the Endfield categories, in the catalogue's order. */
export function catalogueItems(catalogue: TierCatalogue): TierItem[] {
  const operators = [...catalogue.operators].sort((a, b) => b.rarity - a.rarity || a.name.localeCompare(b.name));
  const efOperators = [...(catalogue.efOperators ?? [])].sort((a, b) => b[2] - a[2] || a[1].localeCompare(b[1]));
  const of = (op: TierCatalogueOperator) => ({ rarity: op.rarity, operator: op.name, label: op.name });
  return [
    ...operators.flatMap((op): TierItem[] => [
      ...(op.icon ? [{ ...of(op), id: operatorItemId(op.id), kind: 'icons' as const, name: op.name, image: op.icon }] : []),
      ...op.art.map((stage) => ({ ...of(op), id: artItemId(op.id, stage), kind: stage === 'Base' ? 'e0' as const : 'e2' as const, name: `${op.name} - ${stage}`, sub: stage === 'Base' ? 'E0' : 'E2', image: artPath(op.name, op.rarity, stage) })),
      ...op.skins.map(([id, name, image]) => ({ ...of(op), id: skinItemId(id), kind: 'skins' as const, name: `${op.name} - ${name}`, sub: name, image: image ?? artPath(op.name, op.rarity, name) })),
      ...op.skills.map(([slot, name, image]) => ({ ...of(op), id: skillItemId(op.id, slot), kind: 'skills' as const, name: `${op.name} - ${name}`, sub: `Skill ${slot}`, image: image ?? skillPath(op.name, name) })),
      ...op.baseSkills.map(([buff, name, image]) => ({ ...of(op), id: baseSkillItemId(op.id, buff), kind: 'baseSkills' as const, name: `${op.name} - ${name}`, sub: name, image: image ?? baseSkillPath(op.name, name) })),
    ]),
    ...(catalogue.enemies ?? []).map(([id, name, image]): TierItem => ({ id: enemyItemId(id), kind: 'enemies', rarity: 0, operator: name, name, label: name, image: image ?? enemyIconPath(name) })),
    ...(catalogue.factions ?? []).map((name): TierItem => ({ id: factionItemId(name), kind: 'factions', rarity: 0, operator: name, name, label: name, image: factionIconPath(name) })),
    ...(catalogue.stories ?? []).map(([id, title, image]): TierItem => ({ id: storyItemId(id), kind: 'stories', rarity: 0, operator: title, name: title, label: title, image: image ?? storyArtPath(id) })),
    ...(catalogue.archetypes ?? []).map((name): TierItem => ({ id: archetypeItemId(name), kind: 'archetypes', rarity: 0, operator: name, name, label: name, image: archetypeIconPath(name) })),
    ...(catalogue.npcs ?? []).map((name): TierItem => ({ id: npcItemId(name), kind: 'npcs', rarity: 0, operator: name, name, label: name, image: npcIconPath(name) })),
    ...(catalogue.gamemodes ?? []).map(([id, name, image]): TierItem => ({ id: gamemodeItemId(id), kind: 'gamemodes', rarity: 0, operator: name, name, label: name, image })),
    ...(catalogue.events ?? []).map(([id, name, image]): TierItem => ({ id: eventItemId(id), kind: 'events', rarity: 0, operator: name, name, label: name, image })),
    ...efOperators.map(([id, name, rarity, image]): TierItem => ({ id: efOperatorItemId(id), kind: 'efOperators', ...(catalogue.efPreviews && { efPreviews: true }), rarity, operator: name, name, label: name, image: image ?? efOperatorIconPath(name) })),
    ...(catalogue.efBosses ?? []).map(([id, name, image]): TierItem => ({ id: efBossItemId(id), kind: 'efBosses', rarity: 0, operator: name, name, label: name, image: image ?? efBossIconPath(name) })),
    ...(catalogue.efMusic ?? []).map(([id, songName, albumName, cover]): TierItem => ({ id: efMusicItemId(id), kind: 'efMusic', rarity: 0, operator: songName, name: `${songName} - ${albumName}`, label: songName, sub: albumName, image: efAlbumCoverPath(cover) })),
    ...(catalogue.efPatches ?? []).map(([id, version, title, image]): TierItem => ({ id: efPatchItemId(id), kind: 'efPatches', rarity: 0, operator: title, name: `${version} — ${title}`, label: version, sub: title, image })),
    ...(catalogue.efStories ?? []).map(([id, name, image]): TierItem => ({ id: efStoryItemId(id), kind: 'efStories', rarity: 0, operator: name, name, label: name, image })),
    ...(catalogue.efCharStories ?? []).filter(hasStoryArt).map(([id, operator, image, title]): TierItem => ({
      id: efCharStoryItemId(id), kind: 'efCharStories', rarity: 0, operator, name: `${operator} - ${title}`, label: operator, sub: title, image,
    })),
    ...(catalogue.efGamemodes ?? []).map(([id, name, image]): TierItem => ({ id: efGamemodeItemId(id), kind: 'efGamemodes', rarity: 0, operator: name, name, label: name, image: image ?? efGamemodeArtPath(name) })),
    ...(catalogue.efMaps ?? []).map(([id, name, image]): TierItem => ({ id: efMapItemId(id), kind: 'efMaps', rarity: 0, operator: name, name, label: name, image: image ?? efMapArtPath(name) })),
  ];
}
