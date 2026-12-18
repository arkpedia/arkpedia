import type { StageGeometry, TileLegend } from '@/lib/stages/stageTypes';
import type { OperatorStats } from '@/lib/operators/operatorStats';
import type { OperatorModule, Potential } from '@/lib/operators/operatorTypes';

export interface RuneEffect {
  key: string;
  selector: { professionMask?: number; buildableMask?: number; deploymentType?: 'melee' | 'ranged'; heightTypeMask?: number; enemyIdFilter?: string[] | null; [key: string]: unknown };
  blackboard: { key: string; value?: number; valueStr?: string | null }[];
}
export interface Contract {
  id: string;
  runeId: string;
  name: string;
  description: string;
  score: number;
  /** The game's glyph for this contract on this map (the same rune can use another elsewhere). */
  icon?: string;
  group: string;
  exclusion: string | null;
  effects: RuneEffect[];
  x: number;
  y: number;
  adjacent: string[];
}
export interface ContractGroup { id: string; name: string; originalName: string; /** Extra risk for selecting the whole group (the game's "indicator set" completion). */ bonus?: number; x: number; y: number; width: number; contracts: Contract[] }
export type LocalizedNames = Partial<Record<'ja' | 'ko' | 'zh-CN', string>>;

export interface BattleplanMap {
  id: string;
  stage: string;
  name: string;
  originalName: string;
  area: string;
  areaNames?: LocalizedNames;
  main: boolean;
  /** Game art ids: the area picture and the region logo. */
  pic?: string;
  logo?: string;
  groups: ContractGroup[];
}
export interface BattleplanSeason { id: string; name: string; names?: LocalizedNames; number: number; maps: BattleplanMap[] }
export interface OperatorBuildData { name: string; rarity: number | null; className: string | null; position: string | null; stats: OperatorStats | null; potential: Potential; modules: OperatorModule[]; /** Trait or module lets it deploy on both tile types. */ bothTiles?: boolean; /** Base trait only, before equipping modules. */ innateBothTiles?: boolean }
export type CombatStats = Record<string, number | null>;
export interface BattleplanEnemy { id: string; slug: string; name: string; names?: LocalizedNames; icon: string | null; stats: CombatStats; conditional: boolean; hiddenGroups: string[] }
export type BattleplanLayout = Pick<StageGeometry, 'rows' | 'cols' | 'tileGrid' | 'tileLegend'> & {
  tileDescriptions?: TileLegend;
};
export interface CcbStageStats {
  life: number | null;
  deployment: number | null;
  initialDp: number | null;
  dpRecovery: number | null;
  squadSize?: number | null;
}
/** A spawn behind a hidden group, which a contract switches on: where and when it enters, for the stage view. */
export interface HiddenSpawn { group: string; enemy: string; enemy_id: string; count: number; time: number; route: number; wave: number }
export interface MapDetails { layout?: BattleplanLayout; enemies: BattleplanEnemy[]; variants: BattleplanEnemy[];
  hiddenSpawns?: HiddenSpawn[]; hiddenPaths?: Record<number, import('@/lib/stages/stagePlayback').PlaybackPath>; preview: string | null; fullPreview?: string; battle: CcbStageStats }
export interface BattleplanData {
  seasons: (Omit<BattleplanSeason, 'maps'> & { maps: (BattleplanMap & { /** null until the stage record is published. */ details: MapDetails | null })[] })[];
  operators: string[];
  /** Roster icon path per operator name. */
  operatorIcons: Record<string, string>;
  source: string;
  /** The stage page's tile legend, for the stage view opened from the Stage card. */
  stageTileLegend: unknown;
  /** False while the pulled records still number conditional spawns' routes the old way: the stage view then lists
   *  the enemies a contract fields but places none on the map (lib/ccb/server.ts conditionalRoutesFit). */
  hiddenSpawnsPlaced: boolean;
  /** The Holographic Combat Matrix batches, newest first (lib/ccb/matrix.ts). */
  matrix: import('./matrix').MatrixCatalogue;
}

export interface CcbSeasonSummary {
  number: number;
  name: string;
  names?: LocalizedNames;
  permanent: string;
  rotating: string[];
}

export interface MatrixBatchSummary {
  number: number;
  stages: string[];
}

export interface CcbOverviewSummary {
  seasons: CcbSeasonSummary[];
  operatorCount: number;
}

export interface MatrixOverviewSummary {
  batches: MatrixBatchSummary[];
  operatorCount: number;
}

export interface BattleplanManifest {
  catalogueUrl: string;
  matrixCatalogueUrl?: string;
  ccbSummary?: CcbOverviewSummary;
  matrixSummary?: MatrixOverviewSummary;
}
