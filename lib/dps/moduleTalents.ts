import type { talentText } from './moduleText';
import { solobladeHp, usesSolobladeHp } from './branchDamage';
import type { Build } from './calculator';
import type { moduleData } from './modules';
import { say, type ModelText } from './strings';

type Gear = NonNullable<ReturnType<typeof moduleData>>;
type Fields = Record<string, number>;

// A talent can have a different trigger from the class trait. In particular,
// hitting a Sarkaz and hitting a heavy enemy are independent conditions.
const triggers: Record<string, keyof typeof talentText> = {
  'rmixer:SPT-Y': 'talent.barrier', 'surfer:AGE-X': 'talent.alone',
  'wang:TRP-X': 'talent.chain',
  'acdrop:ARC-X': 'talent.frontal', 'aprot2:AST-X': 'talent.resDown',
  'blkngt:TAC-X': 'talent.sleep', 'brigid:LPS-X': 'talent.hits16',
  'cqbw:ART-Y': 'talent.elapsedCap',
  'doberm:INS-Y': 'talent.three',

  'gnosis:UMD-Y': 'talent.ten', 'greyy2:BOM-X': 'talent.slow', 'gvial2:CEN-Y': 'talent.blocked',
  'heyak:CCR-Y': 'talent.low', 'huang:CEN-X': 'talent.elapsedCap',
  'ju:SIE-X': 'talent.low',
  'kjera:FUN-Y': 'talent.ground',
  'lessng:DRE-Y': 'talent.blocked', 'lisa:DEC-Y': 'talent.slow',
  'lolxh:LOR-Y': 'talent.low',
  'mudrok:UNY-Y': 'talent.sarkaz', 'narant:LPS-Y': 'talent.safe6',
  'nian:PRO-X': 'talent.shields', 'nothin:MER-X': 'talent.pause3',
  'prove:ARC-X': 'talent.oneTile',
  'saga:SOL-X': 'talent.low',
  'shwaz:ARC-X': 'talent.sniper',
  'siege2:AFT-Y': 'talent.fright',
  'surtr:AFT-Y': 'talent.fatal',
  'waaifu:EXE-X': 'talent.infected', 'whitw2:FUN-X': 'talent.afterFirst', 'yato2:EXE-Y': 'talent.artsCap',
};
export function talentCondition(b: Build, code: string) {
  if (b.stage < 2) return;
  const key = triggers[b.operator + ':' + code];
  if (['lisa:3', 'nothin:1', 'siege2:1', 'siege2:3'].includes(b.operator + ':' + b.skill) && code !== 'AFT-X') return;
  if (!key || (b.operator === 'blkngt' && b.skill === 1)
      || (b.operator === 'sidero' && b.skill === 1)) return;
  return say(key);
}

export function additionalTalent(b: Build, gear: Gear, s: Fields, notes: ModelText[]) {
  const { code, extra, talents } = gear;
  const a = talents[0] ?? {}, z = talents[1] ?? {};
  const key = b.operator + ':' + code;
  const condition = talentCondition(b, code);
  if (condition) {
    notes.push(say('module.status', { code, condition, state: say(b.moduleTalentActive ? 'module.on' : 'module.off') }));
    if (!b.moduleTalentActive) return false;
  } else if (triggers[key]) return false;
  const attack = (value = 0) => { s.atk = (s.atk ?? 0) + value; };
  const speed = (value = 0) => { s.attack_speed = (s.attack_speed ?? 0) + value; };
  const scale = (value = 1) => { s.module_scale = (s.module_scale ?? 1) * value; };
  const damage = (value = 1) => { s.module_damage = (s.module_damage ?? 1) * value; };
  const drop = (key: string) => {
    const index = notes.findIndex(n => 'key' in n && n.key === key);
    if (index !== -1) notes.splice(index, 1);
  };
  switch (key) {
    case 'rmixer:SPT-Y': attack(extra.atk); break;
    case 'surfer:AGE-X': speed(a.attack_speed); break;
    case 'svash2:CSR-X': attack(a.atk); break;
    case 'wang:TRP-X':
      damage(1 + z['attack@max_trigger_cnt'] * z['attack@per_atk_scale']);
      s.res_ignore = z['attack@max_trigger_cnt'] * z['attack@per_magic_resist_penetrate_fixed'];
      break;
    case 'qanik:CCR-Y':
      if (b.skill !== 2) return false;
      s.final_scale = a.damage_scale;
      break;
    case 'acdrop:ARC-X': drop('note.talent.acdrop'); s.floor_scale = a.atk_scale_2; break;
    case 'aprot2:AST-X': s.res_factor = z.magic_resistance; break;
    case 'nothin:MER-X':
      scale(a.atk_scale); break;
    case 'blkngt:TAC-X': s.actor_atk = (s.actor_atk ?? 0) + extra.atk; break;
    case 'brigid:LPS-X':
      attack(a.atk); break;
    case 'cqbw:ART-Y': if (!talents[2]) return false; attack(talents[2].atk * talents[2].max_stack_cnt); break;
    case 'doberm:INS-Y': speed(extra.attack_speed); break;
    case 'gnosis:UMD-Y': attack(z.atk); break;
    case 'greyy2:BOM-X': case 'ju:SIE-X': damage(a.damage_scale); break;
    case 'gvial2:CEN-Y': case 'lisa:DEC-Y': case 'mudrok:UNY-Y': damage(z.damage_scale); break;
    case 'heyak:CCR-Y': s.module_arts = extra.damage_scale; break;
    case 'huang:CEN-X': attack(z['huang_t_2[e_002_atk].atk']); speed(z['huang_t_2[e_002_atk_speed].attack_speed']); break;
    case 'kjera:FUN-Y': attack(a['kjera_t_1[high].atk'] - a.atk); break;
    case 'lessng:DRE-Y': s.def_penetrate = extra.def_penetrate; break;
    case 'lolxh:LOR-Y': case 'saga:SOL-X': case 'siege2:AFT-Y': damage(extra.damage_scale); break;
    case 'narant:LPS-X': return true; // flat theft uses the selected stack count in priorContacts
    case 'narant:LPS-Y': attack(extra.atk); break;
    case 'nian:PRO-X': attack(z.atk * z.max_stack_cnt); break;
    case 'prove:ARC-X':
      if (!a.prob2) return false;
      drop('note.talent.expected');
      s.proc_chance = a.prob2;
      notes.push(say('note.talent.expected', { chance: Math.round(a.prob2 * 100) }));
      break;
    case 'shwaz:ARC-X': drop('note.talent.schwarz'); attack(z.atk); break;
    case 'surtr:AFT-Y': speed(z['surtr_t_2[withdraw].attack_speed']); break;
    case 'waaifu:EXE-X': scale(extra.atk_scale); break;
    case 'whitw2:FUN-X': speed(z.attack_speed); break;
    case 'yato2:EXE-Y': s.module_arts = 1 + extra.damage_up * extra.max_stack_cnt; break;
    case 'aigis:BRK-X': s.final_scale = z.damage_scale; break;
    case 'akkord:BLA-X':
      if (!s.sonic) return false;
      attack(a.atk - (b.potential >= 5 ? .17 : .15)); break;
    case 'amiya2:AFT-X': attack(2 * a.atk - .14); break;
    case 'blkkgt:SWO-Y': attack(z.atk); break;
    case 'closur:TAC-X': case 'siege2:AFT-X': return true; // squad and ally bonuses resolved with other ATK buffs
    case 'delphn:MSC-Y': if (s.final_scale) s.final_scale = a.damage_scale; else return false; break;
    case 'helage:SBL-X': case 'zuole:SBL-X': {
      if (!usesSolobladeHp(b) || (b.operator === 'zuole' && b.skill === 1)) return false;
      const lost = (100 - solobladeHp(b)) / 100;
      speed(a.min_attack_speed * Math.min(1, lost / (1 - a.min_hp_ratio)) -
        (b.operator === 'zuole' ? 50 : 100) * Math.min(1, lost / .7));
      break;
    }
    case 'hodrer:CRU-X': damage(z.damage_scale); break;
    case 'hodrer:CRU-Y': scale(a.atk_scale_2 / 1.1); break;
    case 'horn:FOR-Y': speed(extra['horn_e_003_t[attr].attack_speed']); break;
    case 'lisa:DEC-X': attack(a.atk); break;
    case 'lunacu:DEA-Y': s.base_attack_time = (s.base_attack_time ?? 0) + a.base_attack_time; break;
    case 'nightm:CCR-Y': if (b.skill === 2) attack(a.atk); else return false; break;
    case 'phenxi:ART-Y': speed(z['phenxi_e_t_2[in_skill].attack_speed']); break;
    case 'excu2:REA-Y': attack(z.atk); break;
    case 'poca:SIE-X':
      if (!b.moduleActive) return false;
      s.def_penetrate = .6;
      s.module_physical = a.extra_atk_scale;
      break;
    case 'poca:SIE-Y': attack(z.atk - (b.potential >= 5 ? .10 : .08) + (extra.init_atk ?? 0)); break;
    case 'spuria:GEE-X': s.module_proc_damage = a.atk_scale; break;
    case 'sunbr:GUA-X':
      if (s.healing) return false;
      s.proc_scale = a.atk_scale;
      s.proc_chance = a.prob;
      break;
    case 'tomimi:CCR-Y': attack(a.atk - (b.potential >= 5 ? 1.2 : 1)); break;
    case 'utage:SBL-X': if (solobladeHp(b) < 50) attack(extra.atk); else return false; break;
    case 'vigna:CHG-Y':
      s.proc_chance = a.prob2;
      s.proc_scale = 1 + a.atk / (1 + (s.atk ?? 0));
      drop('note.talent.expected');
      notes.push(say('note.talent.expected', { chance: Math.round(a.prob2 * 100) }));
      break;
    case 'tinman:ALC-X':
      if (!b.moduleActive) return false;
      damage(z['skill@damage_scale']);
      break;
    case 'whitew:LOR-X': damage(a.damage_scale); break;
    case 'zuole:SBL-Y':
      s.proc_chance = solobladeHp(b) < 50 ? z.prob_2 : z.prob_1;
      s.proc_scale = z.atk_scale;
      notes.push(say('note.talent.expected', { chance: Math.round(s.proc_chance * 100) }));
      break;
    default: return false;
  }
  return true;
}
