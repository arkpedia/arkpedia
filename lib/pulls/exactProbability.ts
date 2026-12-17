import { canComplete, guaranteedCopies, OddsError, selectedRules, simulateOdds, type Chance, type OddsOperator, type OddsRequest, type OddsResult } from './probability';
import { FeaturedSixLaw, FiveStarLaw, mostSixes, sixStarGoals, sixStarLaw, TEN_WITHOUT_FIVE, TEN_WITHOUT_SIX, withoutRateUpFive, type WorkMeter } from './pullLaws';

/** A longer plan on a banner with a 6★ guarantee is worked out for this many pulls first: more
 *  pulls never lose copies, so once no more than SETTLED is left to chance the answer stands
 *  (the page shows ">99.9%" from a hundred times that). */
const ENOUGH_PULLS = 2000;
const SETTLED = 1e-5;
/** Copy counts of the wanted 5★ side by side; the verified banners need 49, Orienteering 343. */
const MOST_FIVE_COUNTS = 2500;

interface Goal { op: OddsOperator; need: number }

/**
 * The chance of every goal, from the rules alone: no random draws, and no multiplying of
 * chances that depend on each other. Every plan the page allows gets an answer, whatever its
 * size; docs/development/pull-probability.md has the method and its error bound. Only a banner
 * of a shape no verified one has (two 6★ to want beside a guarantee on one of them, or far more
 * 5★) goes to the sampler, and its result says so (`method`).
 */
export function calculateOdds(request: OddsRequest, meter: WorkMeter = { steps: 0 }): OddsResult {
  const rules = selectedRules(request);
  const { pulls, targets } = request;
  if (!Number.isInteger(pulls) || pulls < 0 || pulls > 100000 || !targets.length || targets.length > 20 || new Set(targets.map(t => t.name)).size !== targets.length) throw new OddsError('request', 'Invalid probability request.');
  const ops = targets.map(target => {
    const op = rules.operators.find(op => op.name === target.name);
    if (!op || !Number.isInteger(target.copies) || target.copies < 1 || target.copies > 6) throw new OddsError('goalGone', 'A selected goal is no longer available on this banner. Choose it again.');
    return op;
  });
  // A Standard or crossover banner counts pulls since its featured 6★ towards a guarantee.
  const counting = rules.type === 'single' || rules.type === 'crossover' ? rules.type : null;
  const featuredSix = rules.operators.find(op => op.rarity === 6 && op.kind === 'featured');
  const rateUpFives = rules.type === 'crossover' ? rules.operators.filter(op => op.rarity === 5 && op.kind === 'featured') : [];
  const fiveCounts = ops.reduce((size, op, i) => op.rarity === 5 ? size * (targets[i].copies + 1) : size, 1);
  if (fiveCounts > MOST_FIVE_COUNTS || counting && !featuredSix
    || ops.some(op => counting && op.rarity === 6 ? op !== featuredSix : rules.type === 'crossover' && !rateUpFives.includes(op))) return simulateOdds(request);

  const contracts = request.spark && rules.type === 'limited' ? pulls : 0;
  const guaranteed = ops.map(op => guaranteedCopies(rules, op, pulls));
  const gift = ops.map(op => op.name === rules.bonus && pulls >= 300 ? 1 : 0); // comes on top of the pulls
  const laws = new Map<string, unknown>();
  const once = <T>(key: string, make: () => T): T => { if (!laws.has(key)) laws.set(key, make()); return laws.get(key) as T; };

  // Each operator alone, with every spark token for it: at least one to six copies.
  const copies = ops.map((op, i) => {
    const bought = op.spark ? Math.floor(contracts / op.spark) : 0;
    return [1, 2, 3, 4, 5, 6].map(copy => answer([{ op, need: Math.max(0, copy - gift[i] - bought) }], 0, guaranteed[i] + bought >= copy));
  });
  const goals = targets.map((target, i) => ({ op: ops[i], need: Math.max(0, target.copies - gift[i]) }));
  const all = targets.length === 1 ? copies[0][targets[0].copies - 1]
    : answer(goals, contracts, canComplete(guaranteed, targets, ops, contracts));
  return { method: 'exact', samples: 0, copies, all };

  /** Certain and impossible are read off the rules, never off a figure that came out as 1 or 0. */
  function answer(goals: Goal[], contracts: number, certain: boolean): Chance {
    if (certain) return { probability: 1, certain: true, impossible: false };
    if (fewestPulls(goals, contracts) > pulls) return { probability: 0, certain: false, impossible: true };
    // Nothing about a 6★ its guarantee already delivers in full is open.
    const open = goals.filter(({ op, need }) => need && !(counting && guaranteedCopies(rules, op, pulls) >= need));
    let walked = counting ? Math.min(pulls, ENOUGH_PULLS) : pulls, probability = together(open, contracts, walked);
    while (walked < pulls && 1 - probability > SETTLED) { walked = Math.min(pulls, walked * 2); probability = together(open, contracts, walked); }
    return { probability: Math.min(1, Math.max(Number.MIN_VALUE, probability)), certain: false, impossible: false };
  }

  /** The luckiest plan: how many copies have to be pulled when the dearest are, and the rest bought. */
  function fewestPulls(goals: Goal[], contracts: number): number {
    const prices = goals.flatMap(({ op, need }) => op.spark ? Array<number>(need).fill(op.spark) : []).sort((a, b) => a - b);
    let fewest = goals.reduce((sum, { op, need }) => op.spark ? sum : sum + need, 0);
    for (let cost = prices.reduce((sum, price) => sum + price, 0); cost > contracts; fewest++) cost -= prices.pop()!;
    // With two rate-up 5★ the one after the first is the other, so a second copy takes three.
    const fives = goals.filter(({ op, need }) => need && rateUpFives.includes(op));
    return fewest + (rateUpFives.length > 1 && fives.length === 1 && fives[0].need > 1 ? 1 : 0);
  }

  /** P(the open goals all come in `walked` pulls, or cost no more than the tokens). */
  function together(open: Goal[], contracts: number, walked: number): number {
    const sixes = open.filter(({ op }) => op.rarity === 6), fives = open.filter(({ op }) => op.rarity === 5);
    const need = counting && sixes.length ? sixes[0].need : 0;
    const law = counting && once(`featured:${walked}:${!!fives.length}`, () => new FeaturedSixLaw(counting, featuredSix!.share, walked, !!fives.length, meter));
    if (law && !fives.length) return law.law(need, walked)[0];
    // On the other banners every 6★ is an independent pick, so how many came is all that counts.
    const picks = sixStarGoals(counting ? [] : sixes.map(({ op, need }) => ({ share: op.share, need, spark: op.spark })), mostSixes(walked), contracts, meter);
    const fresh = law ? law.law(need, walked) : once('plain:0', () => sixStarLaw(walked, 0, meter));
    if (!fives.length) return fresh.reduce((sum, mass, k) => { for (let c = 0; c < picks.columns; c++) sum += mass * picks.table[k * picks.columns + c]; return sum; }, 0);

    const five = new FiveStarLaw(rules, fives.map(({ op }) => op.name), fives.map(({ need }) => need), meter);
    const price = five.copies.map(copies => copies.reduce((sum, count, i) => count < fives[i].need ? sum + (fives[i].need - count) * (fives[i].op.spark ?? Infinity) : sum, 0));
    const affordable = (state: Float64Array) => Float64Array.from({ length: picks.columns }, (_, c) => state.reduce((sum, mass, s) => price[s] <= contracts - c * picks.unit ? sum + mass : sum, 0));
    /** The 6★ take their part of the pulls left; what remains decides the 5★. */
    const meet = (sixLaw: Float64Array, left: number, start: Float64Array) => {
      const most = Math.min(left, sixLaw.length - 1), rest = five.after(start, left - most, left, affordable);
      let sum = 0;
      for (let k = 0; k <= most; k++) for (let c = 0; c < picks.columns; c++) sum += sixLaw[k] * picks.table[k * picks.columns + c] * rest[most - k][c];
      meter.steps += most * picks.columns;
      return sum;
    };
    let chance = meet(fresh, walked, five.start);
    // Ten pulls without a 5★ or 6★ make the tenth a 5★: what that changes, from there on.
    if (walked >= 10) {
      const sixLaw = law ? once(`ten:${walked}:${need}`, () => law.lawFrom([{ pity: 10, since: 10, got: 0, mass: TEN_WITHOUT_SIX }], need, walked - 10))
        : once('plain:10', () => sixStarLaw(walked - 10, 10, meter).map(mass => mass * TEN_WITHOUT_SIX));
      chance += TEN_WITHOUT_FIVE * meet(sixLaw, walked - 10, five.surelyFive());
    }
    // Fifty pulls without a rate-up 5★ make the next 5★ one, on a crossover.
    if (rateUpFives.length && walked > 50) {
      const share = rateUpFives.reduce((sum, op) => sum + op.share, 0);
      const sixLaw = once(`fifty:${walked}:${need}`, () => (law as FeaturedSixLaw).lawFrom(withoutRateUpFive(share, featuredSix!.share, need), need, walked - 50));
      chance += meet(sixLaw, walked - 50, five.rateUpDue());
    }
    return chance;
  }
}
