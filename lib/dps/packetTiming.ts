import { talentOptions } from './baseTalents';
import type { Build } from './calculator';
import { mitigate, weaknessType, type Target } from './mitigation';
import type { Effect } from './effects';
import { moduleData } from './moduleData';
import { secondarySkill, secondaryTalent } from './secondaryData';
import { frame, framesPerSecond } from './skillCasts';
import { say, type ModelText } from './strings';
import { timingFields, type ActionTiming } from './timing';

// Refresh the expiry on each application without restarting an active
// one-second clock. A lapse starts a new clock (notably Aosta S2). Equal
// frame numbers represent independent stacks ticking at the same instant.
function poisonFrames(plan: ActionTiming, duration: number, limit: number) {
  const frames: number[] = [];
  let expiry = -1, stacks = 0, tick = 0;
  for (let i = 0; i < plan.count; i++) {
    const hit = plan.first + i * plan.period;
    if (hit > expiry) {
      stacks = 0;
      tick = hit + framesPerSecond;
    }
    expiry = hit + frame(duration);
    stacks = Math.min(stacks + 1, limit);
    const next = Math.min(hit + plan.period, plan.duration - 1, expiry);
    for (; tick <= next; tick += framesPerSecond)
      for (let n = 0; n < stacks; n++) frames.push(tick);
  }
  return frames;
}

// The displayed main hit can be a blast or a field pulse. Price each
// concurrent attack on its own clock, without multiplying it by the pulse
// count, or by the number of enemies hit by the blast.
export function schedulePackets(
  b: Build, plan: ActionTiming, base: number, atk: number, speed: number, interval: number,
  s: Record<string, number>, effects: Effect[], target: Target, targets: number, notes: ModelText[],
) {
  const key = b.operator + ':' + b.skill;
  // A cast with several phases must keep its unit when an optional phase
  // is out of range. This also keeps Auto stable between position choices.
  if (plan.kind === 'cast') {
    if (key === 'huang:3' || key === 'pianst:2') plan.mainBasis = say('packet.finisher');
    if (key === 'amiya2:2' || key === 'chen3:2') plan.mainBasis = say('packet.openingCombo');
    if (['beewax:2', 'kafka:2', 'provs:2', 'blitz:2', 'ines:3'].includes(key))
      plan.mainBasis = say('packet.opening');
    if (key === 'bgsnow:2' || key === 'weedy:3') plan.mainBasis = say('packet.owner');
  }
  const effect = (name: string) => effects.find(e => 'key' in e.label && e.label.key === 'extra.event.' + name);
  const swings = (type: 'Arts' | 'Physical' | 'True', amount: number, options: {
    period?: number; delay?: number; duration?: number; windup?: number; row?: Effect; group?: boolean;
  } = {}) => {
    const field = timingFields(b);
    const period = options.period ?? frame(interval);
    const duration = options.duration ?? plan.duration;
    const delay = options.delay ?? 0;
    const cue = options.windup ?? (field('length') ? field('release') / field('length') : 0);
    const first = delay + Math.min(period - 1, Math.round(period * cue));
    const count = Math.max(0, Math.ceil((duration - first) / period));
    const values = { count, seconds: Number(((duration - delay) / framesPerSecond).toFixed(2)) };
    const row = options.row ?? { type, amount, label: say('packet.swings'), condition: say('packet.duration', values) };
    row.activation = { first, period, count, targets: options.group ? targets : 1 };
    if (!options.row) effects.push(row);
    if (!options.group) notes.push(say('packet.follow', values));
    s.skip_scope = 1;
  };
  const period = (delta: number, aspd: number) => Math.max(1, Math.round(
    (b.character.phases[b.elite].interval + delta) * 3000 / Math.min(600, Math.max(10, speed + aspd)) + 1e-9,
  ));
  switch (key) {
    case 'firwhl:1': {
      const burn = effects.find(e => 'key' in e.label && e.label.key === 'effect.burnTick');
      if (burn) burn.activation = { first: framesPerSecond, period: framesPerSecond, count: s.burn_duration, targets };
      break;
    }
    case 'greyy2:2':
      notes.push(say('packet.greyy'));
      break;
    case 'glaze:2':
      if (b.position) s.skip_scope = 1;
      notes.push(say('packet.windup'));
      break;
    case 'brigid:1':
      plan.mainBasis = say('packet.opening');
      if (b.contacts) {
        effects.push({ type: 'Physical', label: say('packet.bounces'), condition: say('packet.bounceNote', { count: b.contacts }),
          amount: mitigate(atk * s.atk_scale, 'Physical', target) * (s.module_damage ?? 1),
          activation: { first: 0, count: b.contacts } });
        s.skip_scope = 1;
      }
      break;
    case 'pianst:2': {
      // https://prts.wiki/w/车尔尼 — final attack at 18.6 s, not expiry.
      const time = secondarySkill(b).interval;
      swings('Arts', mitigate(atk, 'Arts', target) + mitigate(atk * (s.swing_module ?? 0), 'Arts', target),
        { duration: frame(time) });
      notes.push(say('packet.czerny', { time }));
      break;
    }
    case 'iana:2':
      if (b.contacts) {
        const talent = secondaryTalent(b, 0);
        notes.push(say('packet.markNote', { percent: Math.round((talent.damage_scale - 1) * 100), seconds: talent['weak[limit]'] }));
      }
      break;
    case 'huang:3': {
      if (b.position) break;
      // https://prts.wiki/w/煌 — scripted cuts, independent of ASPD.
      let amount = 0;
      for (let second = 1; second <= 8; second++)
        amount += mitigate(atk - base * (s.module_scale ?? 1) * b.character.skills.find(skill => skill.slot === 3)!.ranks[b.rank - 1].atk * (1 - second / 9), 'Physical', target);
      effects.push({ label: say('packet.blaze'), type: 'Physical', amount,
        activation: { first: 30, targets }, condition: say('packet.cuts') });
      s.skip_scope = 1;
      break;
    }
    case 'amiya2:2': {
      // SD manifest char_1001_amiya2/default/front: Skill_2 then Skill_2_Loop.
      // https://prts.wiki/w/阿米娅(近卫) includes the opening in the duration.
      // amiya2_s_2[kill] caps at three. Count the latest possible
      // kills, so only prior kills buff the last True slash. With three
      // kills, the ninth (Arts) slash also has one stack.
      const kills = b.contacts ?? 0;
      const bonus = [.2, .2, .2, .2, .2, .2, .25, .3, .35, .4][b.rank - 1];
      const step = base * bonus * (s.module_scale ?? 1);
      const condition = say('packet.slashStacks', { kills, percent: Math.round(bonus * 100) });
      if (kills >= 3) effects.push({ type: 'Arts', label: say('packet.killBonus'), condition,
        amount: mitigate(step * s.atk_scale, 'Arts', target), activation: { first: 0 } });
      if (kills >= 2) effects.push({ type: 'True', label: say('packet.killBonus'), condition,
        amount: step * (kills - 1) * s.followup_scale, activation: { first: 0 } });
      swings('True', atk + step * kills, { delay: 92, windup: 13 / 38 });
      notes.push(kills ? condition : say('packet.amiya'));
      break;
    }
    case 'chen3:2': {
      const raw = atk + base * secondarySkill(b)['chen3_s2[respawn_buff].atk'];
      const type = weaknessType(raw, target);
      swings(type, mitigate(raw, type, target));
      notes.push(say('packet.slashes'));
      break;
    }
    case 'chen3:3': {
      const wave = effect('chen3');
      if (wave && !b.position) {
        wave.activation = { first: 0, targets };
        notes.push(say(b.contacts ? 'packet.waveHit' : 'packet.minimum'));
        s.skip_scope = 1;
      }
      break;
    }
    case 'ines:3': {
      const steal = talentOptions(b, moduleData(b))?.a.steal_atk ?? 0;
      swings('Physical', mitigate(atk + (b.moduleTalentActive ? 0 : steal * targets), 'Physical', target));
      notes.push(say('packet.ines'));
      break;
    }
    case 'ethan:1': {
      const hit = effect('ethan');
      if (hit) {
        hit.activation = { first: 0, targets };
        notes.push(say('packet.isolated'));
        s.skip_scope = 1;
      }
      break;
    }
    case 'vigil:3': {
      const first = effect('wolf');
      const bonus = effect('wolfArts');
      if (!b.actors || !first || !bonus) break;
      // A ready pack keeps its own 1.25 s clock. As on S1/2, only
      // the lead hit has the talent's flat DEF penetration.
      const period = frame(1.25);
      const count = Math.ceil(plan.duration / period);
      const extra = effects.find(e => 'key' in e.label && e.label.key === 'packet.wolfExtra');
      first.activation = { first: 0, count, period };
      if (extra) extra.activation = { first: 0, count: count * (b.actors - 1) };
      bonus.activation = { first: 0, count: count * b.actors };
      notes.push(say('packet.wolf', { count: b.actors }));
      s.skip_scope = 1;
      break;
    }
    case 'etlchi:2': case 'lava2:2': {
      const field = effect('overlap');
      if (field && b.contacts) {
        field.activation = { first: plan.first, count: plan.count, period: plan.period, targets };
        notes.push(say('packet.overlap'));
        s.skip_scope = 1;
      }
      break;
    }
    case 'beewax:2':
      swings('Arts', mitigate(atk, 'Arts', target), { group: true });
      notes.push(say('packet.arts'));
      break;
    case 'kafka:2':
      if (!b.position) swings('Arts', mitigate(atk, 'Arts', target), {
        duration: plan.duration = frame(secondarySkill(b).duration), row: effect('kafka'),
      });
      break;
    case 'provs:2':
      swings('Arts', mitigate(atk, 'Arts', target), {
        period: period(secondarySkill(b).base_attack_time, 0), row: effect('provs'),
      });
      break;
    case 'blitz:2': {
      const talent = talentOptions(b, moduleData(b))?.a;
      const v = secondarySkill(b);
      const scale = talent && !b.position ? talent.atk_scale * v.talent_scale : 1;
      swings('Physical', mitigate(atk / (s.module_scale ?? 1) * scale, 'Physical', target),
        { period: period(0, v.attack_speed) });
      if (!b.position) notes.push(say('packet.stunned'));
      break;
    }
    case 'texas2:3':
      if (!b.position) {
        swings('Physical', mitigate(atk, 'Physical', target));
        notes.push(say('packet.rain'));
      }
      break;
    case 'tachak:1':
      if (!b.position) {
        const def = secondarySkill(b).def_penetrate_fixed;
        swings('Physical', 2 * mitigate(atk, 'Physical', { ...target, def: Math.max(0, target.def - def) }));
        notes.push(say('packet.tachak', { def }));
      }
      break;
    case 'aosta:1': case 'aosta:2': case 'ascln:1': case 'ascln:2': case 'ascln:3': {
      const row = effect(b.operator);
      if (!row || b.operator === 'aosta' && b.contacts) break;
      const a = secondaryTalent(b, 0);
      if (key === 'ascln:1') {
        const stacks = Math.min(s.hits, a.max_stack_cnt);
        const frames = Array.from({ length: a.debuff_duration * stacks }, (_, n) => 30 * (1 + Math.floor(n / stacks)));
        row.activation = { first: 30, frames, count: frames.length, targets };
        notes.push(say('packet.isolated'));
        break;
      }
      const frames = poisonFrames(plan, a.debuff_duration ?? a.duration, a.max_stack_cnt ?? 1);
      if (frames.length) {
        row.activation = { first: frames[0], count: frames.length, frames, targets };
        notes.push(say('packet.poison', { count: frames.length }));
        if (b.operator === 'aosta') notes.push(say('packet.bleed'));
      }
      break;
    }
  }
}
