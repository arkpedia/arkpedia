# Story catalogue coverage

This audit compares **numbered English reading positions**. A group may have several
positions, two positions may point to the same script, and a before/after pair
uses two positions. Reading coverage alone says nothing about audiovisual fidelity.

## Reference and scope

The [Timo library](https://arknights.timo.beer/) and [search](https://arknights.timo.beer/search)
expose main, side, vignette and operator material. An operator card can collect
multiple records and modules. The January 1 reader controls exposed five story
languages and 32 interface languages. The raw live English index was inaccessible.
The comparison uses two independent references. The archived projections in
`arkpedia-data` under `source/data/story-{library,chapters}.json` preserve numeric
addresses. The [current English menus](#current-english-menus), inspected
directly on 2027-01-01, establish chapter totals, trailer and gallery counts,
selected routes and stage names.

| Evidence | Groups | Positions | Comparison with the immutable package |
| --- | ---: | ---: | --- |
| [Archived Timo projection](https://github.com/arkpedia/arkpedia-data/commit/87ff52dc143f21bfaa4de52930a17c32dcaf242f) | 1,002 | 2,917 | Every projected ID, category, title, URL and section tuple matched |
| [Projection including Thunder](https://github.com/arkpedia/arkpedia-data/commit/132f926931e363d8bd9456dde57188fbcfefe7af) | 1,003 | 2,935 | All retained, including 18 positions in `act50side` |
| [Data source used for the previous reader supplement](https://github.com/arkpedia/arkpedia-data/commit/dc5122eed5a794d313f78e2ce74bea02907ca682) | 1,020 | 2,951 | Lacked the package's two IS7 groups. Its Mechanist module was absent from the package |
| [Reader package](https://github.com/arkpedia/arkpedia-image-assets/tree/cd758bf6e2f24b61805c019f63c70f64c2940dc2) plus the new companion | 1,022 | 2,974 | All three inputs represented, including `uniequip_002_mcnist`. Arkpedia groups 12 aliases with their scripts and omits 20 external teasers, leaving **2,942 visible positions**. |

The package adds `act21mini`, seven record groups, eight modules and two IS7
groups to the restored projection. Another 18 Arkpedia manga series use a
separate reader. The older importer excluded scene-only rows. There are 37
internal index gaps in 17 groups, including `main_7/13` and `act1sandbox/1`.
The index cannot establish how many trailing scenes were omitted, or turn
each gap into a readable episode. Timo separately exposes material such as
[the TR-17 battle](https://arknights.timo.beer/main/chapter-7/tr-17-battle).
Arkpedia keeps those sparse addresses intact. [In-battle transcripts](#in-battle-transcripts)
use the game stage ID independently. The full live catalogue order and
non-English indexes remain unverified.

## English coverage

This table counts numeric addresses, including alternate names for the same
episode. The original column includes the seven existing Relaunch Anchor files.
The comparison reads each generated chapter and its individual episode files,
then checks the ID, URL, index, code, tag and title against the assembled list.
Of the 2,935 positions in the restored historical projection, 2,895 have
in-app text. The remaining 39 positions added by Arkpedia all have text.

| Category | Groups with text / listed | Listed positions | Original text | Added text | Final text | Other positions |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Main Story | 18 / 18 | 468 | 428 | 36 | 464 | 3 opening films and 14-22 |
| Side Stories | 52 / 53 | 1,214 | 1,029 | 149 | 1,178 | 17 opening films and 19 Limbus entries |
| Vignettes | 21 / 21 | 132 | 126 | 6 | 132 | None |
| Integrated Strategies | 48 / 48 | 240 | 16 | 224 | 240 | None |
| Reclamation Algorithm | 3 / 3 | 16 | 7 | 9 | 16 | None |
| Side Content | 10 / 10 | 32 | 0 | 32 | 32 | None |
| Operator Records | 379 / 379 | 382 | 382 | 0 | 382 | None |
| Modules | 490 / 490 | 490 | 0 | 490 | 490 | None |
| **Total** | **1,021 / 1,022** | **2,974** | **1,988** | **946** | **2,934** | **40 positions without native text** |

The library shows 2,922 distinct scripts, one film and 19 external collaboration
entries. `main_14/39` is the supplied 14-22
before-battle film. Its following text keeps index 41. The 20 other video-only
openings use index zero in [Chapter 10](https://arknights.timo.beer/main/chapter-10),
[Chapter 11](https://arknights.timo.beer/main/chapter-11),
[Chapter 12](https://arknights.timo.beer/main/chapter-12) and the 17 events
listed below. Timo offers **Watch** on those chapter menus. No separate
teaser URL or local file was verified. Arkpedia omits these placeholders
from the chapter list, reading progress and Read next. It provides no
Watch control for them. Readable intros and subsequent script IDs stay
unchanged. The 19
[Pilgrimage of Compassion](https://arknights.timo.beer/side/pilgrimage-of-compassion)
positions link directly to their matching pages, from `8-5-1-before` to
`8-5-14`. Neither the chapter nor Start action prefetches those pages.

The two Contingency Contract positions have distinct source scripts. The
short `crisis_sys` sequence `obt/rune/ui_rune_overall_cc` closes on the
title card and supplies Intro at `act5d1/0`. The event-loaded script
`activities/act5d1/ui_act5d1_cc` includes Dobermann’s training and supplies
System at position 1. The game triggers and labels support this assignment.
The corresponding live Timo pages could not be verified.

### Current English menus

Timo's **Reading stats** and **Settings** count 3,067 stories. All eight
subtotals reconcile with the sources below. The 428 operator files, separate
book galleries, trailers and comics use other counters. Arkpedia's saved
progress keeps its existing numbered episode addresses. Optional transcripts
and lore are accessible independently without changing that progress.

| Timo reading group | Observed total | How the corresponding material was identified |
| --- | ---: | --- |
| Main | 549 | 430 ordinary entries including 14-22, 83 in-battle transcripts, one JT8-1 cutscene link and 35 notes |
| Side stories | 1,215 | 1,049 ordinary links including 19 external episodes, 18 battle links and 148 additional texts |
| Vignettes | 133 | 132 episodes and BW-S-1 |
| Integrated Strategies | 252 | 235 distinct episodes, four IS2 tactical conversations and 13 IS4 challenges |
| Reclamation Algorithm | 26 | 16 episodes and 10 groups of field dialogue |
| Records | 382 | 379 operator groups with 382 episodes |
| Modules | 490 | All 490 English module records, including Mechanist |
| Side content | 20 | Four Terra Night of Rap, three Hymnoi Wisdom 2021, two Barrage Fortress, eight The Ultimate Beautiful Girl, two Terra Investment Masterclass and one Ark No Nights |

All 53 side-story and 21 vignette menus matched by exact English title and
category. All 19 visible in-battle links match chapter and stage code in
relative order. The 53 side menus show 1,067 direct links, 148 additional
texts, 137 Watch First, five Watch After and 33 gallery controls. The 21
vignette menus show 133 direct links and 40 Watch First. A separate Extras
tab can repeat links already counted elsewhere. Only the three groups below
contribute additional texts to these menu totals. The companion also exposes
71 further game-sourced side-story transcripts. Their presence in Timo's
live menus was not established.

The 17 differences between side-story addresses and primary menu links
are accounted for by one external teaser per chapter plus the following
extras. The battle column counts direct Timo links. Watch and battle controls
have no effect on the count of ordinary story texts.

| Source group | Timo chapter with teaser | Ordinary | Extras | Battles |
| --- | --- | ---: | ---: | ---: |
| act15side | [Invitation to Wine](https://arknights.timo.beer/side/invitation-to-wine) | 19 | 0 | 0 |
| act17side | [Stultifera Navis](https://arknights.timo.beer/side/stultifera-navis) | 24 | 0 | 0 |
| act20side | [Ideal City: Endless Carnival](https://arknights.timo.beer/side/ideal-city-endless-carnival) | 18 | 0 | 0 |
| act21side | [IL Siracusano](https://arknights.timo.beer/side/il-siracusano) | 24 | 108 | 0 |
| act23side | [Where Vernal Winds Will Never Blow](https://arknights.timo.beer/side/where-vernal-winds-will-never-blow) | 19 | 0 | 0 |
| act25side | [Lone Trail](https://arknights.timo.beer/side/lone-trail) | 24 | 0 | 0 |
| act27side | [So Long, Adele: Home Away From Home](https://arknights.timo.beer/side/so-long-adele-home-away-from-home) | 19 | 0 | 0 |
| act29side | [Zwillingstürme im Herbst](https://arknights.timo.beer/side/zwillingsturme-im-herbst) | 23 | 35 | 0 |
| act31side | [Here A People Sows](https://arknights.timo.beer/side/here-a-people-sows) | 19 | 0 | 0 |
| act35side | [Adventure That Cannot Wait for the Sun](https://arknights.timo.beer/side/adventure-that-cannot-wait-for-the-sun) | 19 | 0 | 2 |
| act37side | [Ending a Grand Overture](https://arknights.timo.beer/side/ending-a-grand-overture) | 18 | 0 | 0 |
| act38side | [I Portatori dei Velluti](https://arknights.timo.beer/side/i-portatori-dei-velluti) | 24 | 0 | 2 |
| act40side | [Such is the Joy of Our Reunion](https://arknights.timo.beer/side/such-is-the-joy-of-our-reunion) | 19 | 0 | 0 |
| act42side | [The Masses' Travels](https://arknights.timo.beer/side/the-masses-travels) | 24 | 5 | 0 |
| act44side | [Ato](https://arknights.timo.beer/side/ato) | 19 | 0 | 0 |
| act46side | [Retracing Our Steps](https://arknights.timo.beer/side/retracing-our-steps) | 24 | 0 | 2 |
| act49side | [First of A Thousand Autumns](https://arknights.timo.beer/side/first-of-a-thousand-autumns) | 24 | 0 | 3 |

- IL Siracusano has 108 Solo Actions. In the pinned English task order
  Agenir and Ben have eight each, Danbrown 12, Demetri eight, Giovanna 11,
  Lappland eight, Lavinia 10, Leontuzzo 15, Sora 12 and Texas 16.
- Zwillingstürme im Herbst has 28 witness interviews followed by seven
  challenge texts, starting with Vedunien’s Collapse.
- The Masses' Travels has Broken Lens, Empty Case, Empty Frame, Empty
  Sculpture and Workshop Key.

### Alternate names and persistent links

Comparing the full English episode files across all 2,934 addresses
found 2,922 distinct paths and 2,922 distinct file digests. No two
different paths had an identical file. Twelve pairs repeat a full script,
including the same 739 rows across those pairs in each of the five
editions. Only the following exact pairs collapse in the menu.

| Chapter | Earlier address and visible title | Preserved alternate address and searchable title |
| --- | --- | --- |
| IS2 | 0 Prologue | 5 Opening |
| IS2 | 1 Crimson Finale | 6 Curtain Fall |
| IS2 | 2 Ridiculous Comedy | 7 True Mastermind |
| IS2 | 3 Grand Opening | 8 Start of the Show |
| IS2 | 4 Silent Chapter | 9 First Draft |
| `act1lock`, `act3fun`, `act4fun`, `act5fun`, `act6fun`, `act17d7`, `act1vautochess` | 0 Intro | 1 Intro |

The shelf and reader present **2,922 unique scripts**. IS2 keeps the
original five episodes and their alternate links. The seven repeated
openings reduce the legacy extra catalogue from 32 to 25. Five of those
25 are additional Arkpedia texts, the two Contingency Contract entries,
Stronghold Protocol, Stationary Security Service and Defense Protocols.

The projection tests the entire English script, path and four translated
objects before combining an address. Existing links still open at the requested
part and line. Both names remain searchable and Previous and Next skip the
duplicate. Either address can mark that episode complete. An explicit reset
clears the matching pair and keeps unrelated records. Imports and exports
preserve historical IDs and saved positions. The LTTB battle anchor moves
from the redundant opening to the surviving Intro.

## Mapping and limitations

- The primary [English game tables](https://github.com/ArknightsAssets/ArknightsGamedata/tree/40b8daff438a09f3b560b807a8b1c69f16545fda/en/gamedata)
  supply 490 `uniequip_table.equipDict[id].uniEquipDesc` texts and 445
  positions from 433 distinct scripts. Brackets in module prose stay literal.
  Two module titles in the historical list reused Amiya’s Caster name.
  Verified owner records supply **Amiya (Guard), AFT X** for
  `uniequip_002_amiya2` and **Amiya (Medic), INC X** for
  `uniequip_002_amiya3`. Their original IDs and module text remain intact.
  The 12 repeated positions preserve five IS2 archive aliases and seven
  duplicated event openings. Older IS groups use the topic, ending and
  monthly-squad records. `sandbox_1` keeps indices 0, 1, 3, 5 and 7.
- The [archived Global scripts](https://github.com/PuppiizSunniiz/ArknightsGameData_YoStar/tree/0d714c5426d7f3d947607122eab688fa72d5f4eb/en_US/gamedata/story/activities)
  supply four `act1sandbox` positions and `act17d1/0`. The
  [archived vignette scripts](https://github.com/akgcc/akgcc.github.io/tree/e51a17c62db332f19f1b031095c3cd6d2472d5c4/gamedata/en_US/story/activities/act13mini)
  match the six `act13mini` titles and paths in the primary `story_review_table`.
  The importer checks all eleven Git blob IDs. Each chapter links to its own source.
- All 65 blank titles are filled. `main_9/0` uses the recap, `act12side/20`
  uses DH-TR-1, chapters 10–13 use 35 numbered notes, and `act29side/24–51`
  use 28 numbered interview scripts and witness names from `investDataMap`.
  The 12 challenge-book stories in `act29side` and `act42side` match
  `story_review_meta_table` titles and text IDs.
- For `act21side/25–132` the ten character labels match the 108 distinct
  task and option destinations in `activity_table.siracusaData`. Each
  character's scripts follow numeric filename order. All 17 prompts and
  38 answers use the source option table. The old projection omitted paths.
  Character sequence, note order and interview order come from the pinned
  archive. Matching the current menu totals cannot establish their exact order.
- The companion adds 22,649 rows. Of 946 positions, 83 include scene frames.
  Custom chat layout and item popups are represented as readable text and
  replies. The source delay is preserved for 2,415 chat rows and 12 popup
  rows. The importer also retains two terminal waits. Six multiline popup
  bodies are checked against the source. These episodes supply no audio. Speaker labels
  are preserved without inventing new People identities. The nine mixed
  chapters retain 322 existing cast rows, pair counts and continuations.

## Languages and navigation

The [five-edition audit](story-languages.md) counts reading positions,
choice paths and title matches independently. These are local checks.
The hosted #535 review used the earlier reader package.

| Capability | Evidence and boundary |
| --- | --- |
| English | Default source. Chapter titles, original English section names and exact stage codes are searchable. Searching `7-18` reveals the existing position 17, despite earlier gaps. |
| Japanese, Korean, Simplified Chinese | Official localized titles cover 1,021 groups and 2,880 named addresses per language, including one film and five IS2 aliases. Each edition has 1,988 original and 946 supplementary text positions. Four Simplified Chinese lines keep English. |
| Traditional Chinese | Official titles cover 1,010 groups and 2,850 named addresses, including the same film and aliases. Scripts cover 1,961 original and 942 supplementary positions. The missing IS7 prologue uses a generic label, so the 31 script gaps account for 30 named titles. |
| Chapter synopses | 1,962 original summaries and 14 additional hidden and ending summaries come from game metadata. Traditional Chinese has 1,962 of those 1,976 distinct sections. Four alternate addresses reuse the original IS2 ending summaries in each edition. |
| Language selection | List, the chapter dialog and Reading settings share a local Story language preference. Selecting a regional language in the library requests one title file. The reader checks the complete section, including unselected branches, before changing text. English names and exact stage codes remain searchable. |
| Resume, export and cloud | `storyFileSections` and `lib/account/readerStores.ts` include reader positions, saved lines, replies, reader settings and map bookmarks. Progress is a separate store. `BACKUP_STORES` feeds eligible account saves according to the user's choices. The Doctor name and regional script choice stay local. A private build cannot verify signed-in account sync. |

### Optional regional text for the 946 added positions

The later comparison used actual text blobs at the exact `40b8daff` revision,
including the `text_leave` reply, activity and character names and module
tables. No text from the earlier title indexes or partial module snapshots
is substituted. The 445 current script positions and all their choices
aligned structurally in each language. Regression tests also cover
the canonical numbers used in saves, script links and replies.

The [archived YoStar client](https://github.com/PuppiizSunniiz/ArknightsGameData_YoStar/tree/0d714c5426d7f3d947607122eab688fa72d5f4eb)
adds five complete Japanese and Korean positions per edition. The opening
and three endings in `act1sandbox` and the `act17d1` opening have 10,
52, 47, 55 and 112 rows respectively. All 276 align without changing
paragraphs, speaker presence, row types or branches. Their source links
use `ja_JP` and `ko_KR` at this historical revision. The same five scripts
are available in [Simplified Chinese](https://github.com/Kengxxiao/ArknightsGameData/tree/c9e02612fd2129653135c27b6e4409440caf14cf/zh_CN/gamedata/story/activities)
and [Traditional Chinese](https://github.com/ArknightsAssets/ArknightsGamedata/tree/40b8daff438a09f3b560b807a8b1c69f16545fda/tw/gamedata/story/activities).
The latter contains distinct Traditional Chinese text.

The six `act13mini` scripts supply another 1,904 rows per edition.
[Japanese and Korean](https://github.com/akgcc/akgcc.github.io/tree/e51a17c62db332f19f1b031095c3cd6d2472d5c4/gamedata)
follow the archived vignette revision. Simplified Chinese follows the
same `c9e02612` Chinese archive above. The [Taiwan archive](https://github.com/aelurum/ArknightsGameData/tree/4fca9d4bb1fe0e7594e3004b9bb7326a19939ffc/zh_TW/gamedata/story/activities/act13mini)
supplies the six Traditional Chinese scripts. Its own review table verifies
all six paths in order. Each script retains its English
row count of 286, 342, 412, 295, 268 or 301. The importer checks each
localized file's digest. The application verifies the edition, historical
revision, source path, row structure and original section ID.

| Story language | Script positions | Modules | Total rows | Modules with different paragraph counts |
| --- | ---: | ---: | ---: | ---: |
| Japanese | 456 | 490 | 22,649 | 210 |
| Korean | 456 | 490 | 22,649 | 53 |
| Simplified Chinese | 456 | 490 | 22,649 | 18 |
| Traditional Chinese | 456 | 486 | 22,590 | 20 |

The Traditional Chinese table lacks `uniequip_002_aphris`, `uniequip_002_mcnist`,
`uniequip_003_blaze2` and `uniequip_003_reed2`. Missing positions avoid
regional requests and the picker explains the English fallback. In total,
3,780 regional overlays passed the full companion check. Removing the 12
aliases per edition leaves 3,732 distinct companion translations.

Module stories are continuous prose. Some editions use a different number
of paragraphs. The importer keeps paragraphs in order, groups adjacent
paragraphs or divides them at natural sentence and certificate boundaries.
The reader marks these line correspondences as approximate. No dialogue or
timed scene uses this adjustment. A structural match cannot prove that
translated sentences have identical meanings or pacing.

## Reproduction

Use the data worktree's `docs/importer.md` instructions to rebuild
`importer/story-catalogue-supplement.json`. The application pin lives in
`config/story-catalogue-supplement.json`. The build verifies the immutable
revision, SHA-256, package, source revisions and exact route projection.
It writes 558 metadata files, 946 individual text files and 64 on-demand
text bundles per regional language to a versioned directory under
`public/story-reader-supplement/`. Each of the four localized inputs has a
separate digest and a 5 MiB limit. Each browser bundle has a 512 KiB limit.
At `1930d372` all 1,760 files total 19,459,756 bytes uncompressed, with a
maximum of 136,835 bytes per file. The catalogue source, original
reader package and live pointer remain unchanged. Use the pinned image
package's unpacked `story-reader` directory for `STORY_READER_FIXTURE_DIR`.

~~~sh
node scripts/content/seed-story-offline.mjs "$DATA"
node --import tsx --test scripts/tests/test-story-{timo-catalogue,aliases}.ts scripts/content/pull-story-catalogue.test.mjs
npm run test:browser -- tests/browser/story-timo-catalogue.spec.ts --project desktop --project mobile
~~~

The browser checks cover sparse stage lookup, lazy module loading and return,
retained People links, a failed supplemental metadata request, choice reload
at the same line and tap versus seek behavior for two timed companion scripts.
They also exercise an alternate name, old saved line and direct link,
reset with unrelated records, the stage anchor and external menu URLs.
They make no claim about live video, sound or game behavior.

## In-battle transcripts

The separate stage drawer keeps every existing episode ID and counter.
Search a stage such as `S7-1` or `TR-6` and choose **In battle** in the chapter.
Responses stay selected while that chapter is open. Closing the transcript
returns keyboard focus to its stage. The drawer does not play clips, issue
game actions, link characters to People or write episode progress.

Each title file carries 180 exact stage IDs and labels. The import checks
English names and operation codes, level paths and zone identities. Two
`TR-1` stages have different names. The official battle label differs
from the episode name at `17-18` in Japanese and `CF-TR-1` in both Chinese
editions. Shelf search accepts the original and regional name while the
chapter keeps each transcript on its original stage.

| Chapter family | Chapters | Stages | Scripts | Visible English rows |
| --- | ---: | ---: | ---: | ---: |
| Main Story | 18 | 86 | 187 | 700 |
| Side Stories | 50 | 89 | 310 | 1,106 |
| Vignettes | 1 | 1 | 2 | 5 |
| Side Content | 2 | 4 | 7 | 87 |
| Total | 71 | 180 | 506 | 1,898 |

The source audit compared 3,523 level JSONs, 3,514 English scripts outside
the summaries folder and the stage, zone and story tables at `40b8daff`.
595 scripts contained a popup command. Only 175 levels had both a verified
chapter owner and explicit relevant stage calls. Those levels referenced
500 scripts. Three contained no text, including the blank instruction in
`act33side_09_d`, `main_15-17_g` and `main_17-15_c`. Three other paths
are the closing TR-6 sequence and two tutorials bound to exact stage IDs
by story-table prerequisites and names, GT-4 and 16-17. Four more scripts
belong to the verified 14-11, BB-9 and TA-11 exceptions below. Two archived
scripts supply BW-S-1. The before and after instructions on PV-10 surround
its main script in that order.

In 28 indexed English battle pages, 210 of 213 source rows matched in
order after normalization of formatting, punctuation and Doctor placeholders.
The [TR-1 snapshot](https://arknights.timo.beer/main/chapter-0/tr-1-battle)
matched the 11 lines of `training_1_a`. Its three unmatched lines are
`training_1_b`, the later Medic deployment instruction. The game's
`obt/training/level_training_1` invokes both scripts in wave indices 0
and 2. Arkpedia retains all 14 rows in each language. An indexed
snapshot cannot establish whether Timo omits those later instructions.

- [S7-1](https://arknights.timo.beer/main/chapter-7/s7-1-battle) maps to
  `sub_07-1-1`. Named 12F lines and unnamed system instructions are distinct.
  [TR-6](https://arknights.timo.beer/main/chapter-0/tr-6-battle) matches the
  two level scripts and all four lines from `training_6_c` in closing order.
- [Chapter 17](https://arknights.timo.beer/main/chapter-17) lists 17-16
  and 17-18 dialogue. The AMa-10 terminal is in 17-18's level. 17-17 is
  only a prerequisite. Its thirteen prompts expose eighteen answers and
  thirteen immediate rejoins. No empty links were added for H17 stages.
- [14-11](https://arknights.wiki.gg/wiki/14-11) and
  [PRTS](https://prts.wiki/w/14-11) independently match all four lines of
  `main_14-10_a` and `main_14-10_b` in order, one Logos and three Nezzsalem.
  Only pinned game text supplies the transcript. The exception requires
  the exact stage, predefines, enemies, files and before-episode 20.
  No ordinary level call or Timo timeline was verified. The two LTTB
  popup scripts overlap existing `act17d7/2` and `act17d7/3` positions.
- [BB-9](https://arknights.wiki.gg/wiki/BB-9) confirms all 17 rows in order.
  Three Theresa lines from `act33side_09_s` follow `e` and precede `f`.
  [PRTS](https://prts.wiki/w/BB-9) corroborates the same three lines.
  The [TA-11 transcript](https://arknights.timo.beer/side/first-of-a-thousand-autumns/ta-11-battle)
  matches all 25 lines of `act49side_11_a` at `act49side_11`. The source
  review checked every sibling under `activities/*/level/` and
  `obt/tutorial/level/` for further named dialogue. DV-S-1 and DV-S-2
  already use positions 10 and 15 in `act19side`.
- The [BW-S-1 transcript](https://arknights.timo.beer/vignettes/its-been-a-while/bw-s-1-battle)
  follows Chill Out and eight battle-only operations. Its five lines matched
  the two archived fragments in order, three then two. The English stage
  table identifies `act13mini_s01` as Protect Ah Gen. The [archived level](https://github.com/Kengxxiao/ArknightsGameData/blob/c9e02612fd2129653135c27b6e4409440caf14cf/zh_CN/gamedata/levels/activities/act13mini/level_act13mini_sub-1-1.json)
  and [Taiwan level](https://github.com/aelurum/ArknightsGameData/blob/4fca9d4bb1fe0e7594e3004b9bb7326a19939ffc/zh_TW/gamedata/levels/activities/act13mini/level_act13mini_sub-1-1.json)
  call `act13mini_sub1-1_a` and `act13mini_sub1-1_b` in wave zero,
  fragments 2 and 5.
  Timo leaves the second speaker blank. The matching game editions map
  `$avatar_spsbr` to `npc_143`, named Ink Spirit in Invitation to Wine
  04 before battle. The app shows that label without assigning a People link.
- Every edition has 180 operations, 1,673 labeled rows, 212
  unnamed rows and 13 prompts with 18 responses. All five BW-S-1
  labels and turns appear in both Chinese editions.
  A missing or ambiguous avatar label stays anonymous. These checks do
  not establish every Timo label, trigger time, hidden route or animation.

The data importer at `e3d0b412` verifies source Git blobs before stripping
game actions. `config/story-battle.json` pins both the five inputs and each
of eighty on-demand outputs, totaling 1,137,234 bytes with a largest file
of 26,854 bytes. All 900 stage-language pairs have a verified route.
Local browser tests cover the transcript, language fallback, retry, choice
retention, unchanged progress and nested focus on desktop and mobile.

## Battle-only stage pages

The chapter's **Stage pages** list stays folded until requested. An exact
stage-code search opens it when the chapter lacks a corresponding episode
or transcript. Existing reading positions keep precedence. Browser Back
restores the list, original chapter and search. Stage pages do not add
empty episodes, replies or progress.

| Existing Arkpedia stage routes | Chapters | Linked operations |
| --- | ---: | ---: |
| Main Story | 18 | 399 |
| Side Stories | 52 | 1,042 |
| Vignettes | 20 | 172 |
| Total | 90 | 1,613 |

The build reads the stage browser index, content groups, stage files
and corresponding geometry. It requires exact operations and a unique
chapter owner. The local community index and stage detail generator
independently agreed with all 1,613 destinations. Among these, 698 codes
already occur in a numbered section, another 100 have an in-battle
transcript, and 815 have neither. This is an Arkpedia stage inventory.
It cannot prove that Timo offers every one as a separate button.

Direct inspection of all 18 Timo main menus counted 601 items, including
514 chapter links, 44 Watch First and three Watch After trailers, 35
notes and five Terra Historicus galleries. Across each chapter, the
number of links after removing
the 84 battle destinations agrees with the numbered reader positions
after excluding 35 chapter notes and three video-only openings. Both
counts total 430. This count comparison does not establish individual
note order or the contents of the external galleries.

- Of 84 named battle destinations, 83 match a transcript by chapter and
  stage code. The other is the [JT8-1 cutscene](https://arknights.timo.beer/main/chapter-8/jt8-1-battle).
  Its game level `main_08-15` has 24 fire effects and no dialogue call.
  The supplied video inventory has no matching asset. A separate Timo
  link sits between parts 33 and 34 without issuing a request, marking
  the chapter or adding an episode.
- The game also provides TR-26, TR-27 and TR-28 in chapters 15–17.
  Their training levels explicitly call 11, four and nine scripts,
  with 20, 13 and 21 text rows respectively. In chapters 0, 1, 2, 7
  and 14 the shared battle links differ in order. Arkpedia keeps the
  original English stage grouping.

Operational Intelligence (`act4d0`) has no stage links
because its five indexed operations lack battle and geometry data.
Pilgrimage of Compassion has no corresponding group in the stage index.

- [Chapter 17](https://arknights.timo.beer/main/chapter-17) has H17-1
  through H17-4. Stages `hard_17-01` through `hard_17-04` share the exact
  campaign content ID `act4mainss_zone1` with their numbered stages.
  Path of Life links BP-9 and BP-EX-1 through BP-EX-8 using their original
  `act34side` operation IDs even though the terminal uses `act34sre`.
- GT and OF keep distinct operation, chapter and rerun IDs. The original
  GT-1 and OF-1 gates corroborate their content owners. Repeated IS-QT
  codes use separate slugs and an ordinal. The two events sharing SV-1
  keep the two distinct destination slugs.
- H10–14 have 19 distinct hard operations available only in Adverse
  Environment. Each has a matching hard ID and chapter, an independent
  level, no parent operation and no other destination for the same code
  within its content group. Together the 18 chapters link 53 H stages.
- Other variants use the existing stage page’s selector. Unindexed
  stages, unbound content groups and rows with no battle stay out of
  this list. Local Chromium rendered every link and all 180 transcript
  controls in 92 distinct chapter dialogs without horizontal overflow.
  Using detail files from the local stage generator, the browser checks
  confirmed the stage code and title of all 19 H10–14 pages, all four
  H17 pages, BP-9 and BP-EX-1 through BP-EX-8. Desktop Chromium, mobile
  Chromium and iPhone WebKit also followed H10-1, H17-1, BP-9 and
  BP-EX-8 and returned to the chapter.

Eight additional chapters have a single **Stage pages** link to the
existing Terminal for their mode. IS2–6, RA2–3 and Stationary Security
Service each have a matching content ID, title, mode and named stages.
The links open the Terminal's own search or map. All eight opened with
the expected title on local Chromium and returned with the original
episode totals. These links do not add to the operation counts above.
IS1, IS7 and RA1 have no verified matching Terminal in this index.

## Integrated Strategies and Reclamation Algorithm

The live IS menus display 263 items across seven campaigns. Eight trailers
and three gallery controls sit outside the **Reading stats** total of 252.
IS4, IS5 and IS6 show galleries of four, four and six images respectively.
This comparison records gallery controls, without asserting that those
images are available in the supplied media.

| Season | Distinct numbered episodes | Other readable groups | Reading total | Trailer and gallery controls | Menu total |
| --- | ---: | --- | ---: | ---: | ---: |
| IS1 | 4 | None | 4 | 0 | 4 |
| IS2 | 29 | Four tactical conversations | 33 | 1 | 34 |
| IS3 | 41 | None | 41 | 1 | 42 |
| IS4 | 45 | Thirteen challenge books | 58 | 3 | 61 |
| IS5 | 50 | None | 50 | 3 | 53 |
| IS6 | 50 | None | 50 | 3 | 53 |
| IS7 | 16 | None | 16 | 0 | 16 |

For example, Phantom & Crimson Solitaire has one prologue, four endings,
eight monthly squads with three entries each and four directly listed
tutorials, `tutorial-rogue1-b-6` through `tutorial-rogue1-b-9`. Its 33
readable positions therefore align with 29 unique episodes and four
boss conversations.

**Explore lore** opens the theme archive from any of the 48 Integrated
Strategies chapters, including monthly teams, and all three Reclamation
Algorithm chapters. Opening the archive requests one language and theme.
Readers can browse entry types or search titles and prose. Results show
titles only. Repeated titles have an ordinal to distinguish them in the
list. These numbers describe the table order within the list, never a
branch, unlock condition or saved episode.

The three direct English menus have 26 non-trailer positions. Local
Chromium verified all 26 in order at 320px. The ten **Field dialogue**
links open grouped original text and preserve the 16 existing episode
addresses. Return restores the exact control and leaves progress and
totals unchanged. Search accepts all ten English titles, exact route IDs
and nine regional titles per edition. The generic Main quest label
has no verified regional title. The build checks the localized chapter
buttons against each ordered route and its episode anchor. Reading the
labels requires no download of the conversations.
Each conversation pauses for the reader's reply. **Show all replies**
reveals all alternatives and later script parts. The check opened all
ten groups and verified that all 71 script parts can be read.

| Timo menu | Existing numbered episodes | Additional dialogue groups | Watch First trailers |
| --- | ---: | ---: | ---: |
| [Fire Within the Sand](https://arknights.timo.beer/reclamation/fire-within-the-sand) | 4 | 3 groups, 38 script parts | 0 |
| [Tales Within the Sand](https://arknights.timo.beer/reclamation/tales-within-the-sand) | 5 | 7 groups, 33 script parts | 2 |
| [Relaunch Anchor](https://arknights.timo.beer/reclamation/relaunch-anchor) | 7 | 0 | 1 |

The three trailers are outside the supplied playback inventory. Within
each group, Fire Within the Sand uses script identifiers because the
retired client lacks the NPC sequence table. Tales Within the Sand
follows its NPC dialogue records. Menu order does not establish live
game triggers or playthrough conditions.

| English source | Reading material | Verified relationships |
| --- | --- | --- |
| IS1–7 | 2,950 scenes, 3,985 choices, 62 floor descriptions, 96 bosses, 1,951 collectibles, 29 ending blurbs, 13 IS4 challenges and the IS5 Face-Off tutorial | 149 distinct scene and choice pairs in ending records. 2,909 choices have an explicit next scene. Four IS2 boss entries also include 24 lines of battle dialogue. |
| RA1–2 | 224 scenes, 393 choices, 59 routes, 43 quests, 159 stages, 358 items, 117 conversations, 16 notices and 55 tutorials | 126 entry scenes and 415 scene-to-choice references. The choice data supplies no direct next scene IDs. |
| RA3 | 381 items, 36 scenes, 108 choices, eight routes, 37 quests, 29 stages, 93 conversations, 17 notices and 15 tutorials | 108 direct scene-to-choice references. One dialogue has an unknown trigger. |

IS **Related choices** uses exact references in the ending records.
**Read outcome** appears only when a choice has a `nextSceneId` that
resolves in the same theme. RA choices expose their own descriptions.
Unlinked records remain searchable. No filename suffix, option number,
in-game condition or matching title creates a new branch. IS links to
the corresponding planner season only when the planner is listed.
Closing the archive returns focus to the chapter without updating reader
positions, replies, episode totals or completion.

| Edition | Themes | Entries | Source |
| --- | ---: | ---: | --- |
| English | 10 | 11,235 | Current game tables and scripts plus historical IS1 and RA1 records |
| Japanese | 10 | 11,233 | Two exact duplicates in field records were combined |
| Korean | 10 | 11,234 | One fewer distinct field record |
| Simplified Chinese | 10 | 11,301 | Includes 66 additional IS7 entries and the full RA1 field routes. |
| Traditional Chinese | 9 | 10,209 | IS1–6 and RA1–3. IS7 explicitly falls back to English. |

At `40b8daff` the retired IS1 and RA1 tables are identical Simplified
Chinese copies across regions. English, Japanese and Korean instead use
the historical [IS1 table](https://github.com/Kengxxiao/ArknightsGameData/tree/1be695b5f0b768dc2db6702fa6d0c9d8438ed601/en_US/gamedata/excel)
and [RA1 table](https://github.com/PuppiizSunniiz/ArknightsGameData_YoStar/tree/0d714c5426d7f3d947607122eab688fa72d5f4eb/en_US/gamedata/excel)
from each region's own folder. Simplified Chinese uses the present IS1
table and [historical RA1 data](https://github.com/Kengxxiao/ArknightsGameData/tree/c9e02612fd2129653135c27b6e4409440caf14cf/zh_CN/gamedata).
Traditional Chinese uses the [2021 IS1 table](https://github.com/aelurum/ArknightsGameData/blob/d410def93ce625273635667a5509073be3dc6b33/zh_TW/gamedata/excel/roguelike_table.json)
and [Taiwan RA1 data](https://github.com/aelurum/ArknightsGameData/tree/3c14731ed552fe5e86c9684185423734e4e981c8/zh_TW/gamedata).
Each edition has 422 IS1 entries, 418 RA1 table entries and 89 RA1
script identifiers after excluding the generic NPC response. Exact
duplicates share one record and keep all aliases. The
[separate RA3 hierarchy](https://github.com/PuppiizSunniiz/ArknightsGameData_YoStar/tree/57c5d4b7459e0ea015fe3a106a3a89fdbda7d98b)
supplies the missing event, scene and quest records for English, Japanese
and Korean. Related script and item text stays on the primary pin.
These are verified game texts. The full set of Timo records,
live game flags, choice availability and outcome order remain unverified.

`config/story-lore.json` pins data revision `aa99a8a7`, the five regional
inputs and all 49 outputs. Each download is digest-checked and limited
to 1 MiB. Total uncompressed size is 13,943,074 bytes. The largest file
is 729,895 bytes. An invalid translation falls back to the complete
English theme with a visible retry.

## Additional activity tutorials

Only `act3fun` and `act4fun` offer the **Tutorials** button. Their stage
actions call two scripts at BF-1, one at BF-3 and five at UO-TR-1.
Each of the five editions preserves 53 turns, including 21 instructions.
The reader distinguishes instructions from dialogue and leaves game
actions inert. These optional texts do not add numbered episodes or
change reading progress. The game tables establish the stage bindings.
Matching their timing or triggers to a game run remains unverified.

`config/story-tutorials.json` pins the five files at `4371469b`.
The app loads the selected edition on demand. The files total 40,105
uncompressed bytes, with a largest response of 9,498 bytes.

## Offline build from local commits

From the app checkout, set `DATA` to the local data checkout that contains
the above commits, `dc5122ee`, related records at `b6dcf780`, the
prologue guide at `30273938`, eight chapter archives at `90cca8d6`,
the four regional title files at `79ec6dad` and the synopsis files at
`dd8bbd38`. Use the local worktree
containing the language changes. These commits remain private.
The following commands use only the committed JSON objects.
The test starts in an empty temporary folder,
then repeats all projections from cache with Git and network reads disabled.
The seeder populates the app's usual ignored cache and versioned static
files. It does not write `data/` or change any live release pointer.
Together the ten pins produce 2,021 versioned JSON files totaling
44,299,708 uncompressed bytes. Those files are separate from the main
reader package. The app downloads individual selections on demand.

Seven small build indexes supply aliases, operator and event references,
stage links, mode routes, storylines and two English word-count tables.
The Worker test exercises the bundled lookups with no local filesystem
or outbound requests. Only those seven inlined JSON inputs are excluded
from Next's page traces. The word counts for the immutable reader use the
same tokenizer. Verify them against a local copy with
`node --import tsx scripts/build/build-story-words.ts "$PINNED_READER" --check`.
Run the deployment trace audit from the optimized build root as a
separate check.

~~~sh
STORY_LOCAL_DATA_ROOT="$DATA" node --test scripts/content/seed-story-offline.test.mjs
node scripts/content/seed-story-offline.mjs "$DATA"
node --import tsx --test scripts/tests/test-story-{timo-catalogue,battle,lore,language-titles}.ts scripts/content/{pull-story-battle,pull-story-language-titles,project-story-stages}.test.mjs
node --test scripts/tests/test-story-worker-{indexes,bundle}.mjs scripts/tests/test-deployment-traces.mjs
node scripts/audits/check-deployment-traces.mjs
~~~
