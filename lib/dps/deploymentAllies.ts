import { getAllOperators } from '../operators/operators';
import { getOperatorIconPath } from '../operators/operatorIcon';
import { getSkillIconPath } from '../operators/operatorIconPaths';
import { getSkillList, type Operator } from '../operators/operatorTypes';
import type { Profile } from './calculator';
import { archiveSkill } from './archivedSkills';

function basicAttack(op: Operator): Profile['basicAttack'] {
  if (['Bard', 'Phalanx Caster', 'Liberator'].includes(op.branch ?? '')) return 'None';
  if (op.class === 'Medic') return op.branch === 'Incantation Medic' ? 'Arts' : 'Healing';
  if (op.class === 'Caster' || op.class === 'Supporter' && op.branch !== 'Artificer' || op.branch === 'Arts Fighter') return 'Arts';
  return 'Physical';
}

function skillTiming(op: Operator): Profile['skillTiming'] {
  const entries = getSkillList(op).flatMap((skill, i): [number, 'manual' | 'auto'][] => {
    if (skill.recoveryType !== 'Auto Recovery') return [];
    if (skill.activationType === 'Auto') return [[i + 1, 'auto']];
    if (skill.activationType === 'Manual') return [[i + 1, 'manual']];
    return [];
  });
  return entries.length ? Object.fromEntries(entries) : undefined;
}

const areaBranches = new Set(['Artilleryman', 'Blast Caster', 'Splash Caster', 'Spreadshooter', 'Reaper']);
const blockBranches = new Set(['Centurion', 'Crusher']);

export function deploymentAllies(): Profile[] {
  return getAllOperators().flatMap((op) => {
    if (!op.internalName || !op.stats?.phases.length) return [];
    const id = op.internalName.split('_').at(-1)!;
    return [
      {
        id,
        name: op.name,
        region: op.sourceRegion === 'CN' ? 'CN' : 'EN',
        rarity: op.rarity ?? 1,
        branch: op.branch ?? '',
        subclass: op.branch || undefined,
        icon: getOperatorIconPath(op),
        aliases: op.aliases,
        basicAttack: basicAttack(op),
        normalTargets: areaBranches.has(op.branch ?? '') ? 'area' : blockBranches.has(op.branch ?? '') ? 'block' : undefined,
        skillTiming: skillTiming(op),
        trust: op.stats.trust.atk,
        phases: op.stats.phases.map((p) => ({
          maxLevel: p.maxLevel,
          start: p.base.atk,
          end: p.max.atk,
          interval: p.base.interval,
          block: p.base.block,
        })),
        potential: (op.potential?.levels ?? []).map((p): Record<string, number> => {
          const match = p.benefit.match(/^(ATK|ASPD|Attack Speed)\s*\+\s*(\d+)/i);
          return match ? { [match[1].toUpperCase() === 'ATK' ? 'ATK' : 'ATTACK_SPEED']: Number(match[2]) } : {};
        }),
        skills: getSkillList(op).map((skill, index) => ({
          ...archiveSkill(id, skill, index + 1),
          icon: skill.icon || getSkillIconPath(op.name, skill.name) || undefined,
        })),
        talents: [],
        module: null,
        alternateModule: null,
      } satisfies Profile,
    ];
  });
}
