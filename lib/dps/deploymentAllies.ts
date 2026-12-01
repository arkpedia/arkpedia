import { getAllOperators } from '../operators/operators';
import { getOperatorIconPath } from '../operators/operatorIcon';
import { getSkillIconPath } from '../operators/operatorIconPaths';
import { getSkillList, type Operator } from '../operators/operatorTypes';
import { parseModuleStatBonuses } from '../operators/operatorStats';
import type { Profile } from './calculator';
import { archiveSkill } from './archivedSkills';
import accountMap from '../../data/game-account-map.json';
import type { GameAccountMap } from '../planner/gameAccount';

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

function standardModules(op: Operator) {
  const imports = (accountMap as GameAccountMap).chars[op.internalName ?? '']?.modules;
  return (op.modules ?? []).filter(module => module.type === 'Upgrade').flatMap((module): NonNullable<Profile['module']>[] => {
    if (!module.name || /^(?:ISW|RA|SO)-/i.test(module.name) || !module.stages.length) return [];
    return [{
      name: module.name.split(':')[0],
      level: op.rarity === 6 ? 60 : op.rarity === 5 ? 50 : 40,
      statsOnly: true,
      importIndex: module.moduleId ? imports?.[module.moduleId] : undefined,
      stages: module.stages.map(stage => {
        const bonuses = parseModuleStatBonuses(stage.attributesIncreased?.replace(/\bRedeployment time\b/gi, 'Rdp.'));
        const stats = {
          max_hp: bonuses.hp ?? 0, atk: bonuses.atk ?? 0, def: bonuses.def ?? 0, magic_resistance: bonuses.res ?? 0,
          cost: bonuses.dp ?? 0, respawn_time: bonuses.redeploy ?? 0, block_cnt: bonuses.block ?? 0, attack_speed: bonuses.aspd ?? 0,
        };
        return { stats, tokenStats: {}, trait: {}, talents: {} };
      }),
    }];
  });
}

const potentialKeys: Record<string, string> = {
  hp: 'MAX_HP', 'max hp': 'MAX_HP', atk: 'ATK', def: 'DEF', res: 'MAGIC_RESISTANCE',
  aspd: 'ATTACK_SPEED', 'attack speed': 'ATTACK_SPEED', 'dp cost': 'COST', 'redeployment time': 'RESPAWN_TIME',
};

export function deploymentAllies(): Profile[] {
  return getAllOperators().flatMap((op) => {
    if (!op.internalName || !op.stats?.phases.length) return [];
    const id = op.internalName.split('_').at(-1)!;
    const [primary, alternate, third] = standardModules(op);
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
        buildStats: op.stats,
        phases: op.stats.phases.map((p) => ({
          maxLevel: p.maxLevel,
          start: p.base.atk,
          end: p.max.atk,
          interval: p.base.interval,
          block: p.base.block,
        })),
        potential: (op.potential?.levels ?? []).map((p): Record<string, number> => {
          const match = p.benefit.match(/^(DP cost|Redeployment time|ATK|DEF|Max HP|HP|RES|Attack Speed|ASPD)\s*([+-])\s*(\d+(?:\.\d+)?)/i);
          return match ? { [potentialKeys[match[1].toLowerCase()]]: Number(match[3]) * (match[2] === '-' ? -1 : 1) } : {};
        }),
        skills: getSkillList(op).map((skill, index) => ({
          ...archiveSkill(id, skill, index + 1),
          icon: skill.icon || getSkillIconPath(op.name, skill.name) || undefined,
        })),
        talents: [],
        module: primary ?? null,
        alternateModule: alternate ?? null,
        ...(third && { thirdModule: third }),
      } satisfies Profile,
    ];
  });
}
