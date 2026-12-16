/**
 * The laws of chance the exact pull odds are built from (exactProbability.ts; the reasoning is
 * in docs/development/pull-probability.md).
 *
 * A pull is a 6★ or it is not, and only the pity and the banner's 6★ guarantee decide which.
 * Given that it is not, it is a 5★ at one fixed rate whatever the pity. So 5★ progress needs to
 * know only how many pulls were not a 6★, and the two halves are worked out separately: the
 * sixes as "how many 6★ in this many pulls", the fives as "what came of this many other pulls".
 *
 * Everything here is arithmetic on probabilities, never a random draw. Entries too small to
 * matter are left out, always on the side of a miss: a chance can only come out too low, and by
 * far less than a billionth.
 */
import { sixStarChance, type BannerOdds, type OddsOperator } from './probability';

/** Counts the work done, in inner-loop steps, so a test can bound it without a clock. */
export interface WorkMeter { steps: number }

/** A pull that is not a 6★ is a 5★ this often, at any pity. */
export const FIVE_RATE = .08 / .98;
/** The first pulls of a banner stay below soft pity. */
const BASE_SIX = .02;
const LONGEST_GAP = 99;
/** SURVIVE[g]: no 6★ in g pulls from zero pity. GAP[g]: the next 6★ is exactly the g-th pull. */
const SURVIVE = new Float64Array(LONGEST_GAP + 1), GAP = new Float64Array(LONGEST_GAP + 1);
SURVIVE[0] = 1;
for (let gap = 1; gap <= LONGEST_GAP; gap++) {
  const rate = sixStarChance(gap - 1);
  GAP[gap] = SURVIVE[gap - 1] * rate;
  SURVIVE[gap] = SURVIVE[gap - 1] * (1 - rate);
}
const GAP_MEAN = GAP.reduce((sum, p, gap) => sum + p * gap, 0);
const GAP_SD = Math.sqrt(GAP.reduce((sum, p, gap) => sum + p * (gap - GAP_MEAN) ** 2, 0));

/** More 6★ than this in so many pulls is left out: nine standard deviations above the mean. */
export const mostSixes = (pulls: number) => Math.min(pulls, Math.ceil(pulls / GAP_MEAN + .95 * Math.sqrt(pulls) + 10));

/**
 * P(exactly k 6★ in `pulls` pulls), for a banner whose guarantees never change the 6★ rate.
 * The k-th 6★ falls on the sum of k independent gaps, so its law is the gap's characteristic
 * function to the k-th power; inverting it at the one date that matters costs the same for a
 * hundred pulls or a hundred thousand. `period` is long enough that no other date folds onto it.
 */
export function sixStarLaw(pulls: number, pity: number, meter: WorkMeter): Float64Array {
  const most = mostSixes(pulls), law = new Float64Array(most + 1);
  law[0] = pulls + pity < LONGEST_GAP ? SURVIVE[pulls + pity] / SURVIVE[pity] : 0;
  if (!most) return law;
  const latest = Math.min(LONGEST_GAP * most, Math.ceil(GAP_MEAN * most + 12 * GAP_SD * Math.sqrt(most)));
  const period = Math.max(pulls, latest - pulls + LONGEST_GAP) + 1;
  for (let node = 0; node * 2 <= period; node++) {
    const angle = 2 * Math.PI * node / period, stepRe = Math.cos(angle), stepIm = -Math.sin(angle);
    let re = 1, im = 0; // e^(-i·angle·g)
    let gapRe = 0, gapIm = 0, firstRe = 0, firstIm = 0, waitRe = 0, waitIm = 0;
    for (let g = 0; g <= LONGEST_GAP; g++) {
      gapRe += GAP[g] * re; gapIm += GAP[g] * im;
      waitRe += SURVIVE[g] * re; waitIm += SURVIVE[g] * im;
      if (g && g + pity <= LONGEST_GAP) { const p = GAP[g + pity] / SURVIVE[pity]; firstRe += p * re; firstIm += p * im; }
      [re, im] = [re * stepRe - im * stepIm, re * stepIm + im * stepRe];
    }
    const turn = 2 * Math.PI * (node * pulls % period) / period;
    const weight = (node === 0 || node * 2 === period ? 1 : 2) / period;
    // first gap × the wait after the last 6★ × the date, then one more gap for each further 6★
    let termRe = weight * (firstRe * waitRe - firstIm * waitIm), termIm = weight * (firstRe * waitIm + firstIm * waitRe);
    [termRe, termIm] = [termRe * Math.cos(turn) - termIm * Math.sin(turn), termRe * Math.sin(turn) + termIm * Math.cos(turn)];
    let k = 1;
    for (; k <= most && Math.abs(termRe) + Math.abs(termIm) > 1e-21; k++) {
      law[k] += termRe;
      [termRe, termIm] = [termRe * gapRe - termIm * gapIm, termRe * gapIm + termIm * gapRe];
    }
    meter.steps += LONGEST_GAP + k;
  }
  for (let k = 0; k <= most; k++) if (law[k] < 0) law[k] = 0; // rounding, at the 1e-17 level
  return law;
}

/** P(at least `need` of k independent 6★ are the one with this share), for k up to `most`. */
export function atLeastLaw(share: number, need: number, most: number): Float64Array {
  const result = new Float64Array(most + 1);
  const below = new Float64Array(Math.max(1, need)); // below[j]: exactly j so far, while short of the goal
  let reached = need ? 0 : 1;
  below[0] = need ? 1 : 0;
  for (let k = 0; k <= most; k++) {
    result[k] = reached;
    if (!need) continue;
    reached += below[need - 1] * share;
    for (let j = need - 1; j > 0; j--) below[j] = below[j] * (1 - share) + below[j - 1] * share;
    below[0] *= 1 - share;
  }
  return result;
}

export interface SixStarGoal { share: number; need: number; spark?: number }
/**
 * What k 6★ leave to buy, when each is one of the goals' operators by its share: `table` holds,
 * for every k, the chance that the missing copies cost exactly column × `unit` spark tokens.
 * Goals join one at a time, each taking its binomial part of the k.
 */
export function sixStarGoals(goals: readonly SixStarGoal[], most: number, contracts: number, meter: WorkMeter): { columns: number; unit: number; table: Float64Array } {
  const divisor = (a: number, b: number): number => b ? divisor(b, a % b) : a;
  const unit = goals.reduce((sum, goal) => divisor(sum, goal.spark ?? 0), 0) || 1;
  const price = goals.reduce((sum, goal) => sum + goal.need * (goal.spark ?? 0), 0);
  const columns = Math.floor(Math.min(contracts, price) / unit) + 1;
  let table = new Float64Array((most + 1) * columns);
  for (let k = 0; k <= most; k++) table[k * columns] = 1;
  let pool = Math.max(0, 1 - goals.reduce((sum, goal) => sum + goal.share, 0)), filled = 1;
  for (const goal of goals) {
    pool += goal.share;
    const share = Math.min(1, goal.share / pool);
    const next = new Float64Array(table.length);
    const part = new Float64Array(most + 1); part[0] = 1; // P(j of k are this operator)
    let low = 0, high = 0;
    for (let k = 0; k <= most; k++) {
      for (let j = low; j <= high; j++) {
        const short = Math.max(0, goal.need - j), shift = short * (goal.spark ?? 0) / unit;
        if (short && !goal.spark || shift >= columns) continue;
        const from = (k - j) * columns, to = k * columns + shift, width = Math.min(filled, columns - shift);
        for (let c = 0; c < width; c++) next[to + c] += part[j] * table[from + c];
        meter.steps += width;
      }
      high++;
      for (let j = Math.min(high, most); j > low; j--) part[j] = part[j] * (1 - share) + part[j - 1] * share;
      part[low] *= 1 - share;
      while (low < high && part[low] < 1e-18) part[low++] = 0;
      while (high > low && part[Math.min(high, most)] < 1e-18) high--;
    }
    filled = Math.min(columns, filled + goal.need * (goal.spark ?? 0) / unit);
    table = next;
  }
  return { columns, unit, table };
}

/** Where a fresh banner stands when a walk starts: misses since a 6★, since the featured 6★,
 *  and the featured copies already in hand. */
export interface SixStarStart { pity: number; since: number; got: number; mass: number }
/** The featured 6★ came on this pull; `net`: by the Standard safety net, which is then used up. */
interface Arrival { pulls: number; sixes: number; got: number; net: boolean; mass: number }
interface Walk { arrivals: Arrival[]; waiting: { sixes: number; got: number; mass: number }[][] }

/**
 * The 6★ of a Standard or crossover banner, whose guarantee counts pulls since the featured 6★.
 * Everything starts over when the featured 6★ comes, so one walk from there to its next arrival
 * is worked out pull by pull, and longer plans are put together from such stretches.
 *
 *   crossover: the 120th pull of a stretch is the featured 6★, every time.
 *   Standard:  after 150 pulls without it the next 6★ is the featured one, once; afterwards (and
 *              for the number of 6★ at any time) the banner is a plain one.
 *
 * `counted` false leaves out how many 6★ came, which only the 5★ goals need.
 */
export class FeaturedSixLaw {
  private readonly fresh: Walk;
  private readonly rows: (Float64Array | undefined)[][] = [];
  private readonly plain: (Float64Array | undefined)[][] = [];
  private counts: Float64Array[] = [];
  constructor(private readonly type: 'single' | 'crossover', private readonly share: number, private readonly pulls: number, private readonly counted: boolean, private readonly meter: WorkMeter) {
    this.fresh = this.walk([{ pity: 0, since: 0, got: 0, mass: 1 }]);
    if (type === 'single') this.counts = this.plainCounts();
  }
  /** P(at least `need` more featured 6★ in `left` pulls, and exactly k 6★), by k. */
  law(need: number, left: number): Float64Array { return this.row(need, left); }
  lawFrom(starts: readonly SixStarStart[], need: number, left: number): Float64Array { return this.join(this.walk(starts), need, left); }

  private walk(starts: readonly SixStarStart[]): Walk {
    const walk: Walk = { arrivals: [], waiting: [] };
    const groups = new Map<string, SixStarStart[]>();
    for (const start of starts) { const key = `${start.since}:${start.got}`; groups.set(key, [...(groups.get(key) ?? []), start]); }
    const width = this.counted ? 32 : 1, count = this.counted ? 1 : 0;
    for (const group of groups.values()) {
      const { since: from, got } = group[0];
      let state = new Float64Array(LONGEST_GAP * width);
      for (const start of group) state[start.pity * width] += start.mass;
      for (let pull = 0; ; pull++) {
        const waiting = new Float64Array(width);
        for (let i = 0; i < state.length; i++) waiting[i % width] += state[i];
        const here = walk.waiting[pull] ??= [];
        waiting.forEach((mass, sixes) => { if (mass > 1e-18) here.push({ sixes, got, mass }); });
        if (!here.length || pull === this.pulls || !waiting.some(mass => mass > 1e-18)) break;
        const since = from + pull, hard = this.type === 'crossover' && since >= 119;
        const net = this.type === 'single' && since >= 150, featured = hard || net ? 1 : this.share;
        const next = new Float64Array(state.length), came = new Float64Array(width + 1);
        for (let pity = 0; pity < LONGEST_GAP; pity++) {
          const rate = hard ? 1 : sixStarChance(pity);
          for (let sixes = 0; sixes < width; sixes++) {
            const mass = state[pity * width + sixes];
            if (mass < 1e-18) continue;
            came[sixes + count] += mass * rate * featured;
            if (sixes + count < width) next[sixes + count] += mass * rate * (1 - featured);
            if (rate < 1) next[(pity + 1) * width + sixes] += mass * (1 - rate);
          }
        }
        this.meter.steps += state.length;
        came.forEach((mass, sixes) => { if (mass > 1e-14) walk.arrivals.push({ pulls: pull + 1, sixes, got, net, mass }); });
        state = next;
      }
    }
    return walk;
  }
  private join(walk: Walk, need: number, left: number): Float64Array {
    const out = new Float64Array(this.counted ? mostSixes(left) + 1 : 1);
    for (const arrival of walk.arrivals) {
      if (arrival.pulls > left) continue;
      const rest = Math.max(0, need - arrival.got - 1), after = left - arrival.pulls;
      const then = arrival.net ? this.plainRow(rest, after) : this.row(rest, after);
      const end = Math.min(then.length, out.length - arrival.sixes);
      for (let k = 0; k < end; k++) out[k + arrival.sixes] += arrival.mass * then[k];
      this.meter.steps += end;
    }
    for (const { sixes, got, mass } of walk.waiting[left] ?? []) if (got >= need && sixes < out.length) out[sixes] += mass;
    return out;
  }
  private row(need: number, left: number): Float64Array {
    if (!need && this.type === 'single') return this.plainRow(0, left);
    const rows = this.rows[need] ??= [];
    // With nothing left to find a stretch is followed by another of the same kind: shortest first.
    if (!need) while (rows.length < left) rows.push(this.join(this.fresh, 0, rows.length));
    return rows[left] ??= this.join(this.fresh, need, left);
  }
  private plainRow(need: number, left: number): Float64Array {
    const rows = this.plain[need] ??= [], found = rows[left];
    if (found) return found;
    const tail = atLeastLaw(this.share, need, this.counts[left].length - 1);
    const row = this.counts[left].map((mass, k) => mass * tail[k]);
    return rows[left] = this.counted ? row : Float64Array.of(row.reduce((sum, mass) => sum + mass, 0));
  }
  /** P(exactly k 6★ in t pulls from zero pity), for every t: by where the first 6★ falls. */
  private plainCounts(): Float64Array[] {
    const counts: Float64Array[] = [];
    for (let t = 0; t <= this.pulls; t++) {
      const row = new Float64Array(mostSixes(t) + 1);
      row[0] = t <= LONGEST_GAP ? SURVIVE[t] : 0;
      for (let gap = Math.min(t, LONGEST_GAP); gap > 0; gap--) {
        const then = counts[t - gap], p = GAP[gap], end = Math.min(then.length, row.length - 1);
        for (let k = 0; k < end; k++) row[k + 1] += p * then[k];
        this.meter.steps += end;
      }
      counts.push(row);
    }
    return counts;
  }
}

/**
 * The first fifty pulls of a crossover that bring no rate-up 5★, by where they leave the 6★:
 * from there the next 5★ is a rate-up one. `share` is the rate-up 5★ part of 5★, `six` the
 * featured part of 6★. Fifty pulls are too few for soft pity or the 120-pull guarantee.
 */
export function withoutRateUpFive(share: number, six: number, copies: number): SixStarStart[] {
  const none = 1 - FIVE_RATE * share;
  let states = new Map<string, SixStarStart>([['', { pity: 0, since: 0, got: 0, mass: 1 }]]);
  for (let pull = 1; pull <= 50; pull++) {
    const next = new Map<string, SixStarStart>();
    const add = (pity: number, since: number, got: number, mass: number) => {
      const key = `${pity}:${since}:${got}`, found = next.get(key);
      if (found) found.mass += mass; else next.set(key, { pity, since, got, mass });
    };
    for (const { pity, since, got, mass } of states.values()) {
      add(pity + 1, since + 1, got, mass * (1 - BASE_SIX) * none);
      add(0, since + 1, got, mass * BASE_SIX * (1 - six));
      add(0, 0, Math.min(copies, got + 1), mass * BASE_SIX * six);
    }
    // Ten pulls without a 6★ had their tenth made a 5★ if none came before it: fewer stay without.
    if (pull === 10) for (const state of next.values()) if (state.pity === 10) state.mass *= 1 - share * ((1 - FIVE_RATE) / none) ** 10;
    states = next;
  }
  return [...states.values()];
}
/** Ten pulls without a 6★. */
export const TEN_WITHOUT_SIX = (1 - BASE_SIX) ** 10;
/** Ten of them without a 5★ either, had the first-ten guarantee not been there. */
export const TEN_WITHOUT_FIVE = (1 - FIVE_RATE) ** 10;

/** A crossover's promises on the rate-up 5★: none yet (or fifty pulls not over), the next 5★ is
 *  the first or second of them, both paid, and the next 5★ is a rate-up one. */
type Promise5 = 0 | 1 | 2 | 3 | 4;
const DUE: Promise5 = 4;
/** What a number of pulls that were not a 6★ brought of the wanted 5★, each counted to its goal. */
export class FiveStarLaw {
  private readonly size: number;
  private readonly strides: number[] = [];
  private readonly moves: { to: number; chance: number }[][];
  private readonly featured: OddsOperator[];
  /** copies[state][i]: copies of the i-th goal in a state. */
  readonly copies: number[][];
  readonly start: Float64Array;
  constructor(private readonly rules: BannerOdds, private readonly names: readonly string[], private readonly goals: readonly number[], private readonly meter: WorkMeter) {
    let counts = 1;
    for (const goal of goals) { this.strides.push(counts); counts *= goal + 1; }
    this.size = counts;
    this.featured = rules.type === 'crossover' ? rules.operators.filter(op => op.rarity === 5 && op.kind === 'featured') : [];
    const states = counts * (this.featured.length ? 5 : 1);
    this.copies = Array.from({ length: states }, (_, state) => goals.map((goal, i) => Math.floor(state % counts / this.strides[i]) % (goal + 1)));
    this.moves = Array.from({ length: states }, (_, state) => this.outcomes(state).map(({ to, chance }) => ({ to, chance: chance * FIVE_RATE })));
    this.start = new Float64Array(states); this.start[0] = 1;
  }
  /** A 5★ in this state, whatever the rate that brought it. */
  private outcomes(state: number): { to: number; chance: number }[] {
    const promise = Math.floor(state / this.size) as Promise5, fives = this.rules.operators.filter(op => op.rarity === 5);
    const share = this.featured.reduce((sum, op) => sum + op.share, 0);
    const pool = promise === 1 || promise === 2 ? [{ ...this.featured[promise - 1], share: 1 }]
      : promise === DUE && share > 0 ? this.featured.map(op => ({ ...op, share: op.share / share })) : fives;
    return pool.map(op => {
      let next = promise as number;
      if (this.featured.some(other => other.name === op.name)) {
        next = (promise === 0 || promise === DUE) && this.featured.length > 1 ? this.featured[0].name === op.name ? 2 : 1 : 3;
      }
      const i = this.names.indexOf(op.name);
      const count = state % this.size + (i >= 0 && this.copies[state][i] < this.goals[i] ? this.strides[i] : 0);
      return { to: next * this.size + count, chance: op.share };
    });
  }
  /** How the first-ten guarantee moves the start: a sure 5★ in place of none. */
  surelyFive(): Float64Array {
    const change = new Float64Array(this.start.length);
    for (const { to, chance } of this.outcomes(0)) { change[to] += chance; change[0] -= chance; }
    return change;
  }
  /** How the fifty-pull guarantee moves it: the next 5★ is a rate-up one. */
  rateUpDue(): Float64Array {
    const change = new Float64Array(this.start.length);
    change[DUE * this.size] = 1; change[0] = -1;
    return change;
  }
  /** `read` of the state after each of `from` to `to` pulls that were not a 6★. */
  after(start: Float64Array, from: number, to: number, read: (state: Float64Array) => Float64Array): Float64Array[] {
    const results: Float64Array[] = [];
    let state = start;
    for (let pull = 0; ; pull++) {
      // Once every goal is met for certain nothing changes any more.
      let open = 0;
      for (let s = 0; s < state.length; s++) if (s % this.size !== this.size - 1) open += Math.abs(state[s]);
      const settled = open < 1e-17;
      if (pull >= from || settled) {
        const result = read(state);
        if (settled) { for (let m = Math.max(pull, from); m <= to; m++) results.push(result); return results; }
        results.push(result);
      }
      if (pull === to) return results;
      const next = new Float64Array(state.length);
      for (let s = 0; s < state.length; s++) {
        const mass = state[s];
        if (!mass) continue;
        let stays = 1;
        for (const { to: target, chance } of this.moves[s]) { next[target] += mass * chance; stays -= chance; }
        next[s] += mass * stays;
        this.meter.steps += this.moves[s].length + 1;
      }
      state = next;
    }
  }
}
