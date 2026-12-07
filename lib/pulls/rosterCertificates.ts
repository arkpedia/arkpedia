import type { AccountRecord } from '@/lib/account/accountStore';

export type CertificatePool = { rarity: 3 | 4 | 5 | 6; probability: number; names: string[] }[];
export type PotentialDistribution = Map<string, readonly number[]>;

export function importedPotentials(account: Pick<AccountRecord, 'operators' | 'operatorBuilds'> | null) {
  if (!account) return null;
  const potentials = new Map(account.operators.map(name => [name, 1]));
  for (const [name, build] of Object.entries(account.operatorBuilds ?? {})) {
    potentials.set(name, Math.max(1, Math.min(6, build.potential ?? 1)));
  }
  return potentials.size ? potentials : null;
}

// Index is potential before obtaining the copy. At potential 6, trade its excess token.
const awards = {
  3: [1, 0, 0, 0, 0, 0, 0],
  4: [1, 0, 0, 0, 0, 0, 1],
  5: [1, 5, 5, 5, 5, 5, 13],
  6: [1, 10, 10, 10, 10, 10, 25],
};

// Commendation (green) certificates: 3★ dupe gives 5 (+5 traded excess token at pot 6);
// 4★ dupe gives 30 (excess 4★ token trades for 1 yellow cert, not green); 5★/6★ give 0.
const greenAwards = {
  3: [0, 5, 5, 5, 5, 5, 10],
  4: [0, 30, 30, 30, 30, 30, 30],
  5: [0, 0, 0, 0, 0, 0, 0],
  6: [0, 0, 0, 0, 0, 0, 0],
};

/** Binomial probabilities for exactly 0…5 copies and at least 1…6.
 * Beyond the sixth copy every award is constant, even for very large goals. */
function copyChances(pulls: number, p: number) {
  const exact = [Math.pow(1 - p, pulls)];
  const atLeast = [1];
  for (let k = 0; k < 6; k++) {
    atLeast.push(Math.max(0, atLeast[k] - exact[k]));
    exact.push(k >= pulls ? 0 : p === 1 ? Number(k + 1 === pulls) : exact[k] * (pulls - k) / (k + 1) * p / (1 - p));
  }
  return { exact, atLeast };
}

export function rosterBannerCerts(pulls: number, pool: CertificatePool, owned: ReadonlyMap<string, number>, previous: PotentialDistribution) {
  const next = new Map(previous);
  let earned = 0;
  let greenEarned = 0;
  for (const group of pool) {
    const p = group.probability / group.names.length;
    const { exact, atLeast } = copyChances(pulls, p);
    const rewards = awards[group.rarity];
    const greenRewards = greenAwards[group.rarity];
    for (const name of group.names) {
      const pot = owned.get(name) ?? 0;
      const prior = previous.get(name) ?? Array.from({ length: 7 }, (_, rank) => Number(rank === pot));
      const after = Array<number>(7).fill(0);
      for (let start = 0; start <= 6; start++) {
        if (!prior[start]) continue;
        // Pay all pulls at the max-potential rate, then correct the first few
        // copies by the probability the operator reaches each intermediate rank.
        let expected = pulls * p * rewards[6];
        let greenExpected = pulls * p * greenRewards[6];
        for (let rank = start; rank < 6; rank++) {
          expected += (rewards[rank] - rewards[6]) * atLeast[rank - start + 1];
          greenExpected += (greenRewards[rank] - greenRewards[6]) * atLeast[rank - start + 1];
          after[rank] += prior[start] * exact[rank - start];
        }
        after[6] += prior[start] * atLeast[6 - start];
        earned += prior[start] * expected;
        greenEarned += prior[start] * greenExpected;
      }
      next.set(name, after);
    }
  }
  return {
    amount: Math.floor(Math.max(0, earned) + 1e-9),
    expected: Math.max(0, earned),
    greenAmount: Math.floor(Math.max(0, greenEarned) + 1e-9),
    greenExpected: Math.max(0, greenEarned),
    next,
  };
}
