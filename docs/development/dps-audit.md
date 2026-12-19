# DPS roster audit

Run these checks in a hydrated app checkout with generated calculator profiles and `public/dps-roster.json`.

```sh
npm run audit:dps
node --import tsx --test scripts/tests/test-audit-dps.ts
```

For a fresh checkout use `npm run data:pull` and `npm run generate:public` first. To refresh the browser roster after an action parser change, run `node --import tsx scripts/build/build-dps-enemies.ts`.

The audit fetches the English and Chinese tables at the ArknightsAssets/ArknightsGamedata commit in `data/upstream.lock.json`. For offline runs, use `npm run audit:dps -- output-dir tables-dir`. Put the pinned `character_table.json`, `char_patch_table.json`, `skill_table.json` and `battle_equip_table.json` files under both `tables-dir/en` and `tables-dir/cn`. Check offline file hashes against a known run before relying on a cached copy.

## Reading the results

The default output folder is `.cache/dps-audit`. Open `README.md` for the counts and findings. Filter `coverage.csv` by operator, slot and rank. The raw coefficients and model values are in `ranks.jsonl`. The `reviewed` key means a dedicated implementation. `summary.json` records the input revisions, roster digest and source hashes.

Every basic action and skill rank, including unsupported actions, goes through source and consistency checks. The audit compares the hydrated calculator with the generated browser roster. It also tests extreme defenses, targeting, maximum potential, every stage 3 module path and earlier promotions at legal ranks. The full roster check covers direct module stat modifiers at each stage. It cannot establish parity for module talent changes, secondary effects, SP cycles or exact frame timing in battle.

Every available rank and basic action needs an independent reference for its selected output. The references in `scripts/audits/audit-dps.ts` and `scripts/audits/dps-*-reference.ts` read the source stat curves and blackboards. They calculate the expected amounts separately from the runtime. Fields in `expected` identify exactly which quantities were checked, and blank cells in the CSV indicate unchecked quantities. For example, a trap that only applies a debuff should inflict zero direct damage even if its owner can attack.

The baseline uses maximum promotion and level, potential 1, trust 100, no module and one Boss with 400 DEF, 20 RES, zero injury and elemental resistance, and no active burst. The scope notes identify the selected action and conditions. A matching number establishes agreement under those assumptions. Conditional hits, targeting, attack resets, animation timing, talent uptime, module changes and full encounter totals can still differ.

### Interpreting attack intervals

The same `base_attack_time` field can describe different operations. Check what it modifies before applying ASPD and rounding to 30 fps.

| Skill | Interval before ASPD |
| --- | --- |
| [Rosmontis S3](https://arknights.wiki.gg/wiki/Rosmontis) | Reduce by 50%, from 2.1 s to 1.05 s |
| [Whisperain S2](https://arknights.wiki.gg/wiki/Whisperain) | Reduce by 20%, multiplying by 0.8 |
| [Bassline S2](https://arknights.wiki.gg/wiki/Bassline) | Add 1.3 s |
| [Nearl S2](https://arknights.wiki.gg/wiki/Nearl) | Increase by 130%, multiplying by 2.3 |
| [Asbestos S2](https://prts.wiki/w/石棉) | Increase by 40%, multiplying by 1.4 |

For Asbestos, the English wiki and PRTS disagree. The reference follows the numeric PRTS interpretation. For [Bibeak S1](https://arknights.wiki.gg/wiki/Bibeak/Overview), the single-target baseline includes two separately mitigated Physical hits. The additional Arts projectile requires another target.

The command exits nonzero on source or calculation errors and unresolved review flags. Inspect the source description and actor for each flagged coefficient. Fix the calculation or withhold the result if the selected action cannot be supported. For a genuine secondary effect, document the exact operator, slot and flag set in `adjudication` in `scripts/audits/audit-dps.ts`. A new flag changes the key and reopens the finding.

## Comparing the original 874 partial and unavailable skills

Supply the original rank ledger as the third argument after the output directory and offline tables directory. Use separate directories to preserve the baseline.

```sh
npm run audit:dps -- .cache/dps-followup /path/to/tables /path/to/original/ranks.jsonl
```

The comparison matches operator ID, slot, skill ID and highest rank and rejects missing or changed records. Each of the original 874 skills was reviewed for its action in `scripts/audits/dps-skill-scope.ts`. Summon and conditional damage, self-healing, device and elemental recovery stay in scope. A skill can have both channels under different conditions. Ordinary utility, including resource generation and control without altered damage or recovery, is counted separately. Aak S2 damages an ally. S3 combines the same friendly fire with a self-buff. The reference checks 15 Physical hits against ally DEF of 0, 400 and 1,000 including the 5% damage floor. Only the ally total at 0 DEF goes in the CSV. Enemy DPS must stay unchanged as ally DEF varies.

The original cohort contains 62 utility skills and 812 skills with an action, including a separate Elemental Injury barrier. Across those 8,078 actionable ranks, missing a damage or recovery reference on a hybrid fails the audit. Missing original records or changing an operator's skill identity also fails. Review `summary.json` for the checked counts and `README.md` for mismatches. The utility slots include 53 ordinary attack estimates, counting Saga S1, and nine deferred encounters. The reference checks ordinary damage and rate separately from the skill trigger. For channels that stop attacks, the snapshot is the off-skill rate. See the [utility audit](dps-unmodeled-review.md) for the 52 added after #447.

The before-and-after numeric delta compares damage per action, DPS, HPS and Injury. New fields such as ally damage are shown separately.

Filter `changes.csv` by disposition to find missing channels at the baseline. An action can be meaningful with no sustained DPS or HPS. Check the per-action amounts and scope notes. The independent columns in `coverage.csv` only establish the quantities shown there. A successful consistency check does not certify the whole skill.

## Checking the 708 previously partial skills

Use the saved report root containing `expanded/ranks.jsonl` and `expanded/summary.json`. These are historical inputs. Keep the earlier reports even when the number of partial estimates changes. Pin the EN and CN tables to the expanded report's hashes and use the default-front animation manifest from `arkpedia-sd-assets` at `c90415ec7983c5a0122a300f86cf6c9c7a84704f`.

Run from a hydrated checkout with `REPORT`, `TABLES` and `MANIFEST` pointing to the report root, offline game tables directory and SD manifest JSON file. The first seven commands regenerate the action, module, base talent, secondary, healing and timing projections and browser roster. The remaining commands refresh the current reports.

```sh
node --import tsx scripts/build/build-dps-actions.ts "$TABLES"
node --import tsx scripts/build/build-dps-modules.ts "$TABLES"
node --import tsx scripts/build/build-dps-base-talents.ts "$TABLES"
node --import tsx scripts/build/build-dps-secondary.ts "$TABLES"
node --import tsx scripts/build/build-dps-healing-extras.ts "$TABLES"
node --import tsx scripts/build/build-dps-enemies.ts
node --import tsx scripts/build/build-dps-timing.ts "$TABLES" "$MANIFEST"
npm run audit:dps -- "$REPORT/mechanics-primary" "$TABLES" "$REPORT/audit/ranks.jsonl"
node --import tsx scripts/build/audit-dps-modules.ts "$REPORT/expanded/ranks.jsonl" "$REPORT/modules"
node --import tsx scripts/audits/audit-dps-mechanics.ts "$REPORT" "$TABLES" "$MANIFEST"
node --import tsx --test scripts/tests/test-dps*.ts
```

Read `mechanics/coverage.csv` for the maximum-rank selection, activation and secondary assumptions. `mechanics/ranks.jsonl` gives all 7,074 schedules, expected automatic secondary amounts and HP checks. The module report uses 45 RES for its stage comparisons. The primary and mechanics reports use 20 RES. The accompanying summary records hashes so an input change can be distinguished from a calculation change.

The mechanics audit verifies identities, each skill's rank count and module paths. It uses the pinned animation cues to check the first release relative to the modeled attack period at 30 Hz. It independently calculates the damage of additional automatic events counted towards activation totals. Where a single-target finite HP timeline exists, the HP loss must equal the total. Agreement on the modeled period, an uninterrupted target or a selected trigger cannot establish the same behavior across interruptions, random procs, other actors or changing conditions.


### Repeat timing

In Damage → Timeline, select Repeat when ready. Charging begins at deployment and pauses during the active skill. A permanent activation has no next charge. Fixed interval SP gains use deployment time as their origin. Attack-based gains use the ordinary attack cadence and require an active target. The calculator credits the first eligible frame and never spends an empowered strike on the attack that charged it.

`mechanics/recasts.csv` compares repeatable skill and module pairs with SP fields, including the effect of the selected target tier and module conditions. It covers stages 1 through 3 and potentials 1 through 6. Compare Aak S1 at 20 initial SP with and without the GEE-X HP condition. At rank 10 his first activation becomes available at 8 s with the bonus and 10 s without it. Select an earliest cast of zero to see both timings.

The timeline states assumptions about enemy presence and HP, SP rolls, deployment and skill refunds. The 30 Hz forecast cannot predict the timing of random SP procs, kills, shield breaks, device placement, off-field substitutes or other operators. The Survival and elemental burst planners have separate clocks.

## Checking the 681 remaining partial skills

Keep the historical `mechanics-primary/ranks.jsonl` from the 708-skill audit intact. Run the command from a hydrated app checkout, passing the report root that contains that file. The script pins the original ledger by SHA-256 and reads the current browser roster and calculator profiles.

```sh
node --import tsx scripts/audits/audit-dps-scenarios.ts "$REPORT"
```

The script selects the original 681 skills by operator ID and skill slot at the highest rank with partial coverage. It checks all 6,804 ranks, matching the original skill name and rank count. Every build uses maximum promotion and level, potential 1, 100% trust, one target with 400 DEF and 20 RES, and one eligible recipient. Each rank runs without a module and with every available standard module stage.

The page and audit use the same `components/dps/combatOptions.ts` list. Each build starts with its default settings. The script changes one control at a time, trying every other dropdown choice, reversing each checkbox and testing both endpoints of the ally HP input. It checks that selections survive normalization, invalid position, actor and contact indices fall back to the first option, and reported amounts and activation totals are finite and nonnegative when present. An unexpected eligibility, identity or calculation failure exits nonzero.

Read the generated files under `$REPORT/scenarios/`.

- `coverage.csv` compares the maximum-rank no-module result with the frozen ledger. Default changes use an absolute tolerance of 0.000001 for damage per action, DPS, HPS, healing per heal and Injury. A new optional scenario can leave every default amount unchanged.
- `variants.csv` lists maximum-rank selections, module stages, per-action values, activation totals, average effects and model notes. Blank totals indicate a missing or inapplicable finite window. Expected effects can apply to a secondary event or total alone.
- `ranks.jsonl` records every no-module rank with its changes, available controls across module stages and check counts. `summary.json` records input hashes and aggregate counts. Control and expected-effect categories overlap and include earlier models.

These checks exercise the same formulas as the calculator. They establish coverage and consistency only. They do not test the Cartesian product of settings, establish real enemy trajectories or validate probabilities against observed combat. Use the focused formula tests and the separate primary, module and timing audits for independent comparisons.
