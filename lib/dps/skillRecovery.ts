import type { Build } from './build';
import type { Target } from './mitigation';
import { moduleData } from './moduleData';
import { secondarySkill, secondaryTalent } from './secondaryData';
import type { DamageRecovery } from './skillCasts';
import { say, type ModelText, type ModelKey } from './strings';

export function recoveryOption(b: Build) {
  const mod = moduleData(b);
  if (!b.skill) return;
  switch (b.operator) {
    case 'amgoat': if (b.elite === 2 && b.skill === 1) return say(mod?.code === 'CCR-Y' && b.stage === 3 ? 'packet.high' : 'sp.high'); break;
    case 'zumama': if (b.skill === 2 && mod?.code !== 'HES-Y') return say('sp.blocking'); break;
    case 'haak': if (mod?.code === 'GEE-X' && b.skill === 1) return say('sp.healthy'); break;
    case 'ironmn': if (mod?.token.sp_recovery_per_sec) return say('sp.device'); break;
    case 'pasngr': if (b.elite === 2) return say('sp.alone'); break;
    case 'swire': if (b.skill === 2 && mod?.extra.sp) return say('sp.melee'); break;
  }
}

// Scenario-dependent gains never get averaged into a fictitious steady rate.
// The standard timeline assumes one persistent target and no external SP buffs.
export function skillRecovery(b: Build, target: Target, cycle: DamageRecovery): DamageRecovery {
  const gear = moduleData(b);
  const a = secondaryTalent(b, 0), z = secondaryTalent(b, 1);
  const mod = gear?.code;
  const notes: ModelText[] = [];
  const note = (key: ModelKey) => notes.push(say(key));
  const recovery = { ...cycle };
  const timed = cycle.kind === 'time';
  let rate = 1;
  if (timed && (mod === 'DEC-X' || (mod === 'UMD-Y' && target.tier !== 'Grunt'))) {
    rate += gear!.extra.sp_recovery_per_sec;
    note('sp.inRange');
  }
  if (timed && (mod === 'DEA-Y' || mod === 'CCR-Y' && target.tier !== 'Grunt')) {
    // Nightmare's CCR-Y encodes the same trait SP in its first talent group.
    recovery.attackBonus = gear!.trait.sp ?? gear!.talents[0]?.sp;
    note(mod === 'DEA-Y' ? 'sp.survives' : 'sp.elite');
  }
  switch (b.operator) {
    case 'mostma':
      // The self value replaces the aura. Combining them would double count.
      rate += a['mostma_003_t[self].sp_recovery_per_sec'] ?? a.sp_recovery_per_sec ?? 0;
      break;
    case 'clour': case 'lisa': rate += a.sp_recovery_per_sec ?? 0; break;
    case 'siege2':
      if (b.skill === 2) {
        const fields = secondarySkill(b);
        if ((b.nearbyAllies ?? 0) >= fields.buff_stack_cnt) rate += fields.sp_recovery_per_sec;
      }
      break;
    case 'haak':
      if (mod === 'GEE-X') {
        if (b.spCondition) rate += gear!.extra.sp_recovery_per_sec;
        note(b.spCondition ? 'sp.healthy' : 'sp.low');
      }
      break;
    case 'pasngr':
      if (z.atk) {
        if (b.spCondition) rate += z.sp_recovery_per_sec ?? 0;
        note(b.spCondition ? 'sp.alone' : 'sp.near');
      }
      break;
    case 'ghost2':
      if (mod === 'PUM-Y') rate += gear!.talents[1]?.sp_recovery_per_sec ?? 0;
      if (mod === 'PUM-X' && gear!.talents[0]?.sp) note('sp.swap');
      break;
    case 'ironmn':
      if (gear?.token.sp_recovery_per_sec) {
        if (b.spCondition) rate += gear.token.sp_recovery_per_sec;
        note(b.spCondition ? 'sp.device' : 'sp.noDevice');
      }
      break;
    case 'zumama': {
      const blocked = mod === 'HES-Y' ? b.moduleActive : b.spCondition;
      rate = blocked ? 1 + (z.sp_recovery_per_sec ?? 0)
        : mod === 'HES-X' ? 1 + gear!.trait.sp_recover_ratio : 0;
      note(blocked ? 'sp.blocking' : 'sp.free');
      break;
    }
    case 'lava2':
      if (a['lava2_t_1[self].sp']) {
        recovery.initial += a['lava2_t_1[self].sp'];
        note('sp.first');
      }
      break;
    case 'amgoat':
      if (z.sp_min) {
        const maximum = b.spCondition || mod === 'CCR-Y' && b.stage >= 2 && target.tier !== 'Grunt';
        const actual = maximum ? z.sp_max - 1 : z.sp_min;
        recovery.initial += actual;
        notes.push(say('sp.roll', { min: z.sp_min, max: z.sp_max - 1, actual }));
      }
      break;
    case 'almond':
      if (a.sp) {
        recovery.refund = a.sp;
        notes.push(say('sp.refund', { sp: a.sp }));
      }
      break;
    case 'ifrit':
      if (z.interval && z.sp) recovery.pulse = { period: z.interval, amount: z.sp };
      if (z['ifrit_e_002[dice_sp].prob']) note('sp.chance');
      break;
    case 'swire':
      if (gear?.extra.sp) {
        if (b.spCondition) recovery.pulse = { period: gear.extra.interval, amount: gear.extra.sp };
        note(b.spCondition ? 'sp.melee' : 'sp.noMelee');
      }
      break;
    case 'leizi':
      if (gear?.extra.sp) {
        recovery.attackBonus = gear.extra.sp;
        note('sp.chain');
      }
      break;
    case 'serum': if (a.delay) note('sp.continuous'); break;
    case 'weedy': if (b.elite === 2) note('sp.cannon'); break;
    case 'dusk': if (gear?.token.sp) note('sp.freeling'); break;
    case 'mudrok': if (gear?.talents[0]?.sp) note('sp.shield'); break;
    case 'nian': if (gear?.talents[1]?.sp) note('sp.shield'); break;
    case 'cutter': if (b.elite) note('sp.chance'); break;
    case 'lin': case 'jesca2': if (b.elite === 2) note('sp.chance'); break;
    case 'puzzle': if (b.elite) note('sp.full'); break;
    case 'saga': case 'siege': if (b.elite) note('sp.defeat'); break;
    case 'cqbw': if (gear?.talents[1]?.sp) note('sp.defeat'); break;
    case 'irene': if (gear?.talents[0]?.sp) note('sp.defeat'); break;
    // rfalcn's SP talent is restricted to Reclamation Algorithm and mitm's
    // summon has zero SP transfer. Neither changes the standard solo clock.
  }
  if (recovery.pulse) notes.push(say('sp.pulse', { every: recovery.pulse.period, sp: recovery.pulse.amount }));
  if (recovery.attackBonus) notes.push(say('sp.bonus', { sp: recovery.attackBonus }));
  if (timed && rate !== 1) recovery.rate = Number(rate.toFixed(6));
  recovery.initial = Math.min(recovery.cost * (recovery.stored ?? 1), recovery.initial);
  if (notes.length) recovery.notes = notes;
  return recovery;
}
