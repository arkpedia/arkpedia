import projection from '../../config/dps-healing-extras.json';
import type { Build } from './calculator';
import { moduleData } from './moduleData';

type Fields = Record<string, number>;
type Candidate = { elite: number; level: number; potential: number; values: Fields };
const talents = projection.talents as unknown as Record<string, Candidate[][]>;
const skills: Record<string, Record<string, number | number[]>> = projection.skills;

export function recoveryTalent(b: Build, index: number): Fields {
  // Catherine scales her Device from the owner's level, elite and potential.
  const device = b.operator === 'cathy' && index === 0;
  const active = talents[device ? 'cathyDevice' : b.operator]?.[index]?.findLast(c => c.potential <= b.potential &&
    (b.elite > c.elite || (b.elite === c.elite && b.level >= c.level)));
  if (!active) return {};
  const override = device ? moduleData(b)?.token : moduleData(b)?.talents[index];
  return override ? { ...active.values, ...override } : active.values;
}

export function recoverySkill(b: Build): Fields {
  const params = skills[b.operator + ':' + b.skill] ?? {};
  return Object.fromEntries(Object.entries(params).map(([name, value]) =>
    [name, Array.isArray(value) ? value[b.rank - 1] : value]));
}

export const aakDrain = projection.haakDrain;
