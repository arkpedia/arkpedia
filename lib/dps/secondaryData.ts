import { resist } from './mitigation';
import projection from '../../config/dps-secondary.json';
import type { Build, Target } from './calculator';
import { moduleData } from './moduleData';
import { say, type ModelText } from './strings';

type Values = Record<string, number>;
type Candidate = { elite: number; level: number; potential: number; values: Values };
const talents = projection.talents as unknown as Record<string, Candidate[][]>;
const skills: Record<string, Record<string, number | number[]>> = projection.skills;

// Equipment may replace only part of a talent. Preserve ordinary fields that
// aren't overridden, and don't unlock talents before their promotion gate.
export function secondaryTalent(b: Build, index: number): Values {
  const candidates = talents[b.operator]?.[index];
  const active = candidates?.findLast(c => c.potential <= b.potential &&
    (b.elite > c.elite || (b.elite === c.elite && b.level >= c.level)));
  if (!active) return {};
  const override = moduleData(b)?.talents[index];
  return override ? { ...active.values, ...override } : active.values;
}

export function secondarySkill(b: Build): Values {
  const fields = skills[b.operator + ':' + b.skill];
  if (!fields) return {};
  return Object.fromEntries(Object.entries(fields).map(([key, value]) =>
    [key, Array.isArray(value) ? value[b.rank - 1] : value]));
}

// Platinum's talent uses the time since the last attack, after ASPD and
// frame rounding. An interrupted stream can instead use its capped value.
export function secondaryScale(b: Build, interval: number) {
  if (b.operator !== 'platnm' || !b.elite) return 1;
  const a = secondaryTalent(b, 0);
  const low = a['attack@min_delta'], high = a['attack@max_delta'];
  const progress = b.damageCondition ? 1 : Math.min(1, Math.max(0, (interval - low) / (high - low)));
  return a['attack@min_atk_scale'] + progress * (a['attack@max_atk_scale'] - a['attack@min_atk_scale']);
}

// These resolve in one landed action. No continuing source, delayed damage,
// charge-stage change or chance-based damage remains after the hit. Each rank
// has a separately pinned test in test-dps-secondary.ts. The review covers the
// unequipped operator, with timing and stored charges reported independently.
export const reviewedImpacts = new Set([
  // Single pulls and pushes. Additional force affects displacement, not damage.
  'almond:1', 'panda:2', 'rope:1', 'rope:2', 'sqrrel:1', 'sqrrel:2', 'snsant:1', 'snsant:2', 'weedy:1',
  // Ordinary empowered attacks or direct area casts. Healing and attack-speed
  // talents do not change the landed action's damage.
  'huang:1', 'cement:1', 'frostl:1', 'grabds:1', 'jaksel:1', 'provs:1', 'wintim:1',
  // Always-on allied or personal stat bonuses, including potential upgrades.
  'horn:1', 'mm:1', 'siege:2',
  // Tested both ways: isolation, flight, block, weight, injury, tiles, visibility.
  'cerber:1', 'cutter:2', 'doberm:1', 'glady:1', 'lessng:1', 'savage:1', 'savage:2', 'totter:1',
]);

export function secondaryBonuses(b: Build, t: Target, s: Values, notes: ModelText[]) {
  const { operator: id, skill: slot, damageCondition: active } = b;
  if (!b.stage && reviewedImpacts.has(id + ':' + slot)) {
    s.damage_model = 1;
    notes.push(say('extra.landed'));
  }
  if ((slot === 1 || id === 'malist') && b.character.subclass === 'Mech-Accord Caster' && !s.drones) {
    s.drones = 1;
    if (id === 'malist' && slot === 2) notes.push(say('scenario.doubleDrone'));
    else notes.push(say('extra.drone'));
  }
  if (!talents[id]) return;
  const a = secondaryTalent(b, 0), z = secondaryTalent(b, 1);
  const attack = (amount = 0) => { s.atk = (s.atk ?? 0) + amount; };
  const speed = (amount = 0) => { s.attack_speed = (s.attack_speed ?? 0) + amount; };
  switch (id) {
    case 'savage':
      if (active) attack(a.atk);
      break;
    case 'clemnt':
      if (slot === 1 && a.t1_atk_scale) {
        s.proc_chance = active ? a.prob_special : a.prob_normal;
        s.proc_scale = a.t1_atk_scale;
        notes.push(say('note.talent.expected', { chance: Math.round(s.proc_chance * 100) }));
      }
      break;
    case 'lessng':
      if (slot === 3) notes.push(say('extra.lessing', { amount: secondarySkill(b).magical_value }));
      if (active && z.atk) {
        attack(z.atk);
        notes.push(say('extra.injured', { duration: z.add_atk_duration }));
      }
      break;
    case 'cerber':
      if (slot === 2) s.skip_scope = 1;
      if (active) { attack(z.atk); speed(z.attack_speed); }
      if (a.atk_scale) {
        s.extra_arts = t.def * a.atk_scale;
        notes.push(say('extra.ceobe', { amount: Math.round(100 * a.atk_scale) }));
      }
      break;
    case 'aglna2':
      attack(z.atk);
      if (a.atk_scale_lo) {
        s.followup_arts = s.followup_hits = 1;
        s.followup_scale = active ? a.atk_scale_hi : a.atk_scale_lo;
        notes.push(say(active ? 'extra.light' : 'extra.heavy'));
      }
      break;
    case 'ctrail':
      if (a.atk_scale) s.atk_scale = (s.atk_scale ?? 1) * a.atk_scale;
      break;
    case 'crosly':
      if (active && z.damage_scale) s.final_scale = z.damage_scale;
      break;
    case 'halo2':
      if (z['halo2_t_1[weak].damage_scale']) {
        s.final_scale = z[active ? 'halo2_t_1[weak].damage_scale_max' : 'halo2_t_1[weak].damage_scale'];
        notes.push(say('extra.halo', { value: Math.round(100 * (s.final_scale - 1)) }));
        const gear = moduleData(b);
        // DEC-X grants the caster Arts Amplification as well as
        // increasing Fragile. Both the direct hit and S2 links use it.
        if (gear?.code === 'DEC-X' && gear.extra.damage_scale) {
          s.final_scale *= gear.extra.damage_scale;
          notes.push(say('extra.amplification', { value: Math.round(100 * (gear.extra.damage_scale - 1)) }));
        }
      }
      break;
    case 'nights':
      if (a.magic_resistance) {
        s.res_factor = a.magic_resistance;
        notes.push(say('extra.haze', { amount: Math.round(-100 * a.magic_resistance), duration: a.duration }));
      }
      break;
    case 'hbisc2':
      if (a.damage_scale) {
        s.final_scale = a.damage_scale;
        notes.push(say('extra.hibiscus', { amount: Math.round(100 * (a.damage_scale - 1)), duration: a['weak[magic][limit]'] }));
      }
      break;
    case 'wintim':
      if (active) speed(a.attack_speed);
      break;
    case 'pasngr':
      if (b.spCondition && z.atk) { attack(z.atk); notes.push(say('sp.alone')); }
      if (active && a['pasngr_t_1[enhance].damage_scale']) {
        s.final_scale = a['pasngr_t_1[enhance].damage_scale'];
        notes.push(say('extra.induction', { duration: a['pasngr_t_1[enhance].duration'] }));
      }
      break;
    case 'oblvns':
      speed(z.attack_speed);
      if (active && b.elite) {
        s.def_penetrate = a.def_penetrate_ratio * a.max_cnt;
        s.res_factor = -a.magic_resist_penetrate_ratio * a.max_cnt;
      }
      break;
    case 'thumpy':
      if (a['ep_damage_ratio[trigger]']) notes.push(say('extra.corrosion', { ratio: Math.round(a['ep_damage_ratio[trigger]'] * 100) }));
      break;
    case 'oxi':
      notes.push(say('extra.burn', { ratio: Math.round(a.ep_damage_ratio * 100) }));
      break;
    case 'amoris':
      attack(z.atk);
      if (active) s.final_scale = a.damage_scale;
      break;
    case 'veen':
      if (active) attack(a.atk);
      else speed(a.attack_speed);
      s.skip_scope = 1;
      notes.push(say(active ? 'extra.charged' : 'extra.uncharged'));
      break;
    case 'thorn2':
      attack(a.atk);
      speed(z.attack_speed_ally);
      if (slot === 3) s.res_factor = secondarySkill(b).magic_resistance;
      break;
    case 'aphris':
      if (active && a.atk) {
        attack(a.atk);
        if (slot === 3) {
          s.skip_scope = 1;
          s.followup_arts = s.followup_hits = 1;
          s.followup_scale = secondarySkill(b)['attack@extra_atk_scale'];
        }
      }
      break;
    case 'roland':
      if (active && a.atk_scale) {
        s.followup_hits = 1;
        s.followup_scale = a.atk_scale;
      }
      break;
    case 'platnm':
      if (active && b.elite) s.minimum_interval = a['attack@max_delta'];
      if (b.elite) notes.push(say(active ? 'extra.aim' : 'extra.continuous'));
      break;
  }
}

// Each victim has its own gauge. No buildup applies until the current burst
// expires, even if the action deals several kinds of damage.
export function secondaryInjury(b: Build, t: Target, parts: { Physical: number; Arts: number }, atk: number) {
  if (t.burst !== 'None') return 0;
  let raw = 0;
  if (b.operator === 'clemnt' && b.skill === 1) raw = parts.Physical * secondarySkill(b).ep_damage_ratio;
  if (b.operator === 'oxi') raw = parts.Arts * secondaryTalent(b, 0).ep_damage_ratio;
  if (b.operator === 'thumpy') raw = atk * (secondaryTalent(b, 0)['ep_damage_ratio[trigger]'] ?? 0);
  return resist(raw, t.injuryRes);
}
