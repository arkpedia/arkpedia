import { calculate, type Build, type Target } from './calculator';
import { frame, framesPerSecond } from './skillCasts';
import type { Calculation, Ramp } from './timelineRamps';

// A reader places one already eligible contact. No placement, movement,
// supply, attack or skill-recovery clock is inferred for that source.
const manual = new Set([
  'doroth:1', 'doroth:2', 'doroth:3', 'rfrost:1', 'rfrost:2', 'robin:1', 'robin:2', 'wulfen:1', 'wulfen:2',
  'cqbw:2', 'swire2:2', 'ebnhlz:2', 'wang:2', 'wang:3', 'cetsyr:2', 'mantra:3', 'mcnist:2', 'necras:1', 'iana:1', 'oxi:2',
]);

// The chosen stance stays on, with no manual cancellation or loss of DP.
// Use the active packet from the reviewed condition rather than assuming
// the same cadence on both sides of the switch.
const held = new Set([
  'phenxi:3', 'lin:1', 'strong:2', 'f12yin:2', 'nothin:2',
  'bgsnow:1', 'sbell2:2', 'svrash:2', 'swire2:3', 'phatm2:2',
]);

export function stanceRamp(
  b: Build, target: Target, normal: Calculation, active: Calculation, primaryOnly: boolean,
): Ramp | undefined {
  if (!b.skill || b.plotSummon || active.damage <= 0) return;
  const key = b.operator + ':' + b.skill;
  const amount = (result: Calculation) => primaryOnly ? result.primaryDamage : result.damage;
  const damage = amount(active);
  const basic = { stacks: 0, period: frame(normal.attackInterval), windup: 0, damage: amount(normal) };
  const period = frame(active.interval ?? active.attackInterval);
  const powered = { stacks: 0, period, windup: active.timing?.first ?? 0, damage };
  if (manual.has(key)) return {
    cap: 0, oneCast: true, instant: true, manualTrigger: true,
    castPackets: [{ offset: 0, damage }], action: () => ({ ...basic, damage: 0 }),
  };
  if (key === 'phatom:3' || key === 'necras:3') return {
    cap: 0, persistent: true, instant: true, oneCast: true, deploymentSkill: key === 'phatom:3',
    castPackets: [{ offset: 0, damage }], action: () => basic,
  };
  if (key === 'hsgma2:2') {
    // Native Skill_2_Loop contacts at frames 10, 15 and 20. Relative
    // offsets start at the replaced attack. Orbiting shield hits depend
    // on position and stay outside the blocked-target strike.
    return { cap: 0, persistent: true, instant: true, replaceAttack: true,
      castPackets: [0, 5, 10].map(f => ({ offset: f / 30, damage: damage / 3 })), action: () => basic };
  }
  if (key === 'marcil:1' || key === 'marcil:2') {
    // PRTS 玛露西尔, skills 1–2. S1 spends two Mana per attack from
    // deployment. S2 assumes the player saved enough Mana for both chants
    // and upgrades immediately, so only the upgraded cadence follows.
    const first = b.skill === 1;
    const rank = b.character.skills.find(s => s.slot === b.skill)!.ranks[b.rank - 1];
    const casts = Math.floor(rank.initialSp / 2);
    const delay = (active.timing?.delay ?? 0) * (first ? 1 : 2);
    if (!delay || !period || first && !casts) return;
    return { cap: 0, persistent: true, oneCast: true, delay: delay / framesPerSecond,
      ...(first ? { maxAttacks: casts, ammoCap: casts, initialAmmo: casts,
        skillDuration: (delay + (casts - 1) * period + 1) / framesPerSecond } : { skillDuration: Infinity }),
      action: s => !s.active ? basic : {
        ...powered, windup: s.elapsed === 0 ? delay : 0, damage: frame(s.elapsed) < delay ? 0 : damage,
        ...(first && { ammo: Math.max(0, casts - s.hits - 1) }),
      } };
  }
  if (key === 'cairn:2') {
    const rank = b.character.skills.find(s => s.slot === b.skill)!.ranks[b.rank - 1];
    // A completed second of the field produces a pulse, including the
    // final second at the cast boundary. The blocked-target aura is separate.
    return { cap: 0, skillDuration: rank.buff_duration, aura: damage,
      action: () => ({ stacks: 0, period: 0, windup: 0, damage: 0 }) };
  }
  if (key === 'skadi:2') {
    // EN skill text preserves the rank-specific buff duration even though
    // the deployment skill has no ordinary timer in the calculator profile.
    return { cap: 0, persistent: true, deploymentSkill: true,
      skillDuration: [15, 16, 17, 20, 21, 22, 25, 27, 28, 30][b.rank - 1],
      action: s => s.active ? powered : basic };
  }
  if (key === 'prove:1') {
    const values = new Map<number, number>();
    return { cap: 0, persistent: true, fromDeployment: true, trackHp: true,
      action: ({ hpRatio }) => {
        if (hpRatio === undefined) return powered;
        const contacts = Math.max(0, Math.min(4, Math.floor((1 - hpRatio) * 5 + 1e-8)));
        if (!values.has(contacts)) values.set(contacts, amount(calculate({ ...b, contacts }, target)));
        return { ...powered, damage: values.get(contacts)! };
      } };
  }
  if (key === 'cathy:1' || key === 'zumama:1' || key === 'oblvns:2')
    return { cap: 0, fromDeployment: true, persistent: true, action: () => powered };
  if (key === 'hodrer:2') {
    // Hoederer keeps the passive ATK boost before switching on the slower
    // attack interval. S2's Block increase is available only in the stance.
    const off = primaryOnly ? active.primaryDamage : active.primaryDamage * Math.min(normal.targetCount, active.targetCount);
    return { cap: 0, persistent: true, skillDuration: Infinity,
      action: s => s.active ? powered : { ...basic, damage: off } };
  }
  if (b.operator === 'makoto') {
    // EN Dollkeeper trait. A single switch without a lethal hit or an
    // ally needing Orpheus. Only the selected Persona is in this trace.
    return { cap: 0, summon: true, skillDuration: 20, oneCast: true, action: () => powered };
  }
  if (held.has(key) && period > 0)
    return { cap: 0, persistent: normal.damage > 0, skillDuration: Infinity, action: s => s.active ? powered : basic };
}
