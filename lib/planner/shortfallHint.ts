import type { Formula } from './craft';
import type { Source } from './sources';
import type { Phrase, PlannerKey } from './phrase';

/**
 * The sentence under the planner's shortfall cards (components/planner/ShortfallList.tsx),
 * worked out from what the cards show, as a phrase the page words.
 *
 * It said "None of these can be made at the bench, so every one of them is a run or a
 * shop." whenever no short material had a recipe the resolver walks -- which was wrong
 * about the one kind of material it most needed to be right about. A Guard Dualchip is
 * made in the Factory, out of Chip Packs and a Chip Catalyst, by a recipe the planner
 * deliberately does not follow (its ingredients lead down into the chip trades, a cycle),
 * and its card already said "Factory recipe" in the same panel as the sentence denying it.
 * A chip's class trade is the same case at the Workshop. So a short material with a recipe
 * the planner does not walk, and no stage to drop it, is counted as made in the base by
 * the reader, and named; and the sentence only says "every one of them is a run or a
 * shop" when that is what the cards say (a material with no listed source is neither).
 *
 * Pure, and takes the page's own lookups, so it answers from the release's tables like
 * every card beside it.
 */
export interface ShortfallHintTools {
  /** A recipe the reader can declare a craft for (lib/planner/craft.ts isDeclarable): the walkable
   *  ones and the Dualchip, which a card offers a Craft box for. Required, and not the narrower
   *  isCraftable, so a recipe the card offers is never called one "the planner will not follow". */
  isDeclarable: (name: string) => boolean;
  formulaFor: (name: string) => Pick<Formula, 'count' | 'costs'> | null;
  sourceFor: (name: string) => Pick<Source, 'kind'>;
}

/** LMD, EXP or both still short once no material is: a kind, worded by the page. */
export type MoneyShort = 'LMD' | 'EXP' | 'LMD and EXP' | null;

const MONEY_ONLY: Record<NonNullable<MoneyShort>, PlannerKey> = { LMD: 'hint.onlyLmd', EXP: 'hint.onlyExp', 'LMD and EXP': 'hint.onlyLmdExp' };

/** "a", "a or b", "a, b or c". */
function either(words: Phrase[]): Phrase {
  if (words.length === 1) return words[0];
  if (words.length === 2) return { key: 'hint.either2', params: { a: words[0], b: words[1] } };
  return { key: 'hint.either3', params: { a: words[0], b: words[1], c: words[2] } };
}

/** What a run of short materials with no bench recipe comes down to: runs, shops, or
 *  a material the site has no source for (its card's "Elsewhere"). */
function routes(rows: { name: string }[], tools: ShortfallHintTools, one: boolean): Phrase {
  const kinds = new Set(rows.map((r) => tools.sourceFor(r.name).kind));
  const words: Phrase[] = [];
  if (kinds.has('farm')) words.push({ key: one ? 'hint.aRun' : 'hint.runs' });
  if (kinds.has('certificate') || kinds.has('event')) words.push({ key: one ? 'hint.aShop' : 'hint.shops' });
  if (kinds.has('unknown')) words.push({ key: 'hint.elsewhere' });
  return either(words);
}

export function shortfallHint(
  shortRows: readonly { name: string; short: number }[],
  depot: Readonly<Record<string, number>>,
  money: MoneyShort,
  tools: ShortfallHintTools,
): Phrase {
  const total = shortRows.length;
  if (!total) return { key: MONEY_ONLY[money ?? 'LMD'] };

  const craftable = shortRows.filter((r) => tools.isDeclarable(r.name));
  /* "Craftable but blocked one level down" is the case the expandable recipe exists for,
     so the panel counts it rather than asserting it: a short material with a walkable
     recipe, at least one of whose ingredients is also short. */
  const blockedDown = craftable.filter((r) => {
    const recipe = tools.formulaFor(r.name);
    if (!recipe) return false;
    const runs = Math.max(1, Math.ceil(r.short / Math.max(1, recipe.count)));
    return recipe.costs.some((c) => c.name !== 'LMD' && (depot[c.name] || 0) < c.count * runs);
  });
  if (blockedDown.length) return { key: 'hint.blockedDown', params: { count: blockedDown.length, total } };
  if (craftable.length) return { key: 'hint.benchNow', params: { count: craftable.length, total } };

  /* Made in the base, by the reader: no stage drops it, and its recipe is one the
     resolver will not walk -- what its card calls "Factory" or "Workshop" (sourceFor
     puts a stage first, so a chip that drops somewhere is a run, as its card says). */
  const bench = (r: { name: string }) => ['factory', 'workshop'].includes(tools.sourceFor(r.name).kind);
  const byHand = shortRows.filter(bench);
  const rest = shortRows.filter((r) => !bench(r));
  if (!byHand.length) return { key: 'hint.noBench', params: { routes: routes(rest, tools, true) } };
  const rooms = new Set(byHand.map((r) => tools.sourceFor(r.name).kind));
  const where: Phrase = { key: rooms.size === 2 ? 'hint.inBoth' : rooms.has('factory') ? 'hint.inFactory' : 'hint.inWorkshop' };
  const n = byHand.length;
  const made: Phrase = n === 1 ? { key: 'hint.madeOne', params: { name: byHand[0].name, where } }
    : n === total ? (n === 2 ? { key: 'hint.madeBoth', params: { where } } : { key: 'hint.madeAll', params: { count: n, where } })
      : { key: 'hint.madeSome', params: { count: n, total, where } };
  if (!rest.length) return made;
  return { key: 'hint.madeAndRest', params: { made, rest: { key: 'hint.rest', params: { count: rest.length, routes: routes(rest, tools, rest.length === 1) } } } };
}
