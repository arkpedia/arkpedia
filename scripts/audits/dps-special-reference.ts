import type { Character, Level, Reference } from './audit-dps';

// One enemy, 400 DEF, no modules or potentials. Compare both a full action
// and its active rate. Multi-hit actions pay DEF separately on each packet.
export function specialReference(id: string, op: Character, slot: number, level: Level,
  base: number, characters: Record<string, Character>): Reference | undefined {
  const fields = (row: Pick<Level, 'blackboard'>): Record<string, number> =>
    Object.fromEntries(row.blackboard.map(({ key, value }) => [key, value]));
  const talent = (n = 0) => fields(op.talents[n].candidates.filter(c => !c.requiredPotentialRank).at(-1)!);
  const trait = () => fields(op.trait.candidates.at(-1)!);
  const end = (actor: Character) => actor.phases.at(-1)!.attributesKeyFrames.at(-1)!.data;
  const v = fields(level);
  const atk = base * (1 + (v.atk ?? 0));
  const boosted = (n = 0) => atk + base * talent(n).atk;
  const scale = v['attack@atk_scale'];
  const interval = end(op).baseAttackTime;
  const phys = (raw: number, defense = 400) => Math.max(.05 * raw, raw - Math.max(0, defense));
  const proc = (raw: number, odds = talent().prob, factor = talent().atk_scale) =>
    phys(raw) * (1 - odds) + phys(raw * factor) * odds;
  const action = (damage: number, seconds = interval + (v.base_attack_time ?? 0), speed = v.attack_speed ?? 0) =>
    ({ damage, dps: 30 * damage / Math.round(seconds * 3000 / (100 + speed) + 1e-9) });
  switch (id + ':' + slot) {
    // Flat bonuses and normal attacks. The selected window is before ramp,
    // additional stacks, a repeat activation, special row or low-HP bonus.
    case 'alanna:2': case 'bena:2': case 'huang:2': case 'catap:1':
    case 'chilc:2':
    case 'crosly:1': case 'etlchi:3': case 'ethan:2': case 'fartth:3':
    case 'flameb:2': case 'fuze:1': case 'iana:2': case 'ines:2':
    case 'inside:2': case 'strong:1': case 'jesca2:1': case 'jesca2:2': case 'jesca2:3':
    case 'ju:2': case 'kazema:2': case 'kichi:2': case 'lmlee:1':
    case 'lmlee:3': case 'lemuen:2': case 'lunacu:2': case 'lolxh:1': case 'lolxh:2':
    case 'mantic:2': case 'mitm:2': case 'nothin:2': case 'mlyss:3':
    case 'nasti:1': case 'odda:2': case 'judge:3': case 'buildr:2':
    case 'red:1': case 'roland:2': case 'saga:3': case 'rmixer:2': case 'wintim:2':
    case 'ironmn:2': case 'ironmn:3': case 'surfer:2':
    case 'tippi:1': case 'clour:2': case 'branch:2': case 'vulpis:3': case 'windft:2':
    case 'yu:3': case 'headbr:2': case 'dminon:1': case 'dminon:3': return action(phys(atk));
    case 'thumpy:1': return { ...action(phys(atk)), injury: atk * talent()['ep_damage_ratio[trigger]'] };
    case 'akafyu:1': case 'helage:2': case 'lessng:2': case 'swire2:3': return action(2 * phys(atk));
    case 'tippi:2': return action(3 * phys(atk));
    case 'cathy:1': return action(phys(base * (1 + v.s1_atk)));
    case 'hadiya:1': return action(phys(base * (1 + v['extra.atk'] + 2 * talent().atk)));
    case 'hadiya:2': return action(phys(atk + 2 * base * talent().atk));
    case 'morgan:2': return action(phys(atk * (1 + talent().min_atk * v['morgan_s_2.hp_ratio'] / (1 - talent().min_hp_ratio)) * scale));
    case 'humus:2': return action(phys(base * (1 + v['humus_s_2[peak_2].peak_performance.atk'])));
    case 'laios:1': return action(phys(base * (1 + v['peak_performance.atk'])));
    case 'lessng:3': return action(phys(base * v['lessng_s3[atk_scale].atk_scale']));
    case 'nian:3': return action(phys(base * (1 + v['nian_s_3[self].atk'])));
    case 'pinecn:2': return action(phys(base * (1 + v['pinecn_s_2[a].atk'])));
    case 'bgsnow:3': return action(phys(base * v.atk_scale));
    case 'totter:2': return action(phys(base * v['attack@s2c.atk_scale']));
    case 'svash2:3': return action(phys(base * v.bird_atk_scale));
    case 'demetr:2': case 'phenxi:3': case 'inside:1':
    case 'lemuen:1': case 'morgan:1': case 'narant:1': case 'sesa:2':
    case 'skybx:2': case 'ironmn:1': case 'tocka:3': return action(phys(atk * scale));
    case 'aprot2:1': case 'aprot2:2': {
      const period = slot === 1 ? interval * (1 + v.base_attack_time) : interval;
      const dt = Math.round(period * 30);
      const debuff = talent(1);
      const raw = slot === 1 ? base : base * scale * v['attack@times'];
      let count = 0, total = 0;
      for (let frame = 0; frame < level.duration * 30; frame += dt) {
        const checks = Math.min(++count, Math.ceil(debuff.duration * 30 / dt));
        const active = 1 - (1 - debuff.prob) ** checks;
        total += raw * (.8 - .2 * debuff.magic_resistance * active);
      }
      return action(total / count, period);
    }
    case 'mcnist:1': return action(phys(base * scale) * v['attack@times']);
    case 'narant:2': return action(phys(base * scale) + phys(base * v['attack@atk_scale_comeback']));
    case 'narant:3': return action(phys(base * scale) * v.cnt);
    case 'brigid:2': return action(phys(atk) + phys(atk * v['attack@cut_scale']) * v['attack@cut_duration'] / v['attack@interval']);
    case 'ghost2:3': return action(phys(atk) + phys(atk * v['attack@atk_scale_ex']));
    case 'amoris:1': case 'amoris:2': {
      const heavy = phys(boosted(1) * v['attack@atk_scale_heavy']);
      const light = phys(boosted(1) * v['attack@atk_scale_light']);
      const sequence = slot === 1 ? [heavy, light, light] : [heavy, light, light, light, heavy, light, light, light];
      const frames: number[] = [];
      let count = 0, sum = 0;
      for (let f = 0; f < 30 * level.duration; f += Math.round(30 * interval)) {
        count++;
        for (const normal of sequence) {
          frames.push(f);
          const active = frames.filter(x => f - x < talent()['weak[limit]'] * 30).length;
          const miss = (1 - talent().prob) ** active;
          sum += normal * (miss + (1 - miss) * talent().damage_scale);
        }
      }
      return action(sum / count);
    }

    // Attack cadence. Raw base_attack_time is a scale on these particular
    // skills, a duration delta on the ordinary cases above.
    case 'flamtl:3': return action(phys(atk), interval * v.base_attack_time);
    case 'glady:2': return action(phys(base * scale), interval * (1 + v.base_attack_time));
    case 'mudrok:3': case 'aosta:2': case 'brownb:2': case 'crow:2': case 'weedy:2':
      return action(phys(atk), interval * (1 + v.base_attack_time));
    case 'aurora:2': return action(phys(atk * v.atk_scale), interval * (1 + v.base_attack_time));
    case 'kichi:1': return action(phys(base));
    case 'cuttle:2': case 'ctable:2': return action(phys(atk), interval, (v.attack_speed ?? 0) + talent().attack_speed);
    case 'ascln:2': return action(phys(atk), interval, talent(1).attack_speed);
    case 'sophia:2': return action(phys(atk), interval, talent().attack_speed * v.talent_scale);
    case 'akafyu:2': case 'zuole:2':
      return action(phys(atk), interval, talent().min_attack_speed * v.hp_ratio / (1 - talent().min_hp_ratio));
    case 'dminon:2': return action(phys(atk), interval, 0);

    // Promotion bonuses, branch multipliers, and targets with particular
    // conditions. Damage scales apply after DEF, ATK scales before DEF.
    case 'aigis:1': return action(phys(atk) * talent(1).damage_scale);
    case 'talr:1': case 'flint:2': return action(phys(atk) * talent().damage_scale);
    case 'spikes:1': return action(2 * phys(atk * scale * trait().atk_scale));
    case 'bryota:2': case 'doberm:2': case 'alga:2': case 'swire:2':
    case 'whitew:1': case 'qiubai:2': return action(phys(atk * trait().atk_scale));
    case 'leto:1': case 'leto:2':
      return action(phys(atk * trait().atk_scale), interval, talent().attack_speed + (v.attack_speed ?? 0));
    case 'frostl:2': return action(phys(base * trait().atk_scale), interval + talent().base_attack_time);
    case 'oblvns:2': return action(phys(base * (1 + v['attack@atk']) * trait().atk_scale), interval, talent(1).attack_speed);
    case 'pallas:2': case 'pallas:3': {
      const vigor = Math.max(talent()['peak_performance.atk'], v['attack@peak_performance.atk'] ?? 0);
      return action(phys((atk + base * vigor) * trait().atk_scale));
    }
    case 'gvial2:2': case 'gvial2:3': case 'hdbell:2': case 'skadi:1': case 'skadi:3':
      return action(phys(boosted()));
    case 'pepe:2': case 'pepe:3': case 'poca:2': return action(phys(boosted(1)));
    case 'headb2:2': return action(phys(atk + base * talent(1).atk * talent(1).scale_bonus));
    case 'mm:2': return action(phys(boosted()), undefined, talent().attack_speed);
    case 'hodrer:2': return action(phys(atk * talent().atk_scale_2));
    case 'siege:3': return action(phys(boosted() * scale));
    case 'bena:1': return action(phys(atk, 400 * (1 - v.def_penetrate)));
    case 'nearl2:1': case 'nearl2:2': return action(phys(atk, 400 * (1 - talent(1).def_penetrate)));
    case 'excu:2': return action(2 * phys(atk, 400 - talent().def_penetrate_fixed));
    case 'excu2:1': case 'excu2:2': return action(phys(atk, 400 - (v.def_penetrate_fixed ?? 0)) * (1 + talent().prob));
    case 'toddi:1': return action(phys(base * scale, 400 * (1 + v.def)));
    case 'toddi:2': return action(phys(base * scale) + phys(base * v['attack@splash_atk_scale']), interval * (1 + v.base_attack_time));
    case 'typhon:2': case 'typhon:3': {
      const def = 400 * (1 - talent().def_penetrate * talent().max_stack_cnt);
      return slot === 2 ? action(2 * phys(atk, def)) : action(v['attack@s3_max_hit_num'] * phys(atk * v['attack@s3_atk_scale'], def));
    }

    // Probability-weight each hit after applying the individual damage floor.
    case 'demetr:3': {
      const prefix = 'attack@demetr_s3[bonus].';
      return action(proc(base * (1 + v[prefix + 'atk']), v[prefix + 'prob'], v[prefix + 'prob_atk_scale']),
        interval, v[prefix + 'attack_speed']);
    }
    case 'caper:2': return action(v.cnt * proc(atk));
    case 'closur:2': return action(phys(boosted(1)));
    case 'closur:3': return action(phys(boosted(1) * scale));
    case 'dagda:2': return action(2 * proc(atk, v['talent@prob']));
    case 'rfalcn:2': return action(proc(atk, talent().prob * v['talent@prob_scaler']));
    case 'kroos2:2': return action(2 * proc(base));
    case 'f12yin:3': return action(2 * proc(atk, v['talent@prob']), interval * (1 + v.base_attack_time));
    case 'prove:1': return action(proc(base));
    case 'quartz:2': return action(phys(boosted() * v['attack@s2_atk_scale']));
    case 'shwaz:2': case 'shwaz:3': {
      // Probability mass by remaining debuff frames before the next shot.
      const dt = Math.round((interval + (v.base_attack_time ?? 0)) * 30);
      const reduction = 400 * (1 + talent().def), p = v['talent@prob'];
      let count = 0, total = 0, active = [1];
      for (let f = Math.round(dt / 55); f < level.duration * 30; f += dt) {
        total += p * phys(atk * talent().atk_scale, reduction);
        const fresh = active[0] ?? 0;
        total += (1 - p) * (fresh * phys(atk) + (1 - fresh) * phys(atk, reduction));
        const next = Array<number>(Math.ceil(talent().defdown_duration * 30 / dt)).fill(0);
        next[next.length - 1] = p;
        active.forEach((mass, i) => { next[Math.max(0, i - 1)] += mass * (1 - p); });
        active = next;
        count++;
      }
      return action(total / count);
    }
    case 'tachak:2': return action(2 * proc(base, v.prob, v.atk_scale), interval * (1 + v.base_attack_time));
    case 'tomimi:2': return action(proc(boosted(), v['attack@tomimi_s_2.prob'] / 3, v['attack@tomimi_s_2.atk_scale']));
    case 'waaifu:1': return action(proc(base * (1 + v['waaifu_s_1[self].atk'])));
    case 'spuria:2': return action(phys(atk) + talent().prob / 3 * phys(atk, 400 * (1 - talent().def_penetrate)));

    // Full Liberator charge, single enemy, including only the direct hits.
    case 'mlynar:1': case 'mlynar:2':
      return action(slot * phys(base * (1 + trait().atk) * talent().atk_scale_base * scale));
    case 'takila:1': case 'takila:2': return action(phys(base * (1 + trait().atk) * scale));
    case 'wscoot:1': case 'wscoot:2': {
      const full = base * (1 + trait().atk);
      return action(phys(full * (scale ?? 1)) + phys(full * talent().atk_scale));
    }

    // Ground target within the shockwave area. The conditional blast and
    // repeated aftershocks do not share a single defense subtraction.
    case 'greyy2:1': return action(phys(atk) + phys(atk * trait()['attack@append_atk_scale']));
    case 'rosmon:2': case 'rosmon:3': {
      const raw = boosted(1);
      const def = 400 - talent().def_penetrate_fixed;
      const splash = phys(raw * trait()['attack@append_atk_scale'], def);
      return action(phys(raw, def) + splash * (1 + (v.add_times ?? 0)), interval * (1 + v.base_attack_time));
    }
    case 'wisdel:2': case 'wisdel:3': {
      const shell = atk * talent()['attack@main_atk_scale'] * (v['attack@atk_scale_3'] ?? 1);
      const blast = phys(atk * talent()['attack@bomb_atk_scale']);
      return action(phys(shell) + phys(shell * trait()['attack@append_atk_scale']) + blast * (v['attack@prob'] ?? talent()['attack@prob']));
    }

    // Use the token's own keyframe and clock, independent of the operator.
    case 'bstalk:2': {
      const crab = end(characters.token_10014_bstalk_crab);
      return action(phys(crab.atk * (1 + v['attack@atk'])), crab.baseAttackTime);
    }
    case 'vigil:1': {
      const wolf = end(characters.token_10028_vigil_wolf);
      return action(phys(wolf.atk, 400 - talent(1).def_penetrate_fixed) + 2 * phys(wolf.atk), wolf.baseAttackTime);
    }
    case 'radian:1': case 'radian:2': {
      const tower = end(slot === 1 ? characters.token_10051_radian_tower1 : characters.token_10052_radian_tower2);
      return action(phys(tower.atk * (1 + (v.atk ?? 0)) + atk * talent(1).atk), tower.baseAttackTime);
    }
  }
}
