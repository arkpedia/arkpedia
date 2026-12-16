# Pull-goal probabilities

The planner worker calls `calculateOdds` in `lib/pulls/exactProbability.ts`,
built on the laws in `lib/pulls/pullLaws.ts`. It is arithmetic on the rules:
no random draws, and no multiplying of chances that depend on each other. The
rules and fresh-banner assumptions remain visible in the goal editor; an exact
calculation does not confirm a future Global roster or resolve an unknown
initial pity balance.

Every plan the page allows gets an answer: any goals, one to six copies, 0 to
100,000 pulls. (Until 2026-12 one state held pity, guarantees and all copy
counts together, and a plan past about 300 pulls was refused as too large.)

## Method

1. **6★ first, 5★ from what is left.** Pity and the 6★ guarantees alone decide
   whether a pull is a 6★. Given that it is not, it is a 5★ at 8/98 whatever the
   pity. So the 5★ goals need only the number of pulls that were not a 6★.
   `together` adds up, over every possible number of 6★, the chance of that
   number with the 6★ goals met times the chance of the 5★ goals in the rest.
2. **How many 6★.** On limited banners and Orienteering the gaps between 6★ are
   independent, so `sixStarLaw` reads their number off the gap's characteristic
   function, at the same cost for a hundred pulls or a hundred thousand. Which
   operator each 6★ is, is an independent pick: `sixStarGoals` deals them out
   one goal at a time and keeps what the missing copies cost in spark tokens, so
   all goals share one wallet.
3. **Guarantees on the featured 6★** (Standard once after 150 pulls, crossover
   within every 120). Everything starts over when the featured 6★ comes, so
   `FeaturedSixLaw` works out one stretch from there to the next and joins
   stretches.
4. **5★ guarantees.** The first-ten and the fifty-pull guarantee depend on the
   pull number. Each is added as a correction: the chance of the histories that
   trigger it, times what it changes from that pull on. The paired rate-up 5★ is
   part of the 5★ state.
5. **The 300-pull gift** is a copy on top of the pulls, not an exchange.

## What is left out

Only entries too small to matter: tails beyond nine standard deviations and
stretches under 1e-14. With the rounding, the probabilities of every possible
number of 6★ still add up to 1 within 2e-11, at any budget. On a Standard or
crossover banner, pulls past the 2,000th are left out once those leave no more
than 1e-5 to chance: more pulls never lose copies, and such a plan reads
">99.9%" either way. Against the earlier calculator, on the plans of up to 320 pulls it
could be run for, the largest difference was 3e-12. The page shows 0.1%.

Certain and impossible are never read off such a figure. 100% needs a rule that
promises the copies (`guaranteedCopies` and the tokens), and 0% a plan that even
the luckiest pulls cannot meet (`fewestPulls`).

## The sampler

`simulateOdds` is the reference the tests compare with. The planner uses it only
for a banner of a shape no verified one has: two 6★ to want beside a guarantee
on one of them, or far more 5★. The result then has `method: 'simulation'`, and
both displays say "Estimated", with the number of runs in the editor.
Its trials have independent deterministic random streams, so target-dependent
early stopping cannot change subsequent trials. The previous shared stream
reproduced the reported 230-pull Orchid inconsistency: 7.11% alone became 7.272%
when one Catapult was added.

The exact calculation under the documented model gives 7.12918727955598% for
six Orchids and 7.12918697960694% with one Catapult as well. Both display 7.1%.
The tests play the rules out pull by pull, with nothing factored out, for every
guarantee on short plans; compare long plans with the sampler; keep figures of
the earlier calculator, closed forms and an independent six-star recurrence; and
bound the work of any plan by counting steps, not time. The slowest plans (six
copies of everything on a Standard banner) take about a second on a laptop.
