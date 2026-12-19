import { refreshArchiveSkill } from './archivedSkills';
import type { OperatorStats } from '../operators/operatorStats';
import type { Profile } from './calculator';
import type { Cycle, DamageRecovery } from './skillCasts';
import { fetchAsset } from '../assets/githubRetry.mjs';

export async function loadDpsCatalogue<T>(url: string, path: string, signal: AbortSignal, compatible?: (data: T) => boolean): Promise<T> {
  async function read(address: string): Promise<T> {
    const response = await fetchAsset(address, { signal });
    if (!response.ok) throw new Error('Calculator catalogue unavailable');
    const data = await response.json() as T;
    if (compatible && !compatible(data)) throw new Error('Calculator catalogue version is incompatible');
    return data;
  }
  try {
    return await read(url);
  } catch (error) {
    if (signal.aborted || url === path) throw error;
    return read(path);
  }
}

export const calculatorRosterVersion = 5;

export interface CalculatorRoster {
  version: typeof calculatorRosterVersion;
  operators: Profile[];
  enemyIcons: Record<string, string>;
  /** Each enemy's handbook slug by its game id, for its official name in the reader's language
   *  (display only). Absent in a roster written before it: the tools then print English. */
  enemySlugs?: Record<string, string>;
}

const moduleCode = (module: Profile['module'] | undefined) => module?.name.replace(/-Δ$/, '-D');

export function mergeCalculatorProfiles(roster: CalculatorRoster, reviewed: Profile[]) {
  const combined = new Map(roster.operators.map(profile => [profile.id, {
    ...profile,
    skills: profile.skills.map(skill => refreshArchiveSkill(profile.id, skill)),
  }]));
  for (const profile of reviewed) {
    const details = combined.get(profile.id);
    if (!details) {
      combined.set(profile.id, profile);
      continue;
    }
    const skills = new Map(details.skills.map(skill => [skill.slot, skill]));
    for (const skill of profile.skills) {
      const archived = skills.get(skill.slot);
      skills.set(skill.slot, { ...skill, icon: archived?.icon, archive: archived?.archive });
    }
    const modules = [details.module, details.alternateModule, details.thirdModule];
    const primary = profile.module ?? details.module;
    const alternate = profile.alternateModule ?? modules.find(module => module && moduleCode(module) !== moduleCode(primary)) ?? null;
    const withImportIndex = (module: Profile['module']) => module && {
      ...module, importIndex: modules.find(entry => entry && moduleCode(entry) === moduleCode(module))?.importIndex,
    };
    combined.set(profile.id, {
      ...profile,
      module: withImportIndex(primary),
      alternateModule: withImportIndex(alternate),
      thirdModule: modules.find(module => module && moduleCode(module) !== moduleCode(primary) && moduleCode(module) !== moduleCode(alternate)),
      icon: details.icon, subclass: details.subclass, aliases: details.aliases, buildStats: details.buildStats,
      skillTiming: details.skillTiming, normalTargets: details.normalTargets,
      phases: profile.phases.map((phase, i) => ({ ...phase, block: details.phases[i]?.block })),
      skills: [...skills.values()].sort((a, b) => a.slot - b.slot),
    });
  }
  return [...combined.values()];
}

export type AttackType = 'Physical' | 'Arts';
type DefenseStats = { hp: number; def: number; res: number; dp: number };

export interface EnemyAbility {
  name: string;
  type: AttackType | 'True';
  scale: number;
  firstReady: number;
  cooldown: number;
  delay: number;
  mode: 'next-hit' | 'separate' | 'charge' | 'aura';
}

export interface PatriotStances {
  marchingAtk: number;
  ruinationAtk: number;
  ruinationInterval: number;
  revival: { atk: number; duration: number; interval: number };
  aura: EnemyAbility;
  spear: EnemyAbility;
}

export interface DefenderSkillRank {
  def?: number;
  res?: number;
  hp?: number;
  regeneration?: number;
  regenerationRatio?: number;
  healOnAttack?: number;
  duration: number | null;
  sp?: Cycle & { kind?: DamageRecovery['kind'] };
}

export interface DefenderSkill {
  slot: number;
  name: string;
  icon?: string;
  ranks: DefenderSkillRank[];
}

export interface Attacker {
  id: string;
  name: string;
  code: string | null;
  types: AttackType[];
  levels: { level: number; atk: number; interval: number; ability?: EnemyAbility; patriot?: PatriotStances }[];
}

export interface Defender {
  id: string;
  name: string;
  stats: OperatorStats;
  potential: (Partial<DefenseStats> & { aspd?: number })[];
  blocksDirectHealing: boolean;
  ranged?: boolean;
  skills?: DefenderSkill[];
}

export const survivalRosterVersion = 2;

export interface SurvivalRoster {
  version: typeof survivalRosterVersion;
  enemies: Attacker[];
  operators: Defender[];
}
