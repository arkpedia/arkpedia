# Endfield site

The Endfield edition has its pages in the main app under `www.arkpedia.net/endfield`, and until that
move ends also as a separate, English-language Next.js Pages Router project in `endfield/`, the static
export at `endfield.arkpedia.net`. Both draw the same views ("One page, two sites" below). The export shares Arkpedia's navigation styles, fonts, controls, history utilities, operator
workspace, credits, files and voice player. Its music plays in Arkpedia's one Sound Archive
on www (Music, below).
Its document has a dedicated Endfield palette in `endfield/theme.css`. The light
and dark browser chrome colors match the page backgrounds in `endfield/lib/theme.ts`.
Its static export contains only the Endfield routes and their local media. It has no
accounts, APIs of its own, polls, analytics or deployment binding to the main site. Its news,
banners, event calendar and ads are refreshed in the browser from www (Live records, below).

## Moving to arkpedia.net/endfield

Decided 2026-12-15: the Endfield pages are to become routes of the main app under
`www.arkpedia.net/endfield`. That gives one shell, so the music player, the account and the
edition switch's transition carry across editions, which a separate site (on its own
subdomain or under a path) cannot do. It is done in phases, one PR each. Until the
last one, `endfield.arkpedia.net` stays the live Endfield site. Its music pages hand the
reader's lists over to www from that origin's storage ("Music" below), so redirect the
subdomain only after the hand-over has shipped and has been live long enough for readers to
visit.

Search results should lead to `https://www.arkpedia.net/endfield` and its child pages.
The shared views name those addresses in their canonical and Open Graph tags. Only
the standalone export adds a site-wide `noindex` to its HTML. Leave it crawlable so
search engines can read that directive and visitors can still transfer their music.
Both sites use the Arkpedia favicon.

Phase 0 freed the path. `/endfield/...` on the main site was a redirect of the whole
`endfield` art folder to the image repository. It now takes only files, meaning paths
ending in an extension. This applies to the folder redirect and to the per-directory overrides
alike (`scripts/build/asset-redirect-source.cjs`). `/endfield` and
`/endfield/<section>/<slug>` are left for pages. `scripts/tests/test-asset-folders.ts`
holds the line:
- every published file in the folder still redirects to the same place;
- no page-shaped path does;
- nothing in `public/` sits where a redirect would hide it. This is why Endfield's
  generated captions and search index cannot move under `/endfield/` as they are.

### One page, two sites

Every page has an address in the main app since the move's fourth phase: the home page, news, calendar,
archive, operators, weapons and a weapon's operators.

- **The view** is in `endfield/views/`, and what it is drawn from in `endfield/lib/pageData.ts`. The two
  page files are a few lines each: `endfield/pages/` gives the builder the snapshot in `data/`
  (`endfield/lib/files.ts`), `pages/endfield/` the published data release (`lib/edition/endfieldPages.ts`).
- **Live records.** The main app makes these pages from the release's own records, 15 minutes apart at most,
  not from pages compiled into the release. So a new operator's page, portrait and search row come with the
  data release that has them, without an app deploy. A build without a release reads `data/`.
- **Equipment pages.** Gear and Weapons send repeated catalogue fields as columns. The main app's
  `/endfield/operator-build` reads its listing on each request and stays private and uncached.
  Its page data shares identical stat curves and weapon skills within that response. The simulator
  gets every original level, printed rank and calculation value back before rendering. See
  `lib/edition/endfieldBuildPage.ts` and `scripts/tests/test-endfield-build.ts`.
- **Addresses.** Components and records write the edition's own address (`/operators/ardelia`) and every link
  passes through `siteHref()`, which puts it under `/endfield` in the main app. A bare one would open the
  Arknights page of that name; `scripts/tests/test-edition-routes.ts` fails on it.
- **Pictures** go through `GameArt`: the staged file on the Endfield site, the release's own in the main app.
- **Search and captions** are `/api/endfield/search` and `/api/endfield/captions` in the main app, and staged
  files in the export.
- **The edition switch** opens from the current game name beside the Arkpedia home link in
  both headers and phone menus. Alpha and Beta are status labels. Following the character's
  link changes the page through the router, so a playing song goes on. The
  sweep's second half is played by `playArrival()` (`lib/edition/editions.ts`). From the export it is still
  a new document.
- **Back** goes to the page before, as everywhere in the main app; the export keeps its own list to return to.

Left to do: an Endfield "not found" page (an unknown address under `/endfield` shows the Arknights one),
then redirect `endfield.arkpedia.net` here and retire the export.

### Pages both editions have

Music, Discover, the tier list maker and the chart maker have a second address in the main app,
under `/endfield`, since 2026-12-17: `/endfield/music`, `/endfield/music/discover`,
`/endfield/tier-list` and `/endfield/chart-maker`. Each is the same page component as the Arknights
address, drawn in the edition its route says (`lib/edition/routes.ts`, the one list of them).

- **The look.** `pages/_document.tsx` puts `data-edition="endfield"` on the root from the route, and
  `pages/_app.tsx` keeps it right when a reader steps between editions. `endfield/theme.css`, this
  site's own header, search and footer follow from it.
- **Links.** Shared components name a page by its first address and turn it into the edition's with
  `useEditionHref()`. `scripts/tests/test-edition-routes.ts` fails on a music address written straight
  into a link, a push or a comparison. Stored addresses (a queue's source) keep the first form.
- **Music.** One player and one set of playlists. The Endfield pages list Endfield's songs whatever
  the reader's game choice, and leave that choice alone; only starting a song that
  choice leaves out changes it, to All, because the player would otherwise refuse the song. Autoplay
  goes on with Endfield's songs, or with Arknights' after one of those under "Arknights". Favourites and
  saved playlists show whole.
- **Makers.** The Endfield makers offer Endfield only and keep their own saved board
  (`lib/tier-list/store.ts`, `chartStore.ts`). Until they have one they open with an Endfield board
  made in the Arknights maker, and never write over it. The tier list and chart use
  `endfield/lib/operatorStories.ts` with the Archive and operator pages. The content build
  joins `operatorStories` in `endfield-patches.json` to each Narrative Event in
  `endfield-events.json`. Launch entries supply their own titles and covers. Published
  cover art and a confirmed operator link are both required. Older portrait IDs preserve
  saved placements, but the cutouts themselves never supply a story picture.
- **Community.** The Community link opens `/endfield/community` in the main app from both
  sites. The page loads the Endfield Twitch category from `/api/twitch-streams?edition=endfield`
  and recent Endfield uploads from `/api/endfield/community-videos`. Each feed has its own
  availability state. The cards link out to the provider without embedding a player.
- **Deploy order.** The www release with these pages first, then this site: its links and its music
  hand-over lead to them.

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

## Live records

The export holds the records it was built with, so it is complete without www. Each page then
asks www for the current copy and draws that instead (`endfield/lib/live.ts`): when it opens,
and when a tab left open for five minutes is returned to. A failed read, or a copy older than
the page's own, changes nothing.

| Read | Serves | Where it comes from |
| --- | --- | --- |
| `/api/endfield/news` | the official posts | `data/endfield-news.json` in the published data release |
| `/api/endfield/events` | versions, banners and events | `data/endfield-events.json` in the published data release |
| `/api/endfield/search`, `/api/endfield/captions` | the main app's header search, and a voice pack's transcript | the same release's records |
| `/api/endfield/gacha` | the gacha simulator's banners, line-ups and odds | made from `endfield-gacha.json`, `endfield-events.json`, the roster and the weapons of the same release |
| `/api/sponsor-campaigns?edition=endfield` | the Endfield site's ads | Admin's Campaigns, its Endfield side |

`pages/api/endfield/[record].ts` answers any origin and reads no cookie. The importer starts
within the hour of a new official post, so a post or banner shows here once that data release is
published. A new operator's portrait and page on the Endfield site still need a rebuild: until then a banner shows
the official art and the operator's name.

An ad is for one site. `edition: 'endfield'` on a campaign puts it on this one, with the
homepage, page header and phone menu as its places and fixed dates only. Every other campaign
is Arkpedia's and never shows here.

Deploy www before this site when a change touches both: the export reads www's endpoints.

## Gacha simulator

`/endfield/gacha-simulator` is in the main app only; the Endfield site's Tools menu links to it.
It is the pair of `/gacha-simulator` and shares its look (`styles/gacha/gacha.css`), not its
rules: those are in `endfield/lib/gacha.ts`, with the sources of what the tables do not say.

- It shows the banners and weapon issues open on the reader's server, and those announced. A
  banner is matched to its line-up by kind, rate-up and version. A new Chartered banner the
  tables do not have yet gets the line-up its notice lists; any other waits for the tables.
- The line-ups come from arkpedia-data's `endfield-gacha` import stage. Until a published release
  has that record the API answers 503 and the page says the banners could not be loaded.
- Each banner starts from zero and keeps its own pulls while the page is open.

## Data and scope

- Open site search from the header with the search button, `/`, Ctrl+K or Command+K.
  The standalone index `endfield-search.json` loads on demand and covers operators,
  skills, voice actors, equipment, albums and archive records.
- The home version carousel shows the newest preview in place. It reads saved videos
  from `endfield-patches.json` and shares the [official broadcast checker](../development/official-broadcasts.md)
  with Arknights. Only a verified Global Endfield programme with a unique version or
  catalogue title qualifies. A saved video pins the ID while a matching broadcast
  can update its start time. A scheduled preview counts down in the selected server
  time zone. The player loads after external media consent and stays available as a
  replay until matching news or a guide arrives. The standalone export links to YouTube.
- A version needs a patch guide or matching official update notice to appear in the
  route list, sitemap, search and neighboring version links. On a published update,
  the title opens the overview at `/versions/1-7` (main app `/endfield/versions/1-7`).
  Slugs use hyphens because dotted filenames under `/endfield/` go to the media host.
  Its video remains linked from the overview. Version posters, area, boss and story
  art open in a dialog on the current page. Closing returns focus to the image button.
- `endfield-patches.json` identifies new operators, weapons, areas, bosses and story
  images by ID and supplies highlights. The calendar supplies server dates and
  activities. Rate-ups can be reruns, so they never determine who is new.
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
  New posts arrive without a rebuild (Live records, below).
- `data/endfield-events.json` has every version's banners and events, read from the official
  version notes by arkpedia-data's `endfield-events` stage. The home page shows the banners
  open now, each with three operators at most: whose rate is up, large, then (`earlier`) the
  last two Chartered rate-ups still in the banner, small. Their cards (`OperatorTiles`) are the
  Arknights home's `.front-featured-op`, with the game's tall headhunting portrait. `/calendar` draws a version as a
  timeline. "About" marks an end the notes give only as the end of the version.
- Story art and operator story art contain images. For the interactive map use
  `/archive?section=maps`. It loads [SKPORT](https://game.skport.com/map/endfield?hg_media=skport&hg_link_campaign=tools)
  only when opened. The map's own marker selection persists in full screen.
  A direct link remains available when the embedded map is unavailable. Location
  artwork is separate at `/archive?section=maps&view=art`.
- **Tools → SKPORT tools** opens `/skport` (`/endfield/skport` on www) with the public
  operator guides. `?tool=calendar` and `?tool=wiki` open the official calendar and
  wiki. `?tool=builds` links directly to the Smart Build Guide, Team Picks and
  Progression Calculator. The build guide may stay on Loading when the browser
  isolates SKPORT sign-in, or offer the app on phones, so embedding it is opt-in.
  `endfield/lib/skport.ts` fixes the destinations. The shared map and tool viewer
  loads only the selected frame and keeps it mounted when expanding. Arkpedia
  neither reads the frame nor handles SKPORT logins.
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
  Missing recordings keep readable text. The site has no music player, so nothing
  else plays beside a line.
- The Endfield albums (`endfield/lib/music.ts`) fill the home page's Music panel and
  the search's albums, and their covers are staged with the art. Their songs play on www
  (Music, below); this site publishes no music catalogue.
- `endfield/stage-assets.mjs` copies only the referenced art, covers and chrome
  into the ignored `endfield/public/` directory, prunes stale image files and
  fails on missing required records. Missing splash art and headhunting
  portraits (`/endfield/gacha/<operatorId>.webp`) fall back to the portrait.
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

## Music

Decided 2026-12-15: one Sound Archive at `www.arkpedia.net/music` holds both games' music,
and the Endfield site's corner player is gone. The Endfield site had its own player from
2026-12-14 (efb8c0880) to 2026-12-15, with its own favourites, playlists, queue and settings
under `endfield:` keys in its own origin's storage.

- **The game choice (www).** All · Arknights · Endfield, both games until the reader picks
  one (`musicGames`, a bare string in localStorage, carried by the cloud save;
  `lib/music/songFilter.ts`). It is one rule for the queue, shuffle, autoplay, Play all,
  event music, the Library and Discover, and changing it refilters the queue in place. It is
  drawn in the Library's header, at the top of Discover, under Playlists in the sidebar and in
  the player's ⋯ menu. Under Endfield, Discover leaves out its Characters and Stories rows
  (Arknights only). `?game=all|arknights|endfield` on `/music` or `/music/discover` sets it and
  is then taken out of the address. It replaced the "Include Endfield" checkbox, whose
  `musicIncludeEndfield` nothing reads now; it stays in the cloud save's list so old
  snapshots still validate.
- **Background play on phones.** Endfield's songs play only from YouTube. The first one that
  starts on a touch screen in a page load shows the pop-up that background play may not work
  properly, unless the reader ticked "Don't show again" (`musicEndfieldNoticeDismissed`).
- **External media.** One consent covers YouTube and Monster Siren on www. Without it the
  player never starts its engine, so autoplay, a resumed song or a press reaches no song of
  either game without the consent prompt. With it, an Endfield song plays through the hidden
  YouTube player like any YouTube-only song. The phone app's native queue holds Monster Siren
  songs only and stops before the first YouTube-only song, as before.
- **The hand-over.** Every way into music on the Endfield site still lands on its own
  `/music` or `/music/discover` (the nav, the home Music panel, the search's albums). Those
  pages (`endfield/components/MusicHandoverPage.tsx`) gather the lists kept in that origin,
  the `endfield:` keys and the plain names the shared player wrote before 2026-12-14
  (`lib/music/musicHandover.ts`). They send the reader to the same place in www's Endfield
  pages (`/endfield/music`). The search, facet and old `?album=` and `?view=` links are mapped. The lists
  go in the fragment `#music-handover=` as the playlist dialog's "Export all" file
  (Favourites as its fixed-id playlist), base64url. Nothing is deleted there and nothing marks
  them sent: the lists are frozen, and every visit sends them. With no lists the page just
  redirects. Lists over 256 KB encoded are not redirected: the page offers the file to
  download and a link, and the playlist dialog's Import takes the file. So are two libraries
  that together go over the playlist limits (200 playlists, 50,000 songs): one file each.
  Without scripts the page is a link to the same page on www.
- **On www** (`components/music/MusicArrival.tsx`) the fragment is read once and taken out of
  the address. It is capped, parsed by the playlist import's parser, and only songs in the
  catalogue are kept. If this browser took the same payload before (its hash in
  `musicHandoverTaken`), or it adds nothing, nothing is said. Otherwise the reader is asked
  "Add N playlists and M favourites from Arkpedia Endfield?". Add merges it as Import does and
  remembers the payload; Not now remembers nothing, so the next visit asks again. If the
  carried lists and the reader's own together go over the playlist limits, the dialog says so
  and offers them as a file to import after making room; if the browser refuses the save, the
  dialog stays open and says so. Neither remembers the payload. A remembered
  payload stands for its lists only while they are there: a cloud restore, or a backup or
  playlist file restored from the Account page, replaces the lists and forgets every remembered
  payload, so the next visit from the Endfield site offers whatever that left out.
- **A signed-in reader.** The merged lists are ordinary local changes: the next cloud sync
  (within 15 seconds, or on focus) uploads them when this browser holds the cloud's latest
  revision. If another device changed the save since, the reader gets the usual choice, and
  keeping the cloud's copy drops the merge. That restore also forgets the remembered payload
  (it is not part of the save), so the next visit from the Endfield site asks again; the lists
  stay on the Endfield site until then.
- **Cloud save and rollback.** `musicGames` is a new key in the cloud save. A build from before
  this release rejects a save that holds it ("Unsupported cloud-save field"), and every reader who
  picked a game, or started an Endfield song under "Arknights", has it. So rolling www back past this
  release breaks cloud sync for those readers, failing before any write, until they are on a
  build that knows the key again. A tab left open on the old build across the publish uploads a
  save without the key, and another device's next restore resets its choice to All.
- **Not handed over:** the queue, the resume point, the volume, the no-autoplay list and the
  settings (autoplay, Data saver, Stream-safe).
- **Deploy order.** Publish the www release with the hand-over first, then deploy the Endfield
  site. Never point the Endfield site's music pages at www before the www release that reads
  the hand-over is live: the lists would arrive at a page that drops them.
- **Keep the subdomain's music pages.** Redirect `endfield.arkpedia.net` (or remove its
  `/music` pages) only after the hand-over release has been live long enough for readers to
  visit: that origin's storage is the only copy of those lists, and a redirect at the server
  ends every way to read it.

## Checks

```sh
node --import tsx --test scripts/tests/test-endfield-*.ts
npx tsc -p endfield/tsconfig.json --noEmit
npx eslint endfield/pages endfield/views endfield/components endfield/lib
npm run audit:styles
npm run check:styles
npm run endfield:test
node --test endfield/music.test.mjs
```

The browser checks use local Playwright Chromium at port 3396 by default. With
the static preview running, use `ENDFIELD_URL=http://127.0.0.1:3398 npm run endfield:test`.
The music test checks that both music pages hand over to www (it answers the www address
itself, so it needs no www server). Verify that each Studio link opens the matching character in a separate tab. Review the full export after any
data or media refresh, including the query links `/operators/perlica?skill=combo`,
`/weapons?type=Arts%20Unit`, `/weapons/operators?weapon=wpn_claym_0003`
(a weapon beside the operators who can use its type; the picture opens the picker), `/archive?section=patches&item=1.7` and
`/music?album=endfield-thunder-s-legacy`, which goes on to www's Discover on that album.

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
Check both server clocks, navigation, gallery, voice lines, map, and that Music goes on to
www's Sound Archive with the Endfield choice, on desktop and mobile. If a site needs recovery, use the previous
verified `arkpedia-endfield` version in Cloudflare, then recheck its receipt.
