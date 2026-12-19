import { getBaseStats, getTrustBonus } from '../operators/operatorStats';
import { selectedModule, type Build, type Profile } from './build';
import { moduleData } from './moduleData';

function interpolatedAttack(phase: Profile['phases'][number], level: number) {
  return Math.round(phase.start + (phase.end - phase.start) * (level - 1) / Math.max(1, phase.maxLevel - 1));
}

/** Permanent stats of a normalized build, before skill and situational modifiers. */
export function buildStats(b: Build) {
  const p = b.character;
  const phase = p.phases[b.elite];
  const mod = selectedModule(b)?.stages[b.stage - 1];
  const archivedPhase = p.buildStats?.phases[b.elite];
  const stats = archivedPhase && getBaseStats(archivedPhase, b.level);
  const trust = Math.min(100, b.trust ?? 100);
  const bonus = p.buildStats && getTrustBonus(p.buildStats, trust);
  let atk = 0, def = 0, speed = 0;
  for (const increase of p.potential.slice(0, b.potential - 1)) {
    atk += increase.ATK ?? 0;
    def += increase.DEF ?? 0;
    speed += increase.ATTACK_SPEED ?? 0;
  }
  const base = (stats?.atk ?? interpolatedAttack(phase, b.level))
    + (bonus?.atk ?? Math.round(p.trust * Math.floor(trust / 2) / 50)) + atk + (mod?.stats.atk ?? 0);
  const defense = stats && bonus ? stats.def + bonus.def + def + (mod?.stats.def ?? 0) : undefined;
  const baseSpeed = 100 + speed + (mod?.stats.attack_speed ?? 0);

  function talent(index: number): Record<string, number> {
    const upgraded = mod?.talents[index];
    const candidates = upgraded?.length ? upgraded : (p.talents[index] ?? []);
    return candidates.findLast(c => c.potential <= b.potential &&
      (c.elite < b.elite || (c.elite === b.elite && c.level <= b.level)))?.values ?? {};
  }
  return { phase, mod, base, defense, baseSpeed, first: talent(0), second: talent(1) };
}

// A deployed summon inherits the owner's level, but has its own attack
// keyframes and module stats. The same actor keeps attacking between casts.
export function summonStats(b: Build, token: NonNullable<Profile['skills'][number]['token']>, speed = 0) {
  const phase = token.phases[b.elite];
  // Some modules have no inline tokenStats in the reviewed profile.
  // The module table also contains the SUM-Y drone stat bonuses.
  const gear = moduleData(b);
  const mod = selectedModule(b)?.stages[b.stage - 1]?.tokenStats[token.id] ?? gear?.tokenStats?.[token.id];
  const passive = b.operator === 'lasher' ? gear?.talents[0]?.attack_speed ?? 0 : 0;
  const atk = interpolatedAttack(phase, b.level);
  const frames = Math.round(3000 * phase.interval / (100 + speed + passive + (mod?.attack_speed ?? 0)));
  return { atk: atk + (mod?.atk ?? 0), interval: Math.max(1, frames) / 30 };
}
