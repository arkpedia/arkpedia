# Repository map

## Private application: `arkpedia/arkpedia`

| Folder | Responsibility |
| --- | --- |
| `pages/` | Public URLs, page composition, static props, and API endpoints. Paths follow Next.js routing. |
| `components/<feature>/` | Feature UI and its colocated CSS modules. Shared controls live in `ui/`; site navigation in `layout/`. |
| `lib/<feature>/` | Data access, calculations, and reusable logic. React hooks live in `hooks/`. |
| `styles/<feature>/` | Feature styles and modules imported by their owning components. Shared tokens and theme live in `core/`. |
| `data/` | Local game records and media indexes pulled from [arkpedia-data](https://github.com/arkpedia/arkpedia-data). |
| `public/` | Site files and generated JSON delivery payloads. Image URLs redirect to public asset repositories. |
| `scripts/` | Data builds/imports/sync, tests, audits, and developer tools, grouped by task. |
| `docs/features/` | Maintained feature behavior and validation notes. |
| `docs/development/` | Setup and data pipeline documentation. |
| `docs/archive/` | Historical reviews and superseded preview notes; not current implementation requirements. |

Pages remain in `pages/` because their paths define public URLs. Their components and styles live under feature folders, so moving a component can preserve its URL.

Add a `.route.json` alongside each page using the same name stem, including `index.route.json` for an index. A standalone public page declares `{"sitemap":"static"}`. A page that carries release data declares `{"release":true}` and supplies its builder via `withContentPage`. Use `tables`, `regional`, and `clock` for data and request timing that the page needs. Keep a release key string when renaming an existing URL, and add its compatibility redirect. `sitemap: "exclude"` suppresses a route from the release sitemap and `sitemap: "omit"` accounts for pages such as redirects outside the sitemap.

An optional `nav` array places a page in an existing menu. Each entry declares `group`, `order`, `label`, and `icon`, with an optional `query` string or `dividerAfter`. Desktop, mobile and search consume that shared order. Server-rendered pages outside the content release declare `outsideRelease` with their reason. Run `node --import tsx --test scripts/tests/test-release-pages.ts scripts/tests/test-nav-links.ts scripts/tests/test-sitemap.ts` after adding a route.

## Find a feature

| Feature | Pages | Components | Logic | Styles |
| --- | --- | --- | --- | --- |
| Operators | `pages/operators/` | `components/operators/` | `lib/operators/` | `styles/operators/` |
| Planner | `pages/operator-planner.tsx` | `components/planner/` | `lib/planner/` | `styles/planner/` |
| Stages | `pages/stages/` | `components/stages/` | `lib/stages/` | `styles/stages/` |
| Enemies | `pages/enemies/` | `components/enemies/` | `lib/enemies/` | `styles/enemies/` |
| Music | `pages/music/` | `components/music/` | `lib/music/` | `styles/music/` |
| Games | `pages/games/` | `components/minigames/`, `components/music-guesser/` | `lib/minigames/`, `lib/guesser/`, `lib/music-guesser/` | `styles/games/` |
| [DPS calculator](development/dps-calculator.md#extending-coverage) | `pages/dps-calculator.tsx` | `components/dps/` | `lib/dps/` | `components/dps/Dps.module.css` |
| Game modes | `pages/game-modes/` | `components/gamemodes/` | `lib/gamemodes/` | `styles/gamemodes/`, including the companion module |
| [Schedule and events](development/regional-schedules.md#event-list-and-calendar) | `pages/schedule.tsx`, `pages/events/` | `components/schedule/`, `components/events/` | `lib/schedule/`, `lib/events/` | `styles/schedule/` and the event list module |
| Skins | `pages/skins.tsx` | `components/skins/` | `lib/skins/` | `styles/skins/` |
| Recruitment | `pages/recruitment.tsx`, `pages/recruitment/` | `components/recruitment/` | `lib/gacha/recruitment*.ts` | `styles/recruitment/` |
| Base | `pages/base.tsx`, `pages/bases/` | Page-local UI | `lib/base/` | `styles/base/` |
| [Translation review](features/translation-review.md) | `pages/dashboard/translations.tsx` | `components/dashboard/translations/`, `components/translations/` | `lib/i18n/review/`, `lib/i18n/reports/` | CSS modules |
| Survey | `pages/polls/power-scale.tsx` | `components/survey/` | `lib/results/` | `styles/survey/` |

## Public repository ownership

| Repository | Contents and entry points |
| --- | --- |
| [arkpedia-image-assets](https://github.com/arkpedia/arkpedia-image-assets) | Icons, maps, banners, covers, and UI art. Delivery folders remain at the root to preserve URLs. `originals/source-art/` preserves manual captures; `sources/` records provenance. |
| [arkpedia-skin-assets](https://github.com/arkpedia/arkpedia-skin-assets) | Artwork by rarity, full-resolution `originals/`, responsive `variants/`, manifests, and artwork sync tooling. |
| [arkpedia-color-palette](https://github.com/arkpedia/arkpedia-color-palette) | Community palette corrections (`palettes/community-overrides.json`), applied on top of `data/color-palettes.json`, the one palette catalogue, which the release's `palettes` stage builds; see its contribution guide. |
| [arkpedia-voice-japanese](https://github.com/arkpedia/arkpedia-voice-japanese) | Japanese voice clips. |
| [arkpedia-voice-mandarin](https://github.com/arkpedia/arkpedia-voice-mandarin) | Mandarin voice clips. |
| [arkpedia-voice-english](https://github.com/arkpedia/arkpedia-voice-english) | English voice clips. |
| [arkpedia-voice-korean](https://github.com/arkpedia/arkpedia-voice-korean) | Korean voice clips. |
| [arkpedia-voice-regional](https://github.com/arkpedia/arkpedia-voice-regional) | Regional and alternate voice clips. |

Voice repositories use `current/` for current recordings and `legacy/<upstream commit>/` for preserved recordings. Those revision folders are provenance, not temporary clutter.

[`arkpedia-data`](https://github.com/arkpedia/arkpedia-data) owns reviewed game records in `source/` and generated runtime payloads in `release/`. The application reads a validated, immutable release selected by `live/current.json`. See [runtime content](development/runtime-content.md). Application `data/` records are a bundled build/development fallback, not a separately maintained canonical dataset. Refresh jobs hydrate them from `arkpedia-data` before compiling. Raw poll submissions are archived privately outside the application checkout.

## Adding or changing artwork

Publish game images to the appropriate asset repository, update `data/assets/external-asset-index.json`, and run `npm run check:assets`. `next.config.js` retains compatible site image URLs through redirects. Keep original captures in the image repository's `originals/source-art/`, with source notes.

Manual importers stage new captures under ignored `.cache/source-art/`; publish these to the image repository before discarding the cache. The app does not need source captures for a normal build.

## Placement rules

- Start with an existing feature folder; create a new one only for a new feature.
- Import [private layout modules](../styles/README.md) from the owning component. Keep shared global styles in the existing `pages/_app.tsx` cascade.
- Keep dependencies one-way. [Reward triggers](../components/README.md) can open the dialog without importing its provider. [Replay clients](../lib/README.md) can pause without importing the sync queue.
- Use `lib/` consistently; do not add a parallel `libs/` or a catch-all `utils/`.
- Run tools from the repository root, preferably via npm commands. Keep shared tooling helpers in `scripts/lib/`.
- Put current behavior in `docs/features/`. Put dated investigations and replaced designs in `docs/archive/`.
- Preserve public asset paths. Moving GitHub-hosted delivery files breaks existing deployments and external links.
