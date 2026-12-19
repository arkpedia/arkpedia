import { firstArrow } from './contactSchedules';
import { bonusAmmo, talentOptions } from './baseTalents';
import type { Build } from './calculator';
import { mitigate, resist, type Target } from './mitigation';
import { sideAttack, typewriter } from './sidePackets';
import { tokenStats } from './archiveTokens';
import type { Effect } from './effects';
import { moduleData } from './moduleData';
import { secondarySkill, secondaryTalent } from './secondaryData';
import type { secondaryText } from './secondaryText';
import { say } from './strings';

type EventKey<Key> = Key extends `extra.event.${infer Name}` ? Name : never;
type EventName = EventKey<keyof typeof secondaryText>;
type Values = Record<string, number>;

// Separate an alternative hit from a second packet. Only schedule a packet
// when its trigger is intrinsic to the selected action. Effects are per victim.
export function secondaryEffects(b: Build, base: number, atk: number, s: Values, t: Target, effective: Target) {
  const rows: Effect[] = [];
  const { operator: id, skill: slot } = b;
  const a = secondaryTalent(b, 0), z = secondaryTalent(b, 1), v = secondarySkill(b);
  function event(name: EventName, type: Effect['type'], raw: number, params?: Values, target = effective,
    activation?: Effect['activation'], final = 1) {
    if (!(raw > 0)) return; // absent talent, locked promotion, or zero DEF
    const amount = type === 'Injury' ? resist(raw, target.injuryRes) : mitigate(raw, type, target) * final;
    rows.push({ label: say(`extra.event.${name}`), type, amount, condition: say(`extra.when.${name}`, params),
      ...(activation && { activation }) });
  }
  const arts = (name: EventName, raw: number, params?: Values) => event(name, 'Arts', raw, params);
  const phys = (name: EventName, raw: number, params?: Values) => event(name, 'Physical', raw, params);
  const direct = atk * (s.atk_scale ?? 1);
  const equipment = moduleData(b);
  const trait = equipment?.trait;
  if (s.drones) {
    arts('drone', (id === 'malist' ? direct : atk) * (trait?.init_atk_scale ?? .2));
    if (id === 'rockr' && slot === 2) arts('overload', (atk + base * v.atk) * (trait?.max_atk_scale ?? 1.1) * v.scale);
    if (id === 'tmslot' && slot === 2) arts('overload', (atk + base * v.atk) * (trait?.max_atk_scale ?? 1.1));
  }
  switch (id) {
    case 'aosta':
      arts('aosta', atk * a.atk_scale * (v.talent_scale ?? 1), { duration: a.duration });
      break;
    case 'ascln':
      arts('ascln', atk * a.atk_ratio, { duration: a.debuff_duration, limit: a.max_stack_cnt });
      break;
    case 'cerber':
      if (a.max_atk_scale) arts('cerber', t.def * a.max_atk_scale,
        { count: Math.round((a.max_atk_scale - a.atk_scale) / a.delta_atk_scale) });
      break;
    case 'pianst':
      arts('pianst', atk * a.atk_scale);
      if (slot === 2 && !b.contacts) arts('czerny', direct * (1 + v.atk * v.max_stack_cnt), { count: v.max_stack_cnt });
      break;
    case 'bgsnow': {
      if (b.actors) break;
      const { target, shot, reduction } = typewriter(b, s, t);
      event('typewriter', 'Physical', shot, { percent: -Math.round(reduction * 100) }, target);
      if (slot === 1) event('typewriterCrit', 'Physical', shot * s.proc_scale, undefined, target);
      break;
    }
    case 'kazema': {
      const token = sideAttack(b, [[351, 481], [481, 633], [633, 772]]);
      // S2 summons a separate paper doll, distinct from the PUM-X
      // substitute that appears on lethal damage. https://prts.wiki/w/风丸
      arts('kazema', slot === 2 ? token * (1 + s.atk) * secondaryTalent({ ...b, stage: 0 }, 0).damage_scale
        : token * (1 + (trait?.atk ?? 0)) * a.damage_scale);
      break;
    }
    case 'vigil':
      if (slot === 3 && !b.position) {
        const wolf = tokenStats(b, { token_case: 1 }, base);
        if (wolf) {
          phys('wolf', wolf.atk);
          if ((b.actors ?? 0) > 1) rows.push({
            label: say('packet.wolfExtra'), condition: say('packet.wolfExtraWhen'), type: 'Physical',
            amount: mitigate(wolf.atk, 'Physical', { ...t, def: Math.max(0, t.def + (s.def_delta ?? 0)) }),
          });
        }
        arts('wolfArts', atk * s.followup_scale);
      }
      break;
    case 'oblvns':
      if (slot === 2 && !b.contacts) arts('organ', base * .8, { speed: v['attack@attack_speed'] });
      break;
    case 'judge':
      arts('judge', atk * z.atk_scale);
      if (slot === 1) phys('charged', atk * v['judge_s_1_enhance_checker.atk_scale']);
      break;
    case 'etlchi': arts('etlchi', a.magic_value, { duration: a.dot_duration }); break;
    case 'angel2': phys('angel2', atk * a.aoe_atk_scale, { chance: Math.round(a.prob * 100) }); break;
    case 'ebnhlz':
      arts('ebnhlz', atk * z.atk_scale);
      arts('stored', direct * (a.atk_scale ?? 1) * (v.talent_scale_multiplier ?? 1));
      break;
    case 'iris':
      if (slot === 1) arts('stored', direct * (a.atk_scale ?? 1));
      break;
    case 'gdglow': if (s.drones) arts('gdglow', atk * a['attack@atk_scale_2']); break;
    case 'lin': arts('lin', atk * a.atk_scale); break;
    case 'logos':
      if (slot === 1) arts('logos', atk * a.atk_scale + (z.atk_addition ?? 0), { chance: Math.round(a.prob * 100) });
      break;
    case 'makoto': event('makoto', 'True', base * z.atk_scale); break;
    case 'mlynar':
      event('mlynar', 'True', atk * z.atk_scale);
      if (slot === 3) event('kazimierz', 'True', atk * v.atk_scale);
      break;
    case 'morphs':
      arts('morphs', atk * z.damage_scale, { duration: z.damage_duration, period: z.interval });
      if (slot === 1) arts('carlton', direct * (1 + v.extra_atk_scale * v.max_stack_cnt), { count: v.max_stack_cnt });
      if (slot === 2) arts('nightmare', atk * v['attack@wake_atk_scale']);
      if (slot === 3) arts('splash', atk * v['attack@splash_atk_scale']);
      break;
    case 'nearl2':
      event('nearl2', 'True', base * a.atk_scale);
      if (slot === 3) event('sun', 'True', base * v.value);
      break;
    case 'snhunt':
      event('snhunt', 'Physical', atk * a.atk_scale, undefined, effective, { first: 0 });
      if (slot === 2) phys('stationary', atk * 1.2 * v.atk_scale_2);
      break;
    case 'ghost2': arts('ghost2', base * a.atk_scale); break;
    case 'oxi':
      arts('oxi', atk * z.field_atk_scale, { period: z.field_interval, duration: z.field_duration });
      if (slot === 2) {
        for (const count of [1, 5]) arts('postCounter', base * (1 + count * v.atk) * v['attack@buffed_attack_atk_scale'],
          { count, duration: v.stack_duration });
      }
      break;
    case 'thorns': {
      const factor = t.burst === 'Nervous Impairment' ? a.ep_break_multi ?? 1 : 1;
      const kind = factor > 1 ? 'Elemental' : 'Arts';
      if (slot !== 3) event('thorns', kind, a['damage[normal]'] * factor, { duration: a.duration });
      event('ranged', kind, a['damage[ranged]'] * factor, { duration: a.duration });
      break;
    }
    case 'vulpis': arts('vulpis', atk * a.atk_scale, { duration: a.interval }); break;
    case 'headb2': {
      const factor = a['attack@splash_atk_scale'] * (v.splash_atk_scale_bonus ?? 1);
      phys('headb2', atk * factor);
      if (slot === 3) phys('headb2Last', (atk + 4 * base * s.atk_step) * factor);
      break;
    }
    case 'dminon':
      arts('dminon', atk * a.atk_scale);
      arts('retreat', base * z.atk_scale);
      if (slot === 3) phys('retaliate', atk * v['attack@aoe_atk_scale'], { period: v['attack@cd'] });
      break;
    case 'tocka':
      phys('tocka', (atk + base * v.bonus_init_atk) * s.atk_scale, {
        duration: v.bonus_duration, decay: Math.round(1000 * v.bonus_atk_dec_per_sec) / 10,
      });
      arts('tockaTick', atk * z['attack@t2_magic_atk_scale'], { duration: z['attack@t2_buff_duration'] });
      break;
    case 'sbell2': arts('sbell2', atk * a.talent_magic_scale); break;
    case 'dolris': arts('dolris', atk * z.atk_scale); break;
    case 'typhon': event('typhon', 'Physical', direct * z.atk_scale, undefined, firstArrow(b, t), undefined, s.module_damage); break;
    case 'veen': {
      arts('stored', atk);
      arts('veen', z['attack@value'], { duration: z['attack@duration'], limit: z['attack@max_stack_cnt'] });
      const count = v['attack@veen_s_2_buff[stack].max_stack_cnt'];
      if (slot === 2) arts('veenStacks', atk + base * count * v['attack@veen_s_2_buff[stack].atk'],
        { count, speed: v['attack@veen_s_2_buff[stack].attack_speed'] });
      if (slot === 3) arts('veenBounce', atk * v['attack@bounce_atk_scale'], { count: v.merge_hit_cnt });
      break;
    }
    case 'yu':
      if (slot === 3) {
        arts('yu', atk * a['yu_t_1[enemy].atk_scale']);
        event('yuInjury', 'Injury', atk * a['yu_t_1[enemy].ep_damage_ratio'] * (trait?.ep_damage_scale ?? 1));
        event('wall', 'Injury', atk * v.ep_damage_ratio * (trait?.ep_damage_scale ?? 1));
      }
      break;
    case 'pasngr':
      if (z.atk) event('passenger', 'Arts', base * z.atk * (s.atk_scale ?? 1), undefined, effective, undefined, s.final_scale);
      break;
    case 'puzzle': phys('puzzle', direct * a.atk_scale); break;
    case 'halo2':
      if (slot === 2) event('halo2', 'Arts', atk * v.atk_scale_link, undefined, effective, undefined, s.final_scale);
      if (slot === 3) arts('share', 1000 * v['attack@atk_share']);
      break;
    case 'aroma':
      if (slot === 1) arts('aroma', atk * v.atk_scale_to_fly);
      else arts('landing', atk * v['attack@atk_scale_when_fly_finish']);
      break;
  }
  switch (id + ':' + slot) {
    case 'lava2:2': case 'etlchi:2': event('overlap', id === 'lava2' ? 'Arts' : 'Physical', direct); break;
    case 'firwhl:2': if (!b.contacts) phys('firwhl', atk); break;
    case 'chen3:3': {
      // https://prts.wiki/w/赤刃明霄陈 classifies the sword wave as
      // precalculated Arts damage, separate from attack-based Weakness.
      const raw = Math.max(atk * v.projectile_min_atk_scale, (b.contacts ?? 0) * 100000 * v.hp_ratio);
      arts('chen3', raw, { ratio: Math.round(v.hp_ratio * 1000) / 10 });
      break;
    }
    case 'chyue:2': if (!b.position) event('chyue', 'Physical', atk * v.atk_scale_down, undefined, effective, undefined, a.damage_scale); break;
    case 'excu2:3': {
      const count = Math.min(v['attack@max_stack_cnt'], v['attack@trigger_time'] + bonusAmmo(b, moduleData(b)));
      const powered = atk + base * count * v['attack@atk'];
      event('excu2', 'Physical', powered * v['attack@final_atk_scale'], { count }, effective,
        { first: 0, phase: 'end', targets: b.targetCount ?? 1 });
      break;
    }
    case 'phenxi:2': phys('phenxi', atk * v.atk_scale_2); break;
    case 'hbound:2': arts('heavyHit', atk * v.heavy_atk_scale, { weight: v.value }); break;
    case 'ju:2': phys('ju', atk * v.atk_scale_s2_extra); break;
    case 'lmlee:2': arts('lee', direct + atk * v.factor_atk_scale * v.max_stack_cnt,
      { count: v.max_stack_cnt, duration: v.paper_duration }); break;
    case 'narant:3': phys('narant', atk * v.atk_scale_aoe, { count: v['attack@aoe.max_target'] }); break;
    case 'pedro:1': arts('pedro', atk * v.debuff_atk_scale); break;
    case 'saga:3': phys('saga', atk); break;
    case 'swire2:3': phys('swire', atk * v.atk_scale); break;
    case 'weedy:3': event('weedy', 'True', v.value, { duration: v.duration }); break;
    case 'ethan:1': phys('ethan', atk); break;
    case 'kafka:2': arts('kafka', atk, { duration: v.duration }); break;
    case 'provs:2': arts('provs', atk); break;
    case 'lemuen:2': {
      if (b.variableMode === 1) break;
      const first = talentOptions(b, moduleData(b))?.a;
      event('lemuen', 'Physical', atk * v['attack@fin_atk_scale'], { duration: v['attack@aim_duration'] }, effective,
        undefined, (first?.damage_scale ?? 1) + (first?.damage_scale_add ?? 0));
      break;
    }
    case 'hdbell:2': phys('distance', atk * v['attack@max_atk_scale']); break;
    case 'heyak:3': arts('distance', atk * v['attack@max_atk_scale']); break;
    case 'bgsnow:3': if (!b.position) phys('pozy', atk * v['bgsnow_s_3[atk_up].atk_scale']); break;
    case 'dusk:2': arts('dusk', atk * v.damage_scale); break;
    case 'vendla:2': arts('vendla', atk * v.atk_scale); break;
  }
  return rows;
}
