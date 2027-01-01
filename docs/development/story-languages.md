# Story Reader languages

This is a **local review** of the five game-text editions. The [hosted #535 observation](story-timo-parity.md#what-was-compared) predates these changes.
Open `/story?view=list` and choose **Story language**. The chapter and Reading settings share that choice on this device. The shelf loads titles first. Opening a story loads its text. A site locale, URL or account setting cannot opt a reader into downloading regional scripts.

**List → Dialogue** searches the selected edition on the saved paths of sections marked read. Submitting a query scans up to twelve sections with two workers. Queries, replies and personalized names stay in the browser. Missing or misaligned translations use marked English. Failed requests offer retry. Compare can request another edition, including English. Changing language clears stale results without starting a search.

## Coverage

| Edition | Original scripts | Added scripts and modules | Total addresses | Distinct scripts | Reader rows | Approximate module alignments |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| English | 1,988 | 946 | 2,934 | 2,922 | 434,435 | 0 |
| Japanese | 1,988 | 946 | 2,934 | 2,922 | 434,435 | 210 |
| Korean | 1,988 | 946 | 2,934 | 2,922 | 434,435 | 53 |
| Simplified Chinese | 1,988 | 946 | 2,934 | 2,922 | 434,435 | 18 |
| Traditional Chinese | 1,961 | 942 | 2,903 | 2,891 | 430,584 | 20 |

The [eight-category breakdown](story-timo-parity.md#catalogue-and-languages) includes twelve aliases per edition. The four regional editions now cover **11,705 of 11,736** possible address and language pairs. The earlier 11,699 gained six verified Taiwan vignettes. Removing aliases leaves **11,657 of 11,688** distinct pairs. Rows include alternate replies and the four marked English lines in Simplified Chinese. Missing scripts contribute no rows. The standalone film, 20 external openings and 19 external collaboration entries are outside the script denominator.

**Outside the English catalogue.** At `40b8daff`, a separate comparison of the [Simplified Chinese](https://github.com/ArknightsAssets/ArknightsGamedata/tree/40b8daff438a09f3b560b807a8b1c69f16545fda/cn/gamedata/story) and English Git trees found 215 additional `.txt` paths after excluding `[uc]info/` metadata. Of these, 169 are under `activities/` and 46 under `obt/`, including guides, memories and mode scripts. The two local Git object stores contained none of the 215 bodies. The paths establish neither playable episodes nor missing translations of English chapters. They are separate from Taiwan gaps and external links.

| Other reading material | English | Japanese | Korean | Simplified Chinese | Traditional Chinese |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Title matches](../../config/story-language-titles.json), groups / named sections | Source | 1,021 / 2,880 | 1,021 / 2,880 | 1,021 / 2,880 | 1,010 / 2,850 |
| [Synopses](../../config/story-language-synopses.json), distinct / all addresses | 1,976 / 1,980 | 1,976 / 1,980 | 1,976 / 1,980 | 1,976 / 1,980 | 1,962 / 1,966 |
| [In battle](story-timo-catalogue.md#in-battle-transcripts), stages / rows | 180 / 1,898 | 180 / 1,898 | 180 / 1,898 | 180 / 1,898 | 180 / 1,898 |
| [Explore lore](story-timo-catalogue.md#integrated-strategies-and-reclamation-algorithm), themes / distinct entries | 10 / 11,235 | 10 / 11,233 | 10 / 11,234 | 10 / 11,301 | 9 / 10,209 |
| [Writings](../../scripts/tests/test-story-writings.ts), chapters / entries | 8 / 757 | 8 / 757 | 8 / 757 | 8 / 757 | 8 / 757 |
| [Activity tutorials](../../scripts/tests/test-story-lore.ts), scripts / rows | 8 / 53 | 8 / 53 | 8 / 53 | 8 / 53 | 8 / 53 |
| [Prologue guide](../../scripts/tests/test-story-guide.ts), rows including alternatives | 65 | 65 | 65 | 65 | 65 |

Keep these inventories separate. Each Writings edition has 156 outcomes, 292 stage hints and 108 links back to numbered Solo Actions. Each activity tutorial collection has 32 spoken turns and 21 instructions. All ten field dialogue groups are present in every edition. Nine localized route titles can be searched before opening a transcript. “Main quest” stays in English as a navigation label without a verified client title. The optional Furniture index falls back to English for two Simplified Chinese and 27 Traditional Chinese records. These names and descriptions have no attached Writings.

## Source gaps and reading behavior

- **Traditional Chinese** uses English for the seven `act21mini` scripts, thirteen `rogue_6` positions and three `rogue_6_month_team_1` positions. The four missing operator records are `story_doberm_set_1`, `story_rfalcn_set_2`, `story_tanya_set_1` and `story_turdus_set_1`. The four absent modules are `uniequip_002_aphris`, `uniequip_002_mcnist`, `uniequip_003_blaze2` and `uniequip_003_reed2`. These 31 positions skip the unavailable regional request. IS7 lore opens the English theme with a notice.
- **Simplified Chinese** keeps English at `act45side/13#20`, `act45side/13#34`, `act45side/15#77` and `act45side/15#85` using zero-based reader indices. Four archived copies of the [first script](https://github.com/ArknightsAssets/ArknightsGamedata/commits/40b8daff438a09f3b560b807a8b1c69f16545fda/cn/gamedata/story/activities/act45side/level_act45side_07_beg.txt) and six of the [second](https://github.com/Kengxxiao/ArknightsGameData/commits/c9e02612fd2129653135c27b6e4409440caf14cf/zh_CN/gamedata/story/activities/act45side/level_act45side_08_beg.txt) across two mirrors had the same dialogue after ellipsis normalization. Their 75 and 231 source rows align to 77 and 232 reader rows after accounting for the four omissions and a split utterance.
- **Titles** cover 2,879 script addresses plus the 14-22 film in Japanese, Korean and Simplified Chinese. Traditional Chinese has 2,849 plus the film. Each count includes five searchable IS2 archive aliases that open the original sections. The other seven duplicate addresses use generic labels. The 19 external collaboration entries, 20 opening links and 55 generic script labels have no matched regional section title. The 31 missing Taiwan scripts include the generic IS7 prologue, leaving 54 generic labels on available scripts. These are game titles, independent of interface language and voice playback.
- **Battle and archive labels** include all 180 stage names per edition, directly matched to the level and stage ID. Chapter titles can differ from operation names at `17-18` and `CF-TR-1`. The chapter 9 recap, 23 named notes in chapters 11–13, twelve RA2/RA3 episodes and the `DH-TR-1` debrief have matched display labels. Twelve notes have only operation codes. English search terms still work.
- **Synopses** match 1,962 original summaries plus 14 hidden and ending summaries. Four IS2 ending aliases reuse their original summaries. Taiwan lacks the seven `act21mini` summaries, four operator records and three IS7 endings. These are metadata gaps within the known 31 missing scripts.
- **Paragraphs** in 301 regional module texts use different breaks. The importer preserves the prose in order and regroups adjacent paragraphs at sentence or certificate boundaries. Saved-line placement is approximate there. Dialogue retains strict alignment.
- **Unavailable or invalid text** leaves the English section readable. A failed network request offers retry. The reader validates the whole section, including unselected replies, before replacing it. No automatic translation or character-set conversion fills gaps.

## Alignment evidence

The [offline audit](../../scripts/audits/story-language-coverage.ts) checked all 14,670 address and language combinations through the Dialogue source loader, including 31 English section fallbacks. It replayed 7,025 individual answers at 4,359 decisions in each edition, including nested paths with 5,292 conditional rows. It checks branch membership, joins, speaker IDs, frames, masks, cue arrays and timing against the English reader. It does not enumerate combinations of unrelated decisions. Each full edition retained 2,015 row masks and 64,703 audio cues. The available Taiwan positions retained 1,937 and 63,971 respectively.

The [speaker rules](../../lib/story/regionalSpeakers.ts) use another label from the same script in 24 cases, two Japanese, 20 Korean and one in each Chinese edition. They suppress 11 conflicting profile links across the five editions and leave six concealed identities unlinked. Korean `main_10/28#41` retains the supplied role because there is no matching label in that section. [Simplified Chinese alignment](../../lib/story/readerLanguage.ts) restores two exchanged pairs at `act45side/0` rows 39–40 and 43–44. Three native actor commands differ at `act10mini/0#329`, `main_4/2#75` and `story_sqrrel_set_1/0#194`. The reader keeps the English scene track. Only a matching client run can verify regional pose, timing, voice playback and audiovisual fidelity. The audit uses text and cue metadata only.

## Sources and local verification

The [reader package](https://github.com/arkpedia/arkpedia-image-assets/tree/cd758bf6e2f24b61805c019f63c70f64c2940dc2) uses the [game tree at 40b8daff](https://github.com/ArknightsAssets/ArknightsGamedata/tree/40b8daff438a09f3b560b807a8b1c69f16545fda). The app pins the following local data commits. The data worktree's `docs/importer.md` lists the historical table and script paths for all editions.

| Pin | Verified source |
| --- | --- |
| [Catalogue](../../config/story-catalogue-supplement.json) `1930d372` | [Taiwan vignette archive](https://github.com/aelurum/ArknightsGameData/tree/4fca9d4bb1fe0e7594e3004b9bb7326a19939ffc/zh_TW/gamedata/story/activities/act13mini), six scripts and 1,904 rows with matching review-table order |
| [Battle](../../config/story-battle.json) `e3d0b412` | Taiwan `4fca9d4b` and [Simplified Chinese](https://github.com/Kengxxiao/ArknightsGameData/tree/c9e02612fd2129653135c27b6e4409440caf14cf/zh_CN/gamedata) BW-S-1 levels call the same two fragments in wave zero |
| [Lore](../../config/story-lore.json) `aa99a8a7` | [Taiwan IS1](https://github.com/aelurum/ArknightsGameData/blob/d410def93ce625273635667a5509073be3dc6b33/zh_TW/gamedata/excel/roguelike_table.json), [Taiwan RA1](https://github.com/aelurum/ArknightsGameData/tree/3c14731ed552fe5e86c9684185423734e4e981c8/zh_TW/gamedata) and Simplified Chinese RA1 `c9e02612`. Later duplicated Simplified Chinese placeholders are excluded for Taiwan. |
| [Titles](../../config/story-language-titles.json) `79ec6dad` | Regional review, stage and zone tables at `40b8daff`, the pinned IS1 endings and [RA3 metadata](https://github.com/PuppiizSunniiz/ArknightsGameData_YoStar/tree/57c5d4b7459e0ea015fe3a106a3a89fdbda7d98b) for English, Japanese and Korean |
| [Synopses](../../config/story-language-synopses.json) `dd8bbd38` | `[uc]info` game text verified by original path, English digest and review or archive ID |

A [later mirror commit on December 27, 2026](https://github.com/ArknightsAssets/ArknightsGamedata/commit/e8da5de2b4534c13faa4f69a8785fc62ad2dfda9) changed only `fbs_version.txt`. Its Taiwan review and equipment table IDs were unchanged. Spot checks of `act21mini`, IS7 and the first `story_tanya` script still found no file. This describes the checked mirror, without establishing in-game availability.

Run in an app worktree with dependencies already installed. Set `DATA` to the local data worktree, `EN` to the game Git checkout with the pinned tree and English blobs, `OBJECTS` and `STORY_SYNOPSIS_OBJECTS` to the regional and summary Git object stores and `STORY_READER_FIXTURE_DIR` to the unpacked, authorized `story-reader` directory. `TABLES` holds exact regional table blobs and `HISTORY` holds verified client archives as described in the data importer guide. A full game checkout can reuse its local Git directory for both object stores. No network, media download or deployment is required.

~~~sh
export GIT_NO_LAZY_FETCH=1 STORY_READER_FIXTURE_DIR STORY_SYNOPSIS_OBJECTS
export ARKPEDIA_EN="$EN" STORY_TEXT_OBJECTS="$OBJECTS" STORY_REVIEW_TABLES="$TABLES"
node "$DATA/importer/scripts/imports/story-language-titles.mjs" "$EN" "$OBJECTS" "$TABLES" "$HISTORY" --check
node "$DATA/importer/scripts/imports/story-language-synopses.mjs" "$EN" "$STORY_READER_FIXTURE_DIR" "$STORY_SYNOPSIS_OBJECTS" "$TABLES" "$OBJECTS" --check
node scripts/content/seed-story-offline.mjs "$DATA"
STORY_LOCAL_DATA_ROOT="$DATA" node --test scripts/content/seed-story-offline.test.mjs
node --import tsx scripts/audits/story-language-coverage.ts "$EN" "$OBJECTS" "$STORY_READER_FIXTURE_DIR"
node --test "$DATA"/importer/scripts/tests/test-story-{battle,catalogue-languages,language-synopses,language-titles,lore,tutorials,writings}.mjs
node --import tsx --test scripts/content/pull-story-{battle,catalogue,language-synopses,language-titles}.test.mjs scripts/tests/test-official-story-titles.ts scripts/tests/test-story-{aliases,battle,dialogue-search,guide,language-synopses,language-titles,lore,reader-language,related,shelf,timo-catalogue,writings}.ts
~~~

The offline run passed 46 importer checks, 83 app checks and both seeding tests. The latter covered cold and warm builds. Local browser runs used loopback with external media blocked. No production or hosted data was changed.

| Local browser suites | Cases passed | What they exercised |
| --- | ---: | --- |
| [Titles](../../tests/browser/story-language-titles.spec.ts) | 24 | Desktop, 320 px and mobile Chromium plus iPhone WebKit. IS2 aliases, chapter and reader labels, differing operation names, edition changes and unavailable titles |
| [Synopses](../../tests/browser/story-language-synopses.spec.ts) | 9 | Desktop and mobile Chromium plus iPhone WebKit. On-demand summaries, language changes, late responses, retry, hidden stories, endings and Taiwan gaps |
| [Language](../../tests/browser/story-reader-language.spec.ts), [Script](../../tests/browser/story-script-settings.spec.ts) and [Dialogue](../../tests/browser/story-dialogue-search.spec.ts) | 78 | Desktop and mobile Chromium plus iPhone WebKit. Saved choices, text alignment, comparison, localized search, privacy and stale requests |
| [Battle](../../tests/browser/story-battle.spec.ts) and [lore](../../tests/browser/story-lore.spec.ts) | 60 | Same three projects. BW-S-1, translated stage and route search before transcript download, RA1 replies, IS1 endings, IS7 fallback, retry and unchanged progress |
