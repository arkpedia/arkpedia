# Damage Timeline roster audit

From a hydrated app checkout with generated `public/dps-roster.json`, run

```sh
node --import tsx scripts/audits/audit-dps-timeline.ts
```

Inspect `.cache/dps-timeline/summary.json` for counts. Filter `builds.jsonl` by operator `id`, `slot` (0 for Basic), `module`, `stage` and `rank`. Join to `records.jsonl` by `id` for trait, talent, module and skill text. Keyword matches help find candidates and can include defensive, healing or unrelated effects. The calculator merges the generated roster with the reviewed profiles in `config/dps-profiles.json`.

## Scope and results

With arkpedia-data `76fa71e3c1f88b41c23edc9cf4dd55b0702c660a`, the audit indexed 13,695 source rows. It exercised all 443 operators, their basic attacks, every rank of 978 skills and all 1,479 selectable module stages, including a no-module pass, for 48,311 builds. The source index also includes 66 ISW, RA and SO module stages outside the calculator. A second pass requests five targets at highest rank without a module in `multiple.jsonl`. Skills apply their own target limits.

| Highest rank, no module, default conditions | Basic | Skills |
| --- | ---: | ---: |
| Timeline available | 388 | 448 |
| Positive damage but excluded from Timeline | 0 | 334 |
| No damage in this build, including healing | 37 | 134 |
| Unmodeled or unable to attack | 18 | 62 |

The 448 skill traces comprise 314 duration effects, 133 opening attacks and one deployment effect (Phantom S2). Of the 334 excluded damage skills, 254 still return a per-activation total. A total alone cannot establish when damage lands or what state carries into the next activation.

The repeat check uses 120 seconds, a five-second manual start and one incoming hit every two seconds. The 382 repeatable skills use 304 time, 70 attack and 8 incoming-hit clocks. Across all 18,916 builds with a clock, the SP type and automatic/manual flag matched the operator record. This check does not validate each SP award. Eunectes S2, for example, does not charge without blocking under the default conditions. Stored charges, later-activation choices and conditional SP gains require separate scenarios.

## Interpreting the traces

Each probe starts at maximum promotion and level, potential 1, default combat conditions and a boss with 400 DEF and 20 RES. The first cast starts immediately. The script samples the DPS rate at recorded state changes, omitting the opening burst and the end boundary. For opening skills the remaining samples describe basic attacks. It also runs primary-target HP to the end of the skill or 120 seconds, whichever is earlier, at highest rank for every module stage. All 3,844 such HP traces recorded positive damage. The activation total can use different assumptions, including the selected fixed stacks for Beehunter S2, Bellone S2/S3 and Qiubai S3.

Across ranks, modules and both target scenarios, 54 distinct operator and slot pairs across 30 operators showed more than one rate.

- **Carried state.** Exusiai MAR-Y 2/3, Typhon, Narantuya, Beehunter and Bellone build up over attacks. Ceobe CCR-X 2/3 ramps on Basic, S1, S2 and S3. Astesia and Astgenne gain speed over deployment time. Sankta Miksaparato gains speed on damage. Phantom S2 spends stacks from deployment.
- **Skill windows.** Qiubai S3, Ines S2, Viy S2 and Vulpisfoglia S3 change cadence. Kirin R Yato S1 and Kroos the Keen Glint S2 change hit counts. Carnelian S3, Logos S2, Kichisei S1, Pepe S3, Puzzle S2, Surfer S2 and Thorns the Lodestar S3 change damage over time. Closure S3 gains targets, visible with multiple enemies.
- **Drone focus.** Click, Kjera, Rockrock and Timeslot S1/S2, Minimalist S1 and Lappland the Decadenza S2 change rate as drones focus. Basic attacks, Goldenglow and separate auras remain outside that model.
- **Different HP packets.** Existing finite schedules include poison, extra hits and periodic damage. Unequal packet amounts alone do not imply a varying attack rate. Ascalon S2 and Thorns S3 illustrate periodic effects.

## Follow-up cases

1. **Flat basics.** Inspect Mech-Accord drone attacks between skills, Rathalos S Noir Corne’s ATK gain every five off-skill attacks and Astgenne the Lightchaser’s ASPD per Slow. The latter two also require modeling stack consumption or conditional application.
2. **Missing skill windows.** Ray needs a persistent Hunter magazine and same-target bonus. Executor the Ex Foedere S3 needs ammo consumption and end damage. Blaze S3 combines an ATK ramp and finisher. Gnosis S3 needs Freeze and shatter timing. These remain excluded in the tested builds.
3. **External conditions.** Bellone’s HP-dependent multiplier still uses the selected condition. Sankta Miksaparato S2 assumes continuous ammo use without a lethal shield trigger. The solo encounter cannot establish extra kills, movement, clone attacks, DP payments, random SP refunds or a switch to a different enemy.

The counts measure calculator behavior on the stated inputs. They do not certify exact in-game timing or every possible scenario. See [DPS calculator](dps-calculator.md) for the user-facing model and [DPS audit](dps-audit.md) for the wider mechanics review.
