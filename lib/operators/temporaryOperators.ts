import { portraitPath, skillIconPath } from '@/lib/account/portraits';
import type { SiteSearchEntry } from '@/lib/search/siteSearch';
import { normalizeForSearch } from '@/lib/search/searchNormalize';
import { operatorHref } from './operatorHref';
import type { Operator, SkillLevel } from './operatorTypes';
import type { SkillRangeChange } from './skillRangeChange';
import type { StatValues } from './operatorStats';

export interface TemporaryIdentity {
  id: string;
  name: string;
  rarity: number;
  profession: string;
  branch: string;
  group: 'elite' | 'reserve' | 'guest';
  mode: string;
  additionalModes?: string[];
  vouchers?: string[];
}

interface TemporaryStats {
  elite: number; level: number; hp: number; atk: number; def: number; res: number;
  cost: number; block: number; redeploy: number; interval: number;
}

export interface TemporaryOperator extends TemporaryIdentity, Pick<Operator, 'tags' | 'files' | 'review' | 'basicInfo' | 'physicalExam'> {
  position: string;
  trait: string;
  phases: (TemporaryStats & { start: TemporaryStats; rangeId: string })[];
  skills: {
    id: string; name: string; rank: string; description: string; sp: number; initialSp: number;
    duration: number; chargeType: string; activation: string; levels: SkillLevel[];
  }[];
  talents: { name: string; description: string; levels: { elite: number; level: number; name: string; description: string }[] }[];
  skillRanges?: Record<string, SkillRangeChange>;
}

export function temporaryIdentity({ id, name, rarity, profession, branch, group, mode, additionalModes, vouchers }: TemporaryOperator): TemporaryIdentity {
  return { id, name, rarity, profession, branch, group, mode, ...(additionalModes && { additionalModes }), ...(vouchers && { vouchers }) };
}

function statValues({ hp, atk, def, res, cost, block, redeploy, interval }: TemporaryStats): StatValues {
  return { hp, atk, def, res, dp: cost, block, redeploy, interval };
}

export function temporaryRosterRow(op: TemporaryOperator) {
  return { ...temporaryIdentity(op), max: statValues(op.phases.at(-1)!) };
}
export type TemporaryRosterRow = ReturnType<typeof temporaryRosterRow>;

// Keep a single path segment, even for Lord/Sharp. The game reuses names
// between modes and for some collectible operators.
export function temporaryPageName({ name, mode }: TemporaryIdentity) {
  const page = name.replaceAll('/', ' - ');
  return mode === 'Integrated Strategies' ? page : `${page} (${mode})`;
}

export function temporaryHref(op: TemporaryIdentity) {
  return operatorHref(temporaryPageName(op), null);
}

/** Adapt a reference record only at the detail-page boundary. */
export function temporaryDetail(op: TemporaryOperator): Operator {
  return {
    name: temporaryPageName(op), internalName: op.id, sourceRegion: 'Global',
    rarity: op.rarity, class: op.profession, branch: op.branch, position: op.position,
    tags: op.tags, trait: op.trait, faction: op.group === 'elite' ? 'Elite Op' : null,
    howToObtain: null, alternate: null, potential: { levels: [], totalCost: [] }, promotion: [],
    stats: {
      phases: op.phases.map(phase => ({
        elite: phase.elite, minLevel: phase.start.level, maxLevel: phase.level,
        base: statValues(phase.start), max: statValues(phase), rangeId: phase.rangeId,
      })),
      trust: { hp: 0, atk: 0, def: 0 },
    },
    skills: op.skills.map(skill => ({
      name: skill.name, icon: skillIconPath(skill.id, undefined), levels: skill.levels,
      activationType: skill.activation, recoveryType: skill.chargeType, duration: null,
    })),
    talents: op.talents.map(talent => ({
      name: talent.name, rows: talent.levels.map(level => ({
        name: level.name, stage: `Elite ${level.elite}`, potential: null, description: level.description,
      })),
    })),
    ...(op.files && { files: op.files }), ...(op.review && { review: op.review }),
    ...(op.basicInfo && { basicInfo: op.basicInfo }), ...(op.physicalExam && { physicalExam: op.physicalExam }),
  };
}

function aliases(op: TemporaryIdentity) {
  const terms = ['Temporary operators', 'Temporary recruitment', op.mode, ...(op.additionalModes ?? [])];
  if (op.mode === 'Integrated Strategies') terms.push('IS', `IS ${op.name}`);
  if (op.group === 'elite') terms.push('Rhodes Island Elite Operators');
  if (op.group === 'reserve') {
    // A Guard voucher in IS offers Reserve Operator - Melee, a Vanguard.
    terms.push('Reserve operators');
    for (const role of new Set([op.profession, ...(op.vouchers ?? [])])) {
      terms.push(`Reserve ${role}`, `Reserve Operator ${role}`);
    }
  }
  return terms;
}

export function temporarySearchEntry(op: TemporaryIdentity): SiteSearchEntry {
  return {
    kind: 'operator', temporary: true, title: op.name, href: temporaryHref(op), terms: aliases(op),
    sub: `Temporary · ${op.rarity}★ ${op.profession} · ${op.mode}`,
    icon: portraitPath(op.id + '#1'), rarity: op.rarity,
  };
}

// "Erato" occurs inside "Operator". Only allow word starts, and require
// at least three letters before matching broad aliases shared by many rows.
export function temporaryMatch(query: string, names: readonly string[], terms: readonly string[]) {
  const key = (s: string) => normalizeForSearch(s).replace(/\s+/g, ' ').trim();
  const normalized = key(query);
  const is = /^is(?: |$)/.test(normalized);
  if (is && !terms.includes('IS')) return false;
  const q = is ? normalized.slice(2).trim() : normalized;
  if (!q) return is;
  if (names.some(name => key(name).startsWith(q))) return true;
  if (q.length < 3) return false;
  return [...names, ...terms].some(term => (' ' + key(term).replaceAll('/', ' ')).includes(' ' + q));
}

// Keep mode variants of collectible operators on their profile and out of
// Temporary results. Always compare with the complete, unfiltered roster.
export function temporaryRecruits<T extends TemporaryIdentity>(records: T[], operators: readonly { name: string }[]): T[] {
  const collectible = new Set(operators.map(op => op.name));
  return records.filter(op => !collectible.has(op.name));
}

export function searchTemporaryOperators<T extends TemporaryIdentity>(operators: T[], query: string) {
  if (!query.trim()) return operators;
  return operators.filter(op => temporaryMatch(query, [op.name], aliases(op)));
}
