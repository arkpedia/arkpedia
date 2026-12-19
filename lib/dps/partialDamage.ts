import { secondaryBonuses, secondaryTalent } from './secondaryData';
import type { SkillLevel } from '../operators/operatorTypes';
import type { ArchivedAction } from './archivedSkills';
import { adjustBranchDamage } from './branchDamage';
import type { Build } from './build';
import type { Target } from './mitigation';
import { say, type ModelKey, type ModelText } from './strings';

type Rank = Record<string, number>;
type Compiled = { rank: Rank; action: ArchivedAction | null };

// Independently specified rank fields from the pinned skill_table. They refer
// to the talent or an extra hit, not the skill's ordinary ATK multiplier.
const schwarz = [
  [.5, .5, .5, .6, .6, .6, .7, .73, .76, .8],
  [.35, .35, .35, .4, .4, .4, .45, .45, .45, .5],
];
const dagda = [.4, .4, .4, .45, .45, .45, .5, .53, .56, .6];
const kestrel = [1.3, 1.3, 1.3, 1.6, 1.6, 1.6, 1.9, 2.1, 2.3, 2.5];
const mizuki = [1.7, 1.7, 1.7, 2, 2, 2, 2.3, 2.5, 2.7, 3];
const yato = [1.575, 1.728, 1.904, 2.088, 2.28, 2.5, 2.73, 2.97, 3.29, 3.75];

export function revisePartial(key: string, _index: number, level: SkillLevel, compiled: Compiled): Compiled {
  const { rank, action } = compiled;
  if (!action || !level.description) return compiled;
  switch (key) {
    case 'frostl:1':
      return { rank, action: { ...action, melee: true } };
  }
  return compiled;
}

// Ordinary self and class buffs that apply while the operator is deployed.
// [E1, E2, potential threshold (one-based), additional value at that potential].
// Low-rarity promotions that change at E1 Lv55 are handled separately below.
type Upgrade = [number, number, number?, number?];
const atkBonus: Record<string, Upgrade> = {
  amgoat: [.07, .14, 6, .02], ashlok: [.04, .08, 5, .02], bdhkgt: [.08, .13, 5, .02],
  chen3: [.08, .13, 5, .03], durnar: [.04, .07], gvial2: [.05, .10, 3, .02],
  horn: [.10, .20, 3, .03], kafka: [.08, .15, 5, .03], kjera: [.05, .10, 5, .03],
  mm: [.04, .07, 5, .01], podego: [.05, .09, 5, .02], quartz: [.04, .08, 5, .01],
  siege: [.04, .08, 5, .02], svrash: [.05, .10, 5, .02], texas2: [.10, .20],
};
const speedBonus: Record<string, Upgrade> = {
  aglina: [3, 7, 6, 1], ayer: [4, 8, 5, 2], cammou: [6, 12], chen3: [8, 13, 5, 3],
  cuttle: [6, 12, 5, 2], grabds: [6, 10, 5, 2], jesica: [6, 12],
  leto: [10, 21, 5, 3], mm: [4, 7, 5, 1], provs: [6, 10, 5, 2],
};
const crit: Record<string, [Upgrade, Upgrade]> = {
  bpipe: [[.25, .25, 3, .03], [1.1, 1.3]],
  caper: [[.25, .25], [1.3, 1.5, 5, .1]],
  f12yin: [[.20, .20], [1.4, 1.6, 5, .05]],
  kroos2: [[.10, .20], [1.5, 1.5, 5, .1]],
  malist: [[.10, .25, 5, .05], [1.5, 1.5]],
  meteo: [[.15, .30], [1.6, 1.6]],
  prove: [[.20, .20], [1.4, 1.8, 5, .10]],
  waaifu: [[.20, .20], [1.25, 1.5, 5, .10]],
};

export function adjustPartial(build: Build, target: Target, skill: Rank, notes: ModelText[]): Rank {
  const { operator: id, elite, potential, level, skill: slot, rank } = build;
  const e1 = elite >= 1, e2 = elite === 2, max3 = elite === 1 && level >= 55;
  const at = ([first, second, pot = 7, bonus = 0]: Upgrade) =>
    (e2 ? second : first) + (potential >= pot ? bonus : 0);
  // Avoid sharing mutations across calculations or contaminating a different
  // build of the same operator. Proc packets are averaged only after mitigation.
  const s = { ...skill };
  const note = (key: ModelKey) => notes.push(say(key));
  const attack = (extra: number) => { s.atk = (s.atk ?? 0) + extra; };
  const speed = (extra: number) => { s.attack_speed = (s.attack_speed ?? 0) + extra; };
  const scale = (factor: number) => { s.atk_scale = (s.atk_scale ?? 1) * factor; };
  function chance(probability: number, factor: number) {
    s.proc_chance = probability;
    s.proc_scale = factor;
    notes.push(say('note.talent.expected', { chance: Math.round(probability * 10000) / 100 }));
  }
  if (e1 && atkBonus[id]) attack(at(atkBonus[id]));
  if (e1 && speedBonus[id]) speed(at(speedBonus[id]));
  if (e1 && crit[id] && !s.proc_chance && !(id === 'waaifu' && slot === 2))
    chance(s.enhanced_chance ?? at(crit[id][0]), at(crit[id][1]));
  switch (id) {
    case 'spuria':
      s.proc_choices = 3;
      s.proc_chance = [0.3, 0.5, 0.7][elite];
      s.proc_penetrate = e2 ? 0.8 : 0.6;
      s.skip_scope = 1;
      notes.push(say('note.packet.spuria', { chance: Math.round(s.proc_chance * 100), ignore: Math.round(s.proc_penetrate * 100) }));
      if (slot === 2) note('note.packet.selfStun');
      break;
    case 'blkkgt':
      if (e1) {
        // Both active skills set prob=1 at all ten ranks. The target
        // becomes Frightened before the triggering hit checks DEF.
        s.proc_chance = slot === 1 ? 0.1 : 1;
        s.proc_scale = at([1.3, 1.6, 3, .05]);
        if (e2) s.proc_penetrate = potential >= 5 ? 0.3 : 0.25;
        if (slot === 1) note('note.packet.frightenChance');
        else note('note.packet.frighten');
        if (e2) notes.push(say('note.packet.frightenDef', { value: Math.round(s.proc_penetrate * 100) }));
      }
      break;
    case 'aigis': if (e1) s.final_scale = at([1.05, 1.10, 5, .02]); break;
    case 'angel2': if (e2) attack(potential >= 3 ? .26 : .18); break;
    case 'acdrop':
      if (e1) {
        s.floor_scale = e2 ? .25 : .20;
        note('note.talent.acdrop');
      }
      break;
    case 'bluep':
      if (e1 && slot === 2) {
        s.flat_dot = at([30, 75, 5, 10]);
        note('note.talent.dot');
      }
      break;
    case 'thorns':
      if (e1 && slot === 3) {
        s.flat_dot = at([65, 125, 5, 15]);
        note('note.talent.dot');
      }
      break;
    case 'udflow':
      if (e1) {
        s.flat_dot = at([40, 80, 5, 10]);
        note('note.talent.dot');
      }
      break;
    case 'mizuki':
      s.limited_count = slot;
      s.limited_arts = [.20, .30, .50][elite] * (slot === 1 ? mizuki[rank - 1] : 1);
      note('note.talent.mizuki');
      break;
    case 'chimes':
      if (e1) {
        attack(at([.15, .20, 5, .02]));
        note('note.talent.healthy');
      }
      break;
    case 'hdbell':
      if (e1) {
        attack(at([.08, .1, 5, .02]));
        note('note.talent.unblocked');
      }
      break;
    case 'haini':
      if (e1 && target.tier === 'Grunt') s.final_scale = at([1.08, 1.16, 5, .02]);
      note('note.talent.grunt');
      break;
    case 'flint':
    case 'talr':
      if (e1) {
        s.final_scale = id === 'flint' ? at([1.2, 1.4, 5, .05]) : at([1.1, 1.2, 5, .05]);
        note('note.talent.unblocked');
      }
      break;
    case 'leizi':
      if (e1) {
        scale(at([1.1, 1.2, 5, .03]));
        note('note.talent.unblocked');
      }
      break;
    case 'milu': note('note.talent.meleeEnemy'); break;
    case 'amgoat':
      if (slot === 2) note('note.talent.ignition');
      break;
    case 'gnosis': {
      // S1 pairs Cold on consecutive impacts. Uncharged S2 applies only
      // Cold. S3 models the sustained state after two successful applications.
      const status = e1 ? build.gnosisStatus ?? 'auto' : 'immune';
      const weak = (e2 ? .25 : .15) + (potential >= 5 ? .02 : 0);
      const frozen = status === 'frozen' || (status === 'auto' && slot === 3);
      s.revised_notes = 1;
      if (frozen) {
        s.res_ignore = 15;
        scale(1 + 2 * weak);
        if (s.frozen_finisher) s.frozen_finisher *= 1 + 2 * weak;
        note(status === 'auto' ? 'note.talent.sustained' : 'note.talent.frozen');
      } else {
        delete s.frozen_finisher;
        if (status === 'immune') note('note.talent.immune');
        else if (status === 'auto' && slot === 1) {
          s.hits = 1;
          s.followup_hits = 1;
          s.followup_scale = s.atk_scale * (1 + 2 * weak);
          s.followup_frozen = 1;
          scale(1 + weak);
          note('note.talent.pair');
        } else {
          scale(1 + weak);
          note('note.talent.cold');
        }
      }
      break;
    }
    case 'adnach': if (e1) speed(max3 ? 8 : 4); break;
    case 'falco':
    case 'wyvern': if (e1) attack(max3 ? .08 : .04); break;
    case 'orchid': if (e1) speed(max3 ? 9 : 5); break;
    case 'popka': if (e1) attack((max3 ? .06 : .03) + (potential >= 5 ? .02 : 0)); break;
    case 'stward': if (e1) attack(max3 ? .06 : .03); break;
    case 'kroos':
    case 'midn': if (e1) chance(max3 ? .2 : .1, potential >= 5 ? 1.6 : 1.5); break;
    case 'swllow':
      if (e2) {
        s.revised_notes = 1;
        chance(.15, 1.5);
      }
      break;
    case 'franka':
      if (e1) {
        s.proc_penetrate = 1;
        s.revised_notes = 1;
        chance((e2 ? .2 : .1) * (s.talent_scale ?? 1), 1);
      }
      break;
    case 'irene':
      if (e2) speed(potential >= 5 ? 21 : 18);
      if (e1) {
        s.proc_penetrate = e2 ? .5 : .3;
        chance(.5, 1);
        note('note.talent.irene');
      }
      break;
    case 'rfalcn':
      if (slot === 2) chance(at([.15, .2, 5, .02]) * kestrel[rank - 1], 1.4);
      break;
    case 'dagda':
      if (e1) chance(slot === 2 ? dagda[rank - 1] : .3, e2 ? 1.5 : 1.3);
      break;
    case 'shwaz':
      s.revised_notes = 1;
      if (slot === 3) scale(1.6);
      else chance(schwarz[slot - 1][rank - 1], e2 ? 1.6 : 1.3);
      note('note.talent.schwarz');
      break;
    case 'vigna':
      // The talent adds an ATK bonus, not an ATK multiplier.
      if (e1) chance(.3, 1 + at([.5, 1, 5, .1]) / (1 + (s.atk ?? 0)));
      break;
    case 'frncat':
      if (e1) {
        chance(at([.10, .20, 5, .03]), 1);
        s.proc_hits = 2;
      }
      break;
    case 'amiya2': if (e1) attack(e2 ? .14 : .08); break;
    case 'kafka': note('note.talent.active'); break;
    case 'ascln': if (e2) speed(potential >= 5 ? 10 : 8); break;
    case 'chen2': if (e2) speed(8); break;
    case 'glassb': if (e2) speed(potential >= 5 ? 21 : 18); break;
    case 'poca': if (e2) attack(potential >= 5 ? .1 : .08); break;
    case 'pepe': if (e2) attack(potential >= 3 ? .2 : .16); break;
    case 'headb2': if (e2) attack(potential >= 3 ? .36 : .28); break;
    case 'yuki':
      if (e2) {
        attack(.2);
        s.base_attack_time = (s.base_attack_time ?? 0) + .2;
      }
      break;
    case 'frostl': if (e2) s.base_attack_time = (s.base_attack_time ?? 0) + .15; break;
    case 'gdglow': if (e2) s.res_ignore = potential >= 6 ? 18 : 15; break;
    case 'aphris': if (e2) s.res_ignore = potential >= 6 ? 13 : 10; break;
    case 'nearl2': if (e2) s.def_penetrate = potential >= 5 ? .23 : .20; break;
    case 'rdoc': s.def_ignore = [30, 60, 120][elite] + (potential >= 5 ? 20 : 0); break;
    case 'red': if (e1 && slot === 1) s.floor_scale = at([.2, .3, 5, .03]); break;
    case 'hodrer':
      if (e1) {
        scale(e2 ? 1.1 : 1.05);
        note('note.talent.uncontrolled');
      }
      break;
    case 'zumama':
      if (e1) {
        scale(at([1.08, 1.15, 5, .02]));
        note('note.talent.healthy');
      }
      break;
    case 'mlynar':
      // Wanderer's multiplier affects the primary strike only. Talent-based
      // retaliation on being attacked is distinct from the skill's True rider.
      if (slot === 3) s.atk = 2 * s.trait_bonus;
      if (e1) {
        const wanderer = secondaryTalent(build, 0);
        scale(build.damageCondition ? wanderer.atk_scale_up : wanderer.atk_scale_base);
      }
      s.revised_notes = 1;
      note(build.damageCondition && e1 ? 'extra.crowd' : 'note.talent.mlynar');
      if (slot === 3) note('note.talent.rider');
      break;
    case 'wscoot':
      if (e1) {
        s.followup_hits = 1;
        s.followup_scale = at([.25, .40, 5, .03]);
      }
      break;
    case 'yato2':
      if (e2) attack(potential >= 5 ? .16 : .13);
      s.followup_hits = s.hits ?? 1;
      s.followup_arts = 1;
      s.followup_scale = [.06, .13, .2][elite] * (slot === 2 ? yato[rank - 1] : slot === 3 ? s.atk_scale : 1);
      break;
    case 'texas2':
      if (e2) speed(potential >= 5 ? 10 : 8);
      note('note.talent.firstKill');
      break;
    case 'gvial2': note('note.talent.unblocked'); break;
    case 'scave':
      if (e1) {
        attack(at([.05, .11, 5, .02]));
        note('note.talent.alone');
      }
      break;
    case 'ctable':
    case 'slchan':
    case 'firwhl':
      if (e1) {
        if (id === 'ctable') speed(at([6, 12, 5, 2]));
        else attack(at([.06, .12, 5, .02]));
        note('note.talent.unblocked');
      }
      break;
  }
  adjustBranchDamage(build, s, notes);
  secondaryBonuses(build, target, s, notes);
  return s;
}
