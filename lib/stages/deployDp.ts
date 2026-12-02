/**
 * The DP reading of the stage view's deployment bar: what the stage grants over time, less
 * what the placed operators cost.
 *
 * A ledger of spends and refunds on the stage clock, replayed from zero, rather than a
 * running counter: the clock can be scrubbed backwards, and the cap has to bite between
 * events (DP that sat at the ceiling before a deployment starts climbing again after it).
 * A full refund on retreat for now: the game's half refund and its special cases are not
 * modelled.
 */
export interface DpEvent {
  /** Stage time of the deployment or retreat, in seconds. */
  at: number;
  /** Negative for a deployment's cost, positive for a retreat's refund. */
  delta: number;
}

export interface DpRules {
  initial: number;
  /** Seconds per point; null or 0 on a stage that grants none. */
  interval: number | null;
  max: number | null;
}

/**
 * The INTERVAL divides, not the rate: dp_per_second is 1/interval rounded to six places,
 * so a 3-second stage reads 0.333333 and floor(3 * 0.333333) is 0 when it should be 1.
 */
export function dpAt(rules: DpRules, events: readonly DpEvent[], time: number): number {
  const ticks = (t: number) => (rules.interval && rules.interval > 0 ? Math.floor(t / rules.interval) : 0);
  const gain = (dp: number, from: number, to: number) => {
    const raised = dp + ticks(to) - ticks(from);
    // Recovery stops at the ceiling; a refund may still carry the reading over it, as in game.
    return rules.max == null ? raised : Math.max(dp, Math.min(raised, rules.max));
  };
  let dp = rules.max == null ? rules.initial : Math.min(rules.initial, rules.max);
  let clock = 0;
  // An operator placed later than the moment shown is still on the map, so its cost counts
  // from the moment shown: scrubbing back never hands its DP out twice.
  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    const at = Math.max(clock, Math.min(event.at, time));
    dp = gain(dp, clock, at) + event.delta;
    clock = at;
  }
  return Math.max(0, gain(dp, clock, Math.max(clock, time)));
}
