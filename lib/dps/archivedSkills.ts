import type { DamageType, Profile } from './calculator';
import type { Skill, SkillLevel } from '../operators/operatorTypes';

export type TargetRule = number | 'area' | 'block';

export interface ArchivedAction {
  kind: 'attack' | 'cast' | 'tick' | 'trigger';
  type?: DamageType;
  targets?: TargetRule;
  nextAttack?: true;
  melee?: true;
  permanent?: true;
  splashScale?: number;
  cluster?: true;
}

export interface SkillReference {
  descriptions: string[];
  actions: (ArchivedAction | null)[];
}

// Archived descriptions distinguish attack count, individual hits and enemies hit.
// Only expressions describing the selected damage action participate in its calculation.
function targets(text: string): TargetRule | undefined {
  const extra = text.match(/attack target count \+(\d+)|(?:hits?|attacks?)\s+(\d+|one)\s+(?:additional|extra)\s+(?:targets?|enem(?:y|ies))/i);
  if (extra) return 1 + (extra[2]?.toLowerCase() === 'one' ? 1 : Number(extra[1] ?? extra[2]));
  const targeting = text.split(/[;\n]|(?<=[a-z])\.\s|,\s/gi)
    .filter(clause => /attack|damage|\bhits?\b|攻击|伤害/i.test(clause)).join(' ');
  const limit = targeting.match(/(?:up to|at most|(?:attacks?|strikes?|hits?)\s+|同时攻击|最多)\s*(\d+)\s*(?:(?:different|nearby|ground|surrounding|blocked)\s+)*(?:targets?|enemies|个(?:敌人|目标))/i);
  if (limit) return Number(limit[1]);
  if (/all (?:enemies )?(?:blocked enemies|blocked targets)|all blocked|攻击阻挡的所有敌人/i.test(text)) return 'block';
  if (/(?:all (?:nearby |surrounding |ground |of the )?(?:enemies|targets)|所有(?:敌人|目标))/i.test(text)) return 'area';
}

const damageTypes: Record<string, DamageType> = {
  physical: 'Physical', arts: 'Arts', true: 'True', elemental: 'Elemental',
};
const reviewedParameters: Record<string, Record<string, number>> = {
  // Constant across ranks in the pinned skill table.
  'amgoat:3': { base_attack_time: -1.1 },
  'mlynr:2': { base_attack_time: 0.3 },
};

function damageAction(description: string, duration: number, modifiers: Record<string, number>, parameters?: Record<string, number>) {
  const text = description.replace(/<[^>]+>/g, '');
  const standalone = /summon|deployable|substitute|drone|trap|mine\b|turret|reflect|retaliat|counterattack|Ammo|can only use once|loses? [\d.]+ HP per second/i;
  if (standalone.test(text)) return null;
  const nextAttack = /next attack(?:'s)?\b|next (?:normal )?(?:hit|strike)\b|下次攻击/i.test(text);
  const permanent = /(?:unlimited|infinite) duration|持续时间无限/i.test(text);
  const toggle = /can switch between the original state/i.test(text);
  const explicit = [...text.matchAll(/(\d+(?:\.\d+)?)%\s*(?:of\s+)?(?:ATK\s*)?(?:as\s+)?(Physical|Arts|True|Elemental)\s+damage/gi)];
  const typed = explicit[0];
  const direct = typed ?? text.match(/(?:deals?\s+|(?:ATK|power) (?:of the next attack )?(?:increases? )?to\s+)(\d+(?:\.\d+)?)%\s*(?:of\s+)?(?:ATK|damage)/i)
    ?? (nextAttack ? text.match(/increases? (?:the )?ATK of (?:the )?next attack to (\d+(?:\.\d+)?)%/i) : null);
  const converted = text.match(/(?:damage dealt turns into|attacks (?:now )?deal|damage becomes)\s+(Physical|Arts|True|Elemental) damage/i);
  const type = damageTypes[(typed?.[2] ?? converted?.[1] ?? '').toLowerCase()];
  if (/immediately[\s\S]*(?:afterwards|subsequent|then releases)/i.test(text)) return null;
  const splashScale = /deals half damage to enemies (?:around|surrounding) the target/i.test(text) ? 0.5 : undefined;
  const appliedTargets = splashScale ? 'area' : targets(text);
  const hits = Number(text.match(/attacks (?:hit|around[^.]* hit) (\d+) times|attacks? (\d+) times(?: in a row)?/i)?.slice(1).find(Boolean)
    ?? (/attack(?:s)? (?:turns? into|becomes?) double strikes|attacks (?:hit|deal damage) twice|attacks deal \d+(?:\.\d+)?% ATK twice/i.test(text) ? 2 : 0));
  const statBuff = Object.hasOwn(modifiers, 'atk') || Object.hasOwn(modifiers, 'attack_speed');
  const hasDifferentCadence = /attack interval (?:reduces|increases|decreases|is reduced|is increased)|攻速间隔|攻击间隔/i.test(text);
  if (hasDifferentCadence && !parameters?.base_attack_time) return null;
  const doubleStrike = explicit.length === 2 && nextAttack && /to (?:it|the target) again/i.test(text)
    && explicit.every(match => match[1] === typed[1] && match[2] === typed[2]);
  if (explicit.length > 1 && !doubleStrike || /additional (?:\d+% ATK |\d+% of ATK as )?(?:physical|arts|true|elemental) damage|damage per second|每秒造成/i.test(text)) return null;
  if (/stops attacking/i.test(text) && !/stops attacking for [\d.]+ seconds after using this skill/i.test(text)) return null;
  if (typed && /when skill (?:ends|expires).+?deals|after skill (?:ends|expires).+?deals|each time this skill|after a delay/i.test(text)) return null;
  if (direct) modifiers.atk_scale = Number(direct[1]) / 100;
  if (doubleStrike) modifiers.hits = 2;
  if (hits > 1) modifiers.hits = hits;
  const block = text.match(/\bBlock\s*\+(\d+)/i)?.[1];
  if (block) modifiers.block = Number(block);
  const singleTargetBonus = text.match(/when attacking only one enemy,\s*deal (\d+(?:\.\d+)?)% ATK/i);
  if (singleTargetBonus) {
    delete modifiers.atk_scale;
    modifiers.single_target_scale = Number(singleTargetBonus[1]) / 100;
  }
  const ignore = text.match(/ignor(?:es|ing)\s+(\d+(?:\.\d+)?)\s+(?:points\s+)?of (?:the target's |their )?DEF/i);
  if (ignore) modifiers.def_ignore = Number(ignore[1]);
  const downtime = text.match(/(?:stops attacking for|is Stunned for) ([\d.]+) seconds after (?:using this skill|the skill duration)/i)?.[1];
  if (downtime) modifiers.downtime = Number(downtime);
  Object.assign(modifiers, parameters);
  const period = text.match(/every (\d+(?:\.\d+)?) seconds?/i);
  if (direct && period && duration > 0 && !statBuff && !/normal attacks|next attack/i.test(text)) {
    modifiers.period = Number(period[1]);
    return { kind: 'tick', type, targets: appliedTargets } satisfies ArchivedAction;
  }
  if (direct && (!(duration > 0 || permanent || toggle) || nextAttack)
    && !/random|(?:deployed|deployment) for|targets? is|regenerates?|bombs on|can store.*ammo/i.test(text))
    return { kind: 'cast', type, targets: appliedTargets,
      ...(nextAttack && { nextAttack: true }), ...(splashScale && { splashScale }) } satisfies ArchivedAction;
  if ((duration > 0 || permanent || toggle) && (statBuff || direct || hits || type || appliedTargets)
    && !/every \d|each second|upon activation|after deployment, immediately|when (?:deployed|the skill) .+?deals|immediately performs/i.test(text))
    return { kind: 'attack', type, targets: appliedTargets,
      ...(/regarded as Melee Attack|ranged attacks (?:no longer deal reduced damage|damage reduction.*removed)|damage reduction of ranged attacks is removed/i.test(text) && { melee: true }),
      ...((permanent || toggle) && { permanent: true }) } satisfies ArchivedAction;
  return null;
}

function compileRank(level: SkillLevel, parameters?: Record<string, number>) {
  const description = level.description ?? '';
  const atk = description.match(/(?:^|[\s,;])(?:ATK|攻击力)\s*([+-]\d+(?:\.\d+)?)%/i)?.[1];
  const speed = description.match(/(?:^|[\s,;])(?:ASPD|Attack Speed|攻击速度)\s*([+-]\d+(?:\.\d+)?)/i)?.[1];
  const duration = Number(level.duration) || 0;
  const rank: Record<string, number> = {
    duration, sp: Number(level.spCost) || 0, initialSp: Number(level.initialSp) || 0,
    ...(atk !== undefined && { atk: Number(atk) / 100 }),
    ...(speed !== undefined && { attack_speed: Number(speed) }),
  };
  const charges = description.match(/can store\s*(\d+)\s*charge/i);
  if (charges) rank.charges = Number(charges[1]);
  const limit = description.match(/(?:only be used once|only be used (\d+) times) per battle/i);
  if (limit) rank.skill_max_trigger_time = Number(limit[1] ?? 1);
  const action = damageAction(description, duration, rank, parameters);
  return { rank, action };
}

function compileSkillRank(operator: string, slot: number, level: SkillLevel): {
  rank: Record<string, number>;
  action: ArchivedAction | null;
} {
  const { rank, action } = compileRank(level, reviewedParameters[operator + ':' + slot]);
  const text = level.description ?? '';
  // Some translated descriptions blend several independent actions. The
  // archived clauses below identify the packet evaluated by the calculator.
  if (operator === 'amiya' && slot === 2) {
    const bolt = text.match(/fires (\d+) times with (\d+(?:\.\d+)?)% ATK/i);
    if (bolt) return { rank: { ...rank, hits: Number(bolt[1]), atk_scale: Number(bolt[2]) / 100, downtime: 10 },
      action: { kind: 'attack', type: 'Arts', targets: 1 } satisfies ArchivedAction };
  }
  if (operator === 'cqbw' && slot === 2) {
    const trap = text.match(/deal(?:s|ing)? (\d+(?:\.\d+)?)% Physical damage to all nearby enemies/i);
    if (trap) return { rank: { ...rank, atk_scale: Number(trap[1]) / 100 },
      action: { kind: 'trigger', type: 'Physical', targets: 'area' } satisfies ArchivedAction };
  }
  if (operator === 'cqbw' && slot === 3) {
    const bombs = text.match(/places bombs on up to (\d+) enemies[\s\S]+each dealing (\d+(?:\.\d+)?)% ATK as Physical damage/i);
    if (bombs) return { rank: { ...rank, bombs: Number(bombs[1]), atk_scale: Number(bombs[2]) / 100 },
      action: { kind: 'cast', type: 'Physical', targets: 'area', cluster: true } satisfies ArchivedAction };
  }
  if (operator === 'irene' && slot === 3) {
    const barrage = text.match(/deal (\d+(?:\.\d+)?)% ATK as Physical damage to all nearby[\s\S]+bombard (\d+) times, each hit dealing (\d+(?:\.\d+)?)% ATK/i);
    if (barrage) return { rank: { ...rank, atk_scale: Number(barrage[1]) / 100,
      followup_hits: Number(barrage[2]), followup_scale: Number(barrage[3]) / 100 },
      action: { kind: 'cast', type: 'Physical', targets: 'area', cluster: true } satisfies ArchivedAction };
  }
  if (operator === 'ulpia' && slot === 1 && action) {
    const count = text.match(/dragging (\d+) enemies/i)?.[1];
    if (count) return { rank, action: { ...action, targets: Number(count) } };
  }
  if (operator === 'pinecn' && slot === 1 && action) return { rank, action: { ...action, targets: 'area' as const } };
  if (operator === 'mlynr' && slot === 3) {
    const strike = text.match(/attacks hit (\d+) targets for (\d+(?:\.\d+)?)% ATK as Physical damage/i);
    if (strike) return { rank: { ...rank, atk: 4, atk_scale: Number(strike[2]) / 100 },
      action: { kind: 'attack', type: 'Physical', targets: Number(strike[1]) } satisfies ArchivedAction };
  }
  if (operator === 'mlynr' && action) rank.atk = 2;
  return { rank, action };
}

export function archiveSkill(operator: string, skill: Skill, slot: number): Profile['skills'][number] {
  const compiled = skill.levels.map(level => compileSkillRank(operator, slot, level));
  const eventKind = skill.recoveryType === 'Offensive Recovery' ? 'attack' : skill.recoveryType === 'Defensive Recovery' ? 'hit' : undefined;
  const activation = skill.activationType;
  return {
    slot,
    name: skill.name ?? 'Skill ' + slot,
    elite: slot - 1,
    token: null,
    manual: skill.recoveryType === 'Auto Recovery' && activation === 'Manual',
    ...(eventKind && (activation === 'Auto' || activation === 'Manual') && { eventRecovery: {
      kind: eventKind, automatic: activation === 'Auto',
      ...(compiled.some(entry => entry.action?.nextAttack) && { nextAttack: true }),
    } }),
    ranks: compiled.map(entry => entry.rank),
    archive: {
      descriptions: skill.levels.map(level => level.description ?? ''),
      actions: compiled.map(entry => entry.action),
    },
    useArchiveAction: true,
  };
}
