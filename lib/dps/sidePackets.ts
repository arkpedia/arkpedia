import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import type { Effect } from './effects';
import { moduleData } from './moduleData';
import { say, type ModelText } from './strings';
import { frame } from './skillCasts';
import type { ActionTiming } from './timing';

type Values = Record<string, number>;

// Pinned character_table token level-1/max ATK per promotion. The owner
// supplies level and promotion, never trust, potential ATK or owner ASPD.
export function sideAttack(b: Build, phases: [number, number][]) {
  const [start, end] = phases[b.elite];
  return Math.round(start + (end - start) * (b.level - 1) / Math.max(1, b.character.phases[b.elite].maxLevel - 1));
}

export function typewriter(b: Build, s: Values, t: Target) {
  const gear = moduleData(b);
  const atk = sideAttack(b, [[369, 506], [506, 666], [666, 866]]) +
    (gear?.tokenStats?.token_10026_bgsnow_subbow?.atk ?? 0);
  const adjacent = b.actors === 2;
  const reduction = gear?.token?.[adjacent ? 'bgsnow_token[def_down]_2.def' : 'bgsnow_token[def_down]_1.def']
    ?? (b.elite < 2 ? 0 : (b.potential >= 5 ? -.20 : -.18) - (adjacent ? .05 : 0));
  const target = { ...t, def: t.def * (1 + reduction) };
  return { target, reduction, shot: atk * (1 + (s.atk ?? 0)) * (s.atk_scale ?? 1),
    duration: gear?.token?.duration ?? (b.potential >= 5 ? 5 : 4) };
}

// An unbounded S1 has no activation total. Sample a sustained joint
// volley while Typewriter is present, with both crit branches after DEF.
export function writerVolley(b: Build, s: Values, t: Target, interval: number) {
  const { shot, target } = typewriter(b, s, t);
  return interval / 1.6 * ((1 - s.proc_chance) * mitigate(shot, 'Physical', target)
    + s.proc_chance * mitigate(shot * s.proc_scale, 'Physical', target));
}

export function sidePackets(b: Build, s: Values, t: Target, atk: number, targets: number,
  plan: ActionTiming, effects: Effect[], notes: ModelText[]) {
  if (!b.actors) return;
  if (b.operator === 'weedy' && b.skill === 3) {
    const token = sideAttack(b, [[264, 373], [373, 479], [479, 585]]);
    const raw = token * (1 + (moduleData(b)?.token?.atk ?? 0)) * s.atk_scale;
    effects.push({ type: 'Arts', label: say('packet.cannon'), condition: say('packet.cannonWhen'),
      amount: mitigate(raw, 'Arts', t), activation: { first: 0, targets } });
  }
  if (b.operator !== 'bgsnow' || b.skill === 1) return;
  const { shot, target, duration } = typewriter(b, s, t);
  const period = frame(1.6 + (s.base_attack_time ?? 0));
  // S2 launches three shots. S3 uses Typewriter's own clock and a fresh
  // 25 s deployment. Start both volleys before applying the first debuff.
  const first = Math.round(period * 4 / 30);
  const count = b.skill === 2 ? 3 : Math.ceil((Math.min(plan.duration, frame(25)) - first) / period);
  const last = first + (count - 1) * period;
  let buffs = b.skill === 2 ? 2 : 0;
  if (b.skill === 3) {
    for (let time = plan.first; time < plan.duration; time += plan.period)
      if (time > first && time < last + frame(duration)) buffs++;
  }
  const hits = mitigate(shot, 'Physical', t) + (count - 1) * mitigate(shot, 'Physical', target);
  const raw = atk * s.atk_scale;
  const gain = buffs * (mitigate(raw, 'Physical', target) - mitigate(raw, 'Physical', t));
  effects.push({ type: 'Physical', label: say('packet.writer'), condition: say('packet.writerWhen'),
    amount: hits + gain, activation: { first: 0 } });
  notes.push(say('packet.volley', { count }));
  s.skip_scope = 1;
}
