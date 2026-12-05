# CCB helper

The canonical route is `/game-modes/ccb`. The original `/ccb` bookmark redirects
there. Game Modes links to the helper regardless of the published content revision.
The app pins `config/ccb-archive.json` from the archive and offline normalizer at
`arkpedia-data` commit `6d03e6bb4a968b94ed6480611e383178f62a77e2`.

The archive covers CCB #1–5, with all five maps
per season, including reused rotational maps. CCB #5 has run on CN only; its season
and new map names are unofficial translations and the page says so.

## Page

The illustrated battlefield picker is above the workspace. The pinned toolbar keeps
the active battlefield and total risk visible. On wider screens the category
controls stay alongside the stage, enemy and squad results. On phones the pinned
Risks action opens the contract board. A category check selects its compatible
contracts at the highest group score and removes conflicting selections. A second
press on a completed category clears it.

All contract trees share one dialog. Opening a category moves focus and scrolls
the dialog to its tree. Categories returns to the checklist. The stage summary
recomputes its battle limits, DP regeneration and blocked tiles as contracts change.
Map views, enemy comparisons and per-operator builds open in dialogs.
The map distinguishes the scalable schematic from the game capture. The CCB
archive loads its 1280×720 client previews from the image repository commit in
`config/ccb-art.json`. The older stage preview is available as a fallback.
Regular stage pages adopt the same full-size assets through their content release.

Interface art (contract glyphs, region logos, area pictures, season banners) is
published in `arkpedia-image-assets` under `content-art/contingency-contract/` by that
repository's daily sync and pinned in `config/ccb-art.json`. Reader-facing text is in `components/ccb/strings.ts`.

## Sources

- Contract nodes, coordinates, edges, exclusions, scores, class/tile selectors and
  numerical effects: [pinned CN server-response snapshots](https://github.com/pfyy/OpenBachelorS/tree/5b879c824b1d2987a3b23def47a2a31945138057/data/crisisV2).
- English map names where available: [HellaAPI's archived season records](https://awedtan.ca/api/ccb).
- Enemy baselines: the existing stage records, geometry enemy levels and per-stage
  overrides. Replacement variants include stage-local `useDb: false` definitions.
- Trust thresholds: `favor_table.json` from [HellaAssets](https://github.com/HellaOrg/HellaAssets/blob/086b6839e8518cbc7b9a00acc0fef59b15801a59/gamedata/excel/favor_table.json),
  carried in `game-account-map.json`; arkpedia-data’s game-account-map builds read the
  upstream table. Account field names were checked against ArkPRTS's data model.

The CN archive is not evidence of Global availability, schedules, or officially
localized labels. English group labels and effect summaries are editorial; the
source Chinese names and fully substituted descriptions remain available in notes.

Rebuild the normalized archive from `arkpedia-data/importer/` with:

```
python3 scripts/imports/import-ccb-archive.py --input-dir <snapshot-directory>
```

The input directory holds `ccb-raw-1.json` through `ccb-raw-5.json` (from the pinned
paths above) and, optionally, `ccb-seasons.json` from HellaAPI. Builds and browser
visits perform no game login or game-server requests. The application build combines
the pinned contracts with its hydrated stage and operator records in a content-hashed
file under `public/_ccb/`. The page sends the file URL in its small Next.js payload and
the browser downloads the catalogue once. Cold Workers read the manifest through
their `ASSETS` binding. Each map uses the same snapshot after loading.

## Calculation boundary

The helper compares sheet stats with direct contract effects. Operator level,
promotion, trust, direct potential bonuses and direct module attributes form the
baseline. Skills, talents and module combat effects are excluded. An imported build
is only a default: editing the helper does not write to the account or roster.
Imported builds use the equipped module when the account contains it. Trust is
filled when the account records it or the import data includes the trust thresholds.
Readers can enter missing values in the editor.

The comparison accepts any number of distinct operators from the catalogue. The
Stage panel shows the current in-game squad limit. Each operator retains its own
edited build, deployment tile and timing.

Presets stores named setups in the browser. A risk preset restores its battlefield
and contracts, an operator preset restores its team and builds, and a combined
preset restores both. The old single-team save appears as “Saved team.” Share codes
carry the preset and the creator’s Arkpedia username if they choose to include it.
Import saves a copy for the reader to load later.

Additive percentage tiers sum; multiplicative runes multiply. Flat stat modifiers
apply before the percentage and multiplicative layers. ASPD changes affect attack
interval, with the 10–600 ASPD cap. Ground/high-tile and profession masks, enemy IDs,
and deployment-duration conditions are honored. Damage-taken reductions appear
separately from DEF/RES. Enemy replacement contracts change the modified baseline
and then apply the remaining contracts to the replacement's ID.

Mechanics outside the sheet calculator remain in the active modifier list and are
marked. They include skill/talent changes, tile mechanics, conditional statuses,
HP loss, SP recovery and battle rules. This is not a combat/damage simulator.
Node unlock/path progression and reward state are not
simulated. The displayed score sums contract points and completed-group bonuses. Maximum risk
accounts for conflicting alternatives and the group bonuses available together.

Underdawn contains two nodes for `enemy_atk_1`. Node identity and effect identity
are separate: selecting its alternate node replaces its earlier selection so one
archived effect is not counted/applied twice. A packed rune mutex key is not a node
exclusion group: additive tiers sharing that key can still be selected together.

## UI

The board draws source node positions and adjacency. Oversized boards have
horizontal controls. Contract connections and selected nodes use `--cat-red`
as game data, while ordinary controls use the site's usual selected/focus states.
Numerically lower stats use `--cat-red`, higher stats `--cat-green`, independently
of whether that change helps the player. Both also show signed numerical deltas.

## Stage guide curation

When adding or refreshing a battlefield in `config/ccb-stage-videos.json`, search KyoStinV
and Eckogen separately for that exact stage. Include one verified guide from each when
available, along with useful clears. Match the season and rotation for reused CCB sites;
for HCM, verify both the mode and stage code. A multi-stage video must have a verified
`startSeconds` at the beginning of that stage’s successful run. Assign it only to those
stages and classify gameplay without instruction as a clear.

Record the YouTube channel ID once in `config/ccb-video-channels.json` and reference its channel label on each clip. Set `guidanceLanguage` only when the video's narration,
instructional captions, on-screen text or accompanying written strategy establishes it.
An English title and the game server do not establish the language of a guide. Keep
useful CN or language-independent runs when English guides are scarce.

## Checks

```
node --import tsx --test scripts/tests/test-ccb.ts scripts/tests/test-game-account.ts
npm run typecheck
npm run lint
npm run audit:styles
npm run check:styles
```
