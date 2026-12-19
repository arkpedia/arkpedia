// Run from the app root. See docs/development/dps-audit.md for the checks and their limits.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { dedicatedReference } from './dps-dedicated-reference';
import { specialReference } from './dps-special-reference';
import { recoveryReference } from './dps-recovery-reference';
import { basicReference, damageReference, ordinaryReference, allyShotTotal } from './dps-damage-reference';
import { compareSkills, hasReference, ordinaryAttack, skillScope, type LedgerRow } from './dps-skill-scope';
import actionTable from '../../config/dps-actions.json';
import { damageRules } from '../../lib/dps/damageRules';
import archive from '../../config/dps-profiles.json';
import { buildTargetLimit, calculate, createBuild, initialTarget, normalize, type Build, type Profile } from '../../lib/dps/calculator';
import { deploymentAllies } from '../../lib/dps/deploymentAllies';
import { inEnglish } from '../../lib/dps/strings';
import { calculatorRosterVersion, mergeCalculatorProfiles } from '../../lib/dps/survivalRoster';
import { getAllOperators } from '../../lib/operators/operators';
import { getSkillList } from '../../lib/operators/operatorTypes';

type Numbers = Record<string, number>;
type Stats = { data: { maxHp: number; atk: number; def: number; baseAttackTime: number } };
type Board = { blackboard: { key: string; value: number }[] };
export type Character = {
  trait: { candidates: Board[] };
  talents: { candidates: (Board & { requiredPotentialRank: number })[] }[];
  potentialRanks: { buff?: { attributes?: { attributeModifiers?: { attributeType: string; value: number }[] } } }[];
  isNotObtainable: boolean;
  profession: string;
  subProfessionId: string;
  phases: { maxLevel: number; attributesKeyFrames: Stats[] }[];
  favorKeyFrames?: Stats[];
  skills: { skillId: string; unlockCond: { phase: string } }[];
};
export type Level = {
  description: string;
  duration: number;
  skillType: string;
  spData: { spCost: number; initSp: number; spType: string };
  blackboard: { key: string; value: number }[];
};
type Action = Profile['skills'][number];
type Result = ReturnType<typeof calculate>;
const repo = 'ArknightsAssets/ArknightsGamedata';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const close = (a: number, b: number) => Math.abs(a - b) < 0.00001;
const board = (level: Board): Numbers => Object.fromEntries(level.blackboard.map(({ key, value }) => [key, value]));

async function tables(language: string, revision: string, directory?: string) {
  const hashes: Record<string, string> = {};
  async function load<T>(name: string): Promise<T> {
    const file = name + '.json';
    const url = 'https://raw.githubusercontent.com/' + repo + '/' + revision + '/' + language + '/gamedata/excel/' + file;
    const data = directory ? readFileSync(join(directory, language, file)) : await fetch(url).then(async response => {
      if (!response.ok) throw Error(url + ' returned ' + response.status);
      return Buffer.from(await response.arrayBuffer());
    });
    hashes[language + '/' + file] = createHash('sha256').update(data).digest('hex');
    return JSON.parse(data.toString('utf8'));
  }
  const [characters, patch, skills, modules] = await Promise.all([
    load<Record<string, Character>>('character_table'),
    load<{ patchChars: Record<string, Character> }>('char_patch_table'),
    load<Record<string, { levels: Level[] }>>('skill_table'),
    load<Record<string, { phases: { attributeBlackboard: Board['blackboard'] }[] }>>('battle_equip_table'),
  ]);
  return { language, characters: { ...characters, ...patch.patchChars }, skills, modules, hashes };
}

// Compare a profile to the numeric source, independently of the app's skill-description parser.
// A raw key can belong to a secondary effect or another actor. Flag these for review instead
// of silently overriding the primary attack, or claiming that every candidate is a defect.
export function inspectRank(skill: Action, index: number, level: Level, available: boolean) {
  const rank = skill.ranks[index], raw = board(level);
  const errors: string[] = [], review: string[] = [];
  const check = (key: string, value: number) => {
    if (!close(rank[key], value)) errors.push(key + ' expected ' + value + ', got ' + rank[key]);
  };
  check('sp', level.spData.spCost);
  check('initialSp', level.spData.initSp);
  const event = level.spData.spType === 'INCREASE_WHEN_ATTACK' ? 'attack'
    : level.spData.spType === 'INCREASE_WHEN_TAKEN_DAMAGE' ? 'hit' : undefined;
  const automatic = level.skillType === 'AUTO', manual = level.skillType === 'MANUAL';
  if (skill.manual !== (manual && level.spData.spType === 'INCREASE_WITH_TIME')
      || skill.eventRecovery?.kind !== (automatic || manual ? event : undefined)
      || (skill.eventRecovery && skill.eventRecovery.automatic !== automatic)) errors.push('SP recovery');
  if (!skill.useArchiveAction) {
    for (const [key, value] of Object.entries(raw)) {
      // The game reuses "duration" for a secondary effect. The rank stores active duration.
      if (key !== 'duration') check(key, value);
    }
    check('duration', level.duration);
  } else {
    if (!close(Math.max(0, rank.duration), Math.max(0, level.duration))) review.push('duration');
    const action = skill.archive?.actions[index];
    if (available && action) {
      if (action.kind === 'attack') {
        for (const key of ['base_attack_time', 'attack_speed', 'atk']) {
          if (!raw[key] || close(raw[key], rank[key])) continue;
          if (key === 'base_attack_time' && [rank.interval_scale, rank.interval_delta].some(v => close(v, raw[key]))) continue;
          review.push(key);
        }
        const text = skill.archive?.descriptions[index] ?? '';
        if (/stop[s]? attacking|no longer attacks|does not attack|cannot attack|ceases? attacking/i.test(text)) review.push('stop attacking');
        if (/(?:when|after|until) (?:the |this )?skill ends|every (?:[\d.]+ )?seconds?|each second|per second/i.test(text)) review.push('event timing');
      }
      const hits = raw['attack@times'] ?? raw.times;
      if (hits > 1 && ![(rank.hits ?? 1) + (rank.followup_hits ?? 0), rank.bombs].includes(hits)) review.push('hit count');
      const scale = raw['attack@atk_scale'] ?? raw.atk_scale;
      if (scale && ![rank.atk_scale ?? 1, rank.single_target_scale, rank.followup_scale].some(n => close(n, scale))) review.push('damage scale');
      const targets = raw['attack@max_target'] ?? raw.max_target;
      if (targets > 1 && action.targets !== targets && rank.bombs !== targets) review.push('target count');
    }
  }
  return { errors, review };
}

const projections: Record<string, Record<string, number | number[]>> = actionTable;

// A source key and the calculator field can have different names. Check the game
// parameter, cached projection and compiled rank separately from output formulas.
export function inspectProjection(key: string, index: number, raw: Numbers, compiled: Numbers, targets?: string | number) {
  const rule = damageRules[key];
  const errors: string[] = [];
  let checked = 0;
  if (rule) {
    const fields: Record<string, string | number | undefined> = { ...rule.rank, targets: rule.targets };
    for (const [name, original] of Object.entries(fields)) {
      if (typeof original !== 'string' || original === 'block' || original === 'area') continue;
      const source = raw[original], values = projections[key]?.[name];
      if (source === undefined || !close(source, Array.isArray(values) ? values[index] : values))
        errors.push('projection ' + name);
      if (!close(source, name === 'targets' && typeof targets === 'number' ? targets : compiled[name])) errors.push('compiled ' + name);
      checked++;
    }
  }
  return { errors, checked };
}

export function inspectOutput(result: Result) {
  const errors: string[] = [];
  const values = [result.base, result.atk, result.damage, result.damagePerHit, result.dps, result.hps,
    result.healingPerHeal, result.healing?.injuryShield ?? null, result.healing?.conditional?.amount ?? null,
    ...result.effects.map(e => e.amount), ...Object.values(result.friendlyFire ?? {}),
    result.injury, result.injuryRate, result.interval, ...Object.values(result.components)];
  if (values.some(n => n !== null && (!Number.isFinite(n) || n < 0))) errors.push('invalid value');
  if (!close(result.damage, Object.values(result.components).reduce((sum, n) => sum + n, 0))) errors.push('packet sum');
  if (result.friendlyFire && !close(result.friendlyFire.damage, result.friendlyFire.perHit * result.friendlyFire.hits))
    errors.push('ally packet sum');
  if (!result.available && (result.friendlyFire || result.damage || result.dps !== null || result.hps !== null || result.injury)) errors.push('unavailable source produces output');
  if (result.interval === null ? result.dps !== null : result.dps === null || !close(result.dps * result.interval, result.damage))
    errors.push('DPS cadence');
  return errors;
}

function exercise(build: Build) {
  const result = calculate(build, initialTarget);
  const neutral = calculate(build, { ...initialTarget, def: 0, res: 0 });
  const wall = calculate(build, { ...initialTarget, def: 10000, res: 100, injuryRes: 100, elementalRes: 100 });
  const multi = calculate({ ...build, targetCount: 100 }, initialTarget);
  const profile = build.character;
  const potential = profile.potential.length + 1;
  const extra: Record<string, Result> = {
    potential: calculate({ ...build, potential }, initialTarget),
  };
  for (const [index, module] of [profile.module, profile.alternateModule, profile.thirdModule].entries()) {
    if (!module) continue;
    const equipped = normalize({ ...build, potential, stage: 3, alternateModule: index === 1, thirdModule: index === 2 });
    assert.equal(equipped.stage, 3, profile.id + ' module gate');
    extra[module.name] = calculate(equipped, initialTarget);
  }
  for (let elite = 0; elite < build.elite; elite++) {
    const early = normalize({ ...build, elite, level: 1, trust: 0 });
    if (early.skill === build.skill && early.rank === build.rank) extra['E' + elite] = calculate(early, initialTarget);
  }
  const errors = Object.entries({ result, neutral, wall, multi, ...extra }).flatMap(([key, value]) =>
    inspectOutput(value).map(error => key + ' ' + error));
  if (build.operator === 'cerber' && build.skill > 0) {
    // At E2/P1 with no module Reap accounts for exactly 40% of DEF
    // before RES. All damage other than that hit must remain monotonic.
    const direct = (x: Result, def: number, res: number) => x.damage - .4 * def * Math.max(.05, 1 - res / 100);
    if (neutral.damage + 1e-5 < direct(result, 400, 20) || direct(result, 400, 20) + 1e-5 < direct(wall, 10000, 100))
      errors.push('direct damage increases with defense');
    const highDef = calculate(build, { ...initialTarget, def: 10000 });
    if (!close(highDef.components.Arts - result.components.Arts, (10000 - 400) * .4 * .8))
      errors.push('extra damage inconsistent with DEF');
  } else if (neutral.damage + 1e-5 < result.damage || result.damage + 1e-5 < wall.damage) errors.push('damage increases with defense');
  if (multi.targetCount !== buildTargetLimit(build).hit) errors.push('target limit');
  return { result, errors, runs: 4 + Object.keys(extra).length + Number(build.operator === 'cerber' && build.skill > 0) };
}

// These are independent scalar references for selected high-risk mechanics, using
// the raw game parameters and the displayed assumptions instead of app helpers.
export type Reference = {
  dps?: number; hps?: number; damage?: number; healingPerHeal?: number;
  injuryBarrier?: number; elementalRecovery?: number; allyDamage?: number; injury?: number;
};
function reference(id: string, op: Character, slot: number, level: Level, base: number): Reference | undefined {
  const v = board(level), interval = op.phases.at(-1)!.attributesKeyFrames[0].data.baseAttackTime;
  const attack = base * (1 + (v.atk ?? 0));
  const talent = (n: number) => board(op.talents[n].candidates.filter(c => c.requiredPotentialRank === 0).at(-1)!);
  const seconds = (extraSpeed = 0) => Math.round(30 * (interval + (v.base_attack_time ?? 0)) * 100 /
    (100 + (v.attack_speed ?? 0) + extraSpeed)) / 30;
  const physical = (atk: number) => Math.max(atk * 0.05, atk - 400);
  const hp = op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.maxHp + (op.favorKeyFrames?.at(-1)?.data.maxHp ?? 0);
  const pctSeconds = () => Math.round(30 * interval * (1 + v.base_attack_time)) / 30;
  const enhanced = (raw: number) => physical(raw) * (1 - talent(0).prob) + physical(raw * talent(0).atk_scale) * talent(0).prob;
  const bonus = () => attack + base * talent(0).atk;
  const heal = (amount: number, dt: number) => ({ hps: amount / dt, healingPerHeal: amount });
  switch (id + ':' + slot) {
    // The first packet is mitigated separately from any follow-up or proc.
    // Conditional cases use the calculator's documented starting assumptions.
    case 'cerber:1': case 'cerber:2': case 'cerber:3': {
      const hit = slot === 3 ? physical(attack) : attack * (v.atk_scale ?? 1) * .8;
      const damage = hit + 400 * talent(0).atk_scale * .8;
      const time = slot === 2 ? Math.round(interval * v.base_attack_time * 30) / 30 : seconds();
      return slot === 1 ? { damage } : { damage, dps: damage / time };
    }
    case 'aglna2:1': case 'aglna2:2': case 'aglna2:3': {
      const airborne = attack + base * talent(1).atk;
      const ordinary = slot === 2 ? airborne * .8 : physical(airborne * (v['attack@atk_scale'] ?? 1));
      const damage = ordinary + airborne * talent(0).atk_scale_lo * .8;
      return { damage, dps: damage / seconds() };
    }
    case 'halo2:1': case 'halo2:2': case 'halo2:3': {
      const damage = attack * (v.atk_scale ?? 1) * .8 * talent(1)['halo2_t_1[weak].damage_scale'];
      return slot === 2 ? { damage } : { damage, dps: damage / seconds() };
    }
    case 'nights:1': case 'nights:2':
      return { dps: attack * (1 - .2 * (1 + talent(0).magic_resistance)) / seconds() };
    case 'ctrail:1': case 'ctrail:2': return { dps: physical(attack * talent(0).atk_scale) / seconds() };
    case 'veen:1': case 'veen:2': case 'veen:3': return { dps: attack * .8 / seconds(talent(0).attack_speed) };
    case 'platnm:1': case 'platnm:2': {
      const a = talent(0);
      const wait = Math.max(0, seconds() - a['attack@min_delta']);
      const rate = (a['attack@max_atk_scale'] - 1) / (a['attack@max_delta'] - a['attack@min_delta']);
      return { dps: physical(attack * Math.min(a['attack@max_atk_scale'], 1 + wait * rate)) / seconds() };
    }
    case 'angel2:1': case 'angel2:2': case 'angel2:3':
      return { dps: physical((attack + base * talent(1).atk * talent(1).mult) * v['attack@atk_scale'])
        * (slot === 3 ? 5 : 1) / seconds(v.steal ?? 0) };
    case 'ash:2': return { dps: physical(base * v['ash_s_2[atk_scale].atk_scale']) / pctSeconds() };
    case 'ash:3': return { damage: physical(base * v.atk_scale) + physical(base * v.not_hitwall_scale) };
    case 'asbest:1': return { dps: base * .8 / seconds() };
    case 'asbest:2': case 'liskam:2': case 'pasngr:2': return { dps: attack * .8 / pctSeconds() };
    case 'ashlok:2': return { dps: physical(bonus()) / pctSeconds() };
    case 'bpipe:1': case 'bpipe:3': return { dps: enhanced(attack) * (slot === 3 ? 3 : 1) / seconds() };
    case 'bpipe:2': case 'kroos:1': case 'swllow:1':
      return { damage: enhanced(base * v.atk_scale) * (v.times ?? 2) };
    case 'bluep:2': return { dps: physical(attack) * v['attack@times'] / seconds() + talent(0).poison_damage * .8 };
    case 'chen2:1': case 'chen2:2': case 'chen2:3': {
      const raw = attack * (slot === 2 ? 1 : board(op.trait.candidates.at(-1)!).atk_scale);
      const packet = Math.max(.05 * raw, raw - Math.max(0, 400 + (v['attack@def'] ?? 0)));
      return { dps: packet * (slot === 3 ? 2 : 1) / seconds(talent(1)['chen2_t_2[common].attack_speed']) };
    }
    case 'cutter:1': case 'fuze:2': case 'fang2:1':
      return { damage: physical(base * v.atk_scale) * (v.times ?? (id === 'fuze' ? 5 : 2)) };
    case 'estell:2': case 'wildmn:2': case 'ghost:2': return { dps: physical(attack) / seconds() };
    case 'franka:1': case 'franka:2': {
      const probability = talent(0).prob * (v.talent_scale ?? 1);
      return { dps: (physical(attack) * (1 - probability) + attack * probability) / seconds() };
    }
    case 'frncat:2': return { dps: attack * .8 * (1 + talent(0).prob) / seconds() };
    case 'glacus:2': return { damage: base * v['atk_scale[normal]'] * .8 };
    case 'gnosis:1': return { damage: base * v.atk_scale *
      (.8 * talent(0).damage_scale_cold + .95 * talent(0).damage_scale_freeze) };
    case 'gnosis:2': return { damage: base * v.atk_scale * .8 * talent(0).damage_scale_cold };
    case 'gnosis:3': return { dps: base * .95 * talent(0).damage_scale_freeze / seconds() };
    case 'greyy:2': return { dps: attack * .8 / seconds() };
    case 'horn:2': return { dps: (physical(bonus() * v['attack@s2.atk_scale']) + bonus() * v['attack@s2.magic_atk_scale'] * .8 / 2) / seconds() };
    case 'horn:3': return { dps: (physical(bonus()) + physical(base * (1 + talent(0).atk + v['horn_s_3[overload_start].atk']))) / 2 / seconds() };
    case 'ifrit:2': return { damage: base * (v.atk_scale + 3 * v['burn.atk_scale']) * (1 - .2 * (1 + talent(0).magic_resistance)) };
    case 'jesica:2': return { dps: physical(attack) / seconds(talent(0).attack_speed) };
    case 'kroos2:1': return { dps: enhanced(attack) * 2 / seconds() };
    case 'leizi:1': case 'leizi:2': return { dps: attack * .8 * talent(0).atk_scale / seconds() };
    case 'malist:1': case 'rockr:1': case 'kjera:1': case 'tmslot:1': case 'cammou:1': {
      const atk = id === 'kjera' || id === 'tmslot' ? bonus() : attack;
      const factor = id === 'malist' ? 1 + talent(0).prob * (talent(0).atk_scale - 1) : 1;
      const damage = atk * .8 * (factor + board(op.trait.candidates.at(-1)!).max_atk_scale);
      return { damage, dps: damage / seconds(id === 'cammou' ? talent(0).attack_speed : 0) };
    }
    case 'mint:1': return { dps: base * .8 * v['attack@atk_scale'] / seconds() };
    case 'mostma:2': return { dps: base * .8 * v.atk_scale };
    case 'panda:1': return { damage: physical(base) };
    case 'peacok:1': return { damage: physical(base * v.atk_scale) * (1 - v['peacok_s_1[crit].prob'])
      + physical(base * v.atk_scale * v['peacok_s_1[crit].atk_scale']) * v['peacok_s_1[crit].prob'] };
    case 'peacok:2': return { damage: base * .8 * v.prob * v['success.atk_scale'] };
    case 'prove:2': return { dps: enhanced(attack) / seconds() };
    case 'sddrag:2': return { dps: (physical(attack) + attack * .8 * v['attack@skill.atk_scale']) / seconds() };
    case 'stward:1': return { damage: bonus() * .8 * v.atk_scale };
    case 'surtr:1': case 'surtr:2': case 'surtr:3': {
      const scale = v.atk_scale ?? v['attack@surtr_s_2[critical].atk_scale'] ?? 1;
      const damage = attack * scale * (1 - Math.max(0, 20 - talent(0).magic_resist_penetrate_fixed) / 100);
      return slot === 1 ? { damage } : slot === 3 ? { dps: damage / seconds(), healingPerHeal: v.max_hp } : { dps: damage / seconds() };
    }
    case 'svrash:1': return { damage: physical(bonus() * v.atk_scale) };
    case 'svrash:3': return { dps: physical(bonus()) / seconds() };
    case 'swllow:2': return { dps: enhanced(attack) * 3 / seconds(talent(0).attack_speed) };
    case 'titi:1': case 'titi:2': case 'titi:3': {
      const dps = slot === 2 ? attack * talent(0).damage_atk_scale * v.talent_scale * .8
        : attack * .8 / seconds(talent(1).attack_speed);
      return { dps, hps: dps * board(op.trait.candidates[0]).scale };
    }
    case 'reed2:1': case 'reed2:2': case 'reed2:3': {
      // Independently replay Cinder rolls by release frame. Fireballs resolve in sequence.
      const rolls: number[] = [];
      let effective = 0;
      if (slot !== 3) {
        const frames = Math.round((slot === 2 ? v.cooldown : seconds()) * 30);
        for (let f = slot === 2 ? 0 : Math.round(frames * 13 / 48); f < level.duration * 30; f += frames) {
          for (let hit = 0; hit < (slot === 2 ? 3 : 1); hit++) {
            rolls.push(f);
            const trials = rolls.filter(prev => f - prev < talent(0).duration * 30).length;
            effective += 1 + (talent(0).damage_scale - 1) * (1 - (1 - talent(0).prob) ** trials);
          }
        }
      }
      const dps = slot === 1 ? attack * .8 / seconds() * effective / rolls.length
        : slot === 2 ? 3 * base * .8 * v.atk_scale / v.cooldown * effective / rolls.length
        : base * (1 + v['reed2_skil_3[switch_mode].atk']) * .8 * talent(0).damage_scale *
          (1 / seconds() + v['talent@s3_atk_scale']);
      return { dps, hps: dps * board(op.trait.candidates[0]).scale };
    }
    case 'delphn:2': return { dps: attack * .8 * (1 / seconds() + v['attack@max_cnt']) };
    case 'puzzle:2': return { dps: physical(attack) / seconds() + attack * v['attack@atk_scale_2'] * v['attack@max_cnt'] * .8 };
    case 'hodrer:3': return { dps: physical(attack * talent(0).atk_scale_2) / seconds() + v['attack@damage'],
      ...heal(hp * (1 + v.max_hp) * v['attack@hp_ratio'], seconds()) };
    case 'hbisc2:1': {
      const hit = attack * .8 * talent(0).damage_scale;
      return { dps: hit / seconds(), ...heal(hit * board(op.trait.candidates.at(-1)!).scale, seconds()) };
    }
    case 'vendla:1': return { dps: attack * .8 / seconds(),
      ...heal(attack * .8 * board(op.trait.candidates.at(-1)!).scale, seconds()) };
    case 'thorns:3': return { dps: physical(attack) / seconds() + talent(0)['damage[normal]'] * .8 };
    case 'typhon:1': {
      const def = 400 * (1 - talent(0).max_stack_cnt * talent(0).def_penetrate);
      return { dps: Math.max(attack * .05, attack - def) / seconds() };
    }
    case 'udflow:1': case 'udflow:2': return { dps: physical(attack) / seconds() + talent(0).damage * .8 / talent(0).interval };
    case 'vigna:1': case 'vigna:2': return { dps: (physical(attack) * (1 - talent(0).prob2)
      + physical(attack + base * talent(0).atk) * talent(0).prob2) / seconds() };
    case 'zumama:1': case 'zumama:2': case 'zumama:3': return { dps: physical(attack * talent(0).atk_scale) / seconds(),
      ...(slot === 3 && { hps: hp * v.hp_recovery_per_sec_by_max_hp_ratio }) };
    case 'amgoat:2': return { damage: bonus() * (v.atk_scale + v.atk_scale_2) * (1 - .2 * (1 + v.magic_resistance)) };
    case 'amgoat:3': return { dps: bonus() * .8 / seconds() };

    // Direct recovery, one eligible target, Saria before charging her talent.
    case 'ardign:1': return { healingPerHeal: hp * (1 + talent(0).max_hp) * v.heal_scale };
    case 'snakek:2': return { hps: hp * v.hp_recovery_per_sec_by_max_hp_ratio };
    case 'demkni:1': case 'demkni:2': case 'baslin:1': case 'myrrh:1': case 'hmau:1':
    case 'monstr:1': case 'papyrs:1': case 'rdoc:2': case 'finlpp:1': case 'lumen:2':
    case 'sunbr:1': case 'shu:1': return { healingPerHeal: base * v.heal_scale };
    case 'demkni:3': case 'myrtle:2': return heal(base * v['attack@heal_scale'], v.interval ?? 1);
    case 'ansel:1': case 'glider:2': case 'myrrh:2': case 'cgbird:1': case 'cgbird:3':
    case 'breeze:1': case 'breeze:2': case 'spot:1': case 'hmau:2': case 'baslin:2':
      return heal(attack, seconds());
    case 'ceylon:1': return { healingPerHeal: base * (1 + talent(0)['ceylon_t_1[common].atk']) * v.heal_scale };
    case 'nearl:1': return { healingPerHeal: base * talent(0).heal_scale * v.heal_scale };
    case 'nearl:2': case 'sunbr:2': return heal(attack * (id === 'nearl' ? talent(0).heal_scale : 1), pctSeconds());
    case 'shining:1': case 'shining:3': return heal(attack, seconds(talent(1).attack_speed));
    case 'silent:1': return heal(attack, seconds(talent(0).attack_speed));
    case 'podego:1': case 'hibisc:1': return heal(bonus(), seconds());
    case 'rosesa:1': return { healingPerHeal: bonus() * talent(0).heal_scale * v.heal_scale };
    case 'rosesa:2': return heal(bonus() * talent(0).heal_scale, seconds());

    // Independently count packets before applying DEF, including one-shot actions
    // which correctly lack a per-second rate. Baseline target is grounded.
    case 'archet:2': return { damage: physical(base * v.atk_scale) * v.times };
    case 'noirc2:2': return { damage: physical(base * v.multi_atk_scale) * v.multi_times };
    case 'demetr:1': return { damage: physical(base * v.atk_scale) * 2 };
    case 'archet:1': case 'hsguma:2': case 'jesica:1': case 'aprl:1': case 'cutter:2': case 'savage:2': case 'saga:2': case 'puzzle:1':
    case 'skybx:1': case 'waaifu:2': return { damage: physical(base * v.atk_scale) };
    case 'bibeak:2': case 'chiave:2': case 'vulpis:2':
      return { damage: base * v.atk_scale * 0.8 };
    case 'texas:2': return { damage: base * v.atk_scale * 2 * 0.8 };
    case 'slchan:2': return { damage: bonus() * v.atk_scale };
    case 'ash:1': case 'archet:3': return { dps: physical(attack) * v['attack@times'] / seconds() };
    case 'aprl:2': return { dps: physical(attack) / seconds() };
    case 'angel:3': return { dps: physical(base * (1 + talent(1).atk) * v['attack@atk_scale']) * v['attack@times'] / seconds(talent(0).attack_speed) };

    case 'absin:2': return { dps: base * v['attack@atk_scale'] * v['attack@times'] * 0.8 / seconds() };

    case 'mlynar:3': {
      const cappedTrait = board(op.trait.candidates.at(-1)!).atk * v.trait_up;
      const charged = base * (1 + cappedTrait);
      return { dps: (physical(charged * talent(0).atk_scale_base * v['attack@atk_scale']) + charged * v.atk_scale) / seconds() };
    }
    case 'ifrit:3': {
      const res = Math.max(0, 20 + v.magic_resistance) * (1 + talent(0).magic_resistance);
      return { dps: base * v.atk_scale * (1 - res / 100) };
    }
    case 'bgsnow:1': return { dps: (physical(attack) * (1 - v.prob) + physical(attack * v.atk_scale) * v.prob) / seconds() };
  }
}

// Strip down to a single direct attack or heal. Use the source profession, the
// unmodified max stat and the original coefficient names. Skip dedicated kits,
// conditionals, repeated casts and effects whose recipient cannot be identified.
const basicBuffKeys = new Set(['atk', 'attack_speed', 'def', 'block_cnt', 'base_attack_time',
  'ability_range_forward_extend', 'attack@max_target', 'cost', 'max_hp', 'magic_resistance']);
const dedicated = new Set(archive.operators.map(p => p.id));
function directRate(id: string, op: Character, base: number, level?: Level) {
  const branch = op.subProfessionId;
  if (dedicated.has(id) || ['librator', 'hunter', 'bard', 'phalanx', 'loopshooter', 'supportiveranger'].includes(branch)) return;
  const v = level ? board(level) : {};
  if (level) {
    if (level.duration <= 0 || (!v.atk && !v.attack_speed) || Object.keys(v).some(k => !basicBuffKeys.has(k))) return;
    if (['lord', 'blessing', 'sword', 'bombarder'].includes(branch)) return;
    if (/enemies in range|instead|stops? attack|loses?|allies|summons?|target's|talent|double|twice|attack[s]? hit|gains? .*per |convert|damage|second activation|第二次|every |allied|gradually/i.test(level.description)) return;
  }
  const interval = op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.baseAttackTime;
  const talent = (index: number) => board(op.talents[index].candidates.filter(c => c.requiredPotentialRank === 0).at(-1)!);
  const skillSpeed = level && ['adnach', 'cuttle', 'aglina', 'ctable', 'cammou', 'glassb', 'orchid'].includes(id)
    ? talent(0).attack_speed : 0;
  const skillAtk = level && ['lionhd', 'tmslot', 'ashlok', 'durnar', 'bdhkgt', 'kjera', 'falco', 'popka', 'quartz', 'scave', 'wyvern', 'chimes'].includes(id)
    ? talent(0).atk : level && id === 'poca' ? talent(1).atk : level && id === 'headb2' ? talent(1).atk * talent(1).scale_bonus : 0;
  const speed = 100 + (v.attack_speed ?? 0) + skillSpeed +
    (id === 'swllow' || id === 'silent' ? talent(0).attack_speed : id === 'shining' || id === 'titi' ? talent(1).attack_speed : 0);
  const dt = Math.round((interval + (v.base_attack_time ?? 0)) * 3000 / speed + 1e-9) / 30;
  const buff = id === 'rosmon' || id === 'closur' ? talent(1).atk : id === 'ceylon' ? talent(0)['ceylon_t_1[common].atk']
    : ['pudd', 'hibisc', 'rosesa'].includes(id) || (id === 'tomimi' && level) ? talent(0).atk : 0;
  const atk = base * (1 + (v.atk ?? 0) + buff + skillAtk);
  if (id === 'surtr') {
    const p1 = op.talents[0].candidates.filter(c => c.requiredPotentialRank === 0).at(-1)!;
    return { dps: atk * (1 - Math.max(0, 20 - board(p1).magic_resist_penetrate_fixed) / 100) / dt };
  }
  if (id === 'tomimi' && level) return { dps: Math.max(atk - 400, 0.05 * atk) / dt };
  if (op.profession === 'MEDIC' && branch !== 'incantationmedic') return { hps: atk * (id === 'rosesa' ? talent(0).heal_scale : 1) / dt };
  if (op.profession === 'CASTER' || op.profession === 'SUPPORT' && branch !== 'craftsman'
    || branch === 'artsfghter' || branch === 'incantationmedic' || level && branch === 'artsprotector') return { dps: atk * 0.8 / dt };
  const def = 400 - (id === 'rosmon' || id === 'excu' ? talent(0).def_penetrate_fixed : 0);
  const hit = (scale: number) => Math.max(0.05 * atk * scale, atk * scale - def);
  if (id === 'spuria' && level) {
    const bonus = Math.max(.05 * atk, atk - def * (1 - talent(0).def_penetrate));
    return { dps: (hit(1) + bonus * talent(0).prob / 3) / dt };
  }
  if (id === 'haak' && level) return { dps: (hit(1) * .75 + hit(talent(0).atk_scale) * .25) / dt };
  if (id === 'excu' && level) return { dps: hit(board(op.trait.candidates.at(-1)!).atk_scale) / dt };
  const damage = branch === 'lord' ? hit(0.8) : branch === 'bombarder' ? hit(1) + hit(0.5) : branch === 'sword' ? 2 * hit(1) : hit(1);
  const text = level?.description.replace(/<[^>]+>/g, '') ?? '';
  const repeats = Number(text.match(/attacks (\d+) times consecutively/i)?.[1] ?? 1);
  return { dps: damage * repeats / dt };
}

const adjudication: Partial<Record<string, string>> = {
  'aigis:2:hit count': 'Six missiles and one kick use separate multipliers.',
  'amiya3:2:damage scale': 'The opening Arts blast differs from subsequent True attacks.',
  'angel2:2:event timing': 'Stolen speed lasts for the skill and adds ammunition. The reported rate excludes reloads.',
  'aphris:3:stop attacking,event timing': 'Startup lasts three seconds. The direct rate covers the firing phase and excludes repeater effects.',
  'aprot2:2:event timing': 'The periodic HP loss affects Shalem, independently of the six shots.',
  'bldsk:2:event timing': 'The HP cost applies to Warfarin and the buffed ally during the healing window.',
  'blkngt:1:event timing': 'Slumberfoot regenerates before attacking with its waking buff.',
  'brigid:1:hit count': 'Three bounces require other targets. The single-target check uses the first hit.',
  'buildr:2:event timing': 'The recurring effect generates DP on subsequent activations.',
  'ccheal:1:event timing': 'Recovery ticks on one ally after a heal.',
  'ccheal:2:event timing': 'The buff restores HP periodically to allies in range.',
  'cgbird:2:damage scale': 'The multiplier sets the barrier rather than HP restored.',
  'delphn:2:event timing': 'The stacking bleed and direct attack have separate clocks.',
  'demetr:3:stop attacking,event timing': 'Non-attacks cause retargeting. The proc estimate assumes continuous contact.',
  'demkni:3:event timing': 'Saria heals nearby allies once a second.',
  'dminon:3:event timing': 'Dominion retaliates only if a unit on it is attacked.',
  'excu2:3:event timing': 'The finishing blast occurs once, outside the per-attack estimate.',
  'finlpp:2:base_attack_time': 'The source interval multiplier is converted to a delta from 2.85 seconds.',
  'gdglow:3:stop attacking': 'Goldenglow stops attacking. Her drones continue to attack.',
  'grabds:2:stop attacking': 'Attacks begin after the five-second Sleep phase.',
  'hadiya:1:event timing': 'Equipment alteration applies the alternate ATK bonus at activation.',
  'hamoni:2:event timing': 'The puddle deals one flat packet per second in addition to attacks.',
  'heidi:1:atk': 'The ATK coefficient grants Inspiration to allies. It does not boost her own regeneration.',
  'hmau:2:stop attacking': 'Healing replaces attacks on activation.',
  'hodrer:3:event timing': 'HP drains every second, healing triggers on strikes, and True damage requires engagement.',
  'hpsts:1:event timing': 'Vulcan restores a fraction of Max HP while the defensive skill is active.',
  'indigo:2:event timing': 'Bound damage has its own half-second clock and requires Bind.',
  'ines:2:event timing': 'Stolen speed accumulates after the opening attack and expires at skill end.',
  'iris:2:target count': 'Two initial Sleep targets can each produce a separate area explosion.',
  'jcinta:2:stop attacking,event timing': 'Jacinta heals one ally per second instead of attacking.',
  'kalts:2:attack_speed': 'The speed bonus belongs to the medic. The attack buff belongs to Mon3tr.',
  'kichi:1:atk': 'Each attack grants the next stack. Opening damage precedes the first stack.',
  'laios:1:stop attacking': 'The Vigor scenario assumes no forced suspension from a newly arrived boss.',
  'lisa:3:stop attacking,event timing': 'Suzuran stops attacking and heals the entire area every second.',
  'lumen:1:event timing': 'The next attack starts a five-second heal over time.',
  'lumen:2:target count': 'The count applies to healing recipients.',
  'makoto:3:event timing': 'Thanatos attacks. Orpheus heals per second in an alternate form.',
  'mberry:2:base_attack_time': 'The fractional interval is converted to seconds before rounding to frames.',
  'mint:2:event timing': 'The final blast is separate from attack damage.',
  'mitm:2:stop attacking,event timing': 'Cherry-3 stops attacking and self-destructs later. Mitm continues attacking.',
  'mlyss:3:event timing': 'The copied ally determines Flowing Shape effects. The primary rate uses Muelsyse.',
  'monstr:3:event timing': 'Healing occurs per attack. HP loss occurs once per second.',
  'mudrok:3:stop attacking': 'The modeled rate starts when Mudrock wakes.',
  'myrtle:2:stop attacking': 'Direct healing replaces attacks and ticks once per second.',
  'narant:1:hit count': 'The count is a bounce limit. The baseline has no other enemies.',
  'nasti:1:event timing': 'Device HP drain at one-second intervals is separate from operator attacks.',
  'nearl:2:stop attacking': 'Healing replaces attacks and changes their interval.',
  'nightm:1:target count': 'The limit applies to allies healed by attack damage.',
  'nightm:2:target count': 'One enemy moving a single tile is the reported unit. Other trajectories vary.',
  'nothin:1:stop attacking,event timing': 'Low HP triggers an attack pause and self-recovery.',
  'nowell:2:event timing,target count': 'The target limit and timed recovery apply to three allies.',
  'pedro:2:damage scale,target count': 'The trigger restores HP to tagged allies below the threshold.',
  'puzzle:2:event timing': 'The direct attack and stacking poison have separate clocks.',
  'radian:1:event timing': 'Skill end removes defensive buffs. The selected actor is one summon.',
  'radian:2:atk': 'The attack bonus is assigned to the selected summon.',
  'radian:3:atk': 'The attack bonus is assigned to the selected summon.',
  'reckpr:1:target count': 'The two-target limit applies to healing.',
  'reed2:2:target count': 'The target count identifies allied fireball carriers, not enemies hit.',
  'reed2:3:event timing': 'Burning, explosions on defeat and regular attacks have different triggers.',
  'rockr:2:atk,event timing': 'The ATK bonus belongs to Overload. The model assumes pre-Overload.',
  'sbell2:2:event timing': 'Direct attack and periodic snow-tile damage depend on different conditions.',
  'shining:2:damage scale': 'The multiplier applies to a shield granted on healing.',
  'shu:2:stop attacking,target count': 'Healing replaces attacks and the count refers to allies.',
  'sidero:2:event timing': 'Max HP recovery ticks alongside ordinary Arts attacks.',
  'sleach:2:stop attacking,event timing': 'The banner regenerates an ally while Saileach suspends attacks.',
  'slent2:2:event timing': 'Drone availability ends with the skill. The selected source is direct healing.',
  'snakek:2:stop attacking,event timing': 'Cuora ceases attacking and recovers a fraction of her own HP every second.',
  'sora:2:atk': 'Inspiration targets allies and does not increase her own ATK.',
  'spot:1:stop attacking': 'Spot heals allies instead of attacking.',
  'sunbr:2:stop attacking': 'The ten-second cooking delay precedes active healing.',
  'svrash:2:event timing': 'The alternate stance regenerates HP every second.',
  'swire2:3:damage scale': 'The multiplier applies to coins spent on deactivation.',
  'tachak:2:damage scale': 'Only proc hits use the enhanced multiplier.',
  'tanya:1:event timing': 'The periodic effect restores Elemental Injury, not HP.',
  'tecno:2:event timing': 'The end event respawns Puppet Dancers.',
  'texas2:1:event timing': 'The attack and periodic damage have distinct clocks.',
  'texas2:2:damage scale': 'The multiplier applies to the deployment blast before the paired strikes.',
  'thorn2:1:event timing': 'The alchemical field restores HP each second.',
  'tknogi:2:stop attacking,event timing': 'Tsukinogi suspends attacks and restores HP periodically.',
  'tmslot:2:attack_speed,atk,stop attacking': 'Overload suspends the caster and boosts drones. The selected action precedes Overload.',
  'tocka:3:event timing': 'Periodic SP transfers affect the tagged ally. The primary rate excludes triggered buffs.',
  'tuye:1:damage scale': 'The multiplier describes the barrier, not HP restored.',
  'utage:1:stop attacking,event timing': 'Self-healing replaces attacks during this skill.',
  'veen:2:event timing': 'Attacks accumulate speed and ATK stacks until skill end.',
  'vendla:2:damage scale': 'The extra multiplier modifies ally retaliation.',
  'vulpis:3:event timing': 'The rate starts with the initial ASPD bonus before it decays.',
  'wanqin:2:stop attacking,event timing': 'Wanqing heals nearby allies each second while suspending attacks.',
  'whitw2:2:event timing': 'Drones return at skill end. The modeled interval covers the active lock.',
  'whitw2:3:event timing,hit count': 'The nonstacking damage aura ticks once per second. The decimal times field is not an integer strike count.',
  'windft:2:event timing': 'Skill end grants a battery.',
  'yak:1:event timing': 'Flat HP regeneration occurs during the skill.',
  'zebra:1:event timing': 'Camouflage is bundled with flat HP recovery each second.',
  'aigis:1:event timing': 'The stun is after the active window.',
  'akafyu:2:event timing': 'End event removes a shield.',
  'alanna:2:event timing': 'End event grants a support device.',
  'halo2:2:target count': 'Linked enemies are distinct from initial targets.',
  'baslin:2:stop attacking': 'Healing replaces attacks. Checked against direct HPS.',
  'bgsnow:1:damage scale': 'Only enhanced shots use the multiplier. Each outcome is mitigated before probability weighting.',
  'blemsh:2:event timing': 'Per-second event heals allies separately from attacks.',
  'bryota:2:event timing': 'Self-stun follows the active window.',
  'ceylon:2:target count': 'Target count applies to healing.',
  'chen3:1:event timing': 'End event removes Silence.',
  'zumama:3:event timing': 'Periodic event heals self. Stun follows the active window.',
  'amgoat:2:damage scale': 'The primary target receives both packets. Splash receives one.',
  'gvial2:3:event timing': 'Delayed HP loss affects the operator.',
  'fmout:2:stop attacking': 'Attack suspension occurs after the active window.',
  'gnosis:3:event timing,damage scale': 'Frozen finisher is separate from regular attacks.',
  'glider:2:target count': 'Target count applies to healing.',
  'haini:2:event timing': 'End event resets a conditional talent bonus.',
  'makiri:2:event timing': 'Per-second event regenerates HP.',
  'mizuki:3:target count': 'Target cap describes the talent. Normal attacks are area damage.',
  'f12yin:2:event timing': 'Per-second event regenerates HP.',
  'mlyss:2:event timing': 'The periodic heal and double hit belong to Flowing Shape.',
  'nearl2:2:hit count': 'Count refers to shields.',
  'flwr2:2:event timing': 'The periodic HP loss affects the ally.',
  'podego:2:duration': 'The spore cloud lasts beyond the instant cast.',
  'slbell:1:attack_speed': 'The attack speed penalty applies to enemies.',
  'noirc2:2:duration': 'Local source rounds duration. Only cast damage is compared.',
  'ghost2:2:event timing': 'Defeat follows the active window.',
  'surfer:2:event timing': 'The target loses DEF over time.',
  'orchd2:2:duration': 'Local source rounds duration. Only cast damage is compared.',
  'xingzh:2:event timing,target count': 'Count refers to healing. Secondary regeneration is separate.',
  'tmoris:1:duration': 'Local source rounds duration. Only cast damage is compared.',
  'zuole:2:event timing': 'End event begins shield depletion.',
  'dminon:2:attack_speed': 'The ASPD bonus starts on the second activation.',
};

// Give every partial entry a concrete unit and cadence. Keep the original
// assumptions alongside that description rather than inferring a rotation.
function describeScope(result: Result, disposition?: string) {
  const details = new Set<string>();
  if (result.friendlyFire) {
    const f = result.friendlyFire;
    details.add(f.hits + ' hits of ' + f.perHit + ' damage to one ally at ' + f.def + ' DEF per activation, excluded from enemy DPS.');
  }
  if (result.coverage === 'partial') {
    const duration = (seconds: number) => Number(seconds.toFixed(4)) + ' s';
    const damage = Object.entries(result.components).filter(([, value]) => value > 0)
      .map(([type, value]) => Number(value.toFixed(2)).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + type);
    if (damage.length) {
      const unit = result.damageUnit === 'attack' && result.strikes > 1 ? 'volley' : result.damageUnit;
      const cadence = result.interval ? ' every ' + duration(result.interval) : ' with no sustained rate';
      details.add(damage.join(' + ') + ' per ' + unit + cadence + '.');
    }
    const healing = result.healing;
    if (healing?.direct) details.add('Direct healing every ' + duration(healing.direct.interval) + ' for one recipient.');
    if (healing?.cast) details.add('One healing event per eligible recipient.');
    if (healing?.regeneration) details.add('Includes regeneration per second.');
    if (healing?.elemental?.aura) details.add('Includes Elemental Injury recovery per second.');
    if (healing?.injuryShield) details.add('Elemental Injury barrier with no HP restoration.');
    for (const effect of result.effects) {
      details.add(inEnglish(effect.label) + ' ' + Number(effect.amount.toFixed(2)) + ' ' + effect.type + ' (' +
        inEnglish(effect.condition) + ')');
    }
    if (disposition) details.add(disposition);
  }
  for (const note of [...result.note, ...(result.healing?.note ?? [])]) details.add(inEnglish(note));
  return [...details].filter(Boolean).join(' ');
}

function csvCell(value: string | number | null) {
  if (value === null) return '';
  if (typeof value === 'number') return String(Math.round(value * 100) / 100);
  return '"' + value.replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
}

export function reviewDisposition(id: string, slot: number, flags: string[]) {
  return adjudication[[id, slot, flags.join(',')].join(':')];
}

async function audit() {
  const [out = '.cache/dps-audit', directory, baseline] = process.argv.slice(2);
  const revision = read('data/upstream.lock.json').repositories[repo].commit;
  const manifest = existsSync('.cache/data-source.json') ? read('.cache/data-source.json') : undefined;
  const data = manifest?.revision ?? (existsSync('.cache/arkpedia-data/.git')
    ? execFileSync('git', ['-C', '.cache/arkpedia-data', 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() : 'unknown');
  if (baseline) assert(resolve(baseline) !== resolve(out, 'ranks.jsonl'), 'Keep the baseline in a separate directory');
  const [en, cn] = await Promise.all(['en', 'cn'].map(lang => tables(lang, revision, directory)));
  const operators = getAllOperators();
  const profiles = mergeCalculatorProfiles({ operators: deploymentAllies(), version: calculatorRosterVersion, enemyIcons: {} },
    archive.operators as unknown as Profile[]);
  const roster = new Map(profiles.map(profile => [profile.id, profile]));
  const publicRoster = read('public/dps-roster.json');
  assert.equal(publicRoster.version, calculatorRosterVersion, 'Browser roster schema');
  const delivered = new Map(mergeCalculatorProfiles(publicRoster, archive.operators as unknown as Profile[]).map(p => [p.id, p]));
  assert.equal(delivered.size, roster.size, 'Browser roster size');
  const ids = new Set(operators.map(op => op.internalName));
  assert.equal(ids.size, operators.length, 'Duplicate operator ID');
  assert.equal(roster.size, operators.length, 'Incomplete or duplicate calculator roster');
  for (const source of [en, cn]) {
    for (const [id, op] of Object.entries(source.characters)) {
      if (id.startsWith('char_') && !op.isNotObtainable) assert(ids.has(id), 'Missing obtainable operator ' + id);
    }
  }
  assert.deepEqual(Object.keys(projections).sort(), Object.keys(damageRules).sort(), 'Projection skill keys');
  const seen = new Set<string>();
  const rows = [];
  let projectionChecks = 0;
  let moduleCount = 0, runtimeCases = 0, referenceCases = 0, basicCases = 0;
  for (const op of operators) {
    const id = op.internalName;
    assert(id, op.name + ' has no game ID');
    const profile = roster.get(id.split('_').at(-1)!);
    assert(profile, 'Missing profile ' + id);
    const source = en.characters[id] ? en : cn;
    const published = delivered.get(profile.id);
    assert(published, 'Missing ' + id + ' in browser roster');
    const raw = source.characters[id];
    assert(raw, 'Missing upstream character ' + id);
    const entries = Array.isArray(raw.skills) ? raw.skills : [];
    assert.equal(profile.skills.length, entries.length, id + ' slot count');
    const local = getSkillList(op);
    assert.equal(local.length, entries.length, id + ' local slot count');
    const stats: string[] = [];
    if (profile.phases.length !== raw.phases.length) stats.push('promotion count');
    for (const [phase, frame] of raw.phases.entries()) {
      const p = profile.phases[phase], frames = frame.attributesKeyFrames;
      if (p?.start !== frames[0].data.atk || p?.end !== frames.at(-1)!.data.atk ||
        p?.maxLevel !== frame.maxLevel || !close(p?.interval, frames[0].data.baseAttackTime)) stats.push('E' + phase + ' ATK or interval');
    }
    const trust = raw.favorKeyFrames?.at(-1)?.data.atk ?? 0;
    if (profile.trust !== trust) stats.push('trust ATK');
    const base = raw.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.atk + trust;
    for (const [index, potential] of profile.potential.entries()) {
      const original = raw.potentialRanks[index].buff?.attributes?.attributeModifiers ?? [];
      for (const key of ['ATK', 'ATTACK_SPEED']) {
        if ((potential[key] ?? 0) !== (original.find(v => v.attributeType === key)?.value ?? 0)) stats.push('P' + (index + 2) + ' ' + key);
      }
    }
    const code = (name: string) => name.split(':')[0].replace('Δ', 'D');
    for (const module of [profile.module, profile.alternateModule, profile.thirdModule]) {
      if (!module) continue;
      moduleCount++;
      const uid = op.modules?.find(m => m.name && code(m.name) === code(module.name))?.moduleId;
      assert(uid, id + ' module ID ' + module.name);
      const equipment = en.modules[uid] ?? cn.modules[uid];
      assert.equal(equipment.phases.length, module.stages.length, uid + ' stages');
      for (const [stage, values] of module.stages.entries()) {
        const original = board({ blackboard: equipment.phases[stage].attributeBlackboard });
        for (const key of ['atk', 'attack_speed', 'block_cnt', 'base_attack_time']) {
          if (!close(values.stats[key] ?? 0, original[key] ?? 0)) stats.push(uid + ' stage ' + (stage + 1) + ' ' + key);
        }
      }
    }
    const initial = { ...createBuild(profile, 0), stage: 0, trust: 100 };
    for (let slot = 0; slot <= entries.length; slot++) {
      const entry = entries[slot - 1];
      const skill: Action | undefined = profile.skills.find(s => s.slot === slot);
      const upstream = entry && source.skills[entry.skillId]?.levels;
      if (slot) {
        assert(skill && upstream, id + ' missing S' + slot);
        assert.equal(skill.ranks.length, upstream.length, id + ' S' + slot + ' rank count');
        assert.equal(local[slot - 1].levels.length, upstream.length, id + ' S' + slot + ' local rank count');
        assert(upstream.length, id + ' S' + slot + ' has no levels');
      }
      for (const [index, level] of (upstream ?? [null]).entries()) {
        const rank = index + 1;
        const build = normalize({ ...initial, skill: slot, rank });
        assert(build.skill === slot && build.rank === rank, id + ' inaccessible S' + slot + ' rank ' + rank);
        const { result, errors, runs } = exercise(build);
        runtimeCases += runs + 1;
        const fromBrowser = calculate({ ...build, character: published }, initialTarget);
        if (!isDeepStrictEqual(result, fromBrowser)) errors.push('browser roster mismatch');
        const ordinary = ordinaryAttack(profile.id, slot);
        const expected: Reference | undefined = level && ordinary ? ordinaryReference(profile.id, raw, level, base)
          : (level && reference(profile.id, raw, slot, level, base))
          ?? (result.available ? directRate(profile.id, raw, base, level ?? undefined) : undefined)
          ?? (!level && result.available ? basicReference(profile.id, raw, base) : undefined)
          ?? (level && recoveryReference(profile.id, raw, slot, level, base, source.characters))
          ?? (level && specialReference(profile.id, raw, slot, level, base, source.characters))
          ?? (level && damageReference(profile.id, raw, slot, level, base, source.characters))
          ?? (level && dedicatedReference(profile.id, raw, slot, level, base, source.characters)) ?? undefined;
        const category = skillScope(profile.id, slot);
        if (result.available && (!expected || !Object.keys(expected).length)) errors.push('missing formula reference');
        if (category === 'utility' && (ordinary !== result.available || result.hps || result.injury))
          errors.push('unexpected utility action');
        if (category && category !== 'utility' && !hasReference(category, expected)) errors.push('missing channel reference');
        if (expected) {
          if (slot) referenceCases++; else basicCases++;
          const observed = { ...result, injuryBarrier: result.healing?.injuryShield ?? result.healing?.cast?.barrier?.amount, elementalRecovery: result.healing?.elemental?.aura,
            allyDamage: result.friendlyFire?.damage };
          for (const field of Object.keys(expected) as (keyof Reference)[]) {
            if (observed[field] == null || !close(expected[field]!, observed[field]!)) errors.push('independent ' + field + ' mismatch');
          }
          if (expected.hps !== undefined && expected.dps === undefined && result.dps !== null && category !== 'hybrid') errors.push('unexpected damage rate on heal');
        }
        if (level && profile.id === 'haak' && slot >= 2) {
          const rawHit = board(level).damage;
          if (slot === 2 && (result.damage || result.dps !== null)) errors.push('ally damage included as enemy damage');
          for (const def of [0, 400, 1000]) {
            const sample = calculate({ ...build, allyDef: def }, initialTarget);
            runtimeCases++;
            const fire = sample.friendlyFire;
            if (!fire || fire.hits !== 15 || fire.def !== def || fire.rawPerHit !== rawHit
              || !close(fire.damage, allyShotTotal(rawHit, def)) || !close(fire.perHit * 15, fire.damage)
              || sample.damage !== result.damage || sample.dps !== result.dps) errors.push('ally DEF ' + def);
          }
        } else if (result.friendlyFire) errors.push('unexpected ally damage');
        if (!close(result.base, base)) errors.push('max ATK with trust');
        if (level && skill) {
          const key = profile.id + ':' + slot;
          if (damageRules[key]) seen.add(key);
          const projection = inspectProjection(key, index, board(level), skill.ranks[index], skill.archive?.actions[index]?.targets);
          projectionChecks += projection.checked;
          errors.push(...projection.errors);
        }
        const comparison = level && skill ? inspectRank(skill, index, level, result.available) : { errors: [], review: [] };
        if (skill && skill.elite !== Number(entry.unlockCond.phase.slice(-1))) errors.push('promotion unlock');
        const disposition = reviewDisposition(profile.id, slot, comparison.review);
        const scope = ordinary ? 'Ordinary attack with utility skill selected'
          : result.friendlyFire && !result.damage ? 'Ally damage only'
          : result.healing?.injuryShield ? 'Elemental Injury barrier'
          : result.healing?.elemental?.aura && !result.hps && !result.damage ? 'Elemental Injury recovery'
          : result.available ? inEnglish(result.source) : !slot && profile.basicAttack === 'None'
          ? 'No basic attack' : 'No automatic estimate';
        let note = '';
        try {
          note = describeScope(result, disposition);
        } catch (error) {
          errors.push('Cannot render model assumptions (' + String(error) + ')');
        }
        rows.push({
          id, name: op.name, region: source.language, slot, skill: skill?.name ?? 'Basic', skillId: entry?.skillId ?? null,
          rank: skill ? rank : 0, highest: !skill || rank === skill.ranks.length,
          model: !slot ? 'basic' : skill?.useArchiveAction ? 'archive' : 'dedicated',
          coverage: result.coverage, action: result.available ? result.damageUnit : null,
          healingPerHeal: result.healingPerHeal, allyDamage: result.friendlyFire?.damage ?? null,
          conditionalHeal: result.healing?.conditional?.amount ?? null,
          injuryBarrier: result.healing?.injuryShield ?? result.healing?.cast?.barrier?.amount ?? null,
          elementalRecovery: result.healing?.elemental?.aura ?? null,
          recovery: !!(result.healingPerHeal || result.hps || result.healing?.conditional?.amount ||
            result.healing?.injuryShield || result.healing?.elemental?.aura),
          damage: result.damage, dps: result.dps, hps: result.hps, injury: result.injury, attackInterval: result.attackInterval,
          interval: result.interval, targetLimit: buildTargetLimit(build).hit, note, scope, disposition, expected, runs: runs + 1,
          errors: [...stats, ...errors, ...comparison.errors], review: comparison.review,
          raw: level ? { parameters: board(level), sp: level.spData.spCost, initialSp: level.spData.initSp, duration: level.duration,
            recovery: level.spData.spType, activation: level.skillType } : null,
          rankValues: skill?.ranks[index] ?? null,
        });
      }
    }
  }
  assert.equal(seen.size, Object.keys(damageRules).length, 'All projected slots reviewed');
  const basics = rows.filter(r => !r.slot), skills = rows.filter(r => r.slot), highest = skills.filter(r => r.highest);
  const errors = rows.filter(r => r.errors.length), flagged = rows.filter(r => r.review.length);
  const counts = (items: { coverage: Result['coverage'] }[]) => {
    const totals: Record<string, number> = {};
    for (const item of items) totals[item.coverage] = (totals[item.coverage] ?? 0) + 1;
    return totals;
  };
  const comparison = baseline ? compareSkills(readFileSync(baseline, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line) as LedgerRow), rows) : undefined;
  const summary = {
    ...(comparison && { compared: comparison.counts, comparedRanks: comparison.ranks, changes: comparison.delta }),
    data, browserRosterSha256: createHash('sha256').update(readFileSync('public/dps-roster.json')).digest('hex'),
    upstream: { repo, revision, hashes: { ...en.hashes, ...cn.hashes } }, operators: basics.length, slots: highest.length,
    allyDamageSlots: highest.filter(r => r.allyDamage).length, allyDamageRanks: skills.filter(r => r.allyDamage).length,
    checkedSlots: highest.filter(r => r.expected).length,
    referenceValues: rows.reduce((sum, r) => sum + Object.keys(r.expected ?? {}).length, 0),
    projectedSkills: seen.size, projectionChecks, skillRanks: skills.length, moduleCount, runtimeCases, referenceCases, basicCases, basics: counts(basics), highest: counts(highest),
    ranks: counts(skills), errors: errors.length, review: flagged.length, pending: flagged.filter(r => !r.disposition).length,
  };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
  writeFileSync(join(out, 'ranks.jsonl'), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  if (comparison) {
    const csv = [comparison.header, ...comparison.table.map(row => row.map(csvCell).join(','))];
    writeFileSync(join(out, 'changes.csv'), '\uFEFF' + csv.join('\r\n') + '\r\n');
  }
  const csv = ['Operator,Slot,Skill,Rank,Coverage,Modeled source,Damage per action,DPS,HPS,Injury,Independent DPS,Independent HPS,Independent damage per action,Independent Injury,Heal per target,Independent heal per target,Conditional heal,Elemental Injury barrier,Elemental recovery aura,Independent Injury barrier,Independent recovery aura,Ally damage per activation,Independent ally damage,Scope notes,Review flags,Disposition'];
  for (const row of rows) csv.push([row.name, row.slot ? 'S' + row.slot : 'Basic', row.skill, row.rank || '', row.coverage === 'reviewed' ? 'dedicated' : row.coverage,
    row.scope, row.action ? row.damage : null, row.dps, row.hps, row.action ? row.injury : null,
    row.expected?.dps ?? null, row.expected?.hps ?? null, row.expected?.damage ?? null, row.expected?.injury ?? null, row.healingPerHeal, row.expected?.healingPerHeal ?? null,
    row.conditionalHeal, row.injuryBarrier, row.elementalRecovery, row.expected?.injuryBarrier ?? null, row.expected?.elementalRecovery ?? null,
    row.allyDamage, row.expected?.allyDamage ?? null, row.note, row.review.join(', '), row.disposition ?? ''].map(csvCell).join(','));
  writeFileSync(join(out, 'coverage.csv'), '\uFEFF' + csv.join('\r\n') + '\r\n');
  const groups = new Map<string, string[]>();
  for (const item of new Set([...errors, ...flagged])) {
    const key = [item.name, item.slot ? 'S' + item.slot : 'Basic', ...item.errors, ...item.review, item.errors.length ? 'Open' : item.disposition ?? 'Open'].join(' | ');
    const ranks = groups.get(key) ?? [];
    ranks.push(String(item.rank));
    groups.set(key, ranks);
  }
  const report = [
    '# DPS calculator roster audit', '',
    'Checked ' + basics.length + ' operators, ' + highest.length + ' skills and all ' + skills.length + ' ranks. ' +
      summary.runtimeCases + ' calculations include basic actions, neutral and high defenses, multiple targets and upgraded builds.', '',
    '[Filter all results by operator, skill and rank](coverage.csv)', '',
    'Data `' + data + '` · Game tables `' + revision + '`', '',
    '| Scope | Dedicated | Partial | Unmodeled |', '| --- | ---: | ---: | ---: |',
    ...([['Basics', summary.basics], ['Highest rank per skill', summary.highest], ['All skill ranks', summary.ranks]] as const)
      .map(([label, totals]) => '| ' + label + ' | ' + (totals.reviewed ?? 0) + ' | ' + (totals.partial ?? 0) + ' | ' + (totals.unmodeled ?? 0) + ' |'),
    '', 'Dedicated means the selected action has its own implementation (the `reviewed` key in the ledger). Partial estimates cover a subset of the effects. ' +
      'Unmodeled includes utility skills, unsupported actions and operators with no basic attack. These checks do not establish full in-game parity.', '',
    ...(comparison ? [
      '## Original partial and unavailable skills', '',
      '[Compare the ' + comparison.table.length + ' original slots at their highest rank](changes.csv)', '',
      '| Disposition | Skills | Ranks |', '| --- | ---: | ---: |',
      ...Object.entries(comparison.ranks).map(([k, n]) => '| ' + k + ' | ' + (comparison.counts[k] ?? 0) + ' | ' + n + ' |'), '',
      'Matched all ' + comparison.delta.matched.toLocaleString('en-US') + ' original ranks. ' +
        comparison.delta.added + ' previously unavailable skills now return a result (' + comparison.delta.addedRanks + ' ranks). ' +
        comparison.delta.changed + ' of the original partial results changed at highest rank (' + comparison.delta.changedRanks +
        ' ranks changed overall), comparing damage per action, DPS, HPS and injury at the same target. ' +
        'New secondary amounts without a comparable baseline are listed separately.', '',
      'Independent formulas checked the primary channels for ' + comparison.delta.checked + ' of ' +
        comparison.delta.actionable + ' non-utility skills at their highest rank, covering ' + comparison.delta.checkedRanks +
        ' of ' + comparison.delta.actionableRanks + ' ranks. Hybrid checks include both damage and recovery. ' +
        'A check means the audit compared the amount or rate. Mismatches appear under Findings.', '',
      'This run checked ' +
        comparison.delta.dedicatedChecked + ' of ' + (comparison.ranks.Dedicated ?? 0) + ' ranks in the Dedicated row. ' +
        'Crackborne S1 restores Elemental Injury. Philae S1 grants a separate injury barrier. Neither restores HP.', '',
      'Each slot was classified by its action, including conditional attacks, self-healing, device recovery, summons and skills with both damage and healing. ' +
        'Utility covers control, buffs, defenses and resource generation without a distinct damage or healing action. Ally-only damage is tracked separately. ' +
        'Missing means the selected baseline lacks output for that channel. A partial result can omit additional hits, talents, target conditions or timing. ' +
        'One-off actions can have an amount without a rate. Independent checks name only the quantities compared to separate formulas.', '',
      'Partial results describe one modeled action. Use the scope notes for its unit, timing and assumptions. ' +
        'Effects outside that action remain unresolved unless explicitly included. Even when a partial action has an independent check, ' +
        'the check applies only to the named amount or rate. Module talents, conditional secondary damage, exact animation timing and encounter totals can differ.', '',
    ] : []),
    '## Checks', '',
    'The audit checked ' + projectionChecks + ' projected coefficients across ' + seen.size +
      ' skills against the raw skill parameters and the compiled calculator ranks. ' +
      'This validates the selected values. It cannot establish that every secondary event is modeled.', '',
    'The audit compares promotion ATK, trust, attack intervals, rank counts, SP, durations and dedicated skill coefficients with the game tables. Each baseline is also checked against the browser roster. ' +
      'It checks direct modifiers for ' + moduleCount + ' modules, calculates every equipped path at stage 3, exercises lower promotion gates and compares ' +
      referenceCases + ' skill ranks and ' + basicCases + ' basic actions to independent direct-output formulas. ' +
      'The audit compared ' + summary.referenceValues + ' individual values. Each baseline uses maximum level, P1, full trust, ' +
      'no module and one Boss with 400 DEF, 20 RES, no injury or elemental resistance, and no elemental burst. ' +
      'The [rank ledger](ranks.jsonl) includes each primary result, source coefficients and review flags. [Source hashes](summary.json) identify the exact input files.', '',
    'Ally damage is separate for ' + summary.allyDamageSlots + ' skills (' + summary.allyDamageRanks + ' ranks). ' +
      'Aak S2 and S3 each fire 15 physical shots at an ally. The ledger uses 0 ally DEF. Separate checks at 400 and 1,000 ally DEF ' +
      'include the 5% damage floor and ensure that ally DEF cannot change enemy damage.', '',
    'Some checks assert zero damage. Ela’s selected mine applies a debuff without dealing HP damage. This check says nothing about her own attacks. ' +
      'An injury-only action can deal zero HP damage and still contribute to elemental buildup.', '',
    summary.checkedSlots + ' skills have a separate formula at the highest rank. The independent calculations cover ordinary attacks and heals, basic attack buffs, and all ranks of Exusiai S3, Bassline S2, Absinthe S2, ' +
      'Gnosis S3, Młynar S3, Ifrit S3, Bagpipe S3, Blue Poison S2, SilverAsh S3, Eyjafjalla S3 and Pozëmka S1. ' +
      'They isolate one primary action under the stated build assumptions. Blank reference columns indicate no independent check for that quantity.', '',
    '## Findings', '', errors.length + ' rows failed consistency checks. ' + flagged.length + ' rows triggered review, with ' + summary.pending + ' still open. ' +
      'An ability can use a different timing, multiplier or target count for a secondary effect, a summon, an enemy or an ally. ' +
      'Verify the actor and trigger before treating a difference as an error.', '',
    ...Array.from(groups, ([key, ranks]) => '- ' + key + ' · ranks ' + (ranks.length === 10 ? '1–10' : ranks.join(', '))),
  ];
  writeFileSync(join(out, 'README.md'), report.join('\n') + '\n');
  console.log(report.slice(0, 13).join('\n'));
  console.log('Errors:', errors.length, 'Pending review:', summary.pending, 'Output:', out);
  if (errors.length || summary.pending || (comparison &&
    (comparison.delta.dedicatedChecked !== (comparison.ranks.Dedicated ?? 0) ||
      Object.keys(comparison.ranks).some(k => k.startsWith('Missing') || k === 'Check scope')))) process.exitCode = 1;
}

if (/^audit-dps\.(ts|js)$/.test(basename(process.argv[1] ?? ''))) void audit();
