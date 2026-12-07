import { DAY_MS } from '@/lib/time/servers.mjs';
import { rosterBannerCerts, type CertificatePool, type PotentialDistribution } from './rosterCertificates';
import type { IncomeSettings } from './incomeSettings';

// Planning assumptions for long timers with priority given to guaranteed 4★+ tags.
// No published tag frequencies. Omit rare Top Operator tags and robot hunting.
export function smartRecruitPool(operators: readonly { name: string; rarity: number | null }[]): CertificatePool {
  return ([3, 4, 5] as const).map((rarity, i) => ({
    rarity, probability: [.795, .20, .005][i],
    names: operators.filter(op => op.rarity === rarity).map(op => op.name),
  }));
}

export const DEFAULT_DAILY_RECRUITS = 4;

export function dailyRecruitAverage(daily: NonNullable<IncomeSettings['recruitmentDaily']>) {
  return (daily.min + (daily.max ?? daily.min)) / 2;
}

export interface DailyRecruitment {
  daily: number;
  pool: CertificatePool;
}

/** Store the joint roster after each banner, so a new hire, token, or increase in
 * potential achieved in recruitment affects both the next recruit and the next banner. */
export function recruitmentTimeline(from: Date, recruitment: number | DailyRecruitment, account?: ReadonlyMap<string, number> | null) {
  const owned = account ?? new Map(typeof recruitment === 'number' ? [] : recruitment.pool.flatMap(group =>
    group.names.map(name => [name, group.rarity <= 4 ? 6 : 0] as const)));
  type Checkpoint = { elapsed: number; hires: number; earned: number; greenEarned: number; potentials: PotentialDistribution };
  const checkpoints: Checkpoint[] = [{ elapsed: 0, hires: 0, earned: 0, greenEarned: 0, potentials: new Map() }];

  const reads = new Map<number, Checkpoint>();
  function at(elapsed: number): Checkpoint {
    const cached = reads.get(elapsed);
    if (cached) return cached;
    const prior = checkpoints.findLast(point => point.elapsed <= elapsed) ?? checkpoints[0];
    if (typeof recruitment === 'number') return { ...prior, elapsed, earned: recruitment * elapsed / (30 * DAY_MS) };
    const hires = Math.floor(recruitment.daily * elapsed / DAY_MS);
    if (hires <= prior.hires) return { ...prior, elapsed };
    const draw = rosterBannerCerts(hires - prior.hires, recruitment.pool, owned, prior.potentials);
    const point = {
      elapsed,
      hires,
      earned: prior.earned + draw.expected,
      greenEarned: prior.greenEarned + draw.greenExpected,
      potentials: draw.next,
    };
    reads.set(elapsed, point);
    return point;
  }
  return {
    at,
    cumulative: (elapsed: number) => Math.floor(at(elapsed).earned + 1e-9),
    cumulativeGreen: (elapsed: number) => Math.floor(at(elapsed).greenEarned + 1e-9),
    record(when: Date, potentials: PotentialDistribution) {
      const elapsed = +when - +from;
      checkpoints.push({ ...at(elapsed), potentials });
      reads.clear();
    },
  };
}
