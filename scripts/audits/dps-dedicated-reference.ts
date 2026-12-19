import type { Character, Level, Reference } from './audit-dps';

// Baseline actions of the dedicated profiles. The raw character/skill
// blackboards are the only inputs. Compare the selected source (e.g. one
// summon or trap) against one Boss at 400 DEF, 20 RES, no elemental burst,
// zero injury resistance and no equipment, external buffs or initial stacks.
export function dedicatedReference(id: string, op: Character, slot: number, level: Level,
  base: number, characters: Record<string, Character>): Reference | undefined {
  const fields = (row: Pick<Level, 'blackboard'>): Record<string, number> =>
    Object.fromEntries(row.blackboard.map(({ key, value }) => [key, value]));
  const talent = (n = 0) => fields(op.talents[n].candidates.filter(c => !c.requiredPotentialRank).at(-1)!);
  const stats = (actor: Character) => actor.phases.at(-1)!.attributesKeyFrames.at(-1)!.data;
  const v = fields(level);
  const atk = base * (1 + (v.atk ?? 0));
  const phys = (raw: number, change = 0) => Math.max(.05 * raw, raw - 400 * (1 + change));
  const arts = (raw: number) => raw * .8;
  const clock = (bat: number, aspd = 0) => Math.round(bat * 3000 / (100 + aspd) + 1e-9) / 30;
  const interval = (extraSpeed = 0) =>
    clock(stats(op).baseAttackTime + (v.base_attack_time ?? 0), (v.attack_speed ?? 0) + extraSpeed);
  const event = (damage: number, injury = 0) => ({ damage, injury });
  const action = (damage: number, seconds = interval(), injury = 0) => ({ ...event(damage, injury), dps: damage / seconds });
  const atkRatio = v['attack@ep_damage_ratio'];
  const targetRatio = v.ep_damage_ratio;
  const hit = v['attack@atk_scale'];
  switch (id + ':' + slot) {
    // Ordinary strikes, skill volleys and single activations.
    case 'amiya:1': case 'blaze2:3': case 'kaitou:2': case 'nymph:3':
    case 'warmy:2': case 'hsgma2:1': return action(arts(atk));
    case 'amiya:3': return action(atk);
    case 'hsgma2:3': return action(2 * arts(atk));
    case 'qiubai:3': return action(arts(atk), clock(stats(op).baseAttackTime, v.attack_speed * v.max_stack_cnt));
    case 'mlyss:1': case 'thorns:1': case 'ulpia:3': return action(phys(atk));
    case 'melan:1': case 'skadi:2': return action(phys(atk + base * talent().atk));
    case 'phatom:2': return event(phys(base * (1 + v.times * v.atk)));
    case 'phatom:3': case 'svash2:2': return event(phys(base * v.atk_scale));
    case 'angel:1': case 'angel:2': {
      const self = base * (1 + talent(1).atk);
      return slot === 1 ? event(v.times * phys(self * v.atk_scale))
        : action(v['attack@times'] * phys(self * hit), interval(talent().attack_speed));
    }
    case 'chen:1': case 'chen:2': case 'chen:3': {
      const raw = base * (1 + talent(1).atk) * v.atk_scale;
      return event((v.times ?? 1) * phys(raw) + (slot === 2 ? arts(raw) : 0));
    }
    case 'ifrit:1': return action(atk * (1 - .2 * (1 + talent().magic_resistance)));
    case 'logos:3': {
      const curse = talent(1);
      return action((atk + curse.atk_addition + talent().prob * (atk * talent().atk_scale + curse.atk_addition)) * (1 - (20 + curse.magic_resistance) / 100));
    }
    case 'vvana:3': return action(2 * arts(atk) * (1 + talent().damage_scale_m * talent().super_scale));
    case 'skadi2:3': return action(base * (1 + talent(1)['skadi2_t_2[atk][1].atk']) * v.atk_scale, 1);

    // Device effects resolve separately from the owner's actions. Ela's mine
    // applies control or Fragile only. A zero here asserts no direct trap hit.
    case 'ela:1': case 'ela:2': return event(0);
    // S3 selects Ela's own ammunition. Without a detonated mine her
    // second talent is probabilistic, and no Fragile applies.
    case 'ela:3': {
      const { prob, atk_scale } = talent(1);
      return action((1 - prob) * phys(atk) + prob * phys(atk * atk_scale));
    }
    case 'robin:1': case 'robin:2': case 'doroth:2': case 'rfrost:1':
    case 'wulfen:1': return event(phys(base * v.atk_scale));
    case 'rfrost:2': return event(phys(base * v.trap_atk_scale));
    case 'doroth:1': case 'wulfen:2': return event((id === 'wulfen' ? 2 : 1) * phys(base * v.atk_scale, v.def));
    case 'doroth:3': case 'ebnhlz:2': case 'otter:2': return event(arts(base * v.atk_scale));
    case 'deepcl:1': case 'folivo:1': case 'folivo:2': case 'otter:1': {
      const unit = stats(id === 'deepcl' ? characters.token_10001_deepcl_tentac :
        id === 'folivo' ? characters.token_10010_folivo_car : characters.token_10004_otter_motter);
      return action(phys(unit.atk * (1 + (v.atk ?? 0))), clock(unit.baseAttackTime));
    }
    case 'mgllan:2': case 'mgllan:3': {
      const drone = stats(slot === 2 ? characters.token_10005_mgllan_drone2 : characters.token_10005_mgllan_drone3);
      return action(slot === 2 ? arts(drone.atk) : phys(drone.atk * (1 + v.atk)), clock(drone.baseAttackTime, v.attack_speed));
    }
    case 'ling:1': case 'lasher:1': case 'lasher:2': {
      const unit = stats(id === 'ling' ? characters.token_10020_ling_soul1 : characters.token_10036_lasher_mcbird);
      return action(arts(unit.atk * (1 + (v.atk ?? 0))), clock(unit.baseAttackTime, v.attack_speed));
    }
    case 'ling:2': return event(arts(stats(characters.token_10020_ling_soul2).atk * v.atk_scale));
    case 'ling:3': return action(arts(atk * v.atk_scale), v.interval);

    // HP damage and injury are separate outputs. Some skills scale the
    // latter from ATK, others use the damage after the target's mitigation.
    case 'bobb:1': case 'cello:1': return event(arts(base * v.atk_scale), base * targetRatio * (id === 'cello' ? talent(1).ep_damage_scale : 1));
    case 'bobb:2': return action(arts(base * hit), 1, base * atkRatio);
    case 'cairn:2': return action(arts(base * v.atk_scale), 1, base * targetRatio);
    case 'caledo:1': return event(phys(base * v.atk_scale), base * targetRatio);
    case 'caledo:2': return action(phys(atk), interval(), atk * atkRatio);
    case 'tanya:2': case 'yu:1': return event(0, base * targetRatio);
    case 'kaitou:1': case 'nymph:1': case 'warmy:1': case 'christ:1':
      return action(arts(atk), interval(), arts(atk) * atkRatio);
    case 'christ:2': return action(arts(atk * v.atk_scale), v.interval);
    case 'nymph:2': case 'mantra:1': {
      const damage = arts(base * v.atk_scale) * (id === 'nymph' ? 2 : 1);
      return event(damage, damage * targetRatio);
    }
    case 'mantra:2': return action(arts(base * hit), interval(), arts(base * hit) * atkRatio);
    case 'mantra:3': return event(atk * v.atk_scale);
    case 'philae:2': return event(arts(base * v.atk_scale), base * targetRatio);
    case 'blaze2:1': case 'blaze2:2': {
      const damage = arts(atk * v.atk_scale);
      return action(damage, v.interval ?? 1, damage * (v.element_multiplier ?? v.element_damage_scale));
    }
    case 'botany:1': return event(arts(base * (v.atk_scale + v['botany_s1_extra.atk_scale'])),
      base * (targetRatio + v['botany_s1_extra.ep_damage_ratio']));
    case 'botany:2': return action(arts(base) + phys(base * v['attack@extra_atk_scale']), interval(), base * atkRatio);
    case 'clemnt:2': return action(phys(base * v['attack@physical_atk_scale']), 1, v['attack@water_element']);
    case 'clemnt:3': return action(phys(base * hit), interval(), phys(base * hit) * atkRatio);
    case 'graceb:1': case 'graceb:2': {
      const self = base * (1 + talent().atk);
      const damage = 2 * phys(self * hit);
      return slot === 1 ? action(damage, interval(), damage * targetRatio) : event(3 * phys(self * v.atk_scale));
    }
    case 'oxi:3': {
      const damage = arts(atk * v.heatwave_atk_scale);
      return action(damage, v.normal_interval, damage * talent().ep_damage_ratio);
    }
    case 'thumpy:2': case 'thumpy:3':
      return action(phys(atk * v.atk_scale), v.interval, atk * talent()['ep_damage_ratio[trigger]']);
    case 'threye:1': case 'threye:2': {
      const self = base * (1 + talent(1).atk);
      return slot === 1 ? event(arts(self * v.atk_scale), self * targetRatio)
        : action(arts(self), interval(talent(1).attack_speed), self * atkRatio);
    }
    case 'cello:2': return action(arts(base), interval(), base * targetRatio * talent(1).ep_damage_scale);
    case 'cello:3': {
      const multiplier = 1 + (talent(1).ep_damage_scale - 1) * v.scale_delta_to_one;
      return action(0, 1, atk * talent().ep_damage_ratio * multiplier);
    }
    case 'phatm2:1': {
      // Offensive recovery. Include each ordinary attack before the next
      // empowered volley. Only attacks strictly before Bind expires qualify.
      const cost = level.spData.spCost;
      let stacks = v.times * v.ep_damage_scale;
      for (let i = 1; i <= cost; i++) stacks += i * interval() < v.unmove ? v.ep_damage_scale : 1;
      const damage = arts(base * (cost + v.times * v.atk_scale)) / (cost + 1);
      return action(damage, interval(), base * talent()['attack@ep_damage_ratio'] * stacks / (cost + 1));
    }
    case 'phatm2:2': case 'phatm2:3': return action(arts(atk), interval(), atk * talent()['attack@ep_damage_ratio']);
  }
}
