# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Players come first; when the two pull apart, the player-facing site sets the bar and Admin follows the same system.

- **Players.** Arknights players on the Global, JP, KR and CN servers, and Arknights: Endfield players for the parts that cover it (tier list, music). They come for quick lookups (what is live now, a banner, an operator's skills, a stage, an outfit) and for longer planning sessions (pulls, farming, operator levels, the base, a stage clear), on phones as much as on desktops.
- **Admins.** The owner and maintainers on `admin.arkpedia.net`, behind Cloudflare Access: release queue, campaigns and announcements, languages, operator guides, videos, music, page refreshes.
- **Scoped contributors (coming, not built).** Translators who reach only Admin's Languages section. Later: content creators, guide writers, cosplayers and artists, each reaching only their own Admin section (none of those sections exists yet). Admin has to stay divisible by role: one section per job, nothing that assumes every signed-in admin sees everything.

## Product Purpose

Arkpedia (`www.arkpedia.net`) is a community-run Arknights encyclopedia and planning hub. It puts verified game records for every server next to the tools players use to plan their accounts, so looking something up and acting on it happen in one place.

## Positioning

Records come from the game's own datamined tables (Global first, then CN), with the wiki only for gaps, and they are kept per server: each server's event and banner windows, art and names, not Global's with a note. Around them sit tools a reference wiki doesn't have: pull, operator, skin and farming planners, a base optimizer, a stage simulator, a gacha simulator, a recruitment calculator, polls and statistics, and a consented import of the reader's own game account.

## Operating Context

- **Data.** The app holds code only. Game records come from the `arkpedia-data` repo through a pinned content release, so a game update reaches readers without an app redeploy; anything that would force one is a regression. Art is served from Arkpedia's asset repos through `assets.arkpedia.net`.
- **Shipping.** App changes merge to `main`, are staged as an inactive build, and go live only when the owner presses Publish in Admin Releases.
- **Reading pattern.** Readers move between reference views (home, schedule, operator, event, stage, outfit pages) and planners and simulators, often mid-game on a phone, so state they set (server, language, owned operators, plans) persists locally between visits.
- **Wrappers.** A Capacitor shell (`arkpedia-mobile`) packages the same site for iOS and Android; its design language stays the web's.

## Capabilities and Constraints

- **Accuracy.** Never fabricate stats, dates, schedules, pull rates or Global release claims. A date estimated from CN is labelled as an estimate. Limited and crossover pull odds need a person to verify them.
- **Server and language are separate settings.** The game server (Global, Japan, Korea today; CN needs a collected calendar first) decides times and resets. The reader's language decides names and art. Neither stands in for the other.
- **Every server's rows, always.** Slice, cache and prune regional data by event or banner name, never by Global alone. A JP or KR Standard, Kernel or Joint Operation pool's name or art is never shown as Global's lineup; only pools with a shared game id swap.
- **Switchable site language.** Interface text lives on a text layer (`t()`), grouped per feature, English first. Sixteen languages have AI starter packs (de, es, fr, hi, id, it, ja, ko, ms, pt-BR, pt-PT, ru, th, vi, zh-CN, zh-TW). Each language moves Hidden → Preview → Live in Admin, and going Live is the owner's call. Game names, record text and banner art in ja, ko and zh-CN come from that client's own tables, joined by game id; languages without a client keep English names. Official names are display only, never slugs, links, storage or sort keys. Game terms follow the glossary: a client's own term where one exists; elsewhere term by term, with setting proper nouns (Arts, Originium, Rhodes Island) left in English.
- **Accounts.** Reading needs no account. Signing in (Google or Discord) adds a consented cloud save of the same local stores, which stay the single source the upload is built from. The Yostar import reads the reader's own game account into those stores. Planned on top: operator-ownership statistics and one answer per person in polls.
- **Themes and widths.** Dark and light themes, full desktop and phone parity.
- **Assets.** Keep `assets.arkpedia.net` paths and the real mirrored game art and icons; never replace game art with invented placeholders. Official JP, KR and CN art for operators and other records is expected to arrive alongside Global's.
- **Admin.** Separate from the public site, behind Cloudflare Access; `/admin-preview` exists only in development.
- **Sponsored slots.** Paid banners (home, page headers, Support) carry an Ad tag; Arkpedia's own banners in the same slots do not.
- **Community listings.** A convention guest is listed only when the convention itself presents them through Arknights or Endfield.

## Brand Commitments

- **Name:** Arkpedia, at `www.arkpedia.net`.
- **Voice:** direct, plain and factual; correct game terms over marketing language.
- **People:** no real names anywhere public, in published data, or in commit and PR text; community work is credited by its title with a link. A reader's own game account name and ID show only to that reader.
- **Assets:** the official mirrored Arknights and Endfield art, portraits, outfits and icons, and community works linked to their source.

## Evidence on Hand

- The live app in this repo: `pages/`, `components/`, `lib/`, `styles/`.
- Design and UI docs: `docs/development/design-system.md`, `ui-primitives.md`, `ux-review.md`; release flow in `docs/development/admin-release-queue.md`.
- Canonical records in `arkpedia-data/source/`; art in `arkpedia-image-assets`, `arkpedia-skin-assets` and `arkpedia-sd-assets`.
- No testimonials, user counts or press exist to quote: don't invent any.

## Product Principles

1. **Truth over guesswork.** Show verified records clearly and label estimates honestly.
2. **Every server, every language.** Nothing is Global-only or English-only by accident; each server and language is a full reading of the site, with English as the fallback.
3. **Task-ready anywhere.** Every reference view and planner works on a phone and a desktop, in dark and light.
4. **One source of truth.** Game data comes from `arkpedia-data`; reader data from one local store per piece.
5. **Clarity and restraint.** Game art and the reader's own data lead; controls stay scannable and predictable.
6. **Least access.** Each admin role sees only the sections its job needs.

## Accessibility & Inclusion

- WCAG 2.2 AA in both themes: text contrast at least 4.5:1, including coloured text on its own tinted background.
- Full keyboard use with a visible focus ring; landmarks and a heading outline that don't skip levels.
- Touch targets at least 24px.
- Motion respects `prefers-reduced-motion`.
- Readers in many languages: layouts can't assume English word lengths, and labels break only between words.
