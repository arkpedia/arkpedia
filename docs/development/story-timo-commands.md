# Story reader command evidence

The audit follows each original English instruction through the importer, compatibility patches, selected replies, reader clock and scene state. A mapped cue establishes what the reader asks its renderer or mixer to do. Measuring its placement does not establish how the game draws, times or mixes it.

## Scope and reference strength

| Layer | Pinned comparison | What it establishes |
| --- | --- | --- |
| English source | [ArknightsGamedata 40b8daff](https://github.com/ArknightsAssets/ArknightsGamedata/tree/40b8daff438a09f3b560b807a8b1c69f16545fda/en/gamedata/story) | 471 original chapters, 1,981 parts and 411,500 rows after restoring 22 lines. Relaunch Anchor adds one chapter, seven parts and 286 rows. |
| Reader | Image package `cd758bf6e2f24b61805c019f63c70f64c2940dc2`, art `c3e445e67f358120b445f98e9f59cc3ca65d0a5d` | 1,021,036 directives across those 1,988 parts. The separate catalogue expansion is outside this count. |
| [Timo](https://arknights.timo.beer/) | [Credited scrolling parser](https://github.com/akgcc/akgcc.github.io/blob/master/js/story.js#L1694-L1709), cached Git blob `381fac1e7883c5d0f31844868d72f049340d35d1` | All 41 questionable instructions checked as parser inputs. Duplicate keys resolve to the final supplied value. This is scroll-parser evidence only. The hosted Timo player can differ. |
| [Myrtle engine](https://github.com/Eltik/myrtle/blob/f4a9a572f370fef265f4b65886be0ac03998fabc/frontend/src/lib/story/engine.ts) | 124 contiguous dialogue windows and four endings captured in the prior 183-line investigation | The reader matches 127 of 128 clock boundaries, up from 118 before the overlap repairs. Probe backgrounds used stand-ins. Film duration was excluded. |
| [Mooncell runtime](https://github.com/MooncellWiki/arknights-story-player/blob/0441fb702bca1983e8ce3fceda57d5c4e27a91f2/src/engine/runtime.ts) | Cached isolated command callbacks, without media | An independent check on which values another interpreter requests, including contradictory defaults. |
| Regional script copies | Matching EN, JP, KR, TW and CN commands at 37 of the 41 locations below | The malformed input recurs in those four regional copies. It supplies no corrected values. The one-shot envelope and three game actions were outside this comparison. |

The full disposition count is **64,368 metadata, 954,872 mapped, 1,780 inferred, 13 ignored and three game prompts**. The 25 inferred locations below belong to the earlier set of 267 flagged instructions. The other 226 in that set now have mappings. The wider 1,780 includes ordinary omitted durations and source defaults.

## Commands and fields

The inventory contains 61 normalized groups including malformed rows and 484 distinct command and field pairs. Counts below include repeated directives and aliases after normalization.

| Surface | Source directives and counts | What the reader retains or approximates |
| --- | --- | --- |
| Text and navigation | Name 356,053 · MultiLine 1,734 · Dialog 62,410 · Decision 4,133 · Predicate 5,025 · Delay 71,515 | Stable rows, text styling, clears, waits, indexed replies, conditional branches and folded predicate effects. Ten waits without usable positive values add no time. |
| Script controls | Header 1,976 · SkipNode 8 · SkipToThis 2 | Metadata. The browser supplies its own chapter and line navigation. There is no native skip controller. |
| Lettering | Sticker 5,550 · StickerClear 28 · Subtitle 7,861 · AnimText 245 · AnimTextClean 246 · SpellSticker 15 · SpellStickerClear 10 | Positioned cards, accumulating text, timed clears and location or spell labels. One 7,500-unit width at `act51side/3:670` exceeds the readable size bound. All 15 spell stamps use equal scales, unit opacity and zero angle. |
| Backdrops | Background 16,103 · BackgroundTween 527 · Image 5,473 · ImageTween 1,235 · ImageRotate 18 · LargeBg 122 · LargeBgTween 141 · VerticalBg 32 · GridBg 194 | Crops, rotation, timed moves, panoramas and tiles. Three screen-fit defaults and the repaired crops below remain interpretations. |
| Cast | Character 133,874 · CharacterAction 4,777 · CharSlot 183,898 · CharacterCutin 652 | Slot state, old and new poses, copies, masks, focus, motion, opacity, material and expression changes. See the track check below. One `CharSlot.grad` on `level_act23side_03_end:218` reaches its cue but has no separate portrait gradient animation. A slotless `direction=2` on `level_act46side_st04:568` clears the cast without a distinct directional departure. |
| Effects | CameraEffect 1,984 · CameraShake 14,166 · Effect 1,164 · BgEffect 1,610 · ImgEffect 6 · FocusOut 578 · FocusParam 26 · Warp 7 | Filter, blur, shake, particle and distortion approximations. Authored camera strength wins over `keep`. Eight named chaos settings share the maximum level. Of 92 shakes with duration and fade time, 50 contain unequal values. The reader uses duration for the movement. Warp supplies a name without authored timing. |
| Covers and transitions | Blocker 70,076 · Curtain 1,309 · Interlude 1,041 · Theater 37 | Timed colors, gradients, masks, covers and theater state. Sixteen rapid color inversions are softened to 0.4 s. Seven stay instantaneous. The authored waits remain intact. |
| Panels and props | AvgDisplay 117 · CgItem 138 · HideCgItem 140 · ShowItem 24 · HideItem 25 · TimerSticker 8 · TimerClear 9 | Timed illustration panels, item overlays, clocks, fades and dismissals. Inspected AvgDisplay scales agree on both axes. |
| Sound instructions | PlaySound 39,685 · StopSound 3,445 · SoundVolume 1,506 · PlayMusic 8,349 · StopMusic 9,902 · MusicVolume 1,816 | Scheduling, targeting, stops, fades and gain envelopes inspected using command data only. No music was fetched or reconstructed. |
| Client actions | Video 5 · StartBattle 1 · Tutorial 1 · GoToPage 1 | Five inline video commands, with opening media indexed separately. The three non-video instructions produce reading prompts. |
| Malformed directives | Duration 1 · FadeTime 1 · empty instruction 1 | One detached field reattached once. The other two supply no new action. |

The existing duration audit checks 1,300 omissions and 232 holds. Its overlap pass covers 2,618 cases. The [effect replay](#particle-and-signal-replay) distinguishes the 212 active particle profiles from the 21 CSS treatments.

## The 41 source exceptions

Each source address is `chapter/part:one-based TXT line`. Look up the TXT path in the corresponding chapter's `sections[part].path`. Open `/story/read?chapter=CHAPTER&part=PART#line-ROW` for the zero-based reader address. A direct seek can show a settled state. Advance from the previous line to see a transition. The clock column gives the reader's dialogue arrival in seconds, or the trigger time measured from the start of the ending. There are 39 distinct reader positions in 37 sections.

For the 22 instructions marked **clock**, Myrtle and Mooncell both had probes. The clock compares Myrtle's arrival or terminal time. Mooncell observations refer only to isolated callbacks. The two guide commands share a boundary. Of the 21 distinct probed positions, 20 match Myrtle. **Last** or **differs** compares a repeated field with the scrolling parser. The remaining rows rely on local continuity.

### 25 inferred instructions

| Source | Row | Clock | Reader behavior and check |
| --- | ---: | ---: | --- |
| `act16d5/5:208` | 48 | 7.5 | Blank fade time opens instantly before a two-second fade. Clock matches. Mooncell uses 0.4 s. |
| `act16d5/8:378` | 73 | 4.54 | Infer a 0.7 s pause from the repeated exit on lines 350–355. |
| `act17side/3:578` | 227 | 0.85 | Close to opaque over 0.3 s before the cast change and explicit reopening on 583. **Clock differs** from Myrtle at 0.55 s. Mooncell requests the same opaque 0.3 s close as this reader. |
| `act17side/9:315` | 107 | 3.5 | Last crop wins at (100, −290), scale 1.8. The later wide shot uses (50, 50). |
| `act17side/23:306` | 96 | 6.1 | Infer a 2 s pause from the matching walk and entrance on lines 461–465. |
| `act21side/14:455` | 84 | 9.4 | **Differs**. Repeated X rotation supplies the missing Z. Use X 40, Y −80, Z −80 in light of the three-axis slash on 474. |
| `act24side/9:392` | 66 | 3.53 | Move the left portrait 100 units right in 0.5 s with no vertical offset. Clock matches. |
| `act28side/0:373` | 105 | 1.81 | Blank delay adds no time. Start the hit with the shake at 0.6 s. Clock matches. |
| `act31side/5:634` | 214 | 4 | Last fade wins at 3 s before a 4 s hold. |
| `act38side/16:91` | 35 | 12 | Ramp rain from zero to 0.7 over 2 s using the parallel entrance in the same event. |
| `act40side/2:167` | 58 | 6 | Ramp the cooking loop from zero to 0.5 over 2 s using the later matching entrance. |
| `act42side/15:318` | 130 | 5.2 | Last focus stays in the middle as the masked left copy enters. |
| `act43side/0:391` | 120 | 0.5 | Last focus selects the right speaker while placing the left portrait. |
| `act43side/0:392` | 120 | 0.5 | Last focus again selects the right speaker for Moira's following line. |
| `act50side/6:139` | 53 | 8 | Last fade wins at 1 s, matching the following 1.1× pan. |
| `main_11/23:378` | 116 | 4.46 | Center the blank blade Y coordinate at zero, preserving X 300 and the three rotations. Clock matches. Mooncell lacks this effect. |
| `main_17/1:481` | 183 | 8.5 | Last scale wins at 1.05× on both axes for the second view. |
| `main_17/24:552` | 209 | 8 | Last fade wins at 4 s, followed by a 4.5 s hold. |
| `main_4/5:81` | 42 | 4 | Infer a 2 s close from the paired 2 s reopen and adjacent fade pairs. |
| `main_6/16:158` | 78 | 2 | **Differs**. First alpha opens the scene over 1 s. The duplicate final 1 would keep it black. |
| `main_6/16:185` | 91 | 2 | **Differs**. The repeated sequence also reopens over 1 s. |
| `main_8/40:1067` | 562 | 4.5 | Blank image X centers at zero before the following unit-scale motion. Clock matches. |
| `story_asbest_set_1/0:236` | 68 | 1 | Target the running sand footstep on channel bgs, ramping gain 1 to 2 in 0.2 s. The intended channel still needs a client check. |
| `story_breeze_set_1/0:47` | 19 | 4 | Attach the stray 1.5 s fade once to the empty cast on 46, preserving both waits. |
| `story_glady_set_1/0:350` | 148 | 5.7 | Last cast fade wins at 1.5 s, as in the later Kal’tsit entrance on 404. |

### 13 instructions with no additional action

All 13 clocks match. Mooncell reports zero wait for the ten delay inputs. These rows still have dialogue or other timed effects.

| Source | Row | Clock | Why the reader adds nothing |
| --- | ---: | ---: | --- |
| `act13side/3:946` | 274 | 0 | Negative wait of −0.5 s |
| `act15d0/15:357` | 125 | 1.5 | Missing shake duration with zero strength on both axes. Mooncell issues a nonblocking 10 s zero-strength shake. |
| `act15side/17:939` | 381 | 1.5 | Bare delay |
| `act18d0/0:482` | 148 | 2 | Negative wait of −0.6 s |
| `act18side/11:14` | 1 | 2.7 | Bare delay |
| `act22side/13:119` | 44 | 0.8 | Negative wait of −0.4 s |
| `act38side/16:138` | 43 | 1.3 | Bare delay |
| `act8mini/1:9` | 2 | 5 | Bare delay |
| `main_10/6:221` | 82 | 4.25 | Bare delay |
| `main_14/22:317` | 109 | 0 | Bare delay |
| `main_14/42:290` | 86 | 0 | Unattached duration with no number or target. Mooncell reports an unknown command. |
| `main_5/2:46` | 17 | 3 | Bare delay |
| `story_cement_set_1/0:377` | 137 | 6 | Empty brackets following a dialogue clear. Mooncell requests a redundant dialogue reset. |

### Three game actions

The ending clocks match. The scrolling parser has no equivalent interaction and Mooncell classifies all three as unknown. Real combat, tutorial completion signals and return to a game account remain client-only.

| Source | Row | Clock | Reader behavior |
| --- | ---: | ---: | --- |
| `main_0/0:332` | 138 | 1 | StartBattle for guide_01 presents a combined battle and tutorial notice. |
| `main_0/0:333` | 138 | 1 | Tutorial waits for battle_start in the game. Continue to the aftermath from the same notice. |
| `main_0/1:171` | 74 | 2 | GoToPage home presents the return-home notice with a way back to Stories. |

### Optional prologue transcript

At the end of Prologue, Part 1 (`/story/read?chapter=main_0&part=0#line-138`), open **In-game battle tutorial** and choose **Read tutorial transcript**. The [guide pin](../../config/story-guide.json) uses data commit `30273938f32470dc50bb38ec64b40c0aa8fe63e2`. It adds no chapter, numbered episode, progress row or account state. Each edition retains 35 dialogue popups, 26 separately marked tutorial instructions and four transition lines. Keyword spans and the one Doctor placeholder are preserved. Continue remains available with the transcript closed, open, loading or unavailable.

The [story table](https://github.com/ArknightsAssets/ArknightsGamedata/blob/40b8daff438a09f3b560b807a8b1c69f16545fda/en/gamedata/excel/story_table.json), stage table and two ordered level action lists establish the following sequence.

| Source | Eligibility and result |
| --- | --- |
| `obt/guide/beg/0_welcome_to_guide` | At game start, `guide_01` must be between `UNLOCKED` and `PLAYED`. The section ends with a battle start and wait. The reader requires this exact pair, source revision and next section before offering the transcript. |
| [First battle](https://github.com/ArknightsAssets/ArknightsGamedata/blob/40b8daff438a09f3b560b807a8b1c69f16545fda/en/gamedata/levels/obt/guide/level_guide_01.json) | Four authored story actions call `guide_01_a` through `_d` in order, for 30 rows. |
| `1a_guide_1to2` | After `guide_01`, if `guide_02` is between `UNLOCKED` and `PLAYED`. One direct transition line. |
| `1b_guide_1to2` | At game start, the same second-stage condition also requires `guide_01` between `PASS` and `COMPLETE`. Three alternate restart lines. Both alternatives start `guide_02` and wait for `battle_start`. The reader labels both and never guesses which one occurred. |
| [Second battle](https://github.com/ArknightsAssets/ArknightsGamedata/blob/40b8daff438a09f3b560b807a8b1c69f16545fda/en/gamedata/levels/obt/guide/level_guide_02.json) | Nine authored story actions call `guide_02_a` through `_i` in order, for 31 rows. |
| `2_guide_to_home` | The game resumes here after `guide_02`. The reader keeps the existing Part 2 address and home prompt. |

Each requested edition loads one same-origin file of 8,921–11,271 bytes and verifies its digest. The [local reader tests](../../tests/browser/story-guide.spec.ts) covered opening, closing, skipping, failed integrity checks and retry. The existing [handoff tests](../../tests/browser/story-panel-actions.spec.ts) preserved the battle and home clocks. Desktop and mobile Chromium and mobile WebKit each ran those four cases, four regional checks and a keyboard check at 320 × 568, 640 × 320 and 390 × 844. All 27 runs passed. Regional checks used the pinned JP, KR, CN and TW text blobs with external requests and audio blocked. The transcript never executes pause, deploy, resource, input or account commands. A game instance is required to observe their actual effects, timing and restart behavior.

## Motion and stale portraits

A second offline pass took the first reachable reply selection for each source row. It visited 406,764 readable positions over 2,861 selections and 1,819 visual endings. It sampled the renderer's track calculations, including passing actors and tableaux. Reaching each row once does not exhaust the combinations of inherited scene state.

| Reader position | Observed defect | Regression check |
| --- | --- | --- |
| `main_15/0#line-33` | The left portrait's one-cycle shake sampled only its two resting endpoints. | Its midpoint now moves before the next slide and exit. |
| `story_rockr_set_1/0#line-81` | The right portrait stayed still for the entire 0.2 s beat. | A 0.1 s midpoint now separates the matching start and end poses. |
| `story_cast3_set_1/0#line-217` | Both a 3 s vertical shake and a repeating shake starting 2 s later had zero vertical displacement at zero scatter. | Both tracks now move on Y only and retain their original spans. |
| `story_rockr_set_1/0#line-223` | The 1.5 s vertical shake had the same zero-scatter defect. | The Y movement is bounded by the existing accessibility cap. |

After the fix, all 14,060 sampled powered camera shakes and the powered jump or shake intervals assigned to portraits had movement. The command and timing audit produced identical output before and after the frame fix.

**67 actor cues had no visible target track** in the selected routes. They comprise 48 moves, 10 jumps, seven shakes and two zooms. At the actual cue start, 32 named slots had been cleared, 12 were explicit `char_empty` staging slots, 22 were vacant and one followed a fade to zero opacity. Four apparent tracks without a final still belonged to three endings. The cleanup was behind black at 6.62 s in `act20side/4` and at 7 s in `act25side/17` and `story_snsant_set_1/0`. No settled dialogue row retained a portrait track in a blank slot in this pass.

Nine of the 67 target a side slot while the only newly placed portrait is centered. A local experiment transferring just those cues to center produced four more jumps and five more shakes. The review build retains the authored targets pending independent evidence. The affected reader positions are `act16d5/0` rows 46, 57 and 58, `story_gvial2_set_1/0` row 158, `act21side/1` row 179, `act21side/6` row 24, `act29side/1` row 155, `act37side/3` row 202 and `main_13/9` row 177.

The 67 cues span 50 parts. Only three have earlier decisions. The [reply replay](../../scripts/tests/test-story-timo-commands.ts) tried all 16 prior answer assignments for `main_17/2` row 190, four for `main_17/5` row 72 and 32 for `act37side/3` row 202. None restored the missing target. With the other 64 cues, this checked 116 combinations. Some assignments produce identical routes. A later entrance does not identify the intended performer of an earlier absent-slot action.

### Two unusual portrait fields

Only two English `CharSlot` commands use `grad` or `direction`. The Japanese, Korean, Simplified Chinese and Traditional Chinese scripts at `40b8daff` repeat both commands verbatim at the same source lines. The cached Timo scroll observations, Myrtle windows and Mooncell callbacks do not cover either exact turn. The [episode tests](../../scripts/tests/test-story-timo-commands.ts) replay the pinned English rows with reader patches and the selected reply path.

| Source and reader position | Observed reader behavior | Unverified interpretation |
| --- | --- | --- |
| [WB-3 after, lines 217–228](https://github.com/ArknightsAssets/ArknightsGamedata/blob/40b8daff438a09f3b560b807a8b1c69f16545fda/en/gamedata/story/activities/act23side/level_act23side_03_end.txt#L217-L228), `act23side/7#86` | The right portrait moves from (100, 0) to (350, −60) while opacity falls from 1 to 0 over the same 1.0–1.5 s interval. It stays invisible. The center portrait fades at 2.0–2.5 s, the replacement enters at 3.5 s and dialogue appears at 5.0 s. | Line 218 retains `gradient: true` on the actor cue. The reader applies the explicit opacity ramp. No source defines a second spatial gradient, its axis or its timing. |
| [OS-ST-4, lines 564–571](https://github.com/ArknightsAssets/ArknightsGamedata/blob/40b8daff438a09f3b560b807a8b1c69f16545fda/en/gamedata/story/activities/act46side/level_act46side_st04.txt#L564-L571), `act46side/24#260` | Enya was in the center. The slotless command clears the cast at the keyboard cue. Both narration rows are free of held or departing portraits. The first waits 3.5 s. | Line 568 supplies only `direction=2`. There is no slot, character action, endpoint or duration. Numeric curtain directions provide no evidence of a portrait departure. |

The times are relative to the start of each row. A direct game recording or an authoritative interpreter trace would be needed to verify a distinct gradient or exit effect.

## Supplemental English commands

The [companion pin](../../config/story-catalogue-supplement.json) at data commit `6d38ef4eec9505d94065dc9df8b36380ff75338b` adds 558 groups and 946 positions. The figures count each address, so repeated introductions and ending aliases appear more than once. There are 934 distinct source keys. Source line numbers after a colon are one-based. Reader rows after `#` are zero-based.

| Form | Positions | Imported rows | Evidence and limits |
| --- | ---: | ---: | --- |
| Framed story | 83 | 5,848 | All 71 distinct scripts replayed through the visual importer and native parser. Their 12,500 bracketed instructions expand to 14,230 at the 83 addresses. All 83 outputs matched the pinned rows, including 82 overlap adjustments. |
| Module prose | 490 | 9,323 | Pulled from the equipment descriptions. `uniequip_003_lumen/0#8` now closes the source's mismatched italic tag. |
| Plain text | 211 | 4,777 | Paragraph order and emphasis use the normal text parser. These scripts supply no framed scene. |
| Conversations | 160 | 2,687 | Titles, dividers, dialogue, narration, inner voice, rewards and branch prompts. The 17 prompts supply 38 options. The reader presents reward text without awarding an item. |
| Tutorial popups | 2 | 14 | Fourteen popup bodies and fourteen explicit two-second waits. Twelve waits precede the following row and two run after the final row. |

The [hydrated-package replay](../../scripts/tests/test-story-timo-commands.ts) visited 22,379 readable rows and 71 endings over 1,005 reply selections. The 22,649 imported rows include 270 predicate markers. All 226 decisions and 380 options retain their addresses. The replay checked 4,862 occupied slots against their final frames and found no missing or stale portrait track on a readable row. Combinations of prior replies beyond these selections remain untested.

### Additional fields and recovered actions

- Framed scripts produced 1,082 fades, 79 pans, 181 camera shakes, 26 camera filters, 186 actor actions, 26 tableaux, 37 item panel operations, two cut-ins and 14 interlude panel operations. Seven `CharSlot` focus-only updates change selection without creating a motion track. The expansion deliberately leaves out 892 music and sound controls. It provides no additional audio package.
- The only new framed command was `ConsumeGuideOnStoryEnd` at `act17d1/0:2`. It records a client tutorial flag and has no web equivalent. Three `Delay` instructions include an undocumented `black=true` field at `act5d1/0:23`, `act5d1/1:25` and `act17d1/0:9`. The reader keeps the 2, 2 and 1 second waits respectively and follows the surrounding explicit blockers. No independent evidence establishes a separate color effect. Chat bubble styles, divider styles, lower-popup coordinates and tutorial skip or auto restrictions remain client presentation metadata.
- The archive restores six continued popup bodies on `act17d7/2#4–7` and `act17d7/3#0–1`, plus two spans of keyword emphasis. Both the English and four regional imports use the same continuation boundary. A continuation cannot consume a blank line or a directive. In both copies of the introduction, `act17d7/0#39` and `act17d7/1#39`, a right-side jump follows a centered actor on row 38. These are the only two remaining supplemental actor cues without tracks. The right slot is empty.
- The six Luo scripts reference Ah Gen as `avg_npc_598_1#1$1` through `#10$1` and Biu as `avg_npc_604_1#1$1` through `#7$1`. Across 394 source fields, the old inventory discarded these 17 missing expression IDs. The new projection keeps them and restores 59 actor actions. The current art revision uses the two static NPC archive images. An exact future portrait inventory can supersede these fallbacks. Motion, masks and placement are testable now. Their individual facial expressions remain unavailable.
- The two [archived scene files](https://github.com/fexli/ArknightsResource/tree/6def0f62d59cbdf42f07046cb0064d07c53be578/avgs) resolve only by exact filename and art revision. `31_luo_i1.png` appears at `act13mini/0#238`, `#244` and `#247`. `31_luo_i2.png` appears at `act13mini/4#6` with a 30-second pan. Two `fadeime` misspellings at `act13mini/4:104` and `:107` now give row 44 cast transitions of 0.3 and 0.5 seconds. The original 1,988-part command audit remained byte-identical after this normalization.

### Conversation timing

The 2,077 delay fields comprise 1,765 dialogue, 205 narration, 78 inner voice, 17 option and 12 reward commands. All five regional inputs agree on the distribution. Eighteen waits are zero. The other 2,059 range from 0.3 to 5, with 1,439 equal to one. The importer interprets a positive delay as **one skippable wait in seconds before the row**. Choices and awards also have this field. Multiplying by the number of letters would hold one 176-character narration for 704 seconds. The generator rejects unfamiliar values above five seconds for review. Text speed remains independent.

After branches and repeated destinations expand, the English projection has 2,415 such rows, split across 447 monthly squad conversations, 282 witness rows and 1,686 Siracusa rows. `rogue_1_month_team_1/0#2` waits 0.5 seconds. `act21side/28#10` waits two seconds for the three-option question and one second for the selected response. The interpretation is inferred from the fields and neighboring commands. A game instance is needed to confirm the original delay phase.

## Particle and signal replay

The offline survey regenerated the checked-in summaries from cached numeric observations, with 233 timed resources, 112 phase records and 212 emitter profiles. The remaining 21 treatments use CSS, including 18 with active controllers and three with no controller or emitting system. Replaying the 1,988 original and 946 supplemental parts found 223 original and one supplemental placement of these 21 effects. Every trigger reached its appropriate impact, atmospheric or image layer. The extra placement is `dim_openeye` at `rogue_5/6#24`.

| Treatment | Placements | What the renderer uses |
| --- | ---: | --- |
| Ten impact overlays | 133 | The impact forms of `blackmask` and `whitemask`, `confusion_connect`, `dust_step`, both fist motifs and four slash variants. The separate ambient masks have emitter profiles. |
| Eight controlled atmosphere overlays | 80 | Two blinks, two eyelid effects, two wolf-eye effects, `confusion_loop` and `line_01`. The two four-second eyelid clips expose no supported animation tracks. Their aperture motion is approximate. |
| `distorsion` | 3 | One-shot signal at `act21mini/4#32`, `#193` and `#405`. The first two run from 7.3 to 9.3 and 3 to 5 seconds. The third has no explicit clear and uses its five-second descriptor. |
| `picturetube` | 6 | Two-second scan over a held texture at `act44side` parts 5, 12, 13 and `act47side` parts 0, 16, 17. The layer lasts until replacement or clear. |
| `screendistortion` | 2 | Five-second scan on the `66_i09` image layer at `main_16/13#244` and `main_16/15#42`. |

Local Chromium reproduced a second scan after seeking past the trigger and advancing once. The renderer now keeps the original scan delay during uninterrupted play and restores only the held texture after a seek. The [browser tests](../../tests/browser/story-picture.spec.ts) exercised this on `act44side/5#63–65` and `main_16/15#42–44`. Both tests for signal restoration and Luo art placement passed on desktop and mobile Chromium and mobile WebKit. External requests and audio were blocked. Substitute images established source selection and stage behavior only. Native shaders, depth, mask blending, particle curves, colors and frame-accurate synchronization still require a game comparison.

## Doctor names and translated scripts

The original English reader canonicalizes both literal Doctor text and nickname fields to the same visible word. A direct replacement would also change the literal second answer at `act14side/2#line-289`. Instead the offline generator substitutes fixed-width sentinels for script variables before parsing. It then matches every resulting row, decision, predicate and speaker to the pinned transcript. Only the marked offsets, title flags and alignment keys travel with the app.

- The 1,988-part set contains 575 variables across 195 parts, including 452 with an explicit Dr. prefix. The separate English catalogue adds 11 occurrences across five addresses from six distinct source variables. Repeated introductions explain the additional copies.
- The combined 200-part projection edits 598 rows with 606 text placements and 15 answer placements including repeated branch text. The app checks the package, source revision, section key, stable row address and exact text at the stored offsets before applying changes. A mismatch keeps the original section. Clears, choices, speaker IDs, bookmark targets and scene clocks retain their identities.
- The regional helper handles the local source directly. With a name and with the default, 552 Japanese, 573 Korean, 577 Traditional Chinese and 577 Simplified Chinese markers passed through the parser without leftover sentinels. These 2,279 spans establish marker recovery only. Each translated script still needs its own layout and branch checks. A Korean title following the name keeps its honorific without repeating the title when the field is blank.
- The display name stays outside synced reader settings, progress exports and links. Manual copying of displayed dialogue includes its personalized text. Blocked local storage falls back to the current tab.

## Field dialogue, challenges and optional tutorials

The [catalogue inventory](story-timo-catalogue.md) covers regional availability, source digests and on-demand size. These transcripts keep their own source positions outside numbered episode progress. An action such as an inventory check, item award, battle start or camera focus has no effect in a transcript.

### Reclamation dialogue and reading order

The three [Fire Within the Sand](https://arknights.timo.beer/reclamation/fire-within-the-sand), [Tales Within the Sand](https://arknights.timo.beer/reclamation/tales-within-the-sand) and [Relaunch Anchor](https://arknights.timo.beer/reclamation/relaunch-anchor) menus were checked on 1 January 2027. Their readable totals were 7, 12 and 7. The second and third menus also listed two and one introductory videos respectively. No playback comparison was made for those videos.

The Fire Within the Sand menu places Main quest after the introduction, then three endings, Manticore Killer and Liaison. Tales Within the Sand places each act before its own ending after Prologue and Arrival. The last four field groups follow Ending 3. Relaunch Anchor already had its seven positions in order. The chapter controls use the same underlying field records as archive search. The ten added links leave all numbered URLs and counts intact.

| Timo group ID | Local source files | Local English words | Timo menu words |
| --- | ---: | ---: | ---: |
| main-1-click | 27 | 8,308 | 7,911 |
| mantic-1-click | 7 | 1,588 | 1,588 |
| trademan-1-click | 4 | 1,712 | 1,712 |
| main1-1-op | 7 | 983 | 983 |
| main2-1-op | 5 | 682 | 682 |
| main3-1-op | 5 | 706 | 706 |
| miner-1-op | 2 | 235 | 235 |
| xbele-1-ed | 3 | 257 | 257 |
| clking-1-react | 2 | 328 | 328 |
| cook-1-op | 9 | 623 | 623 |

The data tests count whitespace-separated words with letters or digits across all authored responses. This comparison excludes speaker and option labels and angle-bracket spans. The actual reader keeps the choices and literal terms. Matching totals alone cannot prove identical wording, branch availability or order.

The retired RA1 activity lacks a dialogue sequence table. Its three groups retain numbered script IDs, including the separate appearance, click and variant scripts. Main quest has 100,340 source bytes, 638 named lines, 82 prose lines and 127 option labels across 99 decisions. Manticore Killer has 24,862 bytes and 159 named, 22 prose and 55 option labels. Liaison has 22,166 bytes and 129 named, 31 prose and 55 option labels.

**Unresolved Main quest difference.** The Timo scroll view showed seven turns and two replies at the first gate, with 619 progress entries. Local tests reproduce that first gate and verify both paths separately. Counting every local line and option yields 847, or 497–527 when taking one response per decision and counting each set of offered labels. No single file accounts for the 397-word difference. Several combinations fit that total. The complete local archive therefore keeps all 27 files and identifies the alternate paths. Later Timo selections and live inventory conditions remain unverified.

In RA2 the original NPC dialogue table supplies the order, including the opening before the closing in main1_3 and the Tuye scene before cook_3_react. Numbered values and response predicates govern each dialogue. Changing an earlier reply clears later answers. Explicit jumps and **Show all replies** expose alternate material. Conditional responses stay marked and the reader never writes those choices to progress.

### Source coverage and exclusions

| Source | Included | Boundary |
| --- | --- | --- |
| Retired RA1, YoStar 0d714c54 | 73 field, eight training and nine guide scripts per English, Japanese and Korean edition | One generic fallback is excluded. Five English duplicate IDs share their text. English has 66 conversations, one notice and 17 tutorials. Missing translated field routes disclose English fallback. |
| RA2 and RA3, 40b8daff | 186 field files per language, including 147 with speakers and 33 unsigned notices. The other six contain controls only. The English sources contain 1,066 signed turns, 148 unsigned turns, 206 decisions and 313 options before alias merging. | Four duplicate English records share existing entries. NPC IDs, completed tasks, level scripts, token fields and the sktok_xb2dor_1 skill bind 179 of the 180 nonempty files. Two Aosta lines in dialog_sandbox2_11_a appear under **Other dialogue** with no asserted trigger. |
| RA2 and RA3 guides | 53 tutorials covering the 15 level files and 38 further prompts, including both challenge guides | Dummy or restart-only prompts add no story. The five lines in trig_guide_cat_rush_enemy keep their text without a speaker. Its portrait bavg_npc_001 appears with both a masked label and Pepe in different story states. |
| IS2 bosses | 24 named lines across the four actual operations ro1_b_6 through ro1_b_9 | The same regional endings connect the exact 291, 292 and 293 portraits to adjacent speaker names. No People identity is inferred. |
| IS4 and IS5 | 13 challenge books sorted by archive and challenge IDs, plus 12 Nymph prompts for Face-Off | The two additional files whose names contain challenge belong to RA2. The IS5 guide uses its explicit custom operation and DUEL node. |
| Activity tutorials | Two BF-1 scripts, one BF-3 and five UO-TR-1 scripts in each edition | The activity stage table and wave actions identify these eight files. The BF-3 ending confirms the Conviction and Closure labels. Click and U-Official use direct character IDs. All 32 dialogue popups and 21 instructions are readable. |

Of 105 additional English mode scripts with 536 text rows, the four IS2 operations, one IS5 tutorial and eight activity scripts account for 89 rows. The other 92 files contain 262 Tutorial and 185 PopupDialog turns. These are gameplay instructions and sometimes character banter. No Story chapter link, decision or explicit named dialogue tag establishes a reading position for them. The reader leaves them outside the numbered and supplemental narratives.

| Remaining mode | Files | Text rows |
| --- | ---: | ---: |
| Mechanisms and weekly training | 46 | 150 |
| act1arcade | 6 | 55 |
| act1enemyduel | 1 | 5 |
| act1football | 6 | 29 |
| act1vhalfidle | 1 | 29 |
| act2multi | 3 | 18 |
| act2vmulti | 14 | 82 |
| multiv3 | 15 | 79 |

The [browser checks](../../tests/browser/story-lore.spec.ts) cover search and nested choices, route switching and fallback, full replies, localized tutorials, focus restoration and unchanged chapter progress. The tests use local text fixtures with external media blocked. A game instance is still needed to verify live reveal states, unlock conditions, branch availability, timing, motion and audio.

## Reproduction

Use the app checkout for the commands below. Set `DATA` to the data checkout containing the supplemental catalogue and marker generator, `EN` to the authorized pinned game-data checkout, `READER` to the local immutable story-reader directory, `AUDIO_INDEX` to the associated JSON manifest and `ROUNDTRIP` to the local Relaunch Anchor fixture root. No music files or network requests are needed.

```sh
node --import tsx scripts/audits/story-command-coverage.ts "$EN" "$DATA/importer/scripts/imports" "$READER" "$AUDIO_INDEX" --sandbox-roundtrip "$ROUNDTRIP"
STORY_READER_FIXTURE_DIR="$READER" node --import tsx --test scripts/tests/test-story-{doctor,timo-commands,stage,picture,command-playback,command-coverage,command-overlap,effect-timing,motifs,effects,particles,particle-animators,particle-timing}.ts
node --test "$DATA/importer/scripts/tests"/test-story-catalogue-{supplement,languages}.mjs
node --test "$DATA/importer/scripts/tests"/test-story-{battle,guide,lore,tutorials}.mjs
node --import tsx --test scripts/tests/test-story-lore.ts
node --import tsx --test scripts/tests/test-story-guide.ts scripts/content/pull-story-guide.test.mjs
node --import tsx "$DATA/importer/scripts/imports/story-doctor-markers.mjs" "$PWD" "$EN" "$READER" --check
node --test "$DATA/importer/scripts/tests/test-story-doctor-markers.mjs"
```

The supplemental tests use the locally hydrated `public/story-reader-supplement/<revision>` tree from the [catalogue workflow](story-timo-catalogue.md). For the offline particle survey, run `node --import tsx scripts/audits/story-particle-timing.ts "$EN" "$READER"` with the existing `.cache/ops-story-timings.json`, `.cache/particles-measurements.json` and `.cache/particles-animators.json` observations. The browser checks are named `a restored signal` and `the Luo story` in `tests/browser/story-picture.spec.ts`. Reuse a running local reader with the pinned JSON fixtures and external media blocked.

For the prologue generator run `node "$DATA/importer/scripts/imports/story-guide.mjs" "$EN" "$LEVELS" "$PACK" --check`. The level checkout supplies the two guide maps and the local Git object pack supplies missing regional blobs. Every file must match the source tree at `40b8daff`. The offline source loader uses the local data commit to seed the five verified projections.

For field and tutorial checks use the level checkout, the local script pack and the historical source directory described under Optional Integrated Strategies and Reclamation Algorithm reading in the data repository importer guide.

~~~sh
node "$DATA/importer/scripts/imports/story-lore.mjs" "$EN" "$PACK" "$HISTORY" "$LEVELS" --check
node "$DATA/importer/scripts/imports/story-tutorials.mjs" "$EN" "$LEVELS" "$PACK" --check
~~~

For an intentional source update, review changed markers and title handling, regenerate the data artifact without `--check`, copy `importer/story-doctor-markers.json` byte-for-byte to `lib/story/storyDoctorData.json`, review the pinned checksums in both test files and rerun the checks. Nothing in this workflow changes the live data pointer.
