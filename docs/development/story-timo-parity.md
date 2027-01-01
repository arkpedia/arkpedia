# Story Reader comparison with Timo

On 1 January 2027 the eight subtotals in Timo's **Reading stats**
reconciled to **3,067 stories**. Arkpedia groups the same kinds of material
differently. It offers **2,922 distinct English scripts**, one film-only
position and 39 external entries. It also offers **180 battle transcripts**
and separate mode archives. The tables below distinguish matching counts,
observed interactions and verified playback. A matched count cannot
establish identical scripts, branching or audiovisual fidelity.

## What was compared

| Evidence | What the comparison can establish |
| --- | --- |
| **Observed** | Muted English [Timo player](https://arknights.timo.beer/vignettes/bolivar-diagnosed/st01?resume), scroll settings, [Reading stats and library](https://arknights.timo.beer/), [search](https://arknights.timo.beer/search), [current English menus](story-timo-catalogue.md#current-english-menus), selected transcripts and a reply gate. An observed option establishes its presence. The raw live index and full regional menus were unavailable. |
| **Indexed** | Public page snapshots, including 28 battle transcripts, supplemented direct observations. A snapshot may contain only a loading screen. The later direct [Chapter 17](https://arknights.timo.beer/main/chapter-17) inspection takes precedence over earlier indexed counts. |
| **Archived** | The [English projection](https://github.com/arkpedia/arkpedia-data/commit/132f926931e363d8bd9466dde57188fbcfefe7af) held 1,003 groups and 2,935 positions. The [catalogue audit](story-timo-catalogue.md) reconciles those IDs and the 39 additional positions. The old projection omitted scene-only entries. Sparse numbers do not tell us how many current entries exist. |
| **Reported** | The [creator's description](https://www.reddit.com/r/arknights/comments/1v84q8e/i_built_a_web_reader_for_all_of_arknights_story/), [updates](https://x.com/timo_aardappel) and [offline announcement](https://x.com/timo_aardappel/status/2125320123657375966). These describe intended features. Their completeness, current availability and performance were not measured. |
| **Source and local** | [Game tables and scripts](https://github.com/ArknightsAssets/ArknightsGamedata/tree/40b8daff438a09f3b560b807a8b1c69f16545fda/en/gamedata), [reader package](https://github.com/arkpedia/arkpedia-image-assets/tree/cd758bf6e2f24b61805c019f63c70f64c2940dc2), [catalogue](../../config/story-catalogue-supplement.json) and [battle](../../config/story-battle.json) pins, application code and selected local browser journeys. Links to tests identify how to repeat a check. A count of scripts or controls does not measure fidelity. |
| **Private #535** | Admin **Review build** served `b1e60bb9` at [7a4c9dc0c649](https://github.com/arkpedia/arkpedia/commit/7a4c9dc0c649ea9aaee1b314c6b6fadca18743d8) with [data 5db072c6d28d](https://github.com/arkpedia/arkpedia-data/commit/5db072c6d28d1ab3cc8ef23147239785429abcf6), built 2027-01-01 11:04:22 UTC. This immutable copy used a popup player. Inline playback and the catalogue expansion are local changes. |

## Catalogue and languages

Start at `/story?view=list` and add `&category=KEY`. An address is a
numbered part. Before and after each use a separate number. Twelve old
addresses still resolve as [aliases](story-timo-catalogue.md#alternate-names-and-persistent-links)
for five IS2 and seven Side Content scripts. Counting each once leaves
2,962 visible positions. The last column counts separate stage controls
in all five languages. They do not alter saved episode progress.
All changes in the [language audit](story-languages.md) are local.
The hosted #535 observation above predates these changes.

| Category | Groups | Addresses | EN in #535 | EN now | JA | KO | zh-Hans | zh-Hant | Battles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Main Story · `main` | 18 | 468 | 428 | 464 | 464 | 464 | 464 | 464 | 86 |
| Side Stories · `side` | 53 | 1,214 | 1,029 | 1,178 | 1,178 | 1,178 | 1,178 | 1,178 | 89 |
| Vignettes · `mini` | 21 | 132 | 126 | 132 | 132 | 132 | 132 | 125 | 1 |
| Integrated Strategies · `rogue` | 48 | 240 | 16 | 240 | 240 | 240 | 240 | 224 | 0 |
| Reclamation Algorithm · `sandbox` | 3 | 16 | 7 | 16 | 16 | 16 | 16 | 16 | 0 |
| Side Content · `extra` | 10 | 32 | 0 | 32 | 32 | 32 | 32 | 32 | 4 |
| Operator Records · `record` | 379 | 382 | 382 | 382 | 382 | 382 | 382 | 378 | 0 |
| Modules · `module` | 490 | 490 | 0 | 490 | 490 | 490 | 490 | 486 | 0 |
| **Total** | **1,022** | **2,974** | **1,988** | **2,934** | **2,934** | **2,934** | **2,934** | **2,903** | **180** |

The #535 count includes seven Relaunch Anchor episodes. The branch adds
946 English addresses. **11,705** regional pairs passed structural checks
across the original 7,925 and the additional 3,780 projections. Removing
aliases leaves **11,657** distinct script and language pairs, 2,922 each in
Japanese, Korean and Simplified Chinese and 2,891 in Traditional Chinese.
The [offline audit](../../scripts/audits/story-language-coverage.ts) replayed
7,025 individual replies per edition and checked speaker links, masks,
audio cues and the English scene clock. The count includes the four
explicit English lines in Simplified Chinese described below.
The [language tests](../../tests/browser/story-reader-language.spec.ts)
exercise selected paths, retry and stale responses. Translation quality
and regional voice timing remain unmeasured.

| Area | Timo evidence | Arkpedia behavior and limits |
| --- | --- | --- |
| Script selection | Observed English, Japanese, Korean and both Chinese scripts. | **Story language** in List, the chapter dialog and Reading settings shares one local preference. Selecting a language in the library loads title metadata only. The reader requests the selected text on demand. Original translations use pinned GitHub text. The additions use local bundles. Failed or structurally invalid sections stay readable in English. A network failure offers retry. |
| Fallback | The picker alone cannot establish per-section coverage. | All 11 restored archive sections have all five editions. Traditional Chinese lacks seven `act21mini`, 16 IS7, four record and four module positions. Four lines across `act45side/13` and `act45side/15` are explicitly English in Simplified Chinese. The [alignment rules](../../lib/story/readerLanguage.ts) preserve row addresses. |
| Paragraphs | Indexed [standalone module](https://arknights.timo.beer/operators/mantra/module-x). | All 490 English modules open as prose. Across the four translations, 301 module texts have different paragraph boundaries. The reader labels positions approximate. Dialogue keeps strict alignment. |
| Interface and titles | Observed 32 interface options. The live settings separate story, interface and video language. | The [site language](../../lib/i18n/liveLanguages.ts) is independent of Story language. Official Japanese, Korean and Simplified Chinese titles match 1,021 groups and 2,880 section addresses each. Traditional Chinese covers 1,010 groups and 2,850 addresses. These counts include one film and five IS2 aliases per edition. No verified 32-language interface or separate film-language picker. |
| Chapter synopses | No equivalent region-by-region count verified on Timo. | [Game summaries](story-languages.md#coverage) cover 1,976 distinct sections in English, Japanese, Korean and Simplified Chinese, and 1,962 in Traditional Chinese. Four additional addresses share the original IS2 ending summaries. [Browser tests](../../tests/browser/story-language-synopses.spec.ts) check on-demand loading, edition changes and retry. |
| Battle dialogue | Live [BW-S-1](https://arknights.timo.beer/vignettes/its-been-a-while/bw-s-1-battle) and indexed [TR-6](https://arknights.timo.beer/main/chapter-0/tr-6-battle), [S7-1](https://arknights.timo.beer/main/chapter-7/s7-1-battle) and [4-3](https://arknights.timo.beer/main/chapter-4/4-3-battle). | **In battle** opens 506 parts with 1,898 rows per edition across 71 chapters. [All 900 stage-language pairs](story-timo-catalogue.md#in-battle-transcripts) have text in that language, including Traditional Chinese BW-S-1. The five English BW-S-1 rows match in order, with Ink Spirit named locally on the unnamed second turn. Of 213 indexed rows, 210 agree after normalization. Three TR-1 lines have explicit second-wave bindings. |
| AMa-10 and terminal | [Chapter 17 terminal](https://arknights.timo.beer/main/chapter-17/terminal) linked externally. | [17-18](../../tests/browser/story-battle.spec.ts) has 13 prompts, 18 responses and a rejoin after each selection. Reopening retains the reply within the chapter. Terminal interaction, tactical outcomes and game progress are unverified. |
| Other materials | [Pilgrimage of Compassion](https://arknights.timo.beer/side/pilgrimage-of-compassion) has 19 entries. | These link to individual Timo pages. Twenty video-only openings link to Timo chapters with Watch controls. The remaining textless position is the supplied 14-22 film. External link checks establish destinations only. |
| Comics | Reported comics in five languages. | [Manga](../../pages/manga.tsx) is a separate reader. The Global snapshot has 18 series, 86 chapters and 3,717 page references. Page, spread and continuous strip modes preserve reading direction and resume position. This count establishes neither image availability nor five translated editions. |

### Reconciliation with the current English menus

The [English menu audit](story-timo-catalogue.md#current-english-menus)
compares titles, categories, battle codes and source groups. Timo lists
428 operator files separately. Trailers, galleries and comics also sit
outside the story total. A link can account for a menu entry without a local copy.

| Timo category | Stories | Corresponding Arkpedia material |
| --- | ---: | --- |
| Main | 549 | 430 ordinary entries including 14-22, 35 notes, 83 battle transcripts and an external [JT8-1](https://arknights.timo.beer/main/chapter-8/jt8-1-battle) cutscene between parts 33 and 34. The game stage has fire effects and no dialogue. No supplied film matches it. |
| Side | 1,215 | 1,049 ordinary entries including the 19 collaboration links, 18 battles and 148 extras across Il Siracusano, Zwillingstürme im Herbst and The Masses' Travels. |
| Vignettes | 133 | 132 episodes plus BW-S-1. All 53 side and 21 vignette menus match by title and category. Their 19 shared battles match in relative order. |
| Integrated Strategies | 252 | 235 distinct episodes, four IS2 tactical conversations and 13 IS4 challenges. |
| Reclamation Algorithm | 26 | 16 numbered episodes and 10 Field dialogue groups. |
| Operator Records | 382 | 379 groups with 382 episodes. |
| Modules | 490 | 490 standalone records including Mechanist. |
| Side Content | 20 | Six groups account for the 20. Arkpedia also carries five distinct texts for Contingency Contract, Stronghold Protocol, Stationary Security Service and Defense Protocols. |
| **Total** | **3,067** | **All eight subtotals accounted for by type.** |

The 18 main menus include 601 items once 47 video and five gallery
controls are counted. Arkpedia adds TR-26, TR-27 and TR-28, plus 71
game-sourced side battles. Shared battles differ in relative order in
Chapters 0, 1, 2, 7 and 14. Earlier equal totals for Chapters 0–4 did
not establish identical contents. Chapter 17 includes 26 story links,
four videos and a comic. H17-1 through H17-4 are distinct stage routes.

The [Stage pages menu](../../tests/browser/story-stage-links.spec.ts) lists
1,613 operations across 90 chapters, including 53 H stages. Local Chromium
rendered all links and 180 transcript controls across 92 chapter dialogs.
Targeted detail checks opened all 19 H10–14, four H17 and nine BP pages.
[Eight more links](story-timo-catalogue.md#battle-only-stage-pages) open
the existing Terminals for IS2–6, RA2–3 and Stationary Security Service.
No matching Terminal was verified for IS1, IS7 or RA1.

## Discovery, search and progress

| Feature | Timo evidence | Arkpedia route, check and remaining difference |
| --- | --- | --- |
| Library and timeline | Timo offers Recommended, Release, Individual storyline and Timeline. Its timeline has orientation, character, chapter, place, discovery and importance filters. | [Terra, List and Diagram](../../pages/story.tsx) share a chapter picker. Terra supports region and character discovery, landmarks and bookmarks. Diagram offers pan, pinch, zoom and fit. [Dated events](../../lib/story/terraChronology.ts) separate the story setting and Rhodes Island position. No matching editorial order, discovery gates or complete timeline comparison. |
| Next and skip | Reading order has its own count of 1,643. Timo offers Next, Skip and Mark as read. | [List → Next](../../tests/browser/story-next.spec.ts) offers library order, current results, category, oldest or newest Global release with undated entries last, or 17 storylines spanning 84 verified chapters. It covers all 2,962 positions and 86 manga chapters. Skip and Undo apply in this tab. Mark as read has separate Undo. Return restores the guide, filters, density, earlier batch and scroll. |
| Browse and resume | Hide finished, hide unread, oldest first and filters including records, modules, files, comics, galleries, videos and stars. | [List](../../components/story/StoryLibrary.tsx) offers compact view, progress and category filters, catalogue order, title and Global release date. Resume on the saved route. Mark a part or group and reset either. Files, galleries and videos remain separate resources. Missing art does not suppress text. |
| Title and stage search | Indexed search and chapter lists. | [Shelf search](../../lib/story/storyShelf.ts) matches ID, title, episode, stage and IS number. The 180 battle names in each edition use exact stage IDs. Translated and English IS2 aliases resolve to the same address. Try `7-18` for part 17 and `S7-1` for a battle. A chapter hit takes precedence over incidental text. [Return and fallback tests](../../tests/browser/story-timo-catalogue.spec.ts) include the Mechanist module and preserved People links. |
| Search across stories | Context search and completion filters reported. The observed low-progress Amiya query showed furniture and two operators. | **List → Dialogue** searches the selected Story language over completed sections on saved paths, including speakers, captions and the Doctor name. Filter by category and chapter, compare another edition, bookmark or jump. [Tests](../../tests/browser/story-dialogue-search.spec.ts) check query privacy, fallback labels, cancellation, retry and changed replies. Unread sections, battle archives and comics remain outside the search. |
| Ratings and statistics | Ratings gated on completion. Reading stats show 5,806,617 words, time, categories, longest reads and an estimator with words per minute and minutes per day. | [Read later and removable one-to-five-star ratings](../../tests/browser/story-marks.spec.ts) stay local and separate from bookmarks. **Reading stats → Words & time** [counts 5,156,059 English words](../../scripts/tests/test-story-words.ts) across 2,922 distinct scripts, including branch variants. It credits full sections marked read, lists the five longest chapters and events, and [estimates time left by category](../../tests/browser/story-reading-stats.spec.ts) at an editable 220 words per minute and 20 minutes per day. The estimate excludes manga, external links, the standalone film, dossiers and optional texts. It uses no reading-time history. Closing the dialog resets the pace. |
| People and operator files | Timo tracks 428 files separately. Its help describes encounter and event gates. | [People](../../pages/story/people.tsx) links identified speakers, appearances, exchanges and lines. Anonymous labels remain in the script. [Related links](../../tests/browser/story-related.spec.ts) route 869 record and module groups to 408 operator file destinations, e.g. `/operators/Amiya#files`. The counts cover different sets. Exact file correspondence, unlocks and an organization archive remain unverified. |
| Integrated Strategies | Seven current menus, 252 stories, eight trailers and three gallery controls. | Search IS1–7 or open **Explore lore** from seven campaigns and 41 monthly groups. Browse 2,950 scenes, 3,985 choices, 62 floor descriptions, 96 bosses and 1,951 collectibles. Only explicit references connect 149 ending pairs and 2,909 next scenes. [Planner](../../pages/game-modes/is.tsx) links appear for listed seasons. |
| Reclamation Algorithm | Three live menus show 26 non-trailer entries. Timo's [first main quest](https://arknights.timo.beer/reclamation/fire-within-the-sand) showed seven turns and two replies before the first decision. | Four Fire Within the Sand, five Tales Within the Sand and seven Relaunch Anchor episodes. **Field dialogue** opens 10 groups with 71 parts. Nine route titles support regional search. Main quest keeps its English navigation label. Change replies or show all. **Explore lore** also exposes 224 RA1–2 scenes with 393 choices and 36 RA3 scenes with 108 choices. No inferred next scenes. |
| Mode archives | Timo confirmed access to selected groups. No complete regional archive was observed. | [Lore search](story-timo-catalogue.md#integrated-strategies-and-reclamation-algorithm) covers 11,235 English, 11,233 Japanese, 11,234 Korean, 11,301 Simplified and 10,209 Traditional Chinese records. All editions have IS1 and RA1, including field routes. Only Traditional Chinese IS7 needs a complete English theme. Opening these archives leaves progress alone. |
| Optional writing | English side menus include 108 Solo Actions, 35 witness and challenge texts and five other extras. | [Writings](../../tests/browser/story-writings.spec.ts) in eight chapters offer 757 rows, 156 outcomes and 292 source hints per edition with separate spoiler reveals and existing Solo Action links. Old Well follows SN-ST-1. Four unbound lock events remain excluded. This inventory overlaps numbered material. |
| Furniture | Furniture appears in Timo search. | **List → Furniture** searches titles and descriptions of 133 themes and 2,730 items in five editions. Two Simplified Chinese and 27 Traditional Chinese metadata rows have labeled English fallback. 61 chapter links and 120 set placements on 112 event pages provide related routes. The text search includes no art or progress. |
| Trailers, galleries and medals | Observed Timo menus grouped Watch First and Watch After, trailers, galleries and lore videos. | [Related menus](../../tests/browser/story-references.spec.ts) link 88 event video and 73 medal panels on 90 Arkpedia pages. Links to 93 Timo chapter menus cover 224 Watch First, eight Watch After, eight IS trailers and 41 Terra Historicus galleries. Four more use the Terra A Journey index. The [external lore index](https://arknights.timo.beer/lore-videos) lists 95 videos in 12 groups. Destinations are links without embedding or progress changes. Playback and selectable video languages remain untested. |
| Transfer and sync | Live Sync and Downloads controls. Neither flow was exercised. | [Story JSON transfer and optional account saves](story-library.md#cross-device-progress-scope) include read status, positions, line bookmarks, replies, reader settings and map pins. No account-free pairing or recovery-code flow. Private review cannot exercise live account sync. |
| Offline reading | A 171 MB site download option was visible. Configurable packs were reported. Neither was exercised. | **Dialogue log → Offline** saves inert HTML through the current line by default or the entire selected path. [Checks](../../tests/browser/story-offline.spec.ts) reopen it offline without unanswered branches, personal name or remote assets. No chapter media packs or offline app installation. |

## Reading, controls and accessibility

These entries compare the observed Timo controls with the local
[reader](../../components/story/StoryReader.tsx). Observing a control
establishes its presence. It does not establish how Timo resolves a
branch, restores a bookmark or calculates the end of a wait.

| Feature | Reference | Arkpedia behavior and check |
| --- | --- | --- |
| Reading modes | Player and scroll switch. | Scene and scrollable Script share the current line, branch and position. Return to the chapter, choose a section or step to an adjacent one. [Mode tests](../../tests/browser/story-reader.spec.ts) include a failed text load, missing illustration and saved position. |
| Scroll layout | Top, Middle or Bottom, current-line highlight, speaker and portrait choices. Middle observed by default. | [Script settings](../../tests/browser/story-script-settings.spec.ts) offer all three positions, optional highlight and separate speaker portrait toggle. Top is the local default. Manual browsing preserves the passage through resize or language change. Scrolling away pauses Auto. |
| Scroll pictures | Pictures in text by default, backdrop plus pictures, or backdrop only. | The same three modes default locally to Backdrop only. On initial paths 14,231 still changes in 2,046 distinct scripts use 2,311 approved references including two- and four-tile panoramas. Inline stills omit camera-only changes, mattes, cutaways, overlays and transitions. Scene retains them. Asset resolution alone cannot prove availability. |
| Parallel text | Timo offers script selection. | Optional English below regional Script rows and replies uses the loaded source. Fallback, identical and approximately reflowed rows avoid duplicate or misleading text. |
| Previous, next and seek | Arrow, Space, click and progress slider. | Pointer, touch, keyboard, wheel, slider, log jump and Script links. A normal forward turn plays its cues. Backtracking, direct jumps and reduced motion show the settled frame. Seeking cancels pending media. A link uses a stable row ID. In Weedy's record the restored line numbered 38 uses `#line-231`. |
| Replies | RA1 displayed 619 progress entries and 7,911 words. The comparison stopped at the chooser because automated approval rejected selecting an answer. | [Branch resolution](../../lib/story/storyChoices.ts) carries prior effects through joins and omits unanswered alternatives. Deep links can infer required replies. [Timed choices](../../tests/browser/story-choice-timing.spec.ts) support reveal, numbered replies, Right for a sole option and changing answers. Local checks cover both first RA1 paths. The [27-file archive](story-timo-commands.md#reclamation-dialogue-and-reading-order) retains 8,308 words across variants. The 397-word difference and later Timo paths remain unresolved. |
| Log and bookmarks | H opens history. Copy all, copy links and bookmark individual lines. B bookmarks the active line. | **L** opens the log. **B** bookmarks the current line. History omits hidden-log cards and starts with the latest turn. Search includes upcoming lines on the selected path by speaker, text or number. [Copying and bookmarking](../../tests/browser/story-reader-navigation.spec.ts) leave the scene in place. |
| Auto and wake lock | A, speed 100%, minimum 1 s. Wake lock reported. | **A** waits for dialogue and printing. Adjust 25–300% and 0.5–10 s. The [estimate](../../lib/story/readerNavigation.ts) uses 220 words or roughly 440 CJK characters per minute. Replies, media, hidden tabs, manual navigation, dialogs and the final line stop automatic advancement. No automatic completion. Wake lock is optional and tested with a mock. |
| Focus and full screen | F for full screen. Esc, I and right-click hide controls then text. | **F** uses browser full screen or the window fallback. **H** toggles focus. **I** or right-click on artwork cycles to artwork only. Escape restores active focus. [Shortcuts](../../components/story/StoryReaderTools.tsx) yield to text entry, composition and open controls. |
| Layout | Four reading styles, four name styles, six dialogue positions, size, speed, width, opacity and margins. | [Settings](../../lib/story/readerSettings.ts) offer the same numbers of styles and layouts, 16–26 px text, instant or paced text, 50–100% width and opacity, 0–64 px side and bottom margins, optional portraits and three progress modes. A reset keeps progress intact. |
| Themes and help | 17 themes, side blur and three compact-bar variants. | Site, dark, light, sepia and high contrast. [Display checks](../../tests/browser/story-reader-display.spec.ts) cover optional blurred sides outside 16:9 and a Colour, Grey or hidden Focus strip. Open shortcut help with **?** or from settings. The precise Timo layouts and named palettes differ or remain unverified. |
| Doctor name | Editable name, default Doctor. | Only script placeholders are replaced, including replies and log. Literal references stay intact. The name stays local. Manual copying includes displayed text. [Marker evidence](story-timo-commands.md#doctor-names-and-translated-scripts) covers the source exceptions. |
| Glossary | First in each story, only new and every mention. Approximately 140 terms and a discovered-location map reported. | [Term tests](../../tests/browser/story-reader-terms.spec.ts) cover those modes plus Off, hover, tap and keyboard. Only revealed text in the active Scene or Script row and intentionally opened Script definitions count. Scrolling and the log do not add discoveries. The [local dictionary](../../lib/story/storyTermsData.json) has 59 topics and 332 spellings across five languages with English definitions. All 59 occur in each edition. After nine discoveries, search filters encountered terms by name or alias. No matching discovery map. |
| Sound | Mute, master 70%, music 55%, effects 70% in the observed settings. | [Master and lane controls](../../lib/story/storyAudioPreferences.ts) preserve existing levels at 100% master. Film gain uses the higher enabled, scaled lane. Audio checks used command metadata and synthetic silence. Supplied films played muted. No soundtrack retrieval, reconstruction, mix comparison or voice sync measurement. |

## Scene behavior and script exceptions

The [command inventory and line-by-line review](story-timo-commands.md)
covers the original 1,988 sections. Its 1,021,036 directives exclude the
catalogue additions, stage transcripts and manga. Of the original 267
questionable lines, 226 map directly, 25 require inference, 13 add no
action and three yield game-action prompts. The broader inventory counts
1,780 inferred instructions including conventional omitted values.

The [41 exceptions](story-timo-commands.md#the-41-source-exceptions)
affect 39 positions. A muted comparison in Timo's English scroll view
sampled 22 positions across 21 sections. Each sample used a weak numeric
signature of the normalized row and up to two neighbors on either side.
Of 110 slots, 94 signatures appeared in order, 11 had no letters or digits,
and five were absent from the visible windows in `act15side/17` and
`act8mini/1`. The observations support a sequence comparison only.
Even the five aligned signatures around `act17side/3:578` cannot resolve
the clock difference below. No answers were selected.

| Area | Source or reference check | Local result and limit |
| --- | --- | --- |
| Dialogue and lettering | 411,786 source rows, 4,133 decisions and 24 explicit hidden-log rows in the original reader. | The reader restores 22 previously absent turns, handles multiline speech, emphasis, captions, stickers and clears. Script retains log-hidden text. [Transcript checks](../../scripts/tests/test-story-transcript.ts) preserve old row addresses. The added English material has 226 further decisions. |
| Background and foreground | Observed white ground and moving silhouette in [Soil Sickness](https://arknights.timo.beer/vignettes/bolivar-diagnosed/st01?resume). | [Scene checks](../../tests/browser/story-picture.spec.ts) address backdrops, image planes, masks, crops and timed pans. Panorama, grid, rotation, zoom, cut-ins and overlays follow the source commands. Screen-fit defaults and malformed crops are interpretations. |
| Cast | Original slot, focus, pose, expression and action sequences. | Branch-dependent cast and transitions survive joins. [Motion checks](story-timo-commands.md#motion-and-stale-portraits) found four positions with stationary shakes. Intermediate frames now move. Of 67 actions without a visible target, nine might intend a centered actor. The authored side slots remain. A portrait gradient and one directional departure lack separate animations. |
| Effects and timing | Source clocks, [Myrtle](https://github.com/Eltik/myrtle/blob/f4a9a572f370fef265f4b65886be0ac03998fabc/frontend/src/lib/story/engine.ts) and [Mooncell](https://github.com/MooncellWiki/arknights-story-player/blob/0441fb702bca1983e8ce3fceda57d5c4e27a91f2/src/engine/runtime.ts) as independent interpreters. | 1,300 missing defaults and 2,618 overlaps were audited. 127 of 128 sampled boundaries match Myrtle, excluding film length. At `act17side/3:578` Arkpedia closes to black for 0.3 s and reaches the line at 0.85 s. Myrtle takes 0.55 s. Mooncell requests the close. |
| Transitions and filters | Blockers, curtains, inversions, blur, warp, shake, particles and signals. | Sixteen rapid inversions are softened. Seven stay instant. The [resource audit](story-timo-commands.md#particle-and-signal-replay) covers 212 emitter profiles and 21 CSS treatments. Motion bounds, color curves, depth, clipping, fade envelopes and particle lifetimes lack game measurements. |
| Malformed fields | The [parser credited for Timo's scrolling view](https://github.com/akgcc/akgcc.github.io/blob/master/js/story.js#L1694-L1709) was checked on all 41 exceptions. The regional copies repeat 37 questionable inputs. | Duplicate keys generally keep the last value. Three reviewed cases depart from that rule. The ten unusable delays, two detached or empty instructions and one zero-strength shake preserve the other actions. All 13 corresponding clock boundaries agree with Myrtle. The hosted player may use different rules. |
| Game-only actions | StartBattle and Tutorial in `main_0/0`, GoToPage in `main_0/1`. | A paired prompt offers the aftermath or a [tutorial transcript](story-timo-commands.md#optional-prologue-transcript) with 35 dialogue, 26 instructional and four transition rows in five editions. A home prompt offers Stories or 0-1. [Handoff tests](../../tests/browser/story-panel-actions.spec.ts) check Escape and focus. The game owns the battle, tutorial state and account home. |
| Added material | [Supplemental command audit](story-timo-commands.md#supplemental-english-commands) for modules, chats, notes, illustrations, popup dialogue and stage tutorials. | 83 of 946 added positions have scene frames. No audio was supplied for these additions. 892 sound and music controls have no playback. `ConsumeGuideOnStoryEnd`, native award and tutorial flags and UI coordinates have no web equivalents. Three `black=true` delays retain their waits without assuming an extra color effect. |
| Archive corrections | Six popup continuations, two highlighted terms, 2,415 skippable chat and reward waits, masks and two cutaways restored. | The delay phase remains inferred. Two empty right-slot jumps remain motionless. Restoring 59 actor actions retains 17 expression IDs for two `act13mini` characters. Their available static portraits cannot show those expressions. |
| Other tutorials | [Activity and mode scripts](story-timo-commands.md#source-coverage-and-exclusions) outside the regular reader. | BF-1, BF-3 and UO-TR-1 offer 53 additional rows in five languages. Another 92 files with 447 tutorial or popup turns, including some banter, lack established chapter bindings and are excluded. |

## Film and illustration checkpoints

Use `/story/read?chapter=ID&part=N` for the addresses below. The **displayed**
line is one-based. Advance from the prior line with motion enabled to test
a transition. A direct seek tests the endpoint. Match adjacent dialogue
and the chosen route before comparing counters.

**Current local player.** [Five scripted cues](../../lib/story/storyFilms.ts)
and [14-22 Before](../../components/story/StoryFilmReader.tsx) play inside
the Scene article without a popup. The [player](../../components/story/StoryReaderPanelVideo.tsx)
starts paused and muted, with native controls, inline playback, Skip and
Escape. A partial position survives a replay on the same page. Rewinding
to zero or reaching the end clears it. Failure leaves a description and Skip.

Open `/story/read?chapter=main_14&part=39` from Chapter or Next. There is
no dialogue row or line slider. The film also plays between parts 38 and
41 after the outro and a two-second delay. Only a natural end marks the
opening watched during playback. Skip leaves it unread and offers replay
or Continue to `part=41#line-0`. Manual marking remains independent.

**Seeking and fallback on local build `t1KxWbVFm5QAS8sqSbcvy`.** All 28 inline checks
passed. Desktop Chromium and mobile WebKit each exercised seven entries
(six films including both 14-22 paths), first with the [supplied
package](../../config/story-motion.json) and separately with HTTP 404
responses. The player filled the Scene without opening a dialog. In all
14 playback cases, the video started paused and muted. Each test played
briefly, sought to 0.7 seconds before the end and received one native
`ended` event. All 14 missing-film cases showed a description without a
video. Skip returned to the expected line or continuation.

**Continuous playback on optimized local builds.** Desktop Chromium passed
7/7 paths on `9mPKqUerMsW0SGVmj-lOx`. Emulated mobile WebKit 27.2 passed
7/7 on `l1r3wRYd4YpwEo89L9w_9`. Both played all six supplied films,
including both 14-22 routes, muted at 1× from start to finish without
seeking. Each run fired one native `ended` event and returned to the
expected line or continuation.

An earlier parallel run stalled at TR-24 and showed a gap in SS-8 frame
reports. Neither issue recurred with a fresh WebKit process per path.
These checks establish playback and navigation only. Frame reports cannot
establish dropped frames, exact game timing or physical device performance.

**Film descriptions and touch targets.** Each [video](../../tests/browser/story-panel-actions.spec.ts)
uses its stage as its accessible name and a brief scene summary as its
description. The player supplies no timed captions. At 320 px wide, new
tests check [Script speaker links](../../tests/browser/story-script-settings.spec.ts)
for a 24×24 px minimum touch target with or without portraits and
[reading statistics](../../tests/browser/story-reading-stats.spec.ts)
for unbroken column headings and amounts.

Separate silent clips exercised native play, pause, scrub, volume, mute,
keyboard focus, rotation, rewind and replay. The **private #535** column
records the earlier popup. Times there are observed lower bounds.

Timo film references establish **transcript placement**. Cue offsets come
from the script clock. Neither measures Timo's frame or sound timing.

| Film and reference | Arkpedia position | Local check | Private #535 observation |
| --- | --- | --- | --- |
| [SS-8 After](https://arknights.timo.beer/side/somniloquium-serenum/ss-8-after) | `act45side/16`, entry +4.2 s | Before narration, replay and resume | Muted playback reached 9 s of 92 s. Skip returned to line 1. |
| [JT8-2 After](https://arknights.timo.beer/main/chapter-8/jt8-2-after) | `main_8/36`, 120 → 121, +1.4 s | Between grip and dialogue, replay and resume | Reached about 13 s and continued at 121 of 265. |
| [TR-24 Before](https://arknights.timo.beer/main/chapter-13/tr-24-before) | `main_13/11`, 152 → 153, +0.7 s | Between trembling and vision, replay and resume | Reached 6.43 s and continued at 153 of 188. |
| [14-22 Before](https://arknights.timo.beer/main/chapter-14/14-22-before) | `main_14/39`, also between 38 and 41 | Standalone opening, skip or replay and continue to 41 | Played past 5 s. Skip returned focus to the button and kept the section unread. |
| [17-18 After](https://arknights.timo.beer/main/chapter-17/17-18-after) | `main_17/21`, first-choice path, 396 → 397, +5.7 s | Before the welcome, replay and resume | Reached 4.69 s and continued at 397 of 398. |
| [TA-11 Before](https://arknights.timo.beer/side/first-of-a-thousand-autumns/ta-11-before) | `act49side/22`, after 82, +3 s | Closing film, skip to part 24 | Reached 5.63 s and continued at part 24, line 1 of 260. |

**Illustrations.** On optimized local build `t1KxWbVFm5QAS8sqSbcvy`, [fixture
routing](../../tests/browser/storyMotionFixture.ts) supplied the approved
art to both engines. Each passed all 15 canvas checks across 11 positions.
The checks sampled rendered frames, including the two long camera moves
in Chapter 16 and the clearing of transient TA-11 layers on seek.
Hosted checks below saw all **11 positions**. Some have simultaneous cues.
Visual inspection cannot establish that each track ran correctly.

| Illustration and reference | Arkpedia displayed line → Timo line | What to look for | Private #535 observation |
| --- | --- | --- | --- |
| [16-2 Before](https://arknights.timo.beer/main/chapter-16/16-2-before) | `main_16/1`, first reply, 3 → 3 | The snowy bridge fills the pan. Two cues. | Elysium, snow and bridge visible. |
| [16-11 After](https://arknights.timo.beer/main/chapter-16/16-11-after) | `main_16/13`, 237 → 238 | The close-up holds on the right with dark space on the left. Two cues. | Mantra slightly right of center, dark left side. |
| [16-17 Before](https://arknights.timo.beer/main/chapter-16/16-17-before) | `main_16/20`, 84 → 85 and 95 → 96 | The fallen figure precedes the bright hood. Two cues. | Red silhouettes behind the fallen figure, then a luminous hood and red flare. |
| [TR-28 After](https://arknights.timo.beer/main/chapter-17/tr-28-after) | `main_17/2`, 97 → 98, 108 → 109, 114 → 115, 115 → 116 | Cyan screens, red warning, head up then down. The other actor enters later. Four cues. | Saw cyan, red and both poses. |
| [UR-8 After](https://arknights.timo.beer/side/unrealized-realities/ur-8-after) | `act47side/17`, 125 → 126 | Two faces, reflection and falling leaves. One cue. | Reflection, silhouettes and leaves. The text background partly covered the second face at short height. |
| [TA-11 Before](https://arknights.timo.beer/side/first-of-a-thousand-autumns/ta-11-before) | `act49side/22`, fracture starts at 36, held at 40 → 41, then 69 → 70 | Grayscale fracture followed by a warm sword image. Four cues. | Saw the fracture at 36 and Wang with the warm sword collage at 69. |

## Verification and remaining limits

| Check | What ran | Boundary |
| --- | --- | --- |
| Private entry | Admin **Review build** in Brave opened #535 on 12 routes including Relaunch Anchor, Abnormal Spectrum, People, Manga, Terra and IS. Follow-up checks on the same version extended coverage to all six films and 11 illustration positions. | Recheck the served code and data before comparing a newer build. These observations predate both the inline player and the regional text changes. Keep review links out of reports. |
| Local language checks | [Language coverage and reproduction](story-languages.md) records the five editions, per-row alignment and source gaps. The battle and lore suites passed 60 cases across desktop and mobile Chromium and iPhone WebKit emulation. The title suite passed 24 including 320 px checks. | This pass used local game-text fixtures, synthetic errors and isolated browsers with external media blocked. No new hosted or in-game verification. |
| Local timing | Chromium 1440×840 dark and WebKit 390×844 light each visited the 39 positions containing the 41 exceptions and the four shake regressions. Both completed all 43 with no flagged clock, layer or horizontal-overflow checks. | [The timing fixture](../../tests/browser/storyTimingFixture.ts) uses blank images. The probes read scheduled dialogue times and layer presence. They do not measure rendered frame times. |
| Search and offline | A local pass with the initial `e93d122d` supplement resolved 2,934 transcripts and the expected 40 exceptions. It checked 3,788 generated HTML transcripts, using unanswered, first and last replies when choices existed. | The check compares row identity, reply filtering and text-only output. It does not exhaust all combinations of choices. |
| Input and accessibility | [Navigation](../../tests/browser/story-reader-navigation.spec.ts), [terms](../../tests/browser/story-reader-terms.spec.ts) and [language](../../tests/browser/story-reader-language.spec.ts) checks covered keyboard and touch, dark and light, narrow screens, rotation, large type, reduced motion, focus, regional text and error recovery. | Browser emulation cannot establish physical-device sleep, hardware memory pressure or a human screen-reader experience. |
| Packaging | The [offline build](story-timo-catalogue.md#offline-build-from-local-commits) passed cold and warm checks. The optimized local build `mgwQEVuNpeNGX3etp00Di` passed the deployment trace audit on 112 files. | Trace checks assess packaging. They do not exercise a hosted browser session. |
| Performance | Development samples on `act25side/23` with 816 rows, 713 initially visible, every term marked, Backdrop and pictures and English comparison enabled. Opening Script took 83–200 ms, browsing from #813 to #659 took 30–40 ms and switching to Japanese took 274–494 ms. | One sample each at Chromium 1440×900, 320×568 and WebKit 390×844 with blank images. No comparative Timo speed claim or production percentile. |
| Loading | The list mounts 48 cards per batch. History and search results grow by 24. Cross-story search uses two workers and 12 sections per explicit batch. On local build `t1KxWbVFm5QAS8sqSbcvy` both engines waited for all 11,901,783 transfer bytes before opening the verified 8,925,926-byte film. | Slow connections can delay first play. Skip remains available. Missing or malformed media retains a description, still or fallback effect. No separate 2K/60 fps, frame export or alternate render was verified. |

For a local replay, set `DATA` to the data checkout containing the commits
in the pins. Set `STORY_READER_FIXTURE_DIR` and `STORY_MOTION_FIXTURE_DIR`
to the supplied unpacked directories. Use an isolated app worktree with
installed dependencies and the packaged reader configuration. Use only
authorized local media, with external audio blocked. Run the
[catalogue](story-timo-catalogue.md#offline-build-from-local-commits) and
[command](story-timo-commands.md#reproduction) checks separately.

~~~sh
node --test "$DATA"/importer/scripts/tests/test-story-{battle,catalogue-languages,catalogue-supplement,language-titles,lore}.mjs
node scripts/content/seed-story-offline.mjs "$DATA"
node --import tsx --test scripts/tests/test-story-{aliases,battle,dialogue-search,doctor,films,guide,language-titles,lore,marks,next,offline,reader-language,reader-navigation,references,related,terms,timo-catalogue,timo-commands,writings}.ts
npm run test:browser -- tests/browser/story-{battle,dialogue-search,guide,language-titles,lore,marks,next,offline,panel-actions,reader-display,reader-language,reader-navigation,reader-terms,references,related,script-settings,stage-links,timo-catalogue,writings}.spec.ts --project desktop --project mobile
~~~

The normal desktop and mobile projects both use Chromium. WebKit requires
a separate run. For hosted verification, open the authorized queue entry
through **Review build**, check the served version and repeat the positions
above in Scene. A local browser run cannot certify a hosted copy.

Only a matching game session can resolve ambiguous script defaults, actor
targets, client-only handoffs, native compositing and particle behavior,
or the exact frame, voice and audio clocks. Separate direct Timo checks
remain necessary for later RA1 replies, regional indexes, discovery and
download behavior, external media and creator-reported tools. No protected
music was retrieved or reconstructed for this comparison.
