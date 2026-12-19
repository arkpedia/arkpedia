# Damage Timeline roster audit

From a hydrated app checkout with generated `public/dps-roster.json`, run

```sh
node --import tsx scripts/audits/audit-dps-timeline.ts
```

Open `.cache/dps-timeline/review.md` for the 225 damage skills excluded by [#446](https://github.com/arkpedia/arkpedia/pull/446). Each row gives the operator, skill slot, action, result and limits. The audit checks the sorted IDs against the original cohort at `ed8997283` and verifies that each reviewed result still matches the HP simulation. The tracked judgments live in `scripts/audits/dps-{attack,cast,stance}-review.ts`. When the archive or a model changes, review the individual entries before updating the counts.

The [61-skill utility review](dps-unmodeled-review.md) tracks the attack behavior of 52 additional skills and records why nine still require an encounter or recipient. The command also writes `.cache/dps-timeline/unmodeled.md` and paired skill and Basic probes in `.cache/dps-timeline/unmodeled-basic.jsonl`.

Open `.cache/dps-timeline/gaps.md` for the operator and skill list. The first table gives a reason for each excluded damage estimate and the earliest tested module level that enables its Timeline. The other tables list unmodeled skills and basic attacks separately. Open `.cache/dps-timeline/mechanics.md` for per-skill magazine, Liberator, Soloblade, summon and incoming-hit cases, including source mentions outside the modeled set. Inspect `.cache/dps-timeline/summary.json` for counts. Filter `builds.jsonl` by operator `id`, `slot` (0 for Basic), `module`, `stage` and `rank`. Join to `records.jsonl` by `id` for trait, talent, module and skill text. Keyword matches help find candidates and can include defensive, healing or unrelated effects. The calculator merges the generated roster with the reviewed profiles in `config/dps-profiles.json`.

For a separate cross-check of Critically Wounded, Bind and HP-dependent targeting, run the command below. The optional directory holds `en/` and `cn/` subdirectories with pinned game tables. Omitting it limits the check to the prepared app records. Open `.cache/dps-timeline/related-mechanics.md` for source counts, file hashes and limitations.

```sh
node --import tsx scripts/audits/dps-related-mechanics.ts [path-to-pinned-tables]
```

## Scope and results

With arkpedia-data `76fa71e3c1f88b41c23edc9cf4dd55b0702c660a`, the audit indexed 13,695 source rows. It exercised all 443 operators, their basic attacks, every rank of 978 skills and all 1,479 selectable module stages, including a no-module pass, for 48,311 builds. The source index also includes 66 ISW, RA and SO module stages outside the calculator. A second pass requests five targets at highest rank without a module in `multiple.jsonl`. Skills apply their own target limits.

| Highest rank, no module, default conditions | Basic | Skills |
| --- | ---: | ---: |
| Timeline available | 391 | 836 |
| Positive damage but excluded from Timeline | 0 | 0 |
| No damage in this build, including healing | 37 | 133 |
| Unmodeled or unable to attack | 15 | 9 |

The 836 Timeline entries include 606 duration effects, 202 opening events and 28 traces that run from deployment. Saga S1 contributes ordinary attacks, with no damage attributed to the DP grant. The opening events include **23 single triggers**. The other 813 entries support a timed skill, deployment or attack trace.

Of the 225 reviewed skills, 202 have attack, deployment, pulse or cast schedules. Another 23 allow one deliberately timed contact. They have no automatic rotation or implied basic attacks. The final six cases use [encounter conditions](dps-calculator.md#encounter-conditions) for movement, position, projectile contacts, Corrosion and stored charges. Zero speed, a missed dash or immunity can suppress damage even with a valid schedule.

The [52 utility skills](dps-calculator.md#utility-skills) have 2,164 builds across 48 operators and 514 ranks. A 45-second check covers ordinary attacks after a pause, attacks that continue through a cast and six personal combat effects. No independent activation hit is attributed to these skills.

The repeat check uses 120 seconds, a five-second manual start and one incoming hit every two seconds. The 659 repeatable skills use 543 time, 103 attack and 13 incoming-hit clocks. Across all 32,145 builds with a clock, the SP type and automatic/manual flag matched the operator record. This check does not validate each SP award. Eunectes S2, for example, does not charge without blocking under the default conditions. Stored charges, later-activation choices and conditional SP gains require separate scenarios.

## Interpreting the traces

Each probe starts at maximum promotion and level, potential 1, default combat conditions and a boss with 400 DEF and 20 RES. The rate probe starts the first cast immediately. All counts in the table use the highest unlocked rank with no module, default conditions and one target. The script samples the DPS rate at recorded state changes, omitting the opening burst and the end boundary. It misses changes confined to a final blast or a post-skill pause, and can count a brief stop after the last round of a magazine. For opening skills the remaining samples describe basic attacks. It also runs primary-target HP to the end of the skill or 120 seconds, whichever is earlier, at highest rank for every module stage. Of 5,734 primary HP traces, 108 dealt no damage without incoming hits. The two-second incoming-hit probe checked all 97 reactive traces and recorded damage for all 97, including 37 that otherwise dealt none. Of the remaining 71 traces, 51 cover skills that pause attacks, four cover Utage S1 rest windows and 12 cover Absinthe S2, Ju S1 and Provence S2 against a full-HP target. Four Violet Mizutsune Orchid S3 probes stop at release, before the arrow reaches the target. The activation total can use different assumptions, including the selected fixed stacks for Beehunter S2, Bellone S2/S3 and Qiubai S3.

Across ranks, modules and both target scenarios, 190 distinct operator and slot pairs across 112 operators showed more than one rate.

- **Carried state.** Exusiai MAR-Y 2/3, Typhon, Narantuya, Beehunter and Bellone build up over attacks. Ceobe CCR-X 2/3 ramps on Basic, S1, S2 and S3. Astesia and Astgenne gain speed over deployment time. Sankta Miksaparato gains speed on damage. Astgenne the Lightchaser gains speed from Slow. Rathalos S Noir Corne builds charges with uninterrupted basic attacks. Phantom S2 spends stacks from deployment.
- **Skill windows.** Qiubai S3, Ines S2, Viy S2 and Vulpisfoglia S3 change cadence. Kirin R Yato S1 and Kroos the Keen Glint S2 change hit counts. Carnelian S3, Logos S2, Kichisei S1, Pepe S3, Puzzle S2, Surfer S2 and Thorns the Lodestar S3 change damage over time. Closure S3 gains targets, visible with multiple enemies.
- **Drone focus.** Basic attacks and supported skills carry drone focus through skill changes for Click, Kjera, Rockrock, Timeslot, Minimalist, Lappland the Decadenza and Goldenglow. Goldenglow uses an expected value for self-destruction. A forced snapshot can disable a timeline or hold focus fixed.
- **Magazines.** Ray, Coldshot and Snow Hunter have timed reloads. Magazines include Ash S2, Wiš'adel S3 and Sankta Miksaparato S3, which react to different timing and targeting conditions. Executor the Ex Foedere S1–S3, Cantabile S2, Doc S1, Fuze S1, Insider S1/S2 and Skybox S2 spend rounds across attacks. The last round and finishing damage are separate events.
- **Resources.** Liberators charge while idle and carry that ATK into the skill. Soloblades use their own remaining HP, skill costs and self-healing for each attack cycle. The incoming-hit interval provides eligible triggers without simulating incoming damage or predicting survival.
- **Selected summons.** The mapped summon, token or aura supplies the damage. Detonation and recall can end that source for the encounter. Separate owner attacks, deployment costs and arbitrary switches between sources stay outside the model.
- **Skill boundaries.** Blaze S3 and Gnosis S3 have timed finishing hits. Seven archived attack windows have a post-skill attack pause. Rockrock S2 uses its Overload duration. The dedicated skill-window tests check HP and DPS across those boundaries.
- **Different HP packets.** Existing finite schedules include poison, extra hits and periodic damage. Unequal packet amounts alone do not imply a varying attack rate. Ascalon S2 and Thorns S3 illustrate periodic effects.

## Reading the gaps

- **Scenario dependencies.** The default result applies to the audited build only. Mr. Nothing S2 requires a specific outcome rather than a weighted combination of attack clocks. Wiš'adel S2 requires a single target for Overload. Ray S2 omits the scenario requiring a timed Sandbeast return. Lemuen S3 requires a lone enemy. Penance S1 has an uncharged estimate only.
- **External events.** Rathalos S Noir Corne S1 depends on an incoming attack. Surtr S3 uses an isolated HP drain and retirement clock without external healing. Sankta Miksaparato S2 assumes continuous ammo use without a lethal shield trigger. The solo encounter cannot establish extra kills, an arbitrary path, clone attacks, DP availability, random SP refunds or a switch to a different enemy.
- **Selected targets.** Bellone uses the tracked enemy HP when available. The selected HP condition applies to custom defenses without a health pool. Multiple builds on one chart share the HP source and its phase changes.

The counts measure calculator behavior on the stated inputs. They do not certify exact in-game timing or every possible scenario. See [DPS calculator](dps-calculator.md) for the user-facing model and [DPS audit](dps-audit.md) for the wider mechanics review.
