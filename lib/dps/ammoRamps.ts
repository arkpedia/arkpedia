import { bonusAmmo, talentOptions } from './baseTalents';
import { capacity, hunterBasic, hunterCycle } from './branchSchedules';
import { frame, framesPerSecond } from './skillCasts';
import type { Build } from './calculator';
import { mitigate, type Target } from './mitigation';
import { moduleData } from './moduleData';
import type { Calculation, Ramp } from './timelineRamps';
import { timingFields } from './timing';

export function executorShot(b: Build, target: Target, active: Calculation, primaryOnly: boolean) {
  const a = talentOptions(b, moduleData(b))?.a;
  const field = timingFields(b);
  const rank = b.character.skills.find(s => s.slot === b.skill)!.ranks[b.rank - 1];
  const defense = { ...target, def: Math.max(0, target.def - (rank.def_ignore ?? 0)) };
  const bonus = { ...target, def: Math.max(0, defense.def - (a?.def_penetrate_fixed ?? 0)) };
  const targets = primaryOnly ? 1 : active.targetCount;
  // https://prts.wiki/w/圣约送葬人 S3. The round is spent between
  // the first and second strikes. The talent strike costs no extra ammo.
  const raw = (i: number) => active.atk + active.base * field('increment') * Math.min(i, field('cap'));
  return (i: number) => {
    const chance = a ? Math.min(1, a.prob + i * a.prob_add) : 0;
    return targets * (mitigate(raw(i), 'Physical', defense) + chance * mitigate(raw(i + 1), 'Physical', bonus));
  };
}

// https://prts.wiki/w/莱伊 and /冰酿. A Hunter carries the same magazine
// through deployment, skills, and downtime. Reloads take a fixed interval
// independent of ASPD. They neither consume an attack nor charge offensive SP.
function hunterRamp(b: Build, target: Target, normal: Calculation, active: Calculation): Ramp | undefined {
  const ray = b.operator === 'ray';
  const snow = b.operator === 'snhunt' && b.skill !== 0;
  const special = ray && b.skill === 1 || snow && b.skill === 2;
  // PRTS 雪猎. A separate Rift Cloudbeast connects 0.1 s after skill
  // activation, once per cast even when the special volley has two hits.
  const beast = snow && active.effects.find(e => 'key' in e.label && e.label.key === 'extra.event.snhunt');
  const permanent = ray && b.skill === 2;
  // A selected Sandbeast return has no timestamp in the solo scenario.
  if (permanent && b.contacts) return;
  const gear = moduleData(b);
  const talent = talentOptions(b.skill ? b : { ...b, skill: 1 }, gear);
  const cap = talent?.z?.max_stack_cnt ?? 0;
  const gain = talent?.z?.atk ?? 0;
  const initial = b.skill ? talent?.stacks?.count ?? 0 : 0;
  const size = capacity(b);
  const opening = size - (b.contacts ?? 0);
  const basic = hunterCycle({ ...b, skill: 0 });
  const skill = hunterCycle(b);
  const rank = b.character.skills.find(s => s.slot === b.skill)?.ranks[b.rank - 1];
  const multiplier = gear?.trait.atk_scale ?? 1.2;
  const field = timingFields(b);
  const activePeriod = frame(active.attackInterval);
  const windup = field('length') ? Math.min(activePeriod - 1, Math.round(activePeriod * field('release') / field('length'))) : 0;
  return {
    ...(beast && { delayed: [{ offset: .1, damage: beast.amount }] }),
    cap, initial, persistent: true, fromDeployment: !b.skill || undefined,
    skillDuration: permanent ? Infinity : active.timing?.duration ? active.timing.duration / framesPerSecond : undefined,
    initialAmmo: opening, ammoCap: size, finishChargingAttack: permanent,
    action: ({ active: on, stacks, hits, ammo = opening, lastReload }) => {
      const { reload, extra } = on ? skill : basic;
      const freeShot = on && special;
      if (snow && on && (freeShot || ammo)) return {
        period: activePeriod, windup: 0, damage: active.damage, stacks, ammo: freeShot ? ammo : ammo - 1,
      };
      // S3 fills every missing cartridge before the first attack. Later
      // reloads, including HUN-X's bonus from empty, occur only at zero.
      if (!freeShot && (!ammo || (on && ray && b.skill === 3 && !hits && ammo < size))) {
        return { stacks, damage: 0, period: reload, windup: reload, reload: true,
          ammo: Math.min(size, ammo + 1 + (ammo ? 0 : extra)) };
      }
      const next = Math.min(cap, stacks + 1);
      const actor = on ? active : normal;
      const scale = multiplier * (on ? rank?.atk_scale ?? 1 : 1);
      const pause = !ray && ((lastReload && reload >= frame(talent?.a['attack@delay'] ?? 2))
        || (on && !hits && b.moduleTalentActive));
      const raw = ray
        ? actor.atk + actor.base * gain * (next - (on ? initial : 0))
        : actor.atk / actor.moduleScale * (pause ? talent?.a.atk_scale ?? 1 : 1);
      return {
        period: on ? activePeriod : frame(normal.attackInterval), windup: on ? windup : 0,
        stacks: next, ammo: freeShot ? ammo : ammo - 1,
        damage: mitigate(raw * scale, 'Physical', target) * active.moduleDamage,
      };
    },
  };
}

// PRTS 灰烬 and 极光. The static packet assumes an already stunned or
// frozen target. In a solo activation the skill must provide the status.
export function statusShot(b: Build, target: Target, active: Calculation) {
  const ash = b.operator === 'ash';
  const flash = ash ? moduleData(b)?.talents[0] : undefined;
  const stun = frame(flash?.stun ?? (b.elite === 2 ? 4 : 3));
  const amplification = frame(flash?.scale_duration ?? 0);
  const ordinary = mitigate(active.atk, 'Physical', target) * active.moduleDamage;
  return (elapsed: number, frozen: boolean) => {
    if (!ash) return frozen ? active.damage : ordinary;
    // Fractional cast starts can leave a boundary hit a few ulps early.
    const tick = frame(elapsed);
    const shot = tick < stun ? active.damage : ordinary;
    return shot * (flash && tick < amplification ? flash.damage_scale : 1);
  };
}

// The timing table gives the last release. Include that frame in the
// half-open cast window, resolving any closing hit at the cast end.
export function magazine(ammo: number, maxAttacks: number, duration: number) {
  return { maxAttacks, ammoCap: ammo, initialAmmo: 0, onCastAmmo: () => ammo, onEndAmmo: () => 0,
    skillDuration: (duration + 1) / framesPerSecond };
}

// Only reviewed skills with no other required schedule. Like the activation
// view, assume no random ammo savings, dodge refills or manual cancellation.
// Separate events (a shield deployment, ally delivery or a Shadow attacking)
// do not automatically happen when the operator fires a round.
const magazines = new Set([
  'aglna2:3', 'angel2:1', 'angel2:2', 'angel2:3', 'aphris:3', 'ash:2', 'aurora:2', 'blaze2:3',
  'chen2:1', 'chen2:2', 'chen2:3', 'ctable:2', 'ela:3', 'fuze:1', 'horn:2', 'inside:1', 'inside:2',
  'jesca2:3', 'kalts2:2', 'lemuen:1', 'lemuen:2', 'mcnist:1', 'rdoc:1', 'skybx:2', 'toddi:2', 'veen:3', 'wisdel:3',
]);

export function ammoRamp(
  b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp | undefined {
  if (hunterBasic(b.operator)) return hunterRamp(b, target, normal, active);
  const plan = active.timing;
  const key = b.operator + ':' + b.skill;
  const damage = primaryOnly ? active.primaryDamage : active.damage;
  // PRTS 蕾缪安. Only aimed shots against Wanted targets consume ammo.
  // The ordinary selection keeps firing while no Wanted target appears.
  if (key === 'lemuen:2' && plan?.kind === 'unbounded') {
    const ammo = timingFields(b)('ammo') + bonusAmmo(b, moduleData(b));
    return { cap: 0, ammoCap: ammo, initialAmmo: 0, onCastAmmo: () => ammo, skillDuration: Infinity,
      action: () => ({ period: plan.period, windup: plan.first, damage, stacks: 0 }) };
  }
  // PRTS 蕾缪安. On a lone stationary enemy every lock falls on
  // the same center. Multi-target overlap depends on target positions.
  if (key === 'lemuen:3' && plan?.ammo && active.targetCount === 1) {
    const period = frame(.5);
    return { ...magazine(plan.ammo, plan.ammo, period * plan.ammo), cap: 0,
      finishSequence: Array.from({ length: plan.ammo }, (_, i) => ({ offset: i * .3, damage })),
      action: ({ hits }) => ({ period, windup: period, stacks: 0, damage: 0, ammo: Math.max(0, plan.ammo - hits - 1) }) };
  }
  if (plan?.kind !== 'ammo' || !plan.count || !plan.period || !plan.ammo || plan.ammo % plan.count) return;
  const executor = b.operator === 'excu2';
  if (!executor && !magazines.has(key)) return;
  const shot = executor ? executorShot(b, target, active, primaryOnly) : undefined;
  const closing = active.effects.find(e => e.activation?.phase === 'end' && 'key' in e.label && e.label.key === 'extra.event.excu2');
  const ash = key === 'ash:2';
  const aurora = key === 'aurora:2';
  const status = ash || aurora ? statusShot(b, target, active) : undefined;
  const cap = executor ? timingFields(b)('cap') : aurora ? 2 : 0;
  const spent = plan.ammo / plan.count;
  const changeAt = plan.delay / framesPerSecond;
  const bombard = plan.bombardments && active.effects.find(e => 'key' in e.label && e.label.key === 'extra.event.angel2');
  const expected = bombard ? bombard.amount * plan.bombardments! / plan.count : 0;
  // Horn's packet averages the first and second half. Only the last five
  // shots deal the additional Arts splash.
  const half = key === 'horn:2' ? active.components.Arts * (primaryOnly ? 1 : active.targetCount) : 0;
  // PRTS 熔泉. The explosion is delayed by 1.5s. Keep its contribution
  // in the plotted shot rate, but take it out of the immediate HP impact.
  const followup = key === 'toddi:2' ? mitigate(active.atk * b.character.skills.find(s => s.slot === 2)!
    .ranks[b.rank - 1].followup_scale, 'Physical', target) * active.moduleDamage : 0;
  return {
    cap, ...magazine(plan.ammo, plan.count, plan.duration),
    // PRTS 灰烬 S2: consuming the final round leaves 30 on later casts.
    ...(ash && { ammoAfterFirst: plan.ammo - 1, repeatDuration: (plan.duration + 1 - plan.period) / framesPerSecond }),
    ...(aurora && { expiry: 2.5 }),
    ...(followup && { delayed: [{ offset: 1.5, damage: followup }] }),
    ...(changeAt && { delay: changeAt, changeAt }),
    finishDamage: closing && closing.amount * (primaryOnly ? 1 : closing.activation?.targets ?? 1),
    finishRequiresHits: plan.count,
    action: ({ hits, elapsed, stacks, ammo = plan.ammo, impact }) => ({
      period: plan.period, windup: frame(elapsed) > 0 ? plan.first - plan.delay : plan.first,
      ammo: Math.max(0, ammo - spent),
      stacks: aurora ? (stacks + 1) % 3 : Math.min(cap, hits + 1),
      damage: !impact && Math.floor(elapsed * framesPerSecond + 1e-8) < plan.delay ? 0
        : status ? status(elapsed, stacks === 2)
        : shot ? shot(hits) : damage + expected + (hits * 2 < plan.count ? -half : half) - (impact ? followup : 0),
    }),
  };
}
