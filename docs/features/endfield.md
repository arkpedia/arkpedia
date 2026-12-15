# Endfield site

The Endfield edition is a separate, English-language Next.js Pages Router project in `endfield/`.
It shares Arkpedia's navigation styles, fonts, controls, history utilities, operator
workspace, credits, files, voice player, music player, playlists and Discover views.
Its document has a dedicated Endfield palette in `endfield/theme.css`. The light
and dark browser chrome colors match the page backgrounds in `endfield/lib/theme.ts`.
Its static export contains only the Endfield routes and their local media. It has no
accounts, APIs, live schedule, polls, analytics or deployment binding to the main site.

## Moving to arkpedia.net/endfield

Decided 2026-12-15: the Endfield pages are to become routes of the main app under
`www.arkpedia.net/endfield`. That gives one shell, so the music player, the account and the
edition switch's transition carry across editions, which a separate site (on its own
subdomain or under a path) cannot do. It is done in phases, one PR each. Until the
last one, `endfield.arkpedia.net` stays the live Endfield site.

Phase 0 freed the path. `/endfield/...` on the main site was a redirect of the whole
`endfield` art folder to the image repository. It now takes only files, meaning paths
ending in an extension. This applies to the folder redirect and to the per-directory overrides
alike (`scripts/build/asset-redirect-source.cjs`). `/endfield` and
`/endfield/<section>/<slug>` are left for pages. `scripts/tests/test-asset-folders.ts`
holds the line:
- every published file in the folder still redirects to the same place;
- no page-shaped path does;
- nothing in `public/` sits where a redirect would hide it. This is why Endfield's
  generated captions, search index and music catalogue cannot move under
  `/endfield/` as they are.

## Run locally

Use the app repository root with the regular npm dependencies and hydrated data.
The asset checkout defaults to `../arkpedia-image-assets`. Set `ENDFIELD_ASSET_ROOT`
to another image checkout when using worktrees.

```sh
npm run endfield:dev
```

The development server listens at [127.0.0.1:3396](http://127.0.0.1:3396/).
For a static build and a separate local server, run these commands in order.

```sh
npm run endfield:build
npm run endfield:preview
```

Open [127.0.0.1:3398](http://127.0.0.1:3398/). The explicit `endfield/wrangler.jsonc`
serves only `endfield/out/` in local mode. Keep that config explicit because the main
app has its own bindings. Static hosting needs clean URLs that serve `/operators.html`
at `/operators` and `/operators/perlica.html` at `/operators/perlica`, preserve
`/_next/` assets and data, and use `404.html` for missing routes. These commands
make no DNS or publication changes.

## Data and scope

- Open site search from the header with the search button, `/`, Ctrl+K or Command+K.
  The standalone index `endfield-search.json` loads on demand and covers operators,
  skills, voice actors, equipment, albums and archive records. The home version
  carousel starts with the catalogue version. It makes no live schedule claim.
- Desktop navigation uses the Arkpedia menu groups. On phones the menu opens
  in a left drawer. Settings retains the local theme and server choice. The
  server clock toggles between Americas / Europe (UTC−5) and Asia (UTC+8).
  The reset countdown uses [04:00 server time](https://endfield.gryphline.com/en-us/news/4493).
  Settings also shows that reset in the reader's time zone. Event times can differ.
- `data/endfield-news.json` is the English [official news](https://endfield.gryphline.com/en-us/news)
  snapshot. The home panel shows the three latest dated posts. `/news` filters
  headlines and categories, loads cards in batches and links to original articles.
  Dates are UTC. Covers load lazily from Gryphline without a referrer, with a local
  news icon for missing or blocked covers. Older snapshots link to the source directly.
  To refresh, run `npm run endfield-news:refresh` in `arkpedia-data/importer/`,
  validate and hydrate the updated source snapshot, then rebuild this site.
- Story art and operator story art contain images. For the interactive map use
  `/archive?section=maps`. It loads [SKPORT](https://game.skport.com/map/endfield?hg_media=skport&hg_link_campaign=tools)
  only when opened. The map's own marker selection persists in full screen.
  A direct link remains available when the embedded map is unavailable. Location
  artwork is separate at `/archive?section=maps&view=art`.
- `data/endfield-tier-list.json` supplies operators, level 90 base stats and rank 1
  skill text, plus the visual archive. The records include both Endministrator forms.
  Stats exclude equipment, potential and team bonuses.
- `data/endfield-reference.json` adds profiles, voice credits, attributes, roles,
  equipment and its rank 1 effects. Older snapshots omit these fields and the
  equipment directory. `data/endfield-albums.json` provides music metadata.
  The game tables come from [EndfieldData](https://github.com/rmxlinux/EndfieldData),
  with version and gallery inputs from [Endfield Wiki](https://endfield.wiki.gg/)
  and uploads from [Metal Scar Radio](https://www.youtube.com/channel/UC_wSsatRjjuF1xPlN9mtAPw).
  The owning importers are `arkpedia-data/importer/scripts/sync/sync-endfield-*.mjs`.
- `data/endfield-operators/<id>.json` supplies each operator's files, skill ranks
  and stat rows, talents, potentials and voice lines. Use `npm run endfield-operators:refresh`
  in the data importer and hydrate the resulting files before rebuilding. The page
  includes one operator's records. All four skills appear in one scroll, with
  individual rank controls. The section menu and operator search preserve the reader's
  section. Use `/operators/ardelia#files` or `/operators/ardelia?voice=jp#voiceLines`.
- The voice player retains English transcripts for search. Choosing another pack
  loads just that operator and language's local captions under `/endfield/captions/`.
  Playback fetches a verified public clip from [Endfield Wiki](https://endfield.wiki.gg/)
  on demand without sending the page referrer. Each operator links to the source.
  Missing recordings keep readable text. Starting a voice line pauses music, and
  starting music pauses the line.
- The shared music player uses a dedicated `/music-catalogue.json`, generated from
  the Endfield albums. Open `/music` for tracks, player and library, or
  `/music/discover` for albums and credits. The Endfield build flag selects this
  catalogue and keeps saved preferences and queues separate. YouTube playback
  requires external media permission. The previous `?album=` links still resolve.
- `endfield/stage-assets.mjs` copies only the referenced art, covers and chrome
  into the ignored `endfield/public/` directory, prunes stale image files and
  fails on missing required records. Missing splash art falls back to the portrait.
  The Endfield Industries emblem, navigation icons, weapon types, classes, elements,
  attributes and skill icons use game artwork. Skills match the table's exact skill ID.
  The image owner refreshes them with `scripts/sync_endfield_assets.py`.
  See `arkpedia-image-assets/sources/endfield-assets.json` for pinned [game
  artwork](https://github.com/555me/EndfieldAssets), processing and checksums.
- Operator pages start with splash art, followed by the potential unlocks in
  `endfield-reference.json`. Only unlocks with a matching staged image appear.
  Files are `/endfield/potential/<itemId>.webp`, with small previews under `thumb/`.
  Credits and item names come from the game's English tables. The two Potential 1
  records for Perlica have distinct IDs. The picker loads full images on selection.
  Rotation pauses while hovering, focusing or enlarging the gallery. Reduced motion
  and data saving start paused. Use the arrows or swipe a fitted image to cycle.
  Zoomed images support pan, pinch, wheel and keyboard controls.
- Each operator's 3D model link opens
  [Warfarin Studio](https://studio.warfarin.wiki/) in a new tab using the game ID.
  Studio disallows framing. Loading an operator page fetches no model.
- The existing [Arknights site](https://www.arkpedia.net/) hosts the Tier List and
  Chart Maker. Select Endfield in the tool. This edition is an unofficial fan reference.

## Checks

```sh
node --import tsx --test scripts/tests/test-endfield-*.ts
npx tsc -p endfield/tsconfig.json --noEmit
npx eslint endfield/pages endfield/components endfield/lib
npm run audit:styles
npm run check:styles
npm run endfield:test
node --test endfield/music.test.mjs
```

The browser checks use local Playwright Chromium at port 3396 by default. With
the static preview running, use `ENDFIELD_URL=http://127.0.0.1:3398 npm run endfield:test`.
To include the external playback check, set `ENDFIELD_LIVE_MUSIC=1` for the music test
with Chrome installed. Verify that each Studio link opens the matching character in a separate tab. Review the full export after any
data or media refresh, including the query links `/operators/perlica?skill=combo`,
`/weapons?type=Arts%20Unit`, `/archive?section=patches&item=1.7` and
`/music?album=endfield-thunder-s-legacy`.

## Release the Endfield edition

The [Endfield workflow](../../.github/workflows/endfield.yml) builds a separate
static site from the commits in `endfield/inputs.json`. Update both pins after
the relevant data and image PRs land. The normal app Check also runs. The
Endfield job has read-only access and does not deploy. Its seven-day
`endfield-site` artifact includes the checked app tree, source pins and file
digest. If the artifact expires, run **Endfield** manually on main.

After both checks pass and the app PR merges, use a clean checkout of the merged
tree. Run the following from the repository root with the successful Endfield
workflow run ID. Preparation confirms the artifact digest and compares its tree
against both local HEAD and the current GitHub main. It adds the merged commit
to the receipt without rebuilding the checked pages.

```sh
git fetch origin main
node endfield/release.mjs prepare RUN_ID
npx wrangler deploy --dry-run --config endfield/wrangler.production.jsonc
```

With publication authorized, confirm the static Worker name `arkpedia-endfield`
and sole custom domain `endfield.arkpedia.net`. Use the explicit config below.
The Arknights release queue, Worker, databases and content pointer are separate.

```sh
npx wrangler deploy --config endfield/wrangler.production.jsonc
curl -fsS https://endfield.arkpedia.net/build-info.json
ENDFIELD_URL=https://endfield.arkpedia.net node --test endfield/browser.test.mjs endfield/music.test.mjs
```

Confirm the commit, data and image inputs and build ID against
`.cache/endfield-release/build-info.json` and the HTML served on a deep route.
Check both server clocks, navigation, gallery, voice lines, map, and opt-in
music playback on desktop and mobile. If a site needs recovery, use the previous
verified `arkpedia-endfield` version in Cloudflare, then recheck its receipt.
