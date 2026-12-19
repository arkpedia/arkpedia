# Timeline coverage of the 61 utility skills from #447

Of the 61 previously unavailable skills, 52 now have a Timeline and 9 remain deferred. All are utility in `scripts/audits/dps-skill-scope.ts`. None of their rank descriptions specifies a direct damaging strike. They can change ordinary attacks through pauses, talents or debuffs.

- Attack pauses (12)
- Uninterrupted ordinary attacks (34)
- Personal combat effects (6)
- Deferred pending a recipient or encounter event (9)

## Evidence and limits

The baseline is [#447](https://github.com/arkpedia/arkpedia/pull/447) at `78f4590ed` with arkpedia-data `76fa71e3`. These skills are separate from the 225 that already had damage values in #446. 55 operators account for 604 skill ranks across 2,494 builds including each selectable module stage and no module. The audit also checks each skill at highest rank without a module with five targets requested.

Each probe uses maximum promotion and level, potential 1, one boss, 45 seconds and DEF/RES of 0/0, 400/20, 1000/70. All 2,164 supported builds produced positive primary HP loss in all three scenarios. The 330 deferred builds returned no skill trace. No skill in this group contributes a separate activation total.

Switching only the selection to Basic produced positive HP loss in 7,362 of 7,482 probes. All 120 exceptions were Cairn S1. Rank changes repeat some Basic builds. Ordinary hits are checked against the attack interval in the uninterrupted group. For pauses the audit checks the window length, zero hits during the skill and lower total damage than Basic.

The 12 pauses and 34 uninterrupted skills use Basic for attack damage and interval. These 46 timelines change when attacks land or show that attacks continue. They exclude any talent or conditional module effect missing from Basic, even when the build includes that module. The cadence checks do not validate those effects.

The original review compared the prepared descriptions with the pinned EN and CN skill tables (SHA-256 prefixes `e8451b2528a0` and `90c232db674f`). CN covered all 604 ranks. EN covered 564, excluding Jacinta S1, Yukari Takeba S2 and both reviewed Тоска skills. For Тоска, the [second talent](https://prts.wiki/w/冻河) applies 80% ATK as Arts damage each second for six seconds at E2, extended to eight at potential 5. Trigger application and consumption are separate events.

Run `node --import tsx scripts/audits/audit-dps-timeline.ts` with the prepared roster. In `.cache/dps-timeline/`, join the ID and slot to `records.jsonl` (rank descriptions, traits, talents and modules), `builds.jsonl`, `multiple.jsonl` and `unmodeled-basic.jsonl` (`hpLoss` for Basic and `selectedLoss` for the skill, in the defense order above). The script checks the cohort and measurements. The scope assessments are manual. To regenerate this file after review, add `--write-unmodeled-review`.

## Attack pauses (12)

Each of these skills explicitly stops attacks. The snapshot shows ordinary attacks outside the channel. Timeline suspends attacks and offensive SP gain during the rank-specific window. Allied damage is excluded.

| Operator | Skill | ID and slot | Builds | Behavior and limits |
| --- | --- | --- | ---: | --- |
| Bison | S2 · Intensified Defense | bison:2 | 40 | Suspend attacks during Intensified Defense. Taunt and adjacent DEF have no damage event. |
| Catherine | S2 · Tempered by War | cathy:2 | 40 | Stop Catherine’s attacks. Device Barrier replenishment belongs to its recipient. |
| Chilchuck | S1 · Lockpicks | chilc:1 | 40 | Pause for Lockpicks after the required attacks. Resume offensive recovery afterward. The random DP grant is independent of damage. |
| Earthspirit | S2 · Quicksand Conversion | skgoat:2 | 40 | Replace attacks with non-damaging Slow pulses. Keep the Arts attacks outside the window. |
| Elysium | S1 · Support γ | elysm:1 | 40 | Use the Support γ channel. Sniper ASPD benefits allies. |
| Elysium | S2 · Monitor | elysm:2 | 40 | Use Monitor’s own duration. Locked enemies lose DEF but Elysium stops attacking. |
| Heavyrain | S2 · Group Camouflage | zebra:2 | 40 | Stop attacks for the rank’s camouflage duration. Reacquisition assumes the target stayed in range. |
| Jacinta | S1 · Support γ | jcinta:1 | 40 | Use the shared Support γ channel. Anti-Air Sanctuary only mitigates incoming damage. |
| Myrtle | S1 · Support β | myrtle:1 | 40 | Use the Support β channel. Passive Vanguard regeneration is a separate healing source. |
| Roberta | S2 · Full Auto Modeler | robrta:2 | 40 | Pause for the Modeler recharge. Restocking at the end adds no hit. |
| Saileach | S1 · Support γ | sleach:1 | 70 | Pause for Support γ. Basic excludes the banner’s ASPD bonus outside the channel. |
| Wanqing | S1 · Support γ | wanqin:1 | 40 | Pause for Support γ. The adjacent HP buff does not change personal damage. |

## Uninterrupted ordinary attacks (34)

Ordinary hits continue across these skills. The model assumes the original operator stays alive and in contact under the selected combat conditions. Separate summons, ally effects, defensive benefits and DP are excluded.

| Operator | Skill | ID and slot | Builds | Behavior and limits |
| --- | --- | --- | ---: | --- |
| Ambriel | S1 · Snaring Shell | glaze:1 | 40 | Keep a target already in range. The extended range and Slow need no extra bullet. Basic excludes the distance-based module bonus. |
| Beagle | S1 · DEF Up α | beagle:1 | 7 | DEF Up α changes incoming damage only. Beagle has seven ranks. |
| Bison | S1 · DEF Up γ | bison:1 | 40 | Keep attacks during DEF Up γ. Only S2 explicitly stops them. |
| Bubble | S1 · DEF Up β | bubble:1 | 40 | DEF Up β has no retaliation. Keep the incoming-hit damage rule exclusive to S2. |
| Cement | S2 · Structural Support | cement:2 | 40 | Assume blocking. The model fixes the defensive window at its full duration. Losing DEF stacks on hits does not change attack damage. |
| Chiave | S1 · Charge γ | chiave:1 | 40 | Charge γ grants DP instantly. The timeline adds no Robot-dependent ATK beyond Basic. |
| Closure | S1 · Recursive Tactics | closur:1 | 40 | Hold the reinforcement block state fixed. Shield and increasing DP yields do not add attacks by Closure. |
| Courier | S1 · Charge β | blackd:1 | 40 | Continue through the instant Charge β grant. Basic excludes the module’s blocking bonus. |
| Courier | S2 · Command - Defense | blackd:2 | 40 | Continue through both the immediate and gradual DP gains. The duration adds DEF. Basic excludes the module’s blocking bonus. |
| Croissant | S1 · Auto Defense | moeshd:1 | 40 | The automatically activated DEF and talent boost prevent incoming damage. They do not counterattack. |
| Cuora | S1 · DEF Up β | snakek:1 | 40 | Treat DEF Up β as a defensive buff. Avoid importing S2’s attack pause. |
| Deepcolor | S2 · Visual Trap | deepcl:2 | 40 | Keep Deepcolor’s Arts attacks on a reachable target. Exclude independently placed Tentacles and allied dodge. |
| Fang | S1 · Charge α | fang:1 | 7 | Keep the attack cadence through Charge α. Use seven ranks and no module. |
| Grani | S1 · DEF Up γ | grani:1 | 40 | DEF Up γ leaves basic attacks in place. The Vanguard dodge talent does not deal damage. |
| Gravel | S1 · Shadow Assault | gravel:1 | 40 | Begin at deployment. Decaying DEF does not change the attack sequence. |
| Gravel | S2 · Rat Swarm | gravel:2 | 40 | Begin at deployment. The decaying Barrier affects incoming hits only. |
| Kestrel | S1 · Charge γ | rfalcn:1 | 40 | Use ordinary attacks through Charge γ. The timeline adds no talent critical hits beyond Basic. |
| Liskarm | S1 · Charged Defense | liskam:1 | 40 | Keep firing while waiting for the blocked hit. Showing actual shield and SP times would require an incoming-hit schedule. |
| Magallan | S1 · High-Efficiency Freezing Module | mgllan:1 | 70 | Use Magallan’s own Arts attacks. Slow, Bind and drone recall do not imply drone damage. |
| Matsukiri | S1 · Entry Plan | makiri:1 | 40 | Continue on the field. Both immediate DP and the waiting-zone discount affect deployment. |
| Matterhorn | S2 · Cold Resistance | yak:2 | 40 | Keep attacks through the HP, DEF and RES buff. |
| Mudrock | S1 · DEF Up γ | mudrok:1 | 70 | Keep the selected module conditions during DEF Up γ. Exclude shield recovery and S2’s counter. |
| Phantom | S1 · Phantom of the Night | phatom:1 | 70 | Begin at deployment with Phantom alone. A clone would need its own placement and attack clock. |
| Poncirus | S1 · Charge γ | buildr:1 | 40 | Charge γ grants immediate DP. The later HP bonus changes no attack. |
| Scavenger | S1 · Charge β | scave:1 | 40 | Continue attacks through the instant DP grant. Nearby ally and blocking conditions affect damage only if Basic accounts for them. |
| Shirayuki | S1 · Shuriken | yuki:1 | 40 | Use unchanged splash and interval on enemies already in range. The extra tiles do not imply additional hits. |
| Siege | S1 · Charge γ | siege:1 | 70 | Charge γ grants DP. The timeline uses only the Vanguard buffs included in Basic and assumes no nearby defeats. |
| SilverAsh the Reignfrost | S1 · Pawn Break | svash2:1 | 40 | Use field attacks only. The waiting-zone discount and deployment Barrier benefit a different operator. |
| Swire | S1 · Command and Dispatch | swire:1 | 40 | Keep Instructor attacks. The amplified ATK aura targets nearby melee allies. |
| Texas | S1 · Charge γ | texas:1 | 40 | Charge γ generates DP. A skill-damage module bonus cannot turn it into damage. |
| Verdant | S1 · Verdant Barrier | vrdant:1 | 40 | Apply the passive HP and RES assumption only to the living original. Substitution needs a defeat event. |
| Vetochki | S1 · Desperate Resistance | branch:1 | 40 | Hold the original attack rate. Incoming hits govern defensive SP. The skill-end self-heal belongs in healing. |
| Wakaba Mutsumi | S1 · Belua Multorum es Capitums | mortis:1 | 40 | Keep Mutsumi attacking while alive. Stop on defeat if simulated, since her Substitute can block but cannot attack. |
| Zima | S1 · Charge γ | headbr:1 | 40 | Keep ordinary attacks with fixed blocking. Both the deployment discount and Charge γ affect DP. |

## Personal combat effects (6)

The attack schedule or damage changes with operator-specific conditions. These effects apply to ordinary hits. Activation alone does not cause a strike.

| Operator | Skill | ID and slot | Builds | Behavior and limits |
| --- | --- | --- | ---: | --- |
| Aurora | S1 · Homeland Protector | aurora:1 | 40 | Apply post-skill Stun and the off-skill rest at or below half SP once unlocked. Model blocking and module-dependent recovery without adding overlapping pauses twice. |
| Beehunter | S1 · Flexibility | brownb:1 | 40 | Carry the five-stack same-target talent through passive dodge. Assume uninterrupted contact with one target and use the selected HP condition for module ASPD. |
| Blitz | S1 · Flash Shield | blitz:1 | 40 | The flash deals no direct damage. Apply the talent only during Stun. Use the selected immunity and a four-cast limit. |
| Manticore | S1 · Scorpion Venom | mantic:1 | 40 | Slow adds no damage. Apply the invisibility multiplier to the opener, then restore it only after the talent’s idle interval. |
| Pramanix | S2 · Natural Deterrent | slbell:2 | 40 | Apply rank-specific RES reduction before Arts mitigation. Reuse the below-40% Fragile check and promotion-dependent target cap. DEF loss matters to physical allies. |
| Whislash | S1 · Motivational Skills | sophia:1 | 40 | Apply half of the amplified ASPD bonus at two Block and the full bonus at three. Check whether Whislash herself blocks the target. Recompute attack frames without importing S2’s extra targets. |

## Deferred pending a recipient or encounter event (9)

Expose a named scenario only when the required recipient, incoming hit, movement or placement is known. Some can still show Basic under restricted assumptions. Avoid inferring a teammate’s damage, a kill or a trigger time from skill readiness alone.

| Operator | Skill | ID and slot | Builds | Behavior and limits |
| --- | --- | --- | ---: | --- |
| Alanna | S1 · Pneumatic Power-Up | alanna:1 | 40 | Specify the Support Device recipient and uptime. Apply ASPD and DEF ignore to that recipient only. Leave Alanna at Basic without a device. |
| Cairn | S1 · Covered Consolidation | cairn:1 | 40 | S1 adds HP. Basic currently returns a blocked-enemy Nervous Impairment tick. Verify ordinary strikes separately and require continuous blocking, a gauge and fallout rules before counting burst damage. |
| Enforcer | S1 · Deterring Shot | forcer:1 | 40 | Replace the next attack with a push. Confirm release timing and target return to range. Wall Stun and a possible pit kill have no listed damage value. |
| Enforcer | S2 · Staggering Shot | forcer:2 | 40 | Model the manual displacement and attack interruption separately. Facing, collisions and return to range determine later hits. Do not add push damage. |
| Flametail | S1 · Quick Intuition | flamtl:1 | 70 | Supply the next physical incoming attack for the guaranteed dodge. Consume the talent once on the following attack with the actual blocked count and module multiplier. |
| Shamare | S2 · Cursed Doll | vodfox:2 | 40 | Continue Arts attacks with the Fragile threshold. Tag doll placement separately from stocking. Affected allies need positions and physical hits to benefit from reduced DEF. |
| Yukari Takeba | S2 · Tranquility | yukari:2 | 40 | Select Trigger recipients and their skill times to calculate Arts Abundance. Check the skill-end heal separately. Do not assign the allied buff to Yukari’s own attacks by default. |
| Тоска | S1 · A Man With Nothing | tocka:1 | 10 | On successful Trigger application at E2, arm the next splash attack and timed Arts damage. The ally being attacked consumes the Trigger for Barrier, Stun and talent recovery. |
| Тоска | S2 · A Heart Longing to Howl | tocka:2 | 10 | Arm the same E2 next attack on application. Track recipient skill readiness separately for ASPD, automatic activation and talent recovery. Never grant the recipient’s ASPD to the caster by default. |
