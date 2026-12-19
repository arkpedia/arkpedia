import { compileToken } from './archiveTokens';
import { attachRecovery, compileHealing } from './archiveHealing';
import { damageActionForRank } from './damageActions';
import { revisePartial } from './partialDamage';
import type { ModelKey } from './strings';
import type { Profile } from './build';
import type { DamageType } from './mitigation';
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
  followupType?: DamageType;
  scope?: ModelKey;
  snapshot?: true;
}

export interface SkillReference {
  modelVersion?: number;
  descriptions: string[];
  actions: (ArchivedAction | null)[];
}

// Archived descriptions distinguish attack count, individual hits and enemies hit.
// Only expressions describing the selected damage action participate in its calculation.
function targets(text: string): TargetRule | undefined {
  const extra = text.match(/attack target count \+(\d+)|(?:hits?|attacks?)\s+(\d+|one)\s+(?:additional|extra)\s+(?:targets?|enem(?:y|ies))/i);
  if (extra) return 1 + (extra[2]?.toLowerCase() === 'one' ? 1 : Number(extra[1] ?? extra[2]));
  const more = text.match(/(?:attacks?|targets?|hits?) (an?|one|two|\d+) (?:more|additional|extra) (?:enem(?:y|ies)|targets?)/i);
  if (more) return 1 + (more[1] === 'two' ? 2 : Number(more[1]) || 1);
  const targeting = text.split(/[;\n]|(?<=[a-z])\.\s|,\s/gi)
    .filter(clause => /attack|damage|\bhits?\b|攻击|伤害/i.test(clause)).join(' ');
  const limit = targeting.match(/(?:up to|at most|(?:attacks?|strikes?|hits?|targets?)\s+|同时攻击|最多)\s*(\d+)\s*(?:(?:different|nearby|ground|surrounding|blocked)\s+)*(?:targets?|enemies|个(?:敌人|目标))/i);
  if (limit) return Number(limit[1]);
  if (/attacks? two (?:targets|enemies)/i.test(text)) return 2;
  if (/all (?:enemies )?(?:blocked enemies|blocked targets)|all blocked|all targets blocked|攻击阻挡的所有敌人/i.test(text)) return 'block';
  if (/(?:all (?:nearby |surrounding |ground |of the )?(?:enemies|targets)|所有(?:敌人|目标))/i.test(text)) return 'area';
}

const damageTypes: Record<string, DamageType> = {
  physical: 'Physical', arts: 'Arts', true: 'True', elemental: 'Elemental',
};
const reviewedParameters: Record<string, Record<string, number>> = {
  // Constant across ranks in the pinned skill table.
  'amgoat:3': { base_attack_time: -1.1 },
  'mlynar:2': { base_attack_time: 0.3 },
  'bpipe:3': { base_attack_time: 0.7 },
  'baslin:2': { base_attack_time: 1.3 },
  'platnm:2': { attack_speed: -20 },
  'hpsts:2': { base_attack_time: 0.4 },
  'saga:3': { base_attack_time: 0.5 },
};

// The damage clause of these ranks describes another actor, a conditional proc,
// a sequence, or a changing rate. A plain hit at the owner's attack interval
// would give a plausible but incorrect result. Keep the rank for manual input.
const unsupportedActions = new Set([
  // Other actors and modes that need their own state.
  'blkngt:1', 'blkngt:2', 'kalts:2', 'kalts:3', 'marcil:2', 'marcil:3', 'nasti:1',
  'necras:3', 'vigil:2', 'bgsnow:2', 'ironmn:1', 'folnic:2', 'wang:2',
  // Conditional, multi-phase or ramping damage.
  'amiya3:2', 'aroma:2', 'peacok:2', 'blitz:2', 'caper:2', 'chyue:1', 'chyue:3',
  'huang:3', 'ines:3', 'leizi2:2', 'nothin:2', 'pianst:2', 'provs:2', 'swire2:3',
  'titi:3', 'tomimi:2', 'vendla:2', 'vulpis:3', 'vvana:2', 'yato2:1', 'spuria:2',
  'tocka:3', 'peacok:1', 'hsgma2:2', 'blkkgt:2', 'mcnist:3', 'orchd2:2', 'kafka:2',
  // Chained, delayed or overlapping sources, including damage in addition to a normal hit.
  'brigid:1', 'brigid:2', 'bibeak:1', 'sddrag:2', 'blemsh:3', 'ju:2', 'lolxh:2',
  'fuze:2', 'greyy2:2', 'ines:1', 'iris:2', 'judge:1', 'kirara:1', 'qiubai:1',
  'rosmon:1', 'tachak:1', 'vulpis:1', 'oblvns:3', 'headb2:3', 'yuki:2', 'yu:2',
  'delphn:2', 'narant:1', 'sbell2:3', 'slbell:2', 'hdbell:2',
  // Unresolved timing, including reloads and multiple stages.
  'sora:1', 'coldst:1', 'coldst:2', 'ray:2', 'ray:3', 'wisdel:2', 'horn:3', 'aglna2:2',
]);

function damageAction(description: string, duration: number, modifiers: Record<string, number>, parameters?: Record<string, number>): ArchivedAction | null {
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
    ?? (/attack(?:s)? (?:turns? into|becomes?) double strikes|attacks? (?:hit|strike|deal damage) twice|attacks? twice|damage twice|changes attack to twice|strikes? (?:twice|an additional time)|become 2-hit combos|attacks deal \d+(?:\.\d+)?% ATK twice/i.test(text) ? 2 : 0));
  const statBuff = Object.hasOwn(modifiers, 'atk') || Object.hasOwn(modifiers, 'attack_speed');
  const hasDifferentCadence = /(?:attack|atk) interval|reload interval|攻击间隔/i.test(text);
  if (hasDifferentCadence && !parameters?.base_attack_time) return null;
  const doubleStrike = explicit.length === 2 && nextAttack && /to (?:it|the target) again/i.test(text)
    && explicit.every(match => match[1] === typed[1] && match[2] === typed[2]);
  if (explicit.length > 1 && !doubleStrike || /additional (?:\d+% ATK |\d+% of ATK as )?(?:physical|arts|true|elemental) damage|damage per second|每秒造成/i.test(text)) return null;
  if (/stops? attacking|instead of attacking/i.test(text) && !/stops attacking for [\d.]+ seconds after using this skill/i.test(text)) return null;
  if (typed && /when skill (?:ends|expires).+?deals|after skill (?:ends|expires).+?deals|each time this skill|after a delay/i.test(text)) return null;
  if (direct) modifiers.atk_scale = Number(direct[1]) / 100;
  if (doubleStrike) modifiers.hits = 2;
  if (hits > 1) modifiers.hits = hits;
  const block = text.match(/\bBlock(?:ed enemies)?\s*([+-]\d+)/i)?.[1];
  if (block) modifiers.block = Number(block);
  const singleTargetBonus = text.match(/(?:when attacking only one enemy|if only one enemy is hit),\s*deals? (\d+(?:\.\d+)?)% ATK/i);
  if (singleTargetBonus) {
    delete modifiers.atk_scale;
    modifiers.single_target_scale = Number(singleTargetBonus[1]) / 100;
  }
  const ignore = text.match(/ignor(?:es|ing)\s+(\d+(?:\.\d+)?)\s+(?:points\s+)?of (?:the target's |their )?DEF/i);
  if (ignore) modifiers.def_ignore = Number(ignore[1]);
  const penetration = text.match(/ignor(?:es?|ing) (\d+)% of the target's DEF/i)?.[1];
  if (penetration) modifiers.def_penetrate = Number(penetration) / 100;
  const downtime = text.match(/(?:stops attacking for|is Stunned for) ([\d.]+) seconds after (?:using this skill|(?:the )?skill (?:duration|ends))/i)?.[1]
    ?? text.match(/After skill ends, Stuns self for ([\d.]+)s/i)?.[1];
  if (downtime) modifiers.downtime = Number(downtime);
  Object.assign(modifiers, parameters);
  const period = text.match(/every (?:(\d+(?:\.\d+)?) )?seconds?/i);
  if (direct && period && !/every second[^.]*HP|HP every second/i.test(text) && duration > 0 && !statBuff && !/normal attacks|next attack/i.test(text)) {
    modifiers.period = Number(period[1] ?? 1);
    return { kind: 'tick', type, targets: appliedTargets } satisfies ArchivedAction;
  }
  if (direct && (!(duration > 0 || permanent || toggle) || nextAttack)
    && !/random|(?:deployed|deployment) for|targets? is|regenerates?|bombs on|can store.*ammo/i.test(text))
    return { kind: 'cast', type, targets: appliedTargets,
      ...(nextAttack && { nextAttack: true }), ...(splashScale && { splashScale }) } satisfies ArchivedAction;
  if ((duration > 0 || permanent || toggle) && (statBuff || direct || hits || type || appliedTargets && /attack/i.test(text))
    && !/every \d|each second|upon activation|after deployment, immediately|when (?:deployed|the skill) .+?deals|immediately performs/i.test(text))
    return { kind: 'attack', type, targets: appliedTargets,
      ...(/regarded as Melee Attack|ranged attacks (?:no longer deal reduced damage|damage reduction.*removed)|damage reduction of ranged attacks is removed/i.test(text) && { melee: true }),
      ...((permanent || toggle) && { permanent: true }) } satisfies ArchivedAction;
  return null;
}

function compileRank(level: SkillLevel, parameters?: Record<string, number>) {
  const description = level.description ?? '';
  const atk = description.match(/(?:^|[\s,;])(?:ATK|攻击力)(?: (?:and|&) DEF)?\s*([+-]\d+(?:\.\d+)?)%/i)?.[1];
  const speed = description.match(/(?:^|[\s,;])(?:ASPD|Attack Speed|攻击速度)\s*([+-]\d+(?:\.\d+)?)/i)?.[1];
  const duration = Number(level.duration) || 0;
  const rank: Record<string, number> = {
    duration, sp: Number(level.spCost) || 0, initialSp: Number(level.initialSp) || 0,
    ...(atk !== undefined && { atk: Number(atk) / 100 }),
    ...(speed !== undefined && { attack_speed: Number(speed) }),
  };
  const charges = description.match(/can store\s*(\d+)\s*charge/i);
  if (charges) rank.charges = Number(charges[1]);
  // Deployment and battle caps both bound the simulated single deployment.
  // A magazine size or stored charge count is not a limit on activations.
  const limit = description.match(/(?:only be used|be used up to) (once|twice|(\d+) times) (?:(?:per|every) (?:battle|deployment)|within the same battle|in one battle)/i);
  if (limit) rank.skill_max_trigger_time = Number(limit[2] ?? (limit[1].toLowerCase() === 'twice' ? 2 : 1));
  const action = damageAction(description, duration, rank, parameters);
  return { rank, action };
}

function legacySkillRank(operator: string, slot: number, level: SkillLevel): {
  rank: Record<string, number>;
  action: ArchivedAction | null;
} {
  const key = operator + ':' + slot;
  const { rank, action } = compileRank(level, reviewedParameters[key]);
  if (!level.description || unsupportedActions.has(key)) return { rank, action: null };
  const text = level.description ?? '';
  // Some translated descriptions blend several independent actions. The
  // archived clauses below identify the packet evaluated by the calculator.
  if (key === 'baslin:2' && /stop attacking and focus on healing/i.test(text)) {
    // The skill adds 1.3 s to his base interval. Only direct healing is modeled.
    return { rank: { ...rank, ...reviewedParameters[key], healing: 1 }, action: { kind: 'attack' } };
  }
  if (key === 'oxi:2') {
    const blast = text.match(/deals (\d+)% of ATK as AoE Arts damage to the attacker/i);
    if (!blast) return { rank, action: null };
    delete rank.atk;
    return { rank: { ...rank, atk_scale: Number(blast[1]) / 100 }, action: { kind: 'trigger', type: 'Arts', targets: 'area' } };
  }
  if (key === 'bgsnow:1') {
    const proc = text.match(/(\d+)% chance to deal (\d+)% damage/);
    if (!proc || !rank.atk) return { rank, action: null };
    return { rank: { ...rank, atk_scale: 1, proc_chance: Number(proc[1]) / 100, proc_scale: Number(proc[2]) / 100 },
      action: { kind: 'attack', type: 'Physical', permanent: true } };
  }
  if (key === 'toddi:1') {
    const mark = text.match(/inflicting DEF -(\d+)%/);
    if (!mark) return { rank, action: null };
    rank.def_penetrate = Number(mark[1]) / 100;
  }
  if (key === 'excu:1') rank.atk_scale = 1.5;
  if (action && ['weedy:3', 'skybx:1', 'mudrok:2', 'siege2:1', 'moeshd:2', 'glady:3',
    'kirara:2', 'tmoris:2', 'meteo:2', 'waaifu:2', 'leizi2:1', 'iana:1', 'horn:1'].includes(key)) action.targets = 'area';
  if (action && (key === 'lmlee:3' || key === 'blemsh:2')) action.targets = 1;
  if (action && key === 'renatu:2') action.targets = 2;
  if (action && (key === 'hsguma:2' || key === 'iana:1')) action.kind = 'trigger';
  if (key === 'surtr:1') {
    const strike = text.match(/next attack to (\d+)%/i);
    if (!strike) return { rank, action: null };
    return { rank: { ...rank, atk_scale: Number(strike[1]) / 100 }, action: { kind: 'cast', type: 'Arts', nextAttack: true } };
  }
  if (key === 'gnosis:3') {
    const end = text.match(/then deal (\d+)% ATK as Arts damage to all Frozen enemies/i);
    if (!end || !rank.attack_speed) return { rank, action: null };
    delete rank.atk_scale;
    return { rank: { ...rank, frozen_finisher: Number(end[1]) / 100 }, action: { kind: 'attack', type: 'Arts', targets: 2 } };
  }
  if (key === 'ifrit:3') {
    const reduction = text.match(/reduce their RES by -(\d+)/i);
    if (!reduction || !rank.atk_scale || !/every second/i.test(text)) return { rank, action: null };
    return { rank: { ...rank, period: 1, res_down: Number(reduction[1]) }, action: { kind: 'tick', type: 'Arts', targets: 'area' } };
  }
  if (key === 'absin:2') {
    const hits = text.match(/bursts of (\d+) attacks/i);
    if (!hits || !rank.atk_scale) return { rank, action: null };
    rank.hits = Number(hits[1]);
  }
  if (key === 'podego:1' || key === 'flwr2:2') {
    if (key === 'flwr2:2') delete rank.atk; // The ally receives this buff.
    return { rank: { ...rank, healing: 1 }, action: { kind: 'attack', permanent: action?.permanent } };
  }
  if (key === 'podego:2' && rank.atk_scale) {
    const seconds = text.match(/cloud of spores for (\d+) seconds/);
    if (!seconds) return { rank, action: null };
    return { rank: { ...rank, period: 1, duration: Number(seconds[1]) }, action: { kind: 'tick', type: 'Arts', targets: 'area' } };
  }
  if (key === 'poca:3') {
    const count = text.match(/at the (\d+) heaviest/);
    if (!count) return { rank, action: null };
    return { rank: { ...rank, period: 1 }, action: { kind: 'tick', type: 'Physical', targets: Number(count[1]) } };
  }
  if (key === 'hbisc2:2') return { rank: { ...rank, period: 1 }, action: { kind: 'tick', type: 'Arts', targets: 2 } };
  if (key === 'clemnt:1') {
    const strike = text.match(/deals (\d+)% of ATK and inflicts Corrosion/);
    if (!strike) return { rank, action: null };
    rank.atk_scale = Number(strike[1]) / 100;
  }
  if (key === 'zuole:3' && rank.atk_scale && /7 frontal slashes/.test(text)) {
    return { rank: { ...rank, hits: 6, followup_hits: 1, followup_scale: rank.atk_scale * 2 }, action: { kind: 'cast', type: 'Physical', targets: 3 } };
  }
  if (key === 'tmoris:1' && rank.atk_scale) return { rank: { ...rank, hits: 5 }, action: { kind: 'cast', type: 'Arts', targets: 'area' } };
  if (key === 'noirc2:2' && rank.atk_scale) return { rank: { ...rank, hits: 7 }, action: { kind: 'cast', type: 'Physical' } };
  if (key === 'archet:2') rank.hits = 5;
  if (key === 'swllow:1') rank.hits = 2;
  if (key === 'varkis:1') rank.hits = 3;
  if (key === 'bluep:2' && action) {
    rank.hits = /primary target an additional 1 time/.test(text) ? 2 : 1;
    action.targets = 3;
  }
  if (action && ['demetr:2', 'slchan:2', 'halo2:2', 'udflow:2'].includes(key)) {
    const count = text.match(/(?:damage to|drags up to|the furthest|through up to) (\d+) (?:targets|enemies)/i);
    if (!count) return { rank, action: null };
    action.targets = Number(count[1]);
  }
  if (key === 'ctrail:2' && action) action.targets = 3;
  if (key === 'typhon:2' && action) {
    rank.split_hits = 2;
    action.targets = 2;
  }
  if (key === 'glider:2') {
    const count = text.match(/prioritizes (\d+) Operators/i);
    if (count) rank.heal_targets = Number(count[1]);
  }
  if (key === 'turdus:1' || key === 'peper:2') rank.extra_bounce = 1;
  if (key === 'mizuki:3' && action) action.targets = 'area';
  if (key === 'pudd:2' && action) action.targets = 4;
  if (key === 'midn:1' && action) action.type = 'Arts';
  if (key === 'tomimi:1' && action) action.type = 'Physical';
  if (key === 'vrdant:2' && action) action.type = 'Arts';
  if (key === 'mlyss:2') delete rank.hits;
  if (action && ['typhon:2', 'thorns:3', 'headb2:2', 'dminon:2'].includes(key)) delete action.permanent;
  if (key === 'aglina:3' || key === 'hadiya:2' || key === 'mlyss:2') {
    const boost = text.match(/\+(\d+)% ATK/);
    if (!boost) return { rank, action: null };
    rank.atk = Number(boost[1]) / 100;
  }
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
  if (operator === 'mlynar' && slot === 3) {
    const strike = text.match(/attacks hit (\d+) targets for (\d+(?:\.\d+)?)% ATK as Physical damage/i);
    if (strike) return { rank: { ...rank, atk: 4, atk_scale: Number(strike[2]) / 100 },
      action: { kind: 'attack', type: 'Physical', targets: Number(strike[1]) } satisfies ArchivedAction };
  }
  if (['mlynar', 'wscoot', 'takila', 'leizi2'].includes(operator) && action) rank.atk = 2;
  return { rank, action };
}

// Increment when the compiler changes. The public roster can be older than
// the app. Rebuild its derived fields from the same rank descriptions once
// at load, leaving reviewed profiles and all original text untouched.
const modelVersion = 9;
function compileSkillRank(operator: string, slot: number, level: SkillLevel, index: number) {
  const key = operator + ':' + slot;
  const base = legacySkillRank(operator, slot, level);
  const healing = compileHealing(operator, slot, level, base.rank, index);
  if (healing) return healing;
  const action = compileToken(key, index, base.rank) ?? damageActionForRank(key, index, base.rank) ?? revisePartial(key, index, level, base);
  return attachRecovery(operator, slot, level, action);
}
export function refreshArchiveSkill(operator: string, skill: Profile['skills'][number]): Profile['skills'][number] {
  const archive = skill.archive;
  if (!skill.useArchiveAction || !archive || archive.modelVersion === modelVersion) return skill;
  const compiled = skill.ranks.map((rank, index) => compileSkillRank(operator, skill.slot, {
    description: archive.descriptions[index] ?? '', duration: rank.duration, spCost: rank.sp, initialSp: rank.initialSp, level: null, mastery: null,
  }, index));
  const actions = compiled.map(c => c.action);
  return { ...skill, ranks: compiled.map(c => c.rank), archive: { ...archive, modelVersion, actions },
    ...(skill.eventRecovery && { eventRecovery: { ...skill.eventRecovery, nextAttack: actions.some(a => a?.nextAttack) } }) };
}

export function archiveSkill(operator: string, skill: Skill, slot: number): Profile['skills'][number] {
  const compiled = skill.levels.map((level, index) => compileSkillRank(operator, slot, level, index));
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
      modelVersion,
      descriptions: skill.levels.map(level => level.description ?? ''),
      actions: compiled.map(entry => entry.action),
    },
    useArchiveAction: true,
  };
}
