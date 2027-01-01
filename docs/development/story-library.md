# Story library

`/story` retains the community reading-order canvas. Its **List** view reads
`data/story-library.json`, independently of canvas membership. Categories follow
[Timo's reader](https://arknights.timo.beer/) and its public
[`js/catalog.js`](https://arknights.timo.beer/js/catalog.js): Main Story, Side
Stories, Vignettes, Operator Records, Modules, Integrated Strategies, Reclamation
Algorithm, and Side Content. Official Manga remains a separate category.

Release sorting uses the first Global publication day. The server projects
`data/story-release-dates.json` and `data/story-manga-dates.json` by ID onto
both the packaged and bundled catalogues. If a hydrated snapshot predates
either table, `scripts/content/pull-story-supplement.mjs` uses that table
from the immutable data commit in `config/story-supplement.json`. A table
supplied by the current import always wins, even when empty. A missing day
stays unknown.
The map's manga `updated` field refers to the latest issue, and the reviewed
chronology dates events within Terra.

The Story package at `cd758bf6` includes seven Relaunch Anchor bookmarks
but lacks the native chapter. During hydration and build, the same helper
checks the pinned manifest digest and all eight JSON digests before writing
the chapter and seven episodes under `public/story-reader-supplement/<commit>/`.
The app links the original cover to its own catalogue entry and restores
the continuation from Chapter 17. The People projection adds 30 visits
after matching the original cast and checking each speaker's prior counts.
The Sharp and Stormeye archive entries use the same visits. The shared
appearance index still addresses the original unfiltered cast.

The helper caches verified downloads and the combined date tables under
`.cache/story-supplement/`. The Worker and browser share the compact
reader projection in `config/story-supplement.json`. Every pull reconstructs
it from the verified chapter and manifest and rejects any mismatch before
writing files. This keeps local cache files out of the deployed reader.
The helper writes no game records into the source or content export. A replacement Story
package should include the chapter in its reader, People and NPC files.
When changing the package pin, compare them to the complete import and
remove the compatibility files after verifying the seven bookmarks.

The canvas sizes each element directly at the displayed scale, without CSS zoom or
a transform on the full source board. Shapes, arrows and labels use local SVG
viewBoxes in source coordinates; artwork retains the shared lazy-loading image
component. Native SVG glyphs keep label sizes coupled to the artwork on mobile.
Added manga captions wrap using the same conservative character width as their
reserved geometry. Zoom anchors, panning and chapter links retain source coordinates.
Browser QA includes iPhone WebKit as well as Chromium; desktop emulation does not
establish physical-device memory limits or reproduce every iOS rendering behavior.
The map viewport permits native one-finger panning and handles two-finger zoom with
non-passive touch listeners. The starting board point stays under the moving pinch
midpoint, with the same Fit and maximum limits as the buttons. Gesture suppression
is scoped to the map; browser page zoom remains available elsewhere. Touch samples
are coalesced to one display-frame update; geometry and anchored scroll commit
together so no frame shows a new scroll position against the previous map size.

`scripts/imports/import-story-chapters.mjs` fetches the reader's English
`json/catalog.en.json` during the existing daily content refresh. The pure
`scripts/lib/timo-library.mjs` transformation reads game review entry types and
the reader's mode, module and extra-story metadata. It never executes downloaded
JavaScript. Both the library and chapter sections are refreshed by the same
stage; that stage no longer depends on a successful canvas import. Failed or
incomplete imports retain the prior files through the existing stage rollback.

The page carries both datasets in its content-release props. For releases
exported before `library` existed, the server attaches the deployment's bundled
library and fills missing chapter groups, preserving existing release sections.
Future content releases carry their own list and require no app redeployment.

Groups keep Timo's original IDs and section indices. List entries with sections
open Arkpedia's existing progress dialog even when the canvas has no cover or
placement. A group without sections links to its reader entry directly; missing
art does not hide a story. Search and category/view choices are URL-backed.

Validation: `node --import tsx --test scripts/tests/test-story-{library,chapters,map,progress}.ts`
and the `story-library`, `story-chapter`, and `story-progress` browser specs.

The list orders Manga after Vignettes, with Operator Records and Modules last. It
mounts 48 cards initially and appends batches as the reader approaches the end;
the shared LoadOnScroll component also follows keyboard focus to the last card.
Filtering searches the complete catalogue and resets only the rendered batch.
Images use the shared native lazy loading component with reserved dimensions.

Artwork is projected on the server: published operator portraits for records and
modules, content-ID art and event posters for chapters/modes, then mapped canvas
art and the reader's cover manifest. The optional cover refresh preserves its
previous snapshot on failure. Cover images are Arknights game art; mappings come
from https://arknights.timo.beer/json/covers.json. No wiki descriptions are copied.
Existing asset projections are retained; legacy Timo image hotlinks are reprojected
onto mirrored assets. Older releases are enriched by the deployment until the next
dev content release carries their own artwork.

The native compiler reads `story-reader-library.json` and
`story-reader-chapters.json` together. Only IDs in `story-reader/index.json`
own the native titles, URLs and bookmark slots. All other entries follow
the latest external tables, including additions from the later table refresh.
The compile fails if an indexed script disappears. A video-only opening can
still have an external slot without generating a transcript.

Local builds and content exports read the resulting
`public/story-reader/catalogue.json`. For a new immutable package, use its
`entries` in the packaged library and its `chapters` and `completeLibrary`
in the packaged chapter file. Leave the external source tables unchanged.
Runtime keeps using the four digest-checked files in the pinned package.

Complete chapter imports carry `completeLibrary: true`. Until that marker reaches
a page, missing off-canvas chapter groups are filled from the deployment snapshot;
published groups keep their own section indices. A complete catalogue owns its
omissions, so removed groups are not resurrected by the fallback. This keeps a
compile-only refresh from pairing a full dev library with production's canvas-only
chapter table and losing record/module dialogs.

## Cross-device progress scope

The supplied screenshot was visually verified by the parent task. It depicts
account-free story-progress sync: start syncing, pair another device using a QR
or three-name short-lived code, then retain a recovery code. This is a separate
feature from the categorized library and has not been implemented here.

The current Arkpedia store (`lib/story/storyProgress.ts`) saves read section IDs
in localStorage, with same-origin tab updates and JSON import/export. Game-account
imports are not an Arkpedia sync identity. The repository has Next API routes and
a survey-oriented Postgres schema (`database/schema.sql`); it has no story-sync
schema, device-pairing endpoint, or recovery mechanism. Repository configuration
does not establish whether a suitable production database is provisioned.

A matching account-free service would need durable progress records, protected
device/recovery secrets, expiring pairing sessions, authorization of each device,
and merging of read/unread changes including offline edits. The user would save
the recovery code. The app would save progress and pairing/recovery state on a
backend; a browser-only implementation cannot synchronize independent devices.
Storage provider, retention, recovery and revocation behavior need an agreed
scope before implementation. No auth, security, or storage infrastructure was
added in this change.

## Story cover delivery

Reader cover artwork is mirrored into `arkpedia-image-assets`, never loaded from Timo at runtime.
The independent `story-covers` refresh stage reads Timo's cover manifest, stages missing source
images through `scripts/lib/staged-art.mjs`, and adopts only paths present in the published asset
index. The staged-art publisher encodes them as versioned `story-map/timo-<group>-<version>.webp`
files with source provenance and manifest checksums. An art-source outage keeps previously
mirrored covers and does not block the chapter catalogue. New main-story chapters absent from
the community canvas prefer their reader cover to a stage/event banner; their popups fall back
to that same library artwork. Existing canvas cover geometry is preserved.

## Named speakers in the Story Reader

The reader keeps each original spoken label, frame and line index. Only identified
people appear in episode thumbnails, profile links, People, dialogue exchanges and
Terra character searches. An unassigned turn breaks the exchange chain.

- The compiler resolves operator IDs and reviewed aliases before filtering. The
  remaining approved IDs are sorted in `lib/story/namedSpeakerIds.json`. Check the
  English script and the chapter's NPC archive claims before adding an ID. A label,
  face icon or reused sprite alone cannot establish identity.
- Use the exact chapter ID for a local named person. Leave ambiguous roles out.
  Some archive IDs preserve an older dialogue label for saved URLs. For example,
  `act21side_Carwash Worker` belongs to Danbrown Leopardi. A different chapter’s
  carwash worker gets no identity from that match.
- The package pinned at `cd758bf` predates the filter. Its `npcs.json` supplies
  verified profile names. Its chapter cast, redirects and pair counts supply the
  splits in `lib/story/pinnedSpeakerCorrections.json`. Apply these corrections before
  filtering and resolve shared artwork offsets against the original snapshot.
  When upgrading to a corrected package, verify its generated IDs, redirects,
  names and counts before retiring this compatibility data.

For a full replay set `STORY_READER_DIR` to the clean pinned image checkout’s
`story-reader` directory and run
`node --import tsx --test scripts/tests/test-story-{speakers,shared-appearances}.ts`.
The replay compares every named line total and exchange against chapter evidence.

## Restored dialogue and existing links

The original reader skipped 21 single-quoted turns at the end of
`act15mini/0` and one delayed turn in `story_weedy_set_1/0`. The English
source already carries the text, frames and cues. The parser accepts complete
single- or double-quoted names and an optional numeric delay.

Use `line.rowId ?? index` for fragments, bookmarks, People evidence and
favorites. Use the reading position for the slider and its visible line
number. Resolve a public ID with `storyRowPosition`. Closure's restored turn
has ID 231 at position 38, followed by Blaze's original ID 37 at position 39.
Completing an episode remains a separate action from opening its last line.

For `cd758bf`, the effect replay generates the two insertions only after
checking the source revision, original transcript and speaker IDs. It moves
audio by its order in the original sequence. The reader also checks the
section key before applying the insertions. The count corrections are
generated from the same pin and a fresh reader build. They check the original
speaker, journey and exchange counts, so the fresh build keeps its own values.

After the effect replay and a fresh `build-story-reader.ts` run, compare the
two reader directories with the following commands. Omit `--check` from the
first command to regenerate the count metadata. Run the tests in a checkout
where `public/story-reader` holds the fresh build.

```sh
node --import tsx scripts/build/build-story-dialogue-counts.ts "$PINNED_READER" public/story-reader --check
STORY_READER_FIXTURE_DIR="$PINNED_READER" node --import tsx --test scripts/tests/test-story-transcript.ts
```

## Choices and authored waits

Forward scene turns show replies after the same explicit delays and finite
holds used for speech. A tap or Space reveals a waiting prompt. For waits of
at least 1.5 seconds the position control also offers **Show choices**. A deliberate
right arrow accepts the sole reply immediately. With multiple replies it can
reveal the options but never selects one. Script, direct links, bookmarks,
seeking, backtracking and reduced motion display the settled prompt immediately.

The importer records effects at the next numbered row. An effect on a
predicate therefore belongs to the branch that ran before the test. The
reader shifts following cues by the carried wait, then adds blocking holds in
order. It resolves `frame.inheritPortraits` from the last visible cast so a
focus change can keep different expressions on different paths.

`Sticker.hideLog` describes the optional in-game log. This reader exposes a
complete, accessible Script and keeps every row address. Explicit true and
false values travel with each printed part and its transcript row.

Compare each reachable reply and the paths inferred for predicate links with
an independent replay that selects the raw EN commands before importing.
The audit checks text, frames, ordered cues, ending actions and reveal times.
It counts immediate empty cast clears separately when a branch-free import
folds them into its static picture. Run against either reader directory.

```sh
node --import tsx scripts/audits/story-choice-paths.ts "$EN_CHECKOUT" "$IMPORTS" "$PINNED_READER"
```

## Check script coverage offline

From the app worktree, set `EN` to the pinned English game-data checkout,
`IMPORTS` to the matching data worktree's `importer/scripts/imports` and
`PINNED_READER` to the unpacked `story-reader` directory. Set `AUDIO_INDEX`
to the matching `story-audio/index.json` or omit that argument to skip the
audio reference check.

```sh
mkdir -p .cache
node --import tsx scripts/audits/story-command-coverage.ts "$EN" "$IMPORTS" "$PINNED_READER" "$AUDIO_INDEX" > .cache/coverage-report.json
node --import tsx scripts/build/build-story-effects.ts "$EN" "$IMPORTS" "$PINNED_READER" --check
```

The [audit](../../scripts/audits/story-command-coverage.ts) writes the report
before checking the pinned totals and command dispositions. Check the exit
status and review changed examples. Source lines start at one and transcript
indices at zero. The second command compares the packaged supplements and
masked scenes against the source replay.

`reconciliation.occurrences` retains all 267 original EN lines, including
the 65 gain corrections and 19 contextual fixes from the first pass.
`reconciliation.secondPass` tracks the remaining 171 partial and 12 unsupported
lines. Its digest includes the prior disposition, source text, reading
position and public row ID. Each `review` records the interpretation in
`basis` and the reader outcome in `playback`.

| Reader outcome | What the audit verifies |
| --- | --- |
| Scheduled | 161 mapped commands and six inferred defaults reach the selected route. Five film cues and 15 illustration commands select files in the approved package. |
| Ignored | Removing each of ten invalid waits, two detached instructions and one empty shake preserves the compiled rows. The original shield impact still moves for half a second. |
| Substitute | Three game-only commands reach the paired battle and tutorial notice or the home handoff. The reader cannot execute game actions. |

For the 104 plays with `block=true`, the audit removes that field from one
raw line at a time and reimports the section. It also removes each play from
the selected turn or ending to check all later cue times and text reveals.
The [Myrtle parameter list](https://github.com/Eltik/myrtle/blob/f4a9a572f370fef265f4b65886be0ac03998fabc/frontend/src/lib/story/clientKeys.ts)
omits `block` for both play commands and treats ImageTween as a transform
of the current image. The [parser credited by Timo](https://github.com/akgcc/akgcc.github.io/blob/master/js/story.js#L1694-L1709)
and Myrtle agree on the final value of an exact duplicate key. The audit
checks the selected values against projected cues and subtitles. The one
redundant center focus also matches the first-value control. These checks
establish reader behavior. Exact native timing remains unverified.

The wider EN audit separately checks 1,300 commands with an omitted duration
or Blocker wait flag against [Myrtle’s command interpreter](https://github.com/Eltik/myrtle/blob/f4a9a572f370fef265f4b65886be0ac03998fabc/frontend/src/lib/story/engine.ts).
These defaults count as inferred because the EN scripts leave the field
unspecified. Blocker and Curtain default to 0.4 seconds. A Blocker without
a wait flag can animate while the next command runs. Focusout, ImageTween
and BackgroundTween default to zero seconds. A malformed blank assignment
follows its own reviewed repair. The instant reveal at `act16d5/5:208`
uses an explicit zero.

The `defaults` summary compares 1,300 scheduled command durations and waits.
All match, including 232 waits that advance the clock. The audit removes
one action at a time and measures every later cue and an end marker.

All 23 untimed color inversions have zero command duration and zero wait.
The audit also measures each tint transition on its selected reader path.
The seven commands in `defaults.instant` switch instantly, including one
reset that leaves the tint clear. The 16 commands in `defaults.smoothed`
are less than a second from another inversion on the same turn. The reader
uses a 0.4 second visual transition to soften rapid flashes. An early
reversal starts from the tint already reached. The `defaults.inversions`
entries record each transition's start, duration and endpoint values.

The [legacy timing checks](../../scripts/audits/story-command-overlap.ts)
track 2,618 visual commands separately from their coverage classifications.
In 2,514 cases an adjacent wait already covers the animation. In 69 more
cases a single immediate sound shares its start before that wait. Another
29 entrances run into the first spoken line, two clears run under an opaque
fade, and four named CharSlot moves have `end=false`. The reader keeps the
motions and removes only the extra hold. Other blocking flags still apply.

`legacyTiming` measures all 2,402 affected turns and one ending on reachable
routes. Restoring the holds on copies of those routes must reproduce the
previous 267 results and the first 84 independently. The 183 later cases
occupy 124 turns and four separate endings. The audit compares these clocks
with the saved Myrtle measurements, excluding film runtimes. Nine clocks
changed, bringing agreement from 118 to 127 of 128. At `act17side/3:578`
the reader closes to black for 0.3 seconds before the strike. Myrtle omits
this malformed command. The reader takes 0.85 seconds. Removing only that
transition for comparison gives 0.55 seconds. The command remains inferred.

The default report marks browser evidence as unverified. Append
`--player-evidence path/to/playback.json` to the coverage command to check
[browser evidence](../../scripts/audits/story-command-evidence.ts) from both
Chromium and WebKit. Exercise all 23 media and action locations twice,
once against the approved package and once with the package withheld.
This yields 92 observations and four additional checks of the standalone
14-22 opening, which has no transcript row. Missing films show a description
and a skip control. Missing illustrations retain the scene image or the
TA-11 fracture effect. Offline tests can check the selected still URL
with stubbed image bytes. Store the report and its browser JSON together
outside the public tree. Verify public asset responses separately.

Run the focused checks with
`node --import tsx --test scripts/tests/test-story-command-*.ts`.

## Verify the reader's motion package

The [reader](../../lib/story/storyMotionApproval.ts) and the
[build](../../scripts/content/media-pins.mjs) share the same
[immutable asset pin](../../config/story-motion.json) for the approved
`arkpedia-image-assets` commit. The [manifest](../../lib/story/storyMotionManifest.json)
records the story revision and the original byte count and SHA-256 for
each film, document and texture. Keep only the manifest and approval in
the app repository. Never point the release loader at a development export.

The [loader](../../lib/story/storyMotion.ts) reads the fixed names under
`story-motion/` on `assets.arkpedia.net` without cookies or redirects.
Each `videos/<name>.mp4.json` contains a compact JSON array of standard,
padded base64 strings with no whitespace. Each string encodes 49,152 bytes,
except for a possibly shorter final block. The loader decodes one block at
a time, hashes the decoded MP4 and creates a playback URL only after the
size and hash match. It fetches illustration timelines and PNGs by their
original names under `illustrations/<id>/`. The app checks every response's
status and MIME type and verifies the bytes before playback or rendering.
It honors immutable HTTP caching and repeats the integrity checks on
every read. A corrupt response gets one fresh request to the same URL.
An offline request, 404, user cancellation or 90-second stall ends the
attempt. A progressing transfer can run longer on a slow connection.

Set `STORY_MOTION_FIXTURE_DIR` to an absolute path to the checked-out
`story-motion` directory to run the browser tests with the reviewed files.
The tests intercept the CDN URLs locally. Without this directory they
exercise failed responses and the reading fallback. Test seeking, reduced
motion, film entry and dismissal, and changing parts. Ordinary builds must
show no “In-game sequence +” prompt or file picker.

## Review private movies and illustrations on localhost

Use physical directories outside `public/` for the supplied `VIDEOS` and
`ILLUSTRATIONS`. The [local player](../../scripts/tools/dev-story-media.cjs)
accepts `01.mp4`, `02.mp4`, `03.mp4`, `main_13_01.mp4`, `SS01.mp4` and
`TA02.mp4`. Point `ILLUSTRATIONS` at the export's six scene directories,
each with its bundle, `timing.json`, textures and any atlas and skeleton
files. Use the importer's Python environment and local `ffmpeg` and
`ffprobe`. Supply the matching `EN_CLIENT_CACHE` for shared textures.
Omitting `--dependencies` can leave shared references unresolved.

```sh
mkdir -p .cache
python3 "$IMPORTS/story_local_illustrations.py" --source "$ILLUSTRATIONS" --app-cache "$PWD/.cache" --dependencies "$EN_CLIENT_CACHE"
npm run story:review-motion -- "$VIDEOS"
node scripts/tools/dev-story-media.cjs "$VIDEOS" --reader "$PINNED_READER"
```

Open [the local reader](http://127.0.0.1:3274/story). The development server
sets `NEXT_PUBLIC_LOCAL_STORY_MEDIA=1` and, with `--reader`,
`NEXT_PUBLIC_LOCAL_STORY_READER=1` in its own process. It refuses production
and Worker mode. Stop with Ctrl-C. Keep these flags out of shared environment
files and keep private exports and derived files out of the public tree.

For browsers without VP9 support, `npm run story:review-motion -- "$VIDEOS" --h264`
creates separate copies in `.cache/story-motion-h264` without overwriting
existing films. Pass that directory to the player. Rerun the review without
`--h264` on the selected video directory after any file change. This writes
`.cache/story-motion-candidate.json` for the supplied set. Both review
inventories have a null asset revision and cannot enable public playback.

Update the shared pin only after the owner authorizes publication. Verify
the CDN readiness receipt and all 168 reader files at the exact revision.
The loader requires the approved paths to work directly, including CORS
for the private review site. Keep the previous revision until verification
succeeds. A null revision disables the package. See
[asset delivery](native-asset-delivery.md) and
[staged builds](admin-release-queue.md).

## New stories while Timo's catalogue is unreachable

Since 2026-11-14 arknights.timo.beer answers GitHub's runners with HTTP 403, so `story-chapters`
fails and keeps the last library. The `story-tables` stage runs after it either way
(`scripts/imports/import-story-tables.mjs`, `scripts/lib/story-library-from-tables.mjs`): it
hands Timo's own library rules (`timo-library.mjs`) a catalogue made of the English
`story_review_table`, `character_table` and `uniequip_table`, and adds only the groups the library
lacks, each marked `from: "tables"` and recomputed every run:

- main story chapters, side stories and vignettes whose review `startTime` has passed, linked to
  the start of the chapter in Timo's reader with no popup sections and no cover. The reader
  inserts opening videos and battle scenes the tables do not have, so its section numbers
  cannot be derived (14 of 18 main chapters and 23 of 52 side stories differ). Each is reported
  as `story-table:<group>` until Timo's catalogue lists it;
- operator records and module stories, with their section, for operators Arkpedia has as
  released on Global and the game does not mark `isNotObtainable`.

Integrated Strategies, Reclamation Algorithm and side content are Timo's curation and are not
added. Before adding anything the stage checks that the tables reproduce what Timo published
for every group both have (943 of 943 on 2026-12-07); if more than 2% differ, Timo's rules have
changed and the stage fails, keeping yesterday's library. When Timo's catalogue can be read
again, `story-chapters` replaces the library and its own entries take over.
