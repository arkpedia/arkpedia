/**
 * What each enemy pool asks of a squad, as a phrase rather than as a shopping list.
 *
 * This used to be a rule with a count and a predicate -- "wants 2 operators that can
 * hit air" -- and the companion would rank the roster against it and offer six. That
 * was the wrong shape of answer twice over: the pools are drawn, not chosen, so the
 * requirement is a fact about the run rather than a list to satisfy, and satisfying it
 * by tier order spent slots proving the warning had been read.
 *
 * So it is a label now, worded by the page (`needs.<kind>` in components/gamemodes/strings.ts).
 * The pool tile carries it, the player knows what the fight needs, and what they put in the
 * squad is theirs to decide.
 *
 * Keyed by the tail of the pool's name, since the groups are filed as
 * "Tactical Training/Flying". Special and Refraction have no entry: no requirement is
 * claimed for a pool nobody has settled one for, and a blank subscript is the honest
 * way to say so.
 */
export const POOL_NEEDS = ['Flying', 'Frequency', 'Elements', 'Continuous', 'Invisible'] as const;
export type PoolNeed = typeof POOL_NEEDS[number];

/** The need of a pool, by the tail of its name, as a kind the page words; null where none is claimed. */
export const poolNeed = (tail: string): PoolNeed | null => ((POOL_NEEDS as readonly string[]).includes(tail) ? tail as PoolNeed : null);

export const poolTail = (group: string) => group.split('/').pop() ?? group;
