import { applyBaseTalent, talentOptions } from './baseTalents';
import { additionalTalent, talentCondition } from './moduleTalents';
import equipment from '../../config/dps-modules.json';
import type { Build, Profile, Target } from './calculator';
import { say, type ModelText } from './strings';

type Fields = Record<string, number>;
type Stage = {
  groups: { slot: string; variants: { p: number; v: Fields }[] }[];
  tokenStats?: Record<string, Fields>;
};
const tables = equipment as unknown as Record<string, Stage[]>;
export function moduleCode(b: Build, module: Profile['module'] | undefined) {
  const code = module?.name.replace('Δ', 'D');
  return code && tables[b.operator + ':' + code] ? code : undefined;
}

export function moduleData(b: Build) {
  if (!b.stage || b.elite !== 2) return;
  const mod = b.thirdModule ? b.character.thirdModule : b.alternateModule ? b.character.alternateModule : b.character.module;
  const code = moduleCode(b, mod);
  if (!code || !mod || b.level < mod.level) return;
  const stage = tables[b.operator + ':' + code]?.[b.stage - 1];
  if (!stage) return;
  const parts: Record<string, Fields> = {};
  const groups: { slot: string; values: Fields }[] = [];
  for (const group of stage.groups) {
    const variant = group.variants.filter(c => c.p <= b.potential).at(-1);
    if (!variant) continue;
    groups.push({ slot: group.slot, values: variant.v });
    Object.assign(parts[group.slot] ??= {}, variant.v);
  }
  const { trait = {}, token = {}, '-1': extra = {}, ...talents } = parts;
  return { code, groups, trait, token, extra, talents, tokenStats: stage.tokenStats };
}

type Gear = NonNullable<ReturnType<typeof moduleData>>;
const conditions = {
  'MCN-X': 'merchant', 'ALC-X': 'groundTarget', 'PRP-X': 'blocking', 'TAC-Y': 'weakness',
  'AFT-X': 'unblocked', 'AFT-Y': 'selfBlock', 'ARC-Y': 'ahead', 'ART-X': 'blocked',
  'BAR-X': 'two', 'BLA-X': 'far', 'CEN-X': 'blocked', 'CHG-Y': 'below40', 'CRU-Y': 'blocked',
  'DEA-X': 'far', 'DRE-X': 'blocked', 'DRE-Y': 'revived', 'EXE-Y': 'alone', 'FGT-Y': 'healthy',
  'FOR-X': 'blocked', 'FOR-Y': 'unblocked', 'GUA-X': 'low', 'HAM-X': 'group', 'HES-Y': 'blocking',
  'INC-Y': 'injured', 'LOR-Y': 'pair', 'LPS-X': 'adjacent', 'MAR-X': 'air', 'MAR-Y': 'ground',
  'MSC-D': 'charge', 'MSC-Y': 'charge', 'MER-Y': 'merchant', 'PHY-X': 'low', 'PHY-Y': 'melee', 'REA-Y': 'pair', 'RPR-X': 'front',
  'SIE-X': 'heavy', 'SIE-Y': 'far', 'SOL-X': 'blocking', 'UNY-Y': 'eight',
} as const;
type Condition = typeof conditions[keyof typeof conditions] | 'thorns';

export function archiveModuleEligible(b: Build) {
  const selected = b.character.skills.find(s => s.slot === b.skill);
  return !!(selected?.useArchiveAction && selected.archive?.actions[b.rank - 1]);
}

function moduleSwitch(b: Build, code: string): { name: Condition; fixed?: boolean } | undefined {
  const name = conditions[code as keyof typeof conditions];
  if (b.operator === 'thorns' && b.skill === 3 && b.stage >= 2 && code === 'LOR-X') return { name: 'thorns' };
  if (!name) return;
  // These traits only modify the active attack cadence. Casts and fixed
  // pulses have no such interval. Flamebringer's revival also changes HP.
  if (['AFT-X', 'MAR-Y', 'REA-Y', 'LOR-Y', 'FOR-Y', 'FGT-Y', 'DRE-Y'].includes(code) && b.operator !== 'flameb') {
    const action = b.character.skills.find(s => s.slot === b.skill)?.archive?.actions[b.rank - 1];
    if (action && action.kind !== 'attack') return;
  }
  if (code === 'TAC-Y' && (b.operator !== 'vigil' || b.stage < 2 || b.skill === 3 && b.position)) return;
  if (code === 'ALC-X' && (b.operator !== 'tinman' || b.stage < 2)) return;
  if (code === 'PRP-X') {
    if (b.operator !== 'thumpy') return;
  }
  if (b.operator === 'skadi' || b.operator === 'phatom') return { name, fixed: b.traitActive };
  if (b.operator === 'skadi2') return { name, fixed: !!b.twoAlliesInRange };
  if (b.operator === 'sesa') return { name, fixed: !!b.damageCondition };
  if (b.operator === 'susuro') return { name, fixed: !!b.healingTargetBelowHalf };
  if (b.operator === 'silent' && b.skill === 2 && !b.includeCaster) return;
  if (['ccheal', 'blemsh:2', 'sidero:1', 'siege2:1', 'siege2:3'].some(key =>
    b.operator === key || b.operator + ':' + b.skill === key)) return;
  if (name === 'charge' && (b.operator !== 'ebnhlz' || b.stage < 2)) return;
  if (code === 'MAR-X' && (b.operator === 'shotst' || (b.operator === 'qanik' && b.skill === 1)))
    return { name, fixed: !!b.damageCondition };
  if (code === 'GUA-X' && b.skill === 1 && ['demkni', 'nearl', 'shu', 'baslin', 'bldsk', 'zebra'].includes(b.operator))
    return { name, fixed: true };
  if (code === 'RPR-X' && ((b.operator === 'chen2' && b.skill !== 2) || (b.operator === 'excu' && b.skill === 1)))
    return { name, fixed: true };
  return { name };
}

export function moduleTalentCondition(b: Build) {
  if (!archiveModuleEligible(b)) return;
  const gear = moduleData(b);
  return talentOptions(b, gear)?.condition ?? (gear && talentCondition(b, gear.code));
}

export function moduleCondition(b: Build) {
  const gear = archiveModuleEligible(b) && moduleData(b);
  if (!gear) return;
  const choice = moduleSwitch(b, gear.code);
  if (choice && choice.fixed == null) return say(`module.${choice.name}`);
}

const isOn = (b: Build, code: string) => moduleSwitch(b, code)?.fixed ?? b.moduleActive ?? false;

// A trait can be stored on the visible trait, an extra ability, or a hidden
// talent. Do not infer the meaning of a generic atk_scale outside its class.
function applyTrait(b: Build, s: Fields, gear: Gear, count: number, notes: ModelText[]) {
  const { code, trait: v, extra } = gear;
  if (['skadi', 'phatom', 'skadi2', 'susuro'].includes(b.operator)) return true; // dedicated profile uses its own switch
  if (conditions[code as keyof typeof conditions] && !moduleSwitch(b, code) && code !== 'MSC-D' && code !== 'TAC-Y') return false;
  const active = isOn(b, code);
  const enable = (value: number) => active ? value : 0;
  switch (code) {
    case 'MCN-X':
      if (active) s.atk = (s.atk ?? 0) + extra.atk * extra.max_stack_cnt;
      break;
    case 'PRP-X': if (active) s.module_injury_bonus = v.ep_damage_scale; break;
    case 'TAC-Y':
      if (b.operator !== 'vigil') return !!b.position;
      if (active && extra.vigil_def_max) s.def_delta = -extra.vigil_def_max;
      break;
    case 'AFT-X': case 'MAR-Y': case 'REA-Y': case 'LOR-Y': case 'FOR-Y': case 'FGT-Y': case 'DRE-Y':
      s.attack_speed = (s.attack_speed ?? 0) + enable(v.attack_speed ?? extra.attack_speed ?? 12);
      if (active && (b.operator === 'brownb' || b.operator === 'ash'))
        notes.push(say('module.speed', { code, amount: v.attack_speed ?? extra.attack_speed }));
      break;
    case 'ART-X': case 'CEN-X': case 'DRE-X': case 'FOR-X': case 'LPS-X': case 'MAR-X':
    case 'ARC-Y': case 'CHG-Y': case 'HAM-X': case 'SIE-X':
      if (active) s.module_scale = v.atk_scale ?? extra.atk_scale ?? v.atk_scale_e
        ?? gear.groups.find(group => group.values.value === 3)?.values.atk_scale;
      break;
    case 'BLA-D': case 'CCR-D': case 'LOR-D': case 'TAC-D': case 'MSC-D':
      s.module_injury = v.ep_damage_ratio ?? extra.ep_damage_ratio;
      notes.push(say('module.delta'));
      break;
    case 'AFT-D': s.module_element = v.ep_damage_ratio; break;
    case 'RPR-X':
      // Buckshot skills which always apply the front-row multiplier
      // already carry the old 150% as their ATK scale in the archive.
      if (active) s.module_scale = v.atk_scale / (moduleSwitch(b, code)?.fixed ? 1.5 : 1);
      break;
    case 'HUN-X': return b.operator === 'coldst' || b.operator === 'ray' && b.skill >= 2;
    case 'MSC-X': return b.operator === 'indigo' || b.operator === 'hamoni';
    case 'HUN-Y': s.module_range = v.atk_scale; break;
    case 'INS-X':
      if (!b.damageCondition && b.operator !== 'sophia' && !(b.operator === 'rdoc' && b.skill === 2))
        s.module_scale = v.atk_scale / 1.2;
      if (s.module_scale) {
        const index = notes.findIndex(note => 'key' in note && note.key === 'note.branch.instructor');
        if (index >= 0) notes[index] = say('module.instructor');
      }
      break;
    case 'CRU-Y': if (active) s.module_damage = v.damage_scale; break;
    case 'AFT-Y': if (active) s.module_arts = v.damage_scale; break;
    case 'BLA-X': case 'DEA-X': case 'SIE-Y': if (active) s.module_damage = 1 + v.damage_scale; break;
    case 'SWO-X': s.module_damage = v.damage_scale; break;
    case 'PLX-Y': s.module_damage = 1 + Math.min(count, extra.max_valid_stack_cnt) * extra.damage_scale; break;
    case 'ART-Y': case 'SWO-Y': s.def_ignore = (s.def_ignore ?? 0) + v.def_penetrate_fixed; break;
    case 'CCR-X': s.res_ignore = (s.res_ignore ?? 0) + v.magic_resist_penetrate_fixed; break;
    case 'EXE-Y': case 'SOL-X': case 'UNY-Y': case 'HES-Y': case 'BAR-X': case 'MER-Y':
      // Yato's separate Arts stacks do not multiply the isolated ATK trait.
      s.atk = (s.atk ?? 0) + enable((v.atk ?? extra.atk) * (b.operator === 'yato2' ? 1 : extra.max_stack_cnt ?? 1));
      break;
    case 'AST-X': case 'LOR-X':
      if (b.operator === 'qiubai' && b.skill === 2) return true; // added alongside her control talent
      s.module_hit = v.atk_scale_m ?? v.atk_scale;
      notes.push(say('module.hit', { code }));
      break;
    case 'BOM-X':
      if (b.operator === 'greyy2' && b.skill === 2) return false;
      s.module_shock = 1;
      notes.push(say('module.shock', { code }));
      break;
    case 'CHA-X': case 'CHA-Y': s.module_chain = v['attack@chain.atk_scale']; break;
    case 'FUN-X': return !!s.drones; // first drone contact is a separate effect
    case 'FUN-Y':
      if (!s.drones) return false;
      s.module_drone = v.max_atk_scale;
      notes.push(say('module.fullyCharged'));
      break;
    case 'GUA-X': case 'PHY-X': case 'PHY-Y': if (active) s.module_heal = v.heal_scale; break;
    case 'BLS-X': if (s.heal_scale === .75) s.heal_scale = v.heal_scale; break;
    case 'BLS-Y': if (s.healing) s.heal_targets = v['attack@max_target_heal']; break;
    case 'WDM-X': s.module_recovery = v.ep_heal_ratio; break;
    case 'WAH-Y': case 'XAH-X': case 'HOK-X': break; // resolved in healingOutput or as an isolated event
    case 'INC-X': if (s.heal_damage) s.heal_damage = v.scale; break;
    case 'INC-Y': if (active) s.module_damage = extra.damage_scale; break;
    case 'REA-X': if (s.reaper) s.module_reaper = v.value; break;
    default: return false;
  }
  return true;
}

// The archive already includes the operator's original E2 talent. Replace
// just that contribution, preserving skill buffs, potential and other auras.
// [unmodified E2, potential threshold, potential increment].
type Base = [number, number?, number?];
const attackBase: Record<string, Base> = {
  amgoat: [.14, 6, .02], bdhkgt: [.13, 5, .02], chimes: [.2, 5, .02],
  gvial2: [.1, 3, .02], horn: [.2, 3, .03], kafka: [.15, 5, .03],
  kjera: [.1, 5, .03], mm: [.07, 5, .01], podego: [.09, 5, .02],
  pudd: [.1], quartz: [.08, 5, .01], scave: [.11, 5, .02],
  slchan: [.12, 5, .02], firwhl: [.12, 5, .02], svrash: [.1, 5, .02],
  texas2: [.2], tmslot: [.08, 5, .03], provs: [0],
};
const speedBase: Record<string, Base> = {
  ayer: [8, 5, 2], cammou: [12], ctable: [12, 5, 2], cuttle: [12, 5, 2],
  grabds: [10, 5, 2], leto: [21, 5, 3], mm: [7, 5, 1], silent: [12, 5, 2],
  provs: [10, 5, 2], podego: [0],
};

function applyTalent(b: Build, t: Target, s: Fields, gear: Gear, count: number, notes: ModelText[]) {
  if (b.stage < 2) return false;
  const { code, extra, talents, token } = gear;
  const a = talents[0] ?? {}, z = talents[1] ?? {};
  const { operator: id, potential: p, skill: slot, damageCondition: on } = b;
  const base = ([e2, threshold = 7, bonus = 0]: Base) => e2 + (p >= threshold ? bonus : 0);
  const attack = (delta: number) => { s.atk = (s.atk ?? 0) + delta; };
  const speed = (delta: number) => { s.attack_speed = (s.attack_speed ?? 0) + delta; };
  const scale = (delta: number) => { s.atk_scale = (s.atk_scale ?? 1) * delta; };
  const updateNote = (key: string, params: Record<string, number>) => {
    for (const note of notes) if ('key' in note && note.key === key) note.params = params;
  };
  let changed = false;
  if (attackBase[id] && a.atk != null) {
    attack(a.atk - base(attackBase[id]));
    changed = true;
  }
  if (speedBase[id] && a.attack_speed != null) {
    speed(a.attack_speed - base(speedBase[id]));
    changed = true;
  }
  if (s.proc_chance && ['caper','f12yin','kroos2','malist','meteo','prove','frncat','haak','dagda'].includes(id)
      && (a.prob || a.atk_scale)) {
    if (a.prob && !(id === 'dagda' && slot === 2) && !s.enhanced_chance) s.proc_chance = a.prob;
    if (a.atk_scale) s.proc_scale = a.atk_scale;
    updateNote('note.talent.expected', { chance: Math.round(s.proc_chance * 10000) / 100 });
    return true;
  }
  switch (id) {
    case 'svrash': if (extra.atk_scale && t.tier !== 'Grunt') scale(extra.atk_scale); break;
    case 'amgoat':
      // The upper endpoints of both deployment rolls are exclusive.
      // Stage 2's [0,1) ASPD range therefore has no attack-speed bonus.
      if (z.attack_speed_max) {
        const high = t.tier !== 'Grunt' || !!b.spCondition;
        const bonus = high ? z.attack_speed_max - 1 : z.attack_speed_min;
        speed(bonus);
        if (bonus) notes.push(say('packet.deploySpeed', { bonus }));
        return true;
      }
      break;
    case 'siege': if (a.atk) { attack(a.atk); return true; } break;
    case 'texas2': if (z.attack_speed) { speed(z.attack_speed - base([8, 5, 2])); return true; } break;
    case 'ceylon': attack(a['ceylon_t_1[common].atk'] - base([.05, 5, .01])); return true;
    case 'glassb': speed(a.attack_speed - base([18, 5, 3]) + (a['glassb_e_t_1[skill].attack_speed'] ?? 0)); return true;
    case 'aglina': if (a.attack_speed) { speed(a.attack_speed); return true; } break;
    case 'astesi': if (on && a.attack_speed) { speed(5 * (a.attack_speed - 5)); return true; } break;
    case 'dusk': if (on && a.max_stack_cnt) { attack(a.atk * a.max_stack_cnt - (p >= 5 ? .36 : .3)); return true; } break;
    case 'brownb': if (on && a.atk) { attack(5 * (a.atk - base([.05, 5, .01]))); return true; } break;
    case 'noirc2': if (on && z.atk) { attack(3 * (z.atk - .07)); return true; } break;
    case 'sntlla': if (on && a.atk) { attack(a.atk - base([.15, 5, .03])); return true; } break;
    case 'mantic': if (slot === 2 && on && a.atk) { attack(a.atk - base([.5, 5, .04])); return true; } break;
    case 'totter': if (on && a.atk) { attack(a.atk - base([.17, 5, .03])); return true; } break;
    case 'ashlok':
      if (a.atk) { attack((on ? a['ashlok_t_1.atk'] : a.atk) - base([on ? .16 : .08, 5, .02])); return true; }
      break;
    case 'lionhd':
      if (a.atk) { attack(Math.min(count, a.max_valid_stack_cnt) * a.atk - .04 * Math.min(count, p >= 5 ? 6 : 5)); return true; }
      break;
    case 'broca': if (count >= 2 && a.atk) { attack(a.atk - base([.12, 5, .02])); return true; } break;
    case 'pallas':
      if (!b.belowVigor && (slot !== 3 || b.meleeAhead) && a['peak_performance.atk']) {
        attack(a['peak_performance.atk'] - .25);
        return true;
      }
      break;
    case 'acdrop': if (a.atk_scale) { s.floor_scale = a.atk_scale; return true; } break;
    case 'red': if (s.floor_scale && a.atk_scale) { s.floor_scale = a.atk_scale; return true; } break;
    case 'wscoot': if (s.followup_scale && a.atk_scale) { s.followup_scale = a.atk_scale; return true; } break;
    case 'leizi': if (a.atk_scale) { scale(a.atk_scale / base([1.2, 5, .03])); return true; } break;
    case 'leizi2': if (a['atk_scale[skill_up]']) { s.lightning = a['atk_scale[skill_up]']; return true; } break;
    case 'glady': if (on && z.atk_scale) { scale(z.atk_scale / base([1.3, 5, .06])); return true; } break;
    case 'shotst': if (on && a.atk_scale) { scale(a.atk_scale / base([1.35, 5, .05])); return true; } break;
    case 'shwaz':
      if (code === 'ARC-Y' && a.atk_scale) {
        if (slot === 3) scale(a.atk_scale / 1.6);
        else s.proc_scale = a.atk_scale;
        return true;
      }
      break;
    case 'flint': case 'talr': case 'absin': case 'qanik': case 'sesa': case 'skfire': case 'haini':
      if (s.final_scale && a.damage_scale) { s.final_scale = a.damage_scale; return true; }
      break;
    case 'toledo':
      if (a.damage_scale) { s.final_scale = 1 + (a.damage_scale - 1) * s.fragile_factor; return true; }
      break;
    case 'mlynar': return !!a.atk_scale_base; // resolved in secondaryTalent before attack scales
    case 'zumama':
      if (a.atk_scale) { scale(a.atk_scale / base([1.15, 5, .02])); return true; }
      break;
    case 'blkkgt':
      if (a.atk_scale) s.proc_scale = a.atk_scale;
      if (z.def_penetrate) {
        s.proc_penetrate = z.def_penetrate;
        updateNote('note.packet.frightenDef', { value: Math.round(z.def_penetrate * 100) });
      }
      return true;
    case 'irene':
      if (a.def_penetrate) s.proc_penetrate = a.def_penetrate;
      if (z.attack_speed) speed(z.attack_speed - base([18, 5, 3]));
      if (z.atk) attack(z.atk);
      return true;
    case 'gdglow':
      if (z.magic_resist_penetrate_fixed) { s.res_ignore = z.magic_resist_penetrate_fixed; return true; }
      break;
    case 'surtr': return !!a.magic_resist_penetrate_fixed;
    case 'excu': case 'rosmon': return !!a.def_penetrate_fixed;
    case 'nearl2': if (z.def_penetrate) { s.def_penetrate = z.def_penetrate; return true; } break;
    case 'erato': if (s.def_penetrate && a.def_penetrate) { s.def_penetrate = a.def_penetrate; return true; } break;
    case 'typhon':
      if (a.def_penetrate) { s.def_penetrate = a.def_penetrate * a.max_stack_cnt; return true; }
      break;
    case 'rdoc':
      if (a.def_penetrate_fixed) { s.def_ignore = a.def_penetrate_fixed; return true; }
      break;
    case 'vigil':
      if (z.def_penetrate_fixed) { s.def_ignore = z.def_penetrate_fixed; return true; }
      break;
    case 'gnosis':
      if (a.damage_scale_cold && b.gnosisStatus !== 'immune') {
        const weak = base([.25, 5, .02]);
        const cold = a.damage_scale_cold / (1 + weak);
        const frozen = a.damage_scale_freeze / (1 + 2 * weak);
        scale(s.res_ignore === 15 ? frozen : cold);
        if (s.frozen_finisher) s.frozen_finisher *= frozen;
        if (s.followup_frozen) s.followup_scale *= frozen;
        return true;
      }
      break;
    case 'yato2':
      if (a['attack@atk_scale_1']) s.followup_scale *= a['attack@atk_scale_1'] / .2;
      if (z.atk) attack(z.atk + (z['yato2_e_002[atk].atk'] ?? 0) - base([.13, 5, .03]));
      return true;
    case 'mizuki':
      if (a['attack@mizuki_t_1.atk_scale']) {
        s.limited_arts *= a['attack@mizuki_t_1.atk_scale'] / .5;
        s.limited_count += a['attack@max_target'] - 1;
        return true;
      }
      break;
    case 'ifrit': return !!a.magic_resistance;
    case 'logos': return !!a.element_atk_scale;
    case 'mlyss': return !!extra.atk_scale;
    case 'ebnhlz':
      if (isOn(b, code) && z.atk_scale && ['MSC-D', 'MSC-Y'].includes(code)) {
        s.module_isolated = z.atk_scale;
        if (t.burst === 'Necrosis' && z.element_atk_scale) s.module_necrosis = z.element_atk_scale;
        return true;
      }
      break;
    case 'vvana':
      if (a.ep_damage_ratio_m) {
        const factor = t.tier === 'Grunt' ? 1 : a.super_scale;
        s.module_injury = a.ep_damage_ratio_m * factor;
        s.module_arts = 1 + a.damage_scale_m * factor;
        return true;
      }
      break;
    case 'wisdel': return !!a['attack@main_atk_scale'];
    case 'bluep': case 'udflow': case 'thorns':
      if (s.flat_dot) {
        s.flat_dot = a.poison_damage ?? a.damage ?? a['damage[normal]'] ?? s.flat_dot;
        if (a.max_cnt && b.moduleActive) {
          s.flat_dot *= a.max_cnt;
          const one = notes.findIndex(note => 'key' in note && note.key === 'note.talent.dot');
          if (one !== -1) notes.splice(one, 1);
        }
        if (t.burst === 'Nervous Impairment' && a.ep_break_multi) {
          s.module_venom = s.flat_dot * a.ep_break_multi;
          delete s.flat_dot;
        }
        return true;
      }
      break;
    case 'kalts':
      if (s.token_case && a.attack_speed) { s.actor_speed = a.attack_speed / 100; return true; }
      return !!token.value;
    case 'shining':
      if (z.attack_speed) {
        speed(z.attack_speed - base([10, 3, 3]));
        if (slot === 2 && extra.atk) attack(extra.atk);
        return true;
      }
      break;
    case 'demkni':
      if (a.atk) {
        attack(Math.min(5, Math.max(0, Math.floor(b.healingAtkStacks ?? 0))) * (a.atk - base([.05, 5, .01])));
        return true;
      }
      break;
    case 'nearl': if (a.heal_scale) { s.module_nearl = a.heal_scale; return true; } break;
    case 'gyuki': if (a.max_hp) { s.module_hp = a.max_hp; return true; } break;
    case 'shu': if (a.hp_recovery_per_sec) { s.module_shu = a.hp_recovery_per_sec; return true; } break;
    case 'kirara': case 'amiya3': case 'whispr':
      s.module_regen = a.hp_recovery_per_sec_by_max_hp_ratio ?? a.atk_to_hp_recovery_ratio;
      return !!s.module_regen;
    case 'reed2':
      if (a.damage_scale && s.final_scale) { s.final_scale = a.damage_scale; return true; }
      if (z.scale) {
        s.heal_damage *= z.heal_scale ?? 1;
        s.module_self = z.scale;
        return true;
      }
      break;
    case 'titi':
      if (s.sleep_dot) s.sleep_dot = a.damage_atk_scale;
      if (s.sleeping) s.module_sleep = a.damage_atk_scale;
      if (b.titiTarget === 'stationary' || b.titiTarget === 'asleep') s.atk_scale = 1 + a.extra_atk_scale;
      return !!(s.sleep_dot || s.sleeping || b.titiTarget === 'stationary');
  }
  return changed;
}

// The secondary effect resolver reads the same module groups. These changes
// are event packets or existing switches, not new unconditional ATK bonuses.
const secondaryModules = new Set([
  'savage:CEN-X', 'lessng:DRE-X', 'angel2:GEE-X', 'aosta:RPR-X', 'aphris:BLA-Y', 'ascln:AMB-X', 'ascln:AMB-Y',
  'bgsnow:ARC-X', 'bgsnow:ARC-Y', 'bluep:MAR-Y', 'cerber:CCR-X', 'cerber:CCR-Y',
  'crosly:EXE-Y', 'dminon:AMB-X', 'ebnhlz:MSC-X', 'ebnhlz:MSC-Y', 'ebnhlz:MSC-D',
  'etlchi:REA-Y', 'gdglow:FUN-X', 'ghost2:PUM-X', 'halo2:DEC-X', 'hbisc2:INC-X',
  'headb2:HAM-X', 'iris:MSC-X', 'judge:UNY-Y', 'kazema:PUM-X', 'lin:PLX-Y',
  'logos:CCR-Y', 'makoto:PUM-Y', 'morphs:SOC-X', 'nearl2:DRE-Y', 'nights:CCR-X',
  'pasngr:CHA-Y', 'pianst:AST-X', 'platnm:MAR-X', 'puzzle:AGE-X', 'sbell2:PLX-Y',
  'snhunt:HUN-X', 'thorn2:ALC-X', 'thorn2:ALC-Y', 'thorns:LOR-X', 'thorns:LOR-D',
  'typhon:SIE-Y', 'veen:MSC-Y', 'vulpis:SOL-X', 'wintim:AGE-X',
]);

export function applyModule(b: Build, t: Target, s: Fields, gear: Gear, count: number, notes: ModelText[]) {
  const trait = applyTrait(b, s, gear, count, notes);
  const core = applyTalent(b, t, s, gear, count, notes);
  const base = applyBaseTalent(b, gear, s, notes);
  const talent = b.stage >= 2 && (additionalTalent(b, gear, s, notes) || core || base);
  const { code } = gear;
  const choice = moduleSwitch(b, code);
  if (choice) notes.push(say('module.status', {
    code, condition: say(`module.${choice.name}`), state: say(isOn(b, code) ? 'module.on' : 'module.off'),
  }));
  const secondary = b.stage >= 2 && secondaryModules.has(b.operator + ':' + code);
  const message = talent ? 'module.upgrade' : secondary ? 'module.events' : trait ? 'module.trait'
    : s.healing || s.mixed_healing ? 'module.recovery' : 'module.stats';
  notes.push(say(message, { code }));
}
