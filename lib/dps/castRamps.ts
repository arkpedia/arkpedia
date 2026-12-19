import { calculate, mitigate, type Build, type Target } from './calculator';
import { moduleData } from './moduleData';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { frame, framesPerSecond as fps } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';

// Only reviewed actions go through this path. A cast may own a field without
// locking the operator out of attacks and SP recovery for its full lifetime.
// Durations and intervals use the rank's table projection. For short scripted
// combos, OnAttack cues are from the default front skeletons at the same SD
// revision as scripts/build/build-dps-timing.ts (including the .skel files
// whose events were absent from the web manifest). They estimate release,
// never projectile flight or positions. Times inside this file are 30 Hz.
export function castRamp(b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean): Ramp | undefined {
  const plan = active.timing;
  if (!plan || !b.skill || !active.available || active.custom || b.plotSummon) return;
  const key = b.operator + ':' + b.skill;
  if (key !== 'wang:1' && plan.kind !== 'cast' && plan.kind !== 'tick' && !(key === 'firwhl:2' && plan.kind === 'attack')) return;
  const skill = b.character.skills.find(s => s.slot === b.skill)!;
  const rank = skill.ranks[b.rank - 1];
  const damage = primaryOnly ? active.primaryDamage : active.damage;
  const basic = primaryOnly ? normal.primaryDamage : normal.damage;
  const targets = primaryOnly ? 1 : active.targetCount;
  const period = Math.max(1, frame(normal.attackInterval));
  const packets: NonNullable<Ramp['castPackets']> = [];
  const add = (at: number, amount: number) => packets.push({ offset: at / fps, damage: amount });
  const series = (count: number, start: number, interval: number, amount: number) => {
    for (let i = 0; i < count; i++) add(start + i * interval, amount);
  };
  // Split the calculator's already-priced volley by the mitigated weight of
  // each hit. This preserves final damage multipliers and the per-hit floor.
  const weighted = (times: number[], amounts: number[]) => {
    const sum = amounts.reduce((a, v) => a + v, 0);
    times.forEach((t, i) => add(t, sum ? damage * amounts[i] / sum : 0));
  };
  const physical = (scale: number) => mitigate(active.atk * scale, 'Physical', target);
  const next = !!(skill.eventRecovery?.nextAttack || skill.archive?.actions[b.rank - 1]?.nextAttack);
  let length = plan.duration;
  let deployment = false, once = false, extraDelay = 0;
  let ordinaryPeriod = period;

  // Passives and poison refresh on a common one-second clock. Replaying
  // the isolated action total after each normal would double count ticks.
  if (key === 'ethan:1' || key === 'ascln:1' || key === 'bluep:1') {
    const ethan = key === 'ethan:1';
    const ascalon = key === 'ascln:1';
    const values = secondaryTalent(b, 0);
    const cap = ascalon ? values.max_stack_cnt : 1;
    const tick = active.effects.find(e => 'key' in e.label && e.label.key === (ascalon ? 'extra.event.ascln' : 'effect.poison'));
    const dot = ethan ? damage : (tick?.amount ?? 0) * (ascalon ? targets : 1);
    const expiry = ethan ? length / fps : ascalon ? values.debuff_duration : values.duration ?? 3.1;
    const hit = ethan ? (active.effects.find(e => e.activation)?.amount ?? 0) * targets : basic;
    if (dot && cap && expiry) return {
      cap, persistent: true, dot, expiry: expiry + 1 / fps, ...(ethan && { fromDeployment: true }),
      action: ({ active: on, stacks }) => ({ period: frame(active.attackInterval), windup: 0, damage: on ? damage : hit,
        stacks: Math.min(cap, stacks + (ascalon && on ? rank.hits : 1)) }),
    };
    if (ethan) return;
  }

  switch (key) {
    case 'wang:1': case 'catap2:2': case 'dagda:1':
      // One selected contact. A paid re-trigger, incoming Physical hit or
      // stone activation cannot be inferred from elapsed time. Wang's
      // attack@sluggish lasts 6.5 seconds: count completed DoT intervals
      // after the trigger. Gaining stones does no damage by itself.
      if (key === 'wang:1') {
        if (!plan.period || !plan.duration) return;
        series(Math.floor(plan.duration / plan.period), plan.period, plan.period, damage);
      } else add(0, damage);
      return { cap: 0, oneCast: true, instant: true, manualTrigger: true,
        castPackets: packets,
        action: () => ({ damage: 0, stacks: 0, period: 0, windup: 0 }) };
    // Detached fields. An ordinary attack can land between two pulses.
    case 'greyy2:2': case 'hbound:1': case 'hbound:2':
    case 'thorn2:2': case 'tinman:1': case 'tinman:2':
      length = 0;
      series(plan.count, plan.first, plan.period, damage);
      break;
    case 'crosly:3':
      // skill_table attack@hit_interval=0.1. mark_duration limits
      // successive appearances against the same enemy.
      deployment = true;
      series(plan.count, plan.first, plan.period, damage / 2);
      series(plan.count, plan.first + 3, plan.period, damage / 2);
      break;
    case 'aphris:2': case 'etlchi:2': case 'talr:2': case 'firwhl:2':
    case 'bdhkgt:2': case 'kirara:2': case 'lava2:2': case 'luton:2':
    case 'dolris:2': case 'necras:2': case 'pasngr:3': case 'qanik:2':
    case 'yuki:2': case 'tachak:1': case 'texas2:3': case 'titi:2':
      deployment = key === 'texas2:3';
      series(plan.count, plan.first, plan.period, damage);
      break;
    case 'crosly:2': case 'kafka:1':
      deployment = true;
      // skill_table "duration" is a blackboard value on these deployment skills.
      length = frame(key === 'crosly:2' ? 8 : 5);
      add(length, damage);
      break;
    case 'laios:2': case 'chimes:2':
      add(length, damage);
      break;
    case 'ines:3': case 'kafka:2':
      deployment = true;
      if (key === 'kafka:2') length = frame(secondarySkill(b).duration);
      add(0, damage);
      break;
    case 'beewax:2': case 'blitz:2': case 'provs:2': case 'sleach:3':
      add(0, damage);
      break;
    case 'amiya2:2': {
      // Skill_2 has nine Arts slashes, the True finisher and a transition
      // marker at frame 92. packetTiming prices kill bonuses on hits 9/10.
      const arts = active.components.Arts;
      series(9, 18, 5, arts / 9);
      add(70, damage - arts);
      break;
    }
    case 'chen3:2': {
      // https://prts.wiki/w/赤刃明霄陈 — 0.4s between strikes; the six
      // buffed seconds start after the combo. Each retarget adds one slash.
      // As in packet.retarg, selected kills use a shared defense profile
      // and aggregate HP budget. No victim-specific kill order is inferred.
      const strikes = rank.hits + (b.contacts ?? 0);
      series(strikes, 0, 12, damage / strikes);
      extraDelay = strikes * 12;
      length += extraDelay;
      break;
    }
    case 'aigis:2': {
      // Skill_2_Begin releases the missiles before transitioning to the
      // landing. Use the transition frame for the kick (no travel time).
      const missiles = Array.from({ length: rank.hits }, (_, i) => 20 + i * 4);
      weighted([...missiles, 72], [...missiles.map(() => physical(rank.atk_scale)), physical(rank.followup_scale)]);
      length = 102;
      break;
    }
    case 'blkkgt:3': {
      // https://prts.wiki/w/锏 and d_hit_interval override the animation's
      // slower visual cadence. Skill_3_Begin 8f, Loop 95f, End hit 10f.
      const gear = moduleData(b);
      const proc = gear?.talents[0]?.atk_scale ?? (b.potential >= 3 ? 1.65 : 1.6);
      const ignore = gear?.talents[1]?.def_penetrate ?? (b.potential >= 5 ? .30 : .25);
      const hit = (scale: number) => mitigate(active.atk * scale * proc, 'Physical', { ...target, def: target.def * (1 - ignore) });
      const cuts = Array.from({ length: rank.hits }, (_, i) => 13 + 9 * i);
      weighted([...cuts, 113], [...cuts.map(() => hit(rank.atk_scale)), hit(rank.followup_scale)]);
      length = 150;
      break;
    }
    case 'yato2:2': {
      const cuts = [12,32,34,42,50,58,60,66,68,79,81,83,84,86,87,89];
      for (const at of cuts) add(at, damage / cuts.length);
      deployment = true;
      length = 103;
      break;
    }
    case 'yukari:1':
      weighted([46,55,64,101], [rank.atk_scale, rank.atk_scale, rank.atk_scale, rank.followup_scale]);
      length = 122;
      break;
    case 'headb2:3': {
      const blows = [33,84,133,182,233];
      weighted(blows, blows.map((_, i) => mitigate((active.atk + active.base * rank.atk_step * i) * rank.atk_scale, 'Physical', target)));
      length = 277;
      break;
    }
    case 'orchd2:1': {
      const power = !!b.contacts;
      if (power) weighted([23,58], [rank.hits * physical(rank.atk_scale), 5 * physical(secondarySkill(b).atk_scale_2)]);
      else add(23, damage);
      length = power ? 83 : 48;
      break;
    }
    case 'orchd2:2': {
      // Skill_2_Begin and three successive Loop clips, followed by End.
      const arrow = physical(rank.atk_scale);
      weighted([25,50,75,102], [3 * arrow, 4 * arrow, 5 * arrow, physical(rank.followup_scale)]);
      deployment = true;
      break;
    }
    case 'fuze:2':
      // https://prts.wiki/w/导火索 — first placement on Skill_2 release,
      // 0.5s between charges, 2s fuses. The last blasts outlive the cast.
      series(rank.hits, 36 + 2 * fps, 15, damage / rank.hits);
      length = 100;
      break;
    case 'marcil:3':
      // skill_table interval 0.45s. Round absolute offsets, not each gap.
      for (let i = 0; i < active.strikes; i++) add(plan.first + frame(i * .45), damage / active.strikes);
      length = plan.first + frame((active.strikes - 1) * .45);
      once = true;
      break;
    case 'lmlee:2':
      add(frame(secondarySkill(b).paper_duration), damage);
      // The passive ASPD bonus is equipped even before placing a mark.
      ordinaryPeriod = Math.max(1, Math.round(3000 * b.character.phases[b.elite].interval
        / (normal.attackSpeed + [10,10,10,15,15,15,20,20,20,30][b.rank - 1])));
      break;
    case 'iris:2':
      length = frame(7);
      add(length, damage);
      break;
    case 'ines:1': case 'qiubai:1': {
      const arts = active.components.Arts / (primaryOnly ? active.targetCount : 1);
      const bind = [1.5,1.5,1.5,2,2,2,2.5,2.5,2.5,3][b.rank - 1];
      add(0, damage - arts);
      if (key === 'qiubai:1') add(frame(bind), arts);
      else series(rank.followup_hits, fps, fps, arts / rank.followup_hits);
      break;
    }
    case 'ifrit:2': case 'liesel:2': {
      const perTick = active.components.Arts / (primaryOnly ? active.targetCount : 1)
        * rank.followup_scale / (rank.atk_scale + rank.followup_hits * rank.followup_scale);
      add(0, damage - rank.followup_hits * perTick);
      series(rank.followup_hits, fps, fps, perTick);
      break;
    }
    case 'chyue:3':
      once = true; // Only the pre-transformation cast is priced.
      add(0, damage);
      break;
    case 'melnte:2':
      // The selected falloff distances in scenarios.ts are 1, 2, 3 and 3.4 tiles.
      add(frame([1,2,3,3.4][b.contacts ?? 0] / 10), damage);
      break;
    case 'aroma:1': case 'ascln:1': case 'ash:3': case 'bibeak:1':
    case 'bluep:1': case 'brigid:1': case 'chyue:1': case 'chyue:2':
    case 'peacok:1': case 'peacok:2': case 'cutter:1': case 'blkkgt:2':
    case 'firwhl:1': case 'phenxi:2': case 'milu:2': case 'glacus:2': case 'morphs:1':
    case 'judge:1': case 'bgsnow:2': case 'oblvns:1': case 'vvana:1': case 'wisdel:1':
      // One priced contact or volley. No invented intra-volley timings.
      add(plan.first, damage);
      break;
    default: return;
  }
  for (const effect of active.effects) {
    const event = effect.activation;
    if (!event || effect.type === 'Injury') continue;
    const label = 'key' in effect.label && effect.label.key;
    // A ricochet must first hit a different enemy. Contact count alone
    // gives no evidence of a return to the primary victim.
    if (primaryOnly && label === 'packet.bounces') continue;
    let amount = effect.amount * (primaryOnly ? 1 : event.targets ?? 1);
    if (primaryOnly && label === 'contact.chain' && active.targetCount > 1) {
      const single = calculate({ ...b, targetCount: 1 }, target);
      amount = single.effects.find(e => 'key' in e.label && e.label.key === 'contact.chain')!.amount;
    }
    if (label === 'packet.killBonus') add(effect.type === 'True' ? 70 : 58, amount);
    else if (event.frames) for (const at of event.frames) add(at, amount);
    else series(event.count ?? 1, event.phase === 'end' ? length : event.first + extraDelay, event.period ?? 0, amount);
  }
  return {
    cap: 0, castPackets: packets.sort((a, z) => a.offset - z.offset),
    ...(length ? { skillDuration: length / fps } : { instant: true }),
    ...(deployment && { deploymentSkill: true }), ...(next && { replaceAttack: true }),
    ...(once && { oneCast: true }),
    persistent: true,
    action: ({ active: on }) => ({ stacks: 0, period: on ? 0 : ordinaryPeriod, windup: 0, damage: on ? 0 : basic }),
  };
}
