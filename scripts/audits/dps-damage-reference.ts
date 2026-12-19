// Baseline references use source blackboards, game descriptions and explicit
// assumptions for one target. Keep this independent of app projection and math.
import type { Character, Level, Reference } from './audit-dps';

const physical = (raw: number, def = 400) => Math.max(raw * 0.05, raw - def);
export const allyShotTotal = (raw: number, def: number) => 15 * physical(raw, def);

// Utility skills have no direct strike. Check the displayed ordinary hit and
// frame-rounded rate. For an attack pause the snapshot is outside the skill.
// Default E2, P1, no module, one boss with 400 DEF and 20 RES.
export function ordinaryReference(id: string, op: Character, level: Level, base: number): Reference {
  const fields = ({ blackboard }: Pick<Level, 'blackboard'>) =>
    Object.fromEntries(blackboard.map(({ key, value }) => [key, value]));
  const talent = (i = 0) => fields(op.talents[i].candidates.filter(c => c.requiredPotentialRank === 0).at(-1)!);
  const time = op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.baseAttackTime;
  const shot = (damage: number, speed = 0) =>
    ({ damage, dps: damage * 30 / Math.round(time * 3000 / (100 + speed) + 1e-9) });
  switch (id) {
    case 'closur': return shot(physical(base * (1 + talent(1).atk)));
    case 'brownb': return shot(physical(base * (1 + talent().atk))); // first stack
    case 'blitz': return shot(physical(base * talent().atk_scale)); // during Stun
    case 'slbell': return shot(base * (1 - .2 * (1 + fields(level).magic_resistance)));
    case 'sophia': return shot(physical(base * fields(op.trait.candidates.at(-1)!).atk_scale),
      talent()['sophia_t_1_less.attack_speed'] * fields(level).talent_scale);
    case 'skgoat': case 'deepcl': case 'mgllan': return shot(.8 * base);
    default: return shot(physical(base));
  }
}

export function damageReference(id: string, op: Character, slot: number, level: Level, base: number,
  characters: Record<string, Character>): Reference | undefined {
  const key = id + ':' + slot;
  const fields = (row: Pick<Level, 'blackboard'>) => Object.fromEntries(row.blackboard.map(({ key, value }) => [key, value]));
  const v = fields(level);
  const talent = (n = 0) => fields(op.talents[n].candidates.filter(c => c.requiredPotentialRank === 0).at(-1)!);
  const baseTime = op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.baseAttackTime;
  const seconds = (speed = v.attack_speed ?? 0, time = baseTime + (v.base_attack_time ?? 0)) =>
    Math.round(time * 3000 / (100 + speed) + 1e-9) / 30;
  const attack = base * (1 + (v.atk ?? 0));
  const trait = () => fields(op.trait.candidates.at(-1)!);
  const cast = (damage: number) => ({ damage });
  const phys = (scale: number, count = 1) => cast(count * physical(base * scale));
  const arts = (scale: number, count = 1) => cast(base * scale * .8 * count);
  const crit = (raw: number, chance = talent().prob, scale = talent().atk_scale) =>
    physical(raw) * (1 - chance) + physical(raw * scale) * chance;
  const stat = (bonus = talent().atk) => base * (1 + bonus + (v.atk ?? 0));
  const tick = (damage: number, period = v.interval ?? 1) => ({ damage, dps: damage / period });
  const volley = (damage: number, period = seconds()) => ({ damage, dps: damage / period });
  const ranged = (scale: number) => phys(scale * trait().atk_scale);
  switch (key) {
    case 'haak:2': return { allyDamage: allyShotTotal(v.damage, 0) };
    case 'haak:3': return { allyDamage: allyShotTotal(v.damage, 0),
      dps: (0.75 * physical(attack) + 0.25 * physical(attack * talent().atk_scale)) / seconds() };
    // One activation against one enemy, including direct follow-ups. Conditional
    // bounces, overlaps and hits against other enemies are separate actions.
    case 'ines:3': return cast(physical(attack * v.atk_scale));
    case 'almond:1': case 'huang:1': case 'blitz:2': case 'bluep:1':
    case 'brigid:1': case 'cement:1': case 'chyue:2': case 'chyue:3':
    case 'moeshd:2': case 'erato:1': case 'panda:2': case 'phenxi:2': case 'milu:2':
    case 'frostl:1': case 'glady:1': case 'jaksel:1': case 'kazema:1':
    case 'laios:2': case 'lessng:1': case 'luton:1': case 'melnte:2': case 'shotst:1':
    case 'shotst:2': case 'odda:1': case 'red:2': case 'rope:1':
    case 'rope:2': case 'sleach:3': case 'savage:1': case 'sqrrel:1': case 'sqrrel:2':
    case 'wintim:1': case 'snsant:1': case 'totter:1': case 'ulpia:1': case 'cqbw:1':
    case 'cqbw:3': case 'weedy:1': case 'windft:1': case 'zuole:1':
    case 'iana:1': case 'swire2:2': case 'cqbw:2': return phys(v.atk_scale);
    case 'bibeak:1': case 'ascln:1': case 'etlchi:1': case 'flamtl:2': case 'helage:1': case 'highmo:1':
    case 'crow:1': return phys(v.atk_scale, 2);
    case 'chyue:1': return phys(v.atk_scale, v.times);
    case 'bgsnow:2': case 'varkis:1': return phys(v.atk_scale, 3);
    case 'aigis:2': return cast(talent(1).damage_scale * (v.times * physical(base * v.atk_scale) + physical(base * v.kick_atk_scale)));
    case 'huang:3': return cast(physical(attack * v.damage_by_atk_scale));
    case 'caper:1': case 'f12yin:1': return cast(crit(base * v.atk_scale));
    case 'clemnt:1': {
      const damage = crit(base * v.atk_scale, talent().prob_normal, talent().t1_atk_scale);
      return { damage, injury: damage * v.ep_damage_ratio };
    }
    case 'oxi:1': {
      const damage = base * v.atk_scale * .8;
      return { damage, injury: damage * talent().ep_damage_ratio };
    }
    case 'crosly:2': return phys(v['attack@atk_scale_s2']);
    case 'dagda:1': return cast(crit(base * v['attack@defensive_atk_scale']));
    case 'blkkgt:1': case 'blkkgt:2': case 'blkkgt:3': {
      const chance = v.prob ?? talent().prob;
      const slash = (scale: number) => (1 - chance) * physical(base * scale)
        + chance * physical(base * scale * talent().atk_scale, 400 * (1 - talent(1).def_penetrate));
      if (slot === 1) {
        // A proc on the first strike debuffs the second normal hit as well.
        const raw = base * v.atk_scale_s1;
        const carried = physical(raw, 400 * (1 - talent(1).def_penetrate)) - physical(raw);
        return cast(2 * slash(v.atk_scale_s1) + carried * chance * (1 - chance));
      }
      if (slot === 2) return cast(v['blkkgt_s_2[not_blocked].trig_cnt'] * slash(v.dot_scale));
      return cast(10 * slash(v.d_atk_scale) + slash(v.e_atk_scale_end));
    }
    case 'bryota:1': case 'doberm:1': case 'alga:1': return phys(1.2 * v.atk_scale, id === 'alga' ? 2 : 1);
    case 'firwhl:1': case 'hdbell:1': case 'horn:1': case 'mm:1': case 'siege:2':
      return cast(physical(stat() * v.atk_scale));
    case 'flint:1': return cast(physical(base * v.atk_scale) * talent().damage_scale);
    case 'tiger:1': return cast(physical(attack, 400 * (1 - v.def_penetrate)));
    case 'ines:1': return cast(physical(base) + base * v.bleed_atk_scale * v.bleed_duration * .8);
    case 'irene:1': case 'irene:2': case 'irene:3': {
      const hit = (scale: number) => (1 - talent().prob) * physical(base * scale)
        + talent().prob * physical(base * scale, 400 * (1 - talent().def_penetrate));
      const airborne = physical(base * v.atk_scale, 400 * (1 - talent().def_penetrate));
      return cast(hit(v.atk_scale) + (slot === 1 ? airborne : slot === 3 ? v.multi_times * hit(v.multi_atk_scale) : 0));
    }
    case 'ju:1': return phys(v.atk_scale_s1);
    case 'kirara:1': return cast(physical(base) + .8 * base * v['kirara_s_1.atk_scale']);
    case 'yato2:1': case 'yato2:2': case 'yato2:3': {
      const atk = stat(talent(1).atk);
      const hit = physical(atk * (v.atk_scale ?? 1)) + .8 * atk * talent()['attack@atk_scale_1'] * (slot === 3 ? v.atk_scale : v.talent_scale ?? 1);
      return slot === 1 ? volley(2 * hit) : cast((slot === 2 ? 16 : 1) * hit);
    }
    case 'leizi2:1': case 'leizi2:2': case 'leizi2:3': {
      const raw = stat(trait().atk) * talent()['atk_scale[skill_up]'] * v['attack@atk_scale_s' + slot];
      return slot === 1 ? cast(physical(raw)) : volley(physical(raw) + (30 / 310) * .8 * seconds() * raw / v['attack@atk_scale_s' + slot]);
    }
    case 'meteo:1': case 'meteo:2': return cast(crit(base * v.atk_scale, talent().prob, 1 + talent().atk));
    case 'mitm:1': return phys(v.aoe_damage_scale);
    case 'mizuki:1': case 'mizuki:2': case 'mizuki:3': {
      const hit = physical(attack * (v.atk_scale ?? 1)) + .8 * attack * talent()['attack@mizuki_t_1.atk_scale'] * (v.talent_scale ?? 1);
      return slot === 1 ? cast(hit) : volley(hit);
    }
    case 'frncat:1': return cast(attack * .8 * (1 + talent().prob));
    case 'thorns:2': case 'rmixer:3': return cast(physical(attack));
    case 'pallas:1': return phys(1.2 * (1 + talent()['peak_performance.atk']) * v.atk_scale, 2);
    case 'judge:1': return cast(physical(base) + base * .8 * v.atk_scale_2);
    case 'pepe:1': return cast(physical(stat(talent(1).atk) * v.atk_scale));
    case 'pinecn:1': return cast(physical(base * v.atk_scale, 400 - v.def_penetrate_fixed));
    case 'qiubai:1': return cast(physical(base * .8) + base * .8 * v.aoe_scale);
    case 'ray:1': case 'snhunt:1': return ranged(v.atk_scale);
    case 'ray:3': return ranged(v['attack@atk_scale']);
    case 'ray:2': return volley(physical(attack * trait().atk_scale), seconds() + baseTime);
    case 'coldst:1': case 'coldst:2': return ranged(1 + v.atk);
    case 'snhunt:2': return phys(v.atk_scale_1 * trait().atk_scale, 2);
    case 'rosmon:1': {
      const atk = stat(talent(1).atk), def = 400 - talent().def_penetrate_fixed;
      return cast(physical(atk, def) + physical(atk * v.append_atk_scale, def) + .8 * atk * v.extra_atk_scale);
    }
    case 'rmixer:1': return phys(v.atk_scale, 3);
    case 'shwaz:1': {
      const chance = v['talent@prob'];
      return cast((1 - chance) * physical(base * v.atk_scale) +
        chance * physical(base * v.atk_scale * talent().atk_scale, 400 * (1 + talent().def)));
    }
    case 'orchd2:1': return phys(v.atk_scale_1, 4);
    case 'orchd2:2': return cast(12 * physical(base * v['attack@atk_scale_loop']) + physical(base * v['attack@atk_scale_end']));
    case 'orchd2:3': return cast(physical(base * v.atk_scale) + base * .8 * v.atk_scale_magic);
    case 'vulpis:1': return cast(physical(base) + base * .8 * v.extra_damage_ratio);
    case 'chimes:2': return cast(physical(stat() * v['attack@atk_scale']));
    case 'wisdel:1': {
      const t = talent(), hit = (scale: number) => physical(base * scale * t['attack@main_atk_scale']);
      return cast(hit(1) + 3 * hit(v.append_atk_scale) + (1 - (1 - t['attack@prob']) ** 3) * physical(base * t['attack@bomb_atk_scale']));
    }
    case 'headb2:3': {
      const bonus = v.atk_base + talent(1).atk * talent(1).scale_bonus;
      return cast([0, 1, 2, 3, 4].reduce((sum, n) => sum + physical(stat(bonus + n * v.atk_step) * v.atk_scale), 0));
    }
    case 'catap2:2': return cast(physical(attack * v['attack@extra_physic_atk_scale']) + attack * .8 * v['attack@extra_magic_atk_scale']);
    case 'zuole:3': return cast((v.times - 1) * physical(base * v.atk_scale) + physical(base * v.atk_scale * v.last_atk_bonus));

    case 'akkord:1': case 'aroma:1': case 'halo:1': case 'ayer:1': case 'beewax:2':
    case 'pianst:2': case 'dusk:1': case 'grabds:1': case 'heyak:1': case 'iris:2':
    case 'haini:1': case 'marcil:3': case 'pedro:1': case 'sbell2:1': case 'provs:1': case 'provs:2':
    case 'liesel:1': case 'snsant:2': case 'weedy:3': case 'necras:1':
    case 'nian:2': case 'wang:3': return arts(v.atk_scale);
    case 'liesel:2': return arts(v.atk_scale + v['liesel_s_2[dot].duration'] * v['liesel_s_2[dot].atk_scale']);
    case 'chen3:2': {
      const raw = base * (1 + talent().atk) * v.atk_scale;
      return cast(10 * Math.max(physical(raw), .8 * raw));
    }
    case 'slchan:1': case 'kafka:1': case 'kafka:2': case 'lionhd:2': return arts((1 + talent().atk) * v.atk_scale);
    case 'lmlee:2': return arts(v.default_atk_scale);
    case 'malist:2': return arts(v.atk_scale * (1 + talent().prob * (talent().atk_scale - 1) + trait().max_atk_scale), 2);
    case 'morphs:1': return arts(v.base_atk_scale);
    case 'pasngr:1': return arts(v['pasngr_s_1.atk_scale']);
    case 'oblvns:1': return arts(trait().atk_scale * Object.entries(v).filter(([k]) => /^atk_scale(_\d)?$/.test(k)).reduce((sum, [, s]) => sum + s, 0));
    case 'vvana:1': return arts(v.atk_scale, 2);
    case 'tmoris:1': return arts(v.atk_scale, v.times);
    case 'yukari:1': return arts(3 * v.multi_atk_scale + v.final_atk_scale);
    case 'siege2:1': return cast(base * v.atk_scale);
    case 'amiya2:2': return cast(stat(v.talent_scale * talent().atk) * (.8 * v.atk_scale * (v.times - 1) + v.atk_scale_2));
    case 'bubble:2': {
      const def = op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.def + (op.favorKeyFrames?.at(-1)?.data.def ?? 0);
      return cast(physical(def * (1 + v.def) * v.atk_scale));
    }
    case 'jaksel:2': return phys(v['attack@atk_scale']);
    case 'lemuen:3': return phys(v['attack@proj_atk_scale_1']);
    case 'noirc2:1': return phys(v.multi_atk_scale, v.multi_times);
    case 'nightm:2': return cast(v.value);
    case 'wang:2': return arts(v['attack@atk_scale']);
    case 'mcnist:2': return cast(attack * v.atk_scale * .8);

    // Single source in continuous contact. Only one tick and its cadence are
    // checked, except for explicitly averaged ramps.
    case 'almond:2': return tick(physical(base * v.atk_scale), v.hit_interval);
    case 'crosly:3': return tick(v['attack@times'] * physical(base * v['attack@atk_scale_s3']), v.mark_duration);
    case 'etlchi:2': return tick(physical(base * v.atk_scale));
    case 'talr:2': return tick(physical(base * v.atk_scale) * talent().damage_scale);
    case 'bdhkgt:2': return tick(physical(stat() * v.atk_scale));
    case 'poca:3': return tick(physical(stat(talent(1).atk)), v.hit_interval);
    case 'aphris:2': return tick(base * v.atk_scale * .9);
    case 'ethan:1': return tick(v['attack@poison_damage'] * .8);
    case 'firwhl:2': return tick(stat() * v['burn.atk_scale'] * .8);
    case 'glady:3': case 'greyy2:2': case 'hbound:1': case 'hbound:2': case 'lava2:2': case 'necras:2':
    case 'pasngr:3': case 'judge:2': case 'tachak:1': case 'tinman:1': return tick(base * v.atk_scale * .8);
    case 'luton:2': return tick(base * v.magic_atk_scale * .8);
    case 'podego:2': return tick(stat() * v.atk_scale * .8);
    case 'qanik:2': return tick(base * v.trigger_atk_scale * .8);
    case 'yuki:2': return tick(stat() * v['attack@atk_scale'] * .8);
    case 'texas2:3': return tick(stat() * v.atk_scale * .8, v['texas2_s_3[sword].interval']);
    case 'thorn2:3': return tick(base * (1 + talent().atk) * v.atk_scale * (1 - .2 * (1 + v.magic_resistance)));
    case 'wang:1': case 'tmoris:2': return tick(base * v['attack@atk_scale'] * .8, v['attack@interval'] ?? 1);
    case 'logos:2': {
      // An uninterrupted lock from zero to maximum stacks. Each increment
      // applies on the following tick, then remains capped for the window.
      const dt = v['attack@cooldown'], ticks = Math.floor(level.duration / dt);
      const multiplier = 1 - (20 + talent(1).magic_resistance) / 100;
      let sum = 0;
      for (let i = 0; i < ticks; i++) {
        const scale = v['attack@atk_scale_base'] + Math.min(i, v['attack@max_stack_cnt']) * v['attack@atk_scale_delta'];
        sum += (base * scale + talent(1).atk_addition) * multiplier;
      }
      return tick(sum / ticks + talent().prob * (base * talent().atk_scale + talent(1).atk_addition) * multiplier, dt);
    }
    // Attack rates use 30 fps, separately identifying duration changes
    // expressed as a ratio, a relative change, or a number of seconds.
    case 'akkord:2': return volley(stat() * .8);
    case 'absin:1': case 'aroma:2':
    case 'beewax:1': case 'broca:1': case 'billro:1': case 'billro:2':
    case 'billro:3': case 'serum:1': case 'serum:2': case 'toledo:1': case 'dusk:2':
    case 'ebnhlz:3': case 'fmout:2': case 'glacus:1': case 'whitew:2': case 'lin:1':
    case 'lin:2': case 'lin:3': case 'haini:2': case 'marcil:2': case 'morphs:2':
    case 'mostma:3': case 'nian:1': case 'qanik:1': case 'vodfox:1': case 'lisa:2':
    case 'tecno:2': case 'vrdant:2': case 'siege2:2':
    case 'yu:2': return volley(attack * .8);
    case 'amiya:2': return volley(base * v['attack@atk_scale'] * v['attack@times'] * .8);
    case 'amiya2:1': return volley(stat(talent().atk * v.talent_scale) * 2 * .8);
    case 'aglina:2': return volley(base * v.damage_scale * .8, seconds(talent().attack_speed, baseTime * v.base_attack_time));
    case 'aphris:1': case 'aphris:3':
      return volley(attack * (v['attack@atk_scale'] ?? 1) * (1 - (20 - talent(1).magic_resist_penetrate_fixed) / 100));
    case 'spikes:2': case 'mcnist:3': case 'mint:2': case 'morphs:3': case 'sntlla:2':
      return volley(attack * v['attack@atk_scale'] * .8);
    case 'ayer:2': return volley(base * v['attack@atk_scale'] * .8, seconds(talent().attack_speed));
    case 'blkngt:2': {
      const beast = characters.token_10021_blkngt_hypnos.phases.at(-1)!.attributesKeyFrames.at(-1)!.data;
      return volley(beast.atk * v['blkngt_s_2.atk_scale'] * .8, seconds(0, beast.baseAttackTime));
    }
    case 'broca:2': case 'dusk:3': case 'indigo:1': case 'skfire:2':
      return volley(attack * (v['attack@atk_scale'] ?? 1) * .8, seconds(0, baseTime * (1 + v.base_attack_time)));
    case 'delphn:1': case 'ebnhlz:1': case 'hamoni:1': case 'indigo:2': case 'iris:1':
      return volley(attack * (v['attack@atk_scale'] ?? 1) * .8, seconds(0, baseTime * v.base_attack_time));
    case 'chen3:1': case 'chen3:3': {
      const raw = stat() * (slot === 1 ? 1 : v['attack@atk_scale']);
      return volley((slot === 1 ? 2 : 3) * Math.max(physical(raw), .8 * raw), seconds(talent().attack_speed));
    }
    case 'toledo:2': return volley(attack * .8 * (1 + (talent().damage_scale - 1) * v['talent@s2_talent_scale']));
    case 'amgoat:1': return volley(stat(talent().atk + v['amgoat_s_1[b].atk']) * .8, seconds(v['amgoat_s_1[b].attack_speed']));
    case 'grabds:2': case 'glassb:1': return volley(attack * .8, seconds(talent().attack_speed + (v.attack_speed ?? 0)));
    case 'hamoni:2': {
      const dt = seconds(0, baseTime * v.base_attack_time);
      return volley((base * talent().atk_scale + dt * v.damage_value) * .8, dt);
    }
    case 'heyak:2': return volley(base * .8 * v['attack@atk_scale'] * 9);
    case 'heyak:3': return volley(base * .8 * v['attack@min_atk_scale']);
    case 'logos:1': return volley((attack + talent(1).atk_addition + talent().prob * (attack * talent().atk_scale + talent(1).atk_addition)) * (1 - (20 + talent(1).magic_resistance) / 100));
    case 'makoto:2': return volley(stat() * .8 * v['attack@atk_scale'], seconds(0, baseTime + talent().base_attack_time));
    case 'midn:1': return volley(attack * .8 * trait().atk_scale * (1 + talent().prob * (talent().atk_scale - 1)));
    case 'nearl2:3': return volley(attack);
    case 'siege2:3': return volley(attack);
    case 'slbell:1': return volley(base * .8, seconds(0));
    case 'sbell2:2': return volley(base * v['attack@atk_scale_s2'] * .8);
    case 'sbell2:3': return volley(attack * v['attack@atk_scale_s3'] * (1 - (20 - v.magic_resist_penetrate_fixed) / 100));
    case 'radian:3': {
      const tower = characters.token_10053_radian_tower3.phases.at(-1)!.attributesKeyFrames.at(-1)!.data;
      const atk = (tower.atk + talent(1).atk * base) * (1 + v.atk);
      return volley(atk * v.damage_scale * .8, seconds(0, tower.baseAttackTime));
    }
    case 'texas2:1': {
      const dt = seconds(talent(1).attack_speed);
      return volley(physical(stat()) + v['attack@texas2_s_1[dot].dot_damage'] * .8 * dt / v['attack@texas2_s_1[dot].interval'], dt);
    }
    case 'texas2:2': return volley(2 * stat() * (1 - .2 * (1 + v.magic_resistance)), seconds(talent(1).attack_speed));
    case 'oblvns:3': return volley(2 * (physical(base * trait().atk_scale * v['attack@atk_scale']) + base * trait().atk_scale * .8 * v['attack@atk_scale']), seconds(talent(1).attack_speed));
    case 'utage:2': return volley(attack * .8, seconds(talent().min_attack_speed * .5 / (1 - talent().min_hp_ratio)));
    case 'vigil:3': return volley(3 * (physical(base * trait().atk_scale, 400 - talent(1).def_penetrate_fixed) + base * .8 * v['attack@vigil_s_3.atk_scale']));
    case 'vvana:2': return volley(attack * .8 * (v['attack@prob_once'] + 2 * v['attack@prob_twice'] * v['attack@atk_scale_twice']));
    case 'mortis:2': return volley(3 * base * .8 * v['attack@atk_scale']);
    // Opening Morph Slash. The independent cooldowns on later volleys have no single repeat rate.
    case 'catap2:1': return { damage: 5 * (physical(base) + base * .8 * v['attack@atk_magic']) };

    // Continuous drone lock, max stacks. Before Overload where relevant.
    case 'cammou:2': case 'gdglow:1': case 'gdglow:2': case 'gdglow:3': case 'kjera:2':
    case 'whitw2:1': case 'whitw2:2': case 'whitw2:3': case 'rockr:2': case 'tmslot:2': {
      const dt = id === 'cammou' ? seconds(talent().attack_speed) : id === 'tmslot' ? seconds(0) : seconds();
      const count = id === 'whitw2' && slot === 1 ? 2 : 1 + (v['attack@cnt'] ?? 0);
      const caster = id === 'gdglow' && slot === 3 ? 0 : 1;
      const atk = id === 'rockr' ? base : id === 'tmslot' ? base * (1 + talent().atk) : id === 'kjera' ? stat() : attack;
      const res = id === 'gdglow' ? 20 - talent(1).magic_resist_penetrate_fixed : 20;
      let drone = trait().max_atk_scale;
      if (id === 'gdglow') {
        // Independent renewal calculation: condition on the first reset.
        // S1 has a 13/39 first release cue; S3 starts immediately.
        const attempts = slot === 2 ? 0 : Math.ceil((level.duration * 30 - (slot === 1 ? Math.round(dt * 10) : 0)) / Math.round(dt * 30));
        const reward = [0];
        const { init_atk_scale, delta_atk_scale, max_atk_scale } = trait();
        const blast = talent()['attack@atk_scale_2'];
        for (let n = 1; n <= (attempts || 40); n++) {
          let reach = 1, value = 0, length = 0;
          for (let j = 1; j <= n; j++) {
            length += reach;
            const prob = j === 40 ? 1 : talent()['attack@prob'] * j;
            value += reach * prob * (blast + (attempts ? reward[n - j] : 0));
            reach *= 1 - prob;
            value += reach * Math.min(max_atk_scale, init_atk_scale + (j - 1) * delta_atk_scale);
          }
          reward.push(value);
          drone = value / (attempts || length);
        }
      }
      const sum = caster + count * drone + dt * (v['attack@magic_atk_scale'] ?? 0);
      return volley(atk * sum * (1 - res / 100), dt);
    }
  }
}

// Ordinary action of curated profiles and branches outside the generic
// direct-rate audit. The selected target is a Boss and unstunned. A direct
// packet check intentionally excludes optional modules and secondary procs.
export function basicReference(id: string, op: Character, base: number): Reference | undefined {
  const fields = (row: Pick<Level, 'blackboard'>) => Object.fromEntries(row.blackboard.map(({ key, value }) => [key, value]));
  const talent = (n = 0) => fields(op.talents[n].candidates.filter(c => !c.requiredPotentialRank).at(-1)!);
  const time = op.phases.at(-1)!.attributesKeyFrames.at(-1)!.data.baseAttackTime;
  const dt = (speed = 0) => Math.round(time * 3000 / (100 + speed) + 1e-9) / 30;
  const hit = (damage: number, speed = 0) => ({ damage, dps: damage / dt(speed) });
  const heal = (regen = 0, speed = 0) => ({ healingPerHeal: base, hps: base / dt(speed) + regen });
  switch (id) {
    case 'amiya': case 'blaze2': case 'bobb': case 'botany': case 'deepcl': case 'kaitou':
    case 'ebnhlz': case 'haruka': case 'ling': case 'mgllan': case 'mantra': case 'otter':
    case 'christ': case 'nymph': case 'pedro': case 'lasher': case 'folivo': case 'warmy':
    case 'yukari': case 'tocka': return hit(base * .8);
    case 'brigid': case 'caledo': case 'caper': case 'clemnt': case 'tanya': case 'doroth':
    case 'rfrost': case 'hsgma2': case 'mlyss': case 'narant': case 'phatom':
    case 'philae': case 'qiubai': case 'robin': case 'svash2': case 'thorns': case 'ulpia':
    case 'wulfen': return hit(physical(base));
    case 'ela': {
      const { prob, atk_scale } = talent(1);
      return hit((1 - prob) * physical(base) + prob * physical(base * atk_scale));
    }
    // One loaded round without a preceding pause, skill or Sandbeast.
    // Ray gains her first layer before the strike (https://prts.wiki/w/莱伊).
    // Reloads preclude an uninterrupted rate in the baseline.
    case 'coldst': case 'ray': case 'snhunt': {
      const shot = fields(op.trait.candidates.at(-1)!).atk_scale;
      return { damage: physical(base * shot * (id === 'ray' ? 1 + talent(1).atk : 1)) };
    }
    case 'cairn': return { injury: base * talent().ep_damage_ratio, damage: 0 };
    case 'chen': return hit(2 * physical(base * (1 + talent(1).atk)));
    case 'angel': return hit(physical(base * (1 + talent(1).atk)), talent().attack_speed);
    case 'graceb': case 'melan': case 'skadi': return hit(physical(base * (1 + talent().atk)));
    case 'ifrit': return hit(base * (1 - .2 * (1 + talent().magic_resistance)));
    case 'logos': return hit((base + talent(1).atk_addition + talent().prob * (base * talent().atk_scale + talent(1).atk_addition)) * (1 - (20 + talent(1).magic_resistance) / 100));
    case 'phonor': return { ...hit(base * .8 * talent().damage_scale), injury: talent()['attack@dark_damage_value'] };
    case 'oxi': return { ...hit(base * .8), injury: base * .8 * talent().ep_damage_ratio };
    case 'thumpy': return { ...hit(physical(base)), injury: base * talent()['ep_damage_ratio[trigger]'] };
    case 'phatm2': return { ...hit(base * .8), injury: base * talent()['attack@ep_damage_ratio'] };
    case 'threye': return hit(base * .8 * (1 + talent(1).atk), talent(1).attack_speed);
    case 'cello': return { injury: base * talent().ep_damage_ratio * talent(1).ep_damage_scale, damage: 0 };
    case 'vvana': return hit(base * .8 * (1 + talent().damage_scale_m * talent().super_scale));
    case 'yu': return { damage: base * talent()['yu_t_1[enemy].atk_scale'] * .8,
      injury: base * talent()['yu_t_1[enemy].ep_damage_ratio'] };
    case 'lumen': case 'plosis': case 'susuro': return heal();
    case 'agoat2': return heal(base * talent().heal_scale * talent().max_stack_cnt);
    case 'monstr': return heal(0, talent(1).attack_speed);
    case 'flower': return heal(base * talent().atk_to_hp_recovery_ratio);
    case 'skadi2': return { hps: base * (1 + talent(1)['skadi2_t_2[atk][1].atk']) * fields(op.trait.candidates.at(-1)!)['attack@atk_to_hp_recovery_ratio'] };
  }
}
