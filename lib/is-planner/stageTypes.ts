export interface EnemyStats {
  hp: number | null;
  atk: number | null;
  def: number | null;
  res: number | null;
  attack_interval: number | null;
  move_speed: number | null;
  weight: number | null;
  aspd: number | null;
  physicalTaken: number;
  artsTaken: number;
}

export interface StageEnemy {
  id: string;
  name: string;
  slug?: string;
  icon?: string;
  rank: string;
  count: number;
  /** A conditional count describes one option, never a guaranteed contribution. */
  condition?: string;
  gate?: string;
  base: EnemyStats;
  level: number;
  form?: 'normal' | 'emergency';
}

export interface StageRune {
  mode: 'all' | 'emergency' | 'normal';
  type: 'mul' | 'add';
  targets?: string[];
  values: Partial<Record<keyof EnemyStats, number>>;
}
export interface Variant {
  slug: string;
  label: string;
  render?: string;
  description?: string;
  emergency?: string;
  emergencyRender?: string;
  enemies: StageEnemy[];
  runes?: StageRune[];
  replacements?: Partial<Record<'normal' | 'emergency', Record<string, string>>>;
  enabledGroups?: Partial<Record<'normal' | 'emergency', string[]>>;
  /** No stage record yet (a theme only CN has): no map, playback or Stage details page. */
  noRecord?: boolean;
  map?: string[][];
  tileKinds?: Record<string, import('@/lib/stages/stageTypes').StageTileKind>;
}

export interface Stage {
  id: string;
  name: string;
  kind: string;
  floors: string[];
  variants: Variant[];
}
export interface Difficulty {
  level: number;
  name: string;
  effects: string[];
  hpPerFloor: number;
  atkPerFloor: number;
  /** Enemy multipliers of this grade alone, where the stage book carries them (IS7 on). */
  hpScale?: number;
  atkScale?: number;
}
export interface StageBook {
  season: number;
  stages: Stage[];
  difficulties: Difficulty[];
  floors: string[];
  /** Floors without a number that sit at depth 6 or 7. Older books leave it to lateFloor's list. */
  lateFloors?: string[];
}
