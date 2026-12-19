import type { Build } from './calculator';
import type { Effect } from './effects';
import { healingAllyHp, recoveryStat, selfHp, type HealingOutput } from './healing';
import { aakDrain, recoverySkill, recoveryTalent } from './healingExtrasData';
import { aakChance } from './randomProcs';
import { moduleData } from './moduleData';
import { say, type ModelKey, type ModelText } from './strings';

export type RecoveryEffect = {
  kind: 'self' | 'ally' | 'barrier' | 'artsBarrier' | 'drain' | 'regeneration' | 'elemental' | 'conditional' | 'ammo';
  amount: number;
  note: ModelText;
};
const round = (n: number) => Number(n.toFixed(2));
const pct = (fraction: number) => Math.round(100 * fraction);
const regen = 'hp_recovery_per_sec_by_max_hp_ratio';

// Conditional amounts, other recipients and HP costs are deliberately separate
// from the gross HP restored by the selected action. In particular an event
// cannot be converted to HPS without the encounter's trigger frequency.
export function healingExtras(b: Build, skill: Record<string, number>, atk: number, base: number,
  healing: HealingOutput | null, effects: Effect[], speed: number): RecoveryEffect[] {
  const rows: RecoveryEffect[] = [];
  const add = (kind: RecoveryEffect['kind'], label: ModelKey, amount: number, params?: Record<string, number>) => {
    if (Number.isFinite(amount) && amount > 0)
      rows.push({ kind, amount, note: say(label, { amount: round(amount), ...params }) });
  };
  const gear = moduleData(b);
  const { operator: id, skill: slot } = b;
  if (id === 'ray' && slot === 2 && b.contacts)
    add('ammo', 'contact.rounds', Math.min(4 + 2 * b.elite, b.contacts));
  const v = recoverySkill(b);
  const a = recoveryTalent(b, 0), z = recoveryTalent(b, 1);
  const hp = selfHp(b, skill), ally = healingAllyHp(b);
  const heal = healing?.direct?.amount ?? healing?.cast?.amount ?? 0;
  const aura = healing?.regeneration ?? 0;
  const effect = (name: ModelKey) => effects.find(e => 'key' in e.label && e.label.key === name)?.amount ?? 0;
  const key = id + ':' + slot;
  const bladeRecovery = gear?.trait.value ?? [30, 50, 70][b.elite];
  switch (key) {
    case 'kazema:2': add('drain', 'recovery.cost', hp * .5, { percent: 50 }); break;
    case 'mcnist:2': {
      const device = b.elite === 2 ? [2800, 3500] : [2181, 2660];
      const value = Math.round(device[0] + (device[1] - device[0]) * (b.level - 1) / (b.character.phases[b.elite].maxLevel - 1));
      add('barrier', 'companion.barriers', hp * .1, { device: round(value * .1) });
      break;
    }
    case 'mortis:2': {
      // Self RES is zero at every promotion. Damage prevented by her
      // talent becomes Necrosis at the selected promotion's conversion.
      const prevented = v.value * (a.damage_resistance ?? 0);
      add('drain', 'recovery.mortis', v.value - prevented, { injury: round(prevented * (a.dark_damage_mul_factor ?? 0)) });
      break;
    }
    case 'ifrit:3': case 'aprot2:2': add('drain', 'recovery.drain', hp * v.hp_ratio); break;
    case 'bena:2': case 'vrdant:2': add('drain', 'recovery.lossHit', hp * v.hp_ratio); break;
    case 'huang:3': add('drain', 'recovery.lossEnd', hp * v.hp_ratio); break;
    case 'mizuki:3': add('drain', 'recovery.mizuki', hp * v['attack@hp_ratio']); break;
    case 'morgan:1': add('drain', 'recovery.lossAttack', hp * v['attack@hp_ratio'], { percent: pct(v['attack@hp_ratio']) }); break;
    case 'morgan:2':
      add('drain', 'recovery.lossDeployment', hp * v['morgan_s_2.hp_ratio']);
      add('barrier', 'recovery.morgan', hp * v.hp_ratio, { seconds: v.shield_duration });
      break;
    case 'radian:1': add('barrier', 'recovery.raidian', hp * v.hp_ratio, { percent: pct(v.hp_ratio) }); break;
    case 'angel2:2':
      add('barrier', 'recovery.ammoShield', hp * v.shield_max_hp_ratio, { percent: pct(v.shield_max_hp_ratio), seconds: v.shield_max_duration });
      break;
    case 'judge:3': add('barrier', 'recovery.castShield', hp * v.hp_ratio); break;
    case 'akafyu:2': case 'utage:2': case 'zuole:2':
      add('drain', 'recovery.cost', hp * v.hp_ratio, { percent: pct(v.hp_ratio) });
      if (key === 'zuole:2') add('barrier', 'recovery.zuoCast', hp * v.scale, { cap: round(hp * v.max_scale) });
      break;
    case 'zuole:3':
      add('barrier', 'recovery.zuoStrike', bladeRecovery * v.shield_scale, { cap: round(hp * v.max_scale),
        seconds: v.shield_duration, times: v.times });
      break;
    case 'baslin:2': add('artsBarrier', 'recovery.bassline', atk * v['attack@scale']); break;
    case 'cgbird:2': add('artsBarrier', 'recovery.arts', atk * v.atk_scale, { duration: v.duration }); break;
    case 'shining:2': case 'tuye:1': add('barrier', 'recovery.shield', atk * v.atk_scale, { duration: v.duration }); break;
    case 'varkis:2': add('barrier', 'recovery.decaying', hp * v.max_hp_ratio, { decay: v.dynamic_dec_per_sec }); break;
    case 'flwr2:2': add('drain', 'recovery.thyme', ally * v['attack@hp_ratio'], { hp: ally, duration: v['attack@buff_duration'] }); break;
    case 'bldsk:2':
      add('drain', 'recovery.selfDrain', hp * v.hp_ratio, { duration: v.duration });
      add('drain', 'recovery.allyDrain', ally * v.hp_ratio, { duration: v.duration, hp: ally });
      break;
    case 'hodrer:3': add('drain', 'recovery.drain', v['attack@value']); break;
    case 'monstr:3': add('drain', 'recovery.drain', v.damage_per_second); break;
    case 'surtr:3': add('drain', 'recovery.surtr', (hp + v.max_hp) * v.hp_ratio, { seconds: v.duration }); break;
    case 'kalts:3': add('drain', 'recovery.monster', recoveryStat(b) * v['attack@hp_ratio']); break;
    case 'turdus:2': {
      const cost = v['turdus_s2[self_damage].hp_ratio'];
      add('drain', 'recovery.cost', hp * cost, { percent: pct(cost) });
      break;
    }
    case 'necras:3': {
      const stacks = Math.min(6, Math.max(0, Math.floor(b.servantUpgrades || 0)));
      const next = stacks === 6 ? heal : heal * (3 + .8 * (stacks + 1)) / (3 + .8 * stacks);
      add('conditional', 'recovery.necras', heal + next);
      break;
    }
    case 'reckpr:2': add('ally', 'recovery.record', v['attack@fixed_heal_value'], { duration: v['attack@buff_duration'] }); break;
    case 'tuye:2': add('ally', 'recovery.emergency', atk * v.heal_scale * (skill.module_heal ?? 1), { percent: pct(v.max_hp_ratio) }); break;
    case 'gvial2:1': add('conditional', 'recovery.gavial', heal / z.heal_scale_1 * z.heal_scale_2, { percent: pct(z.hp_ratio) }); break;
    case 'mberry:2': add('conditional', 'recovery.medicArea', pct(v.ep_damage_resistance)); break;
    case 'cetsyr:3': add('conditional', 'recovery.redistribute', v['attack@cetsyr_s_3[cal_hp_ratio].interval']); break;
    case 'titi:3': add('ally', 'recovery.wake', effect('effect.wake') * skill.heal_damage); break;
  }
  if (['haak', 'spuria', 'angel2'].includes(id)) add('drain', 'recovery.drain', hp * aakDrain);
  if (b.character.subclass === 'Reaper' && !skill.reaper && key !== 'etlchi:2')
    add('self', 'recovery.groundHit', gear?.trait.value ?? 50);
  if (b.character.subclass === 'Soloblade') {
    if (key !== 'utage:1' && key !== 'zuole:3') add('self', 'recovery.blade', bladeRecovery);
    if (gear?.trait.hp_ratio) add('self', 'recovery.revive', hp * gear.trait.hp_ratio);
  }
  switch (id) {
    case 'aglna2': add('regeneration', 'recovery.airborne', hp * z[regen], { percent: pct(z[regen]) }); break;
    case 'angel2': add('self', 'recovery.ammoSpent', hp * a.hp_ratio); break;
    case 'cathy':
      add('barrier', 'recovery.cathy', hp * a.max_shield_ratio, { seconds: a.interval, refill: round(hp * a.shield_ratio_each_trigger) });
      break;
    case 'judge':
      add('barrier', 'recovery.judge', hp * a.born_hp_ratio, { onKill: round(hp * a.kill_hp_ratio * (1 + (v.shield_scale ?? 0))),
        cap: round(hp * a.max_hp_ratio) });
      break;
    case 'mizuki': if (gear?.code === 'AMB-Y') add('self', 'recovery.mizukiKill', hp * gear.talents[0]?.hp_ratio); break;
    case 'rmixer': add('barrier', 'recovery.rmixer', hp * z.shield, { seconds: z.interval }); break;
    case 'sbell2': add('self', 'recovery.firstLethal', hp * z.hp_ratio); break;
    case 'svash2':
      add('regeneration', 'recovery.kjerag', hp * z[regen], { seconds: z.interval, boosted: round(2 * hp * z[regen]), percent: round(100 * z[regen]) });
      break;
    case 'texas2': add('self', 'recovery.firstKill', hp * a.hp_ratio); break;
    case 'thorns': add('regeneration', 'recovery.waitAttack', hp * z[regen], { seconds: z.delay }); break;
    case 'tocka': add('ally', 'recovery.tocka', atk * a.heal_scale); break;
    case 'vulpis': add('regeneration', 'recovery.undamaged', hp * z['vulpis_t_2[heal][interval].' + regen], { seconds: z.interval }); break;
    case 'yu': {
      const ownHp = hp * (1 + (v.max_hp ?? 0));
      add('regeneration', 'recovery.yu', ownHp * z[regen], { injury: round(ownHp * z.ep_heal_ratio), count: z.cnt });
      if (slot === 3 && z.cnt) add('regeneration', 'recovery.yuAlly', ally * z[regen], { injury: round(ally * z.ep_heal_ratio), hp: ally });
      break;
    }
    case 'breeze': add('conditional', 'recovery.breeze', pct(a.max_hp)); break;
    case 'shu':
      if (z.atk && !b.shuSquad) {
        add('conditional', 'recovery.shu', heal * (1 + base * z.atk / atk),
          { percent: pct(z.max_hp), speed: z.attack_speed });
      }
      break;
    case 'flameb': {
      const revived = b.moduleActive ? gear?.trait.max_hp ?? 1 : 1;
      if (gear?.code === 'DRE-Y') add('self', 'recovery.revive', hp / revived * gear.trait.max_hp);
      if (slot === 1) add('conditional', 'recovery.slayer', (hp + a.max_hp * a.max_stack_cnt * revived) * skill.heal_hp, { count: a.max_stack_cnt });
      break;
    }
    case 'reed2': {
      // S2 groups up to three balls on its first host. The owner still makes
      // ordinary attacks. Derive both from the same post-mitigation packets.
      const contact = slot === 2 ? heal / Math.min(3, skill.hits) : heal;
      if (slot === 2) add('ally', 'recovery.fireball', contact);
      add('self', 'recovery.reed', contact * z.scale);
      add('self', 'recovery.reedBurn', aura * z.scale);
      const other = effect(slot === 2 ? 'effect.reedAttack' : 'effect.cinderBlast') * skill.heal_damage;
      if (!healing?.concurrent) add('ally', slot === 2 ? 'recovery.reedAttack' : 'recovery.reedBurst', other);
      add('self', 'recovery.reflection', other * z.scale);
      break;
    }
    case 'vendla':
      add('conditional', 'recovery.vendla', heal * a.heal_scale);
      add('ally', 'recovery.retaliate', effect('extra.event.vendla') * skill.heal_damage * (a.heal_scale ?? 1));
      break;
    case 'haak':
      if (slot !== 2) {
        const amount = hp * a.hp_ratio * (z.heal_scale ?? 1);
        add('self', a.prob ? 'recovery.aak' : 'recovery.aakBase', amount,
          { chance: round(aakChance(a.prob) * 100), expected: round(amount * aakChance(a.prob)) });
      }
      add('ally', 'recovery.aakDeploy', base * z['healinrange.heal_scale']);
      break;
    case 'papyrs': add('barrier', 'recovery.shield', atk * a['attack@scale'] * (v.shield_scale_skill ?? 1),
      { duration: a['attack@shield_duration'] }); break;
    case 'rdoc': if (slot === 2 && z.dec_rate) add('barrier', 'recovery.doc', heal); break;
    case 'humus': add('barrier', 'recovery.overflow', hp * a.max_hp_ratio); break;
    case 'tuye': add('conditional', 'recovery.storage', heal * a.heal_scale_2, { delay: a.delay }); break;
    case 'nowell': add('conditional', heal ? 'recovery.status' : 'recovery.statusTick', (heal || aura) * a.heal_scale_up); break;
    case 'lumen': add('ally', 'recovery.quick', atk * z.heal_scale, { duration: z.duration }); break;
    case 'peper': add('ally', 'recovery.pepper', a.value, { percent: pct(v['talent@hp_ratio'] ?? a.hp_ratio) }); break;
    case 'turdus': add('self', 'recovery.chain', ((healing?.direct ?? healing?.cast)?.bounceAmounts?.[0] ?? 0) * a['attack@chain.atk_scale_2']); break;
    case 'chnut': add('elemental', 'recovery.ground', heal * (healing?.elemental?.ratio ?? 0) * a.ep_heal_scale); break;
    case 'mberry': add('conditional', 'recovery.medic', heal * (1 + a.atk)); break;
    case 'slent2':
      add('regeneration', 'recovery.rhine', atk * z.atk_to_hp_recovery_ratio, { percent: pct(z.hp_ratio) });
      if (gear?.extra.scale) add('barrier', 'recovery.rhineBarrier', hp * gear.extra.scale, { percent: pct(gear.extra.hp_ratio) });
      break;
    case 'kalts2': add('regeneration', 'recovery.rhodes', z.hp_recovery_per_sec,
      { duration: z.buff_duration, boosted: z.hp_recovery_per_sec * z.rhodes_bonus }); break;
    case 'cetsyr':
      if (slot !== 2) {
        add('conditional', 'recovery.particle', aura * a['attack@trait_mul'], { duration: a.talent_duration });
        add('ally', 'recovery.particleHeal', atk * a.heal_scale);
      }
      break;
    case 'highmo': add('elemental', 'recovery.reaperEp', a.value); break;
    case 'ulpia':
      if (slot === 2) add('conditional', 'recovery.ulpianLow', a.value2 * skill.triggered_heal, { percent: pct(a.hp_ratio) });
      else add('self', 'recovery.ulpian', a.value1, { low: a.value2, percent: pct(a.hp_ratio) });
      break;
    case 'mudrok': add('self', 'recovery.shatter', hp * a.hp_ratio, { seconds: a.interval }); break;
    case 'pallas':
      add('ally', 'recovery.pallas', z.value);
      add('ally', 'recovery.minos', z['pallas_e_t_2.value']);
      break;
    case 'ccheal': add('conditional', 'recovery.buff', aura * (1 + a.atk), { seconds: a.duration }); break;
    case 'reckpr':
      add('conditional', 'recovery.recordSpeed', Math.round(b.character.phases[b.elite].interval * 3000 / (speed + a.attack_speed)) / 30,
        { speed: a.attack_speed, duration: a.duration });
      break;
    case 'branch': add('self', 'recovery.healEnd', hp * a.hp_ratio); break;
    case 'yukari': add('ally', 'recovery.after', base * a.heal_scale, { count: a.max_target }); break;
    case 'aglina': add('regeneration', 'recovery.idle', z.hp_recovery_per_sec); break;
    case 'dolris': add('ally', 'recovery.uika', atk * a['attack@heal_scale'], { seconds: a['attack@heal_cd'] }); break;
    case 'aurora': add('regeneration', 'recovery.sp', hp * a[regen]); break;
    case 'beewax': add('regeneration', 'recovery.idleSelf', hp * (1 + (a.max_hp ?? 0)) * a[regen]); break;
    case 'billro': add('self', 'recovery.carn', hp * a.heal_scale, { charged: round(hp * a['billro_t_1[enhance].heal_scale']) }); break;
    case 'glady': add('regeneration', 'recovery.abyssal', hp * a[regen], { percent: round(a[regen] * 100) }); break;
    case 'saga': add('regeneration', 'recovery.saga', hp * z[regen], { percent: pct(z.hp_ratio), duration: z.duration }); break;
    case 'helage': add('regeneration', 'recovery.unblocked', z.hp_recovery_per_sec); break;
    case 'huang': add('self', 'recovery.lock', hp * a['huang_t_1[heal].hp_ratio'], { percent: pct(a.hp_ratio) }); break;
    case 'etlchi':
      add('self', 'recovery.blood', hp * z['etlchi_t_2[heal].hp_ratio'], { percent: pct(z.hp_ratio) });
      if (gear?.talents[0]?.[regen]) add('regeneration', 'recovery.steal', hp * gear.talents[0][regen]);
      break;
    case 'luton': add('self', 'recovery.luton', hp * a.hp_ratio); break;
    case 'myrtle': add('regeneration', 'recovery.vanguard', a.hp_recovery_per_sec); break;
    case 'kirara': add('conditional', 'recovery.solitary', hp * a['kirara_t_2.' + regen] * (skill.regen_talent ?? 1)); break;
    case 'vrdant': add('regeneration', 'recovery.puppet', hp * (1 + (gear?.trait.max_hp ?? 0)) * a[regen]); break;
    case 'chen3': add('self', 'recovery.chen', atk * z.heal_atk_scale_min / 100,
      { seconds: z.stack_time, high: round(atk * (z.heal_atk_scale_max - 1) / 100),
        mean: round(atk * (z.heal_atk_scale_min + z.heal_atk_scale_max - 1) / 200) }); break;
    case 'swire2': add('self', z.cost_addition ? 'recovery.swireAdd' : 'recovery.swire', hp * z.hp_ratio,
      { cost: -z.cost, extra: -(z.cost_addition ?? 0) }); break;
    case 'hsgma2': add('regeneration', 'recovery.gouka', hp * a['hsgma2_t_1[heal].' + regen],
      { seconds: a['hsgma2_t_1[heal].interval'] }); break;
  }
  return rows;
}
