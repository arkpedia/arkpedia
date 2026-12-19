import { mitigate, type Target } from './calculator';
import type { ActionTiming } from './timing';

// https://prts.wiki/w/司霆惊蛰. Model fresh tiles enrolled at frame zero,
// first counter uniform on [0,14], subsequent resets uniform on [3,7].
// Convolve the per-tile strike-count distributions, folding excess mass
// into 25. Price every possible stack count before the Physical floor.
const cache = new Map<number, { stacks: number[][]; strikes: number[] }>();
function distribution(tiles: number) {
  const existing = cache.get(tiles);
  if (existing) return existing;
  const stacks: number[][] = [];
  const strikes: number[] = [];
  const events: number[][] = Array.from({ length: 48 }, () => []);
  const state = [1];
  for (let i = 1; i <= 15; i++) events[i][0] = 1 / 15;
  for (let tick = 0; tick < 35; tick++) {
    // Single occupied tile, conditional on a strike this frame. Other
    // tiles contribute stacks already acquired on preceding frames.
    const arrivals = events[tick];
    let pending = 0;
    const others = tiles === 1 ? [1] : distribution(tiles - 1).stacks[tick - 1] ?? [1];
    arrivals.forEach((p, prior) => {
      others.forEach((q, n) => { pending += p * q * (1 + Math.min(25, prior + n) / 30); });
      state[prior] -= p;
      state[prior + 1] = (state[prior + 1] ?? 0) + p;
      for (let gap = 8; gap <= 12; gap++) {
        const next = events[tick + gap];
        next[prior + 1] = (next[prior + 1] ?? 0) + p / 5;
      }
    });
    strikes.push(pending);
    const all = tiles === 1 ? [1] : distribution(tiles - 1).stacks[tick];
    const row = Array(26).fill(0) as number[];
    state.forEach((p, local) => all.forEach((q, n) => { row[Math.min(25, local + n)] += p * q; }));
    stacks.push(row);
  }
  const result = { stacks, strikes };
  cache.set(tiles, result);
  return result;
}

export function lightningWindow(plan: ActionTiming, tiles: number, targets: number, atk: number,
  multiplier: number, lightning: number, t: Target) {
  const { stacks, strikes } = distribution(tiles);
  const damage = Array.from({ length: 26 }, (_, n) =>
    mitigate(atk * (1 + n / 30) * multiplier, 'Physical', t));
  plan.packets = Array.from({ length: plan.count }, (_, i) => {
    const tick = Math.min(34, Math.floor((plan.first + plan.period * i) / 31));
    return targets * stacks[tick].reduce((sum, p, n) => sum + p * damage[n], 0);
  });
  plan.auraDamage = targets * mitigate(atk * lightning, 'Arts', t) *
    strikes.slice(0, Math.ceil(plan.duration / 31)).reduce((sum, n) => sum + n, 0);
}
