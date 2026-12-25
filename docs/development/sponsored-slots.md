# Sponsored slots

Sponsored slots appear in the page flow with a small "Ad" tag. They use one
image and link, except for the LootBar product panel described below.

| Placement | Where | Notes |
| --- | --- | --- |
| `home` | Home page, a panel directly under Events (the same on a phone) | full column width |
| `header` | Beside a page title on desktop, or below the server clock inside the shared mobile navigation menu | 436.5 × 97 px on viewports wider than 1000 px. The slot sits 16 px from the top and on the right gutter of the page header. The mobile banner scales to fit the drawer. |
| `support` | The "Our sponsor" section of `/support` | at the artwork's own width |

Each campaign placement shows at most one banner at a time. The mobile navigation
menu uses the same `header` campaign and can show its dedicated `mobileArtwork` below the clock.
On desktop the shared header reserves room for the banner beside its title and controls.
Headers with longer titles or descriptions can wrap within the remaining width.
The home page, which has its own layout, uses its separate campaign panel.

## LootBar home panel

On Arknights Home, the LootBar product widget always appears under Events.
Its shop and affiliate are defined in `lib/sponsors/lootBar.ts`. Campaigns
cannot change that destination. Other sponsors can still use the Home placement.

Desktop scales the sandboxed, theme-aware Arknights iframe from 426px to
about 290px. Phones up to 720px wide show a LootBar button. An active Home
campaign for the same shop can supply the button’s artwork. Mobile artwork
takes priority, even when main artwork is empty. With neither image, the
button shows the shop name. Tapping opens the full-size widget in a dialog
with a direct shop link. Below 342px wide or 510px tall, the button links
directly to the shop. The desktop widget and open dialog stay mounted when
campaigns change.

## Taking turns, and Arkpedia's own banners

Where the `header` placement has more than one usable campaign, they take turns in the same box
in campaign order for eight seconds each by default. In **Admin → Ad rotation**, each placement shows its own live list and artwork. Choose **Edit rotation** to move a banner earlier or later, change its seconds per turn, or clear **Include** to pause it on that placement. **Save rotation** updates readers through the live campaign feed. A newly eligible campaign joins automatically, and a single eligible banner stays visible continuously. The
server's HTML always shows the first. The turn waits while the pointer or keyboard focus is on
the slot and while the tab is hidden, and never happens for a reader who asked for reduced
motion. The desktop slot uses a fixed 4.5:1 frame. In the drawer the box keeps the first
campaign's shape, so use artwork of the same proportions there.

A campaign whose `url` is a path on this site (`/music/discover`) is one of Arkpedia's own
banners: it opens in the same tab, is not marked `rel="sponsored"` and carries no "Ad" tag.

## Where things live

- **Campaigns:** arkpedia-data `source/data/sponsor-campaigns.json`, which reaches every content
  page as the `sponsor-campaigns` table (`SITE_TABLES` in `lib/content/tables.mjs`). Starting, swapping or ending a
  campaign is a data release, not a deploy. The record's `about` describes each field.
- **Artwork:** arkpedia-image-assets `advertisements/<sponsor>/`, delivered as WebP, with the
  sponsor's uploaded file kept under `originals/advertisements/`.
- **Code:** `lib/sponsors/campaigns.ts` (validation and selection), `components/ui/SponsoredSlot.tsx`,
  `styles/ui/sponsored-slot.css`. The slot's own words are in the site text layer (`chrome:sponsor.*`
  in `components/layout/strings.ts`, the Support page's in `support:sponsor.*`); each campaign's
  alt text is the record's, translated per language as record editorial text (`record-sponsors`).

## What a reader sees

A campaign is shown only while its `status` is `active`, it has an https `url`, and the clock is
inside `startAt`..`endAt`. Without one, only the independent Home widget remains, and `/support` drops the whole
section. The link opens in a new tab with `rel="sponsored noopener noreferrer"`.

The box takes the artwork's aspect ratio before the image loads. If the image never loads (a
content blocker, a failed request) the box keeps its size and holds a line of text, so nothing
below it moves.

Arknights LootBar campaigns use `bannerPoolId`, the Global pool ID in
`headhunting_banners.json`. Only exact Global opening and closing times
qualify. These include datamined client windows, marked in Admin. Estimated,
withdrawn or incomplete windows stay pending. Every campaign ends at its own
banner close even if another banner overlaps or opens later. Legacy campaign
IDs map to their pools in `lib/sponsors/lootBar.ts` so old releases and editor
overrides also follow current banner times.

For other Arknights sponsors, an `eventActivityId` takes its window from the corresponding Global event in the content release.
The release compiler includes it once the event has confirmed opening and closing times.
Leave `startAt` and `endAt` null in source for these campaigns.

`withContentPage` attaches the campaigns to every content route (`SITE_TABLES`). The initial
render uses the server time. An open tab switches at the published boundary and catches up when
it regains focus. A malformed record stops the export that carries it. At request time an
unreadable record leaves the slot empty. A page that is not a content route (`/about`,
`/changelog`, `/privacy`, the community video pages) takes the campaigns the live release
published with `/support` and uses that release’s image revisions (`withSiteTables`, `siteTablesStaticProps` in `lib/content/server.ts`).
The error pages and the development-only pages carry none and show no slot.

## Reviewing a draft

`draft` campaigns render in `npm run dev` and on the Preview site (the staging build role sets
`ARKPEDIA_PREVIEW`), with or without a link and whatever their dates. The public site never
shows them.

A malformed record throws when a page's tables are attached (`checkSponsorCampaigns`), which stops the
release that carries it: an active campaign without a link, a date without a timezone, an image
outside `/advertisements/`.

## Adding a sponsor's artwork

1. Add the files to arkpedia-image-assets as its `ADDING-ASSETS.md` describes, and merge.
2. Add the campaign to `sponsor-campaigns.json` as `draft`; review it locally.
3. Fill in `url`. For Arknights LootBar artwork, set `bannerPoolId` and leave
   both dates null. For other campaigns choose fixed dates or an Arknights
   `eventActivityId`. Set `status` to `active` and release the data.

## Campaign dashboard

Open [Arkpedia Admin](https://admin.arkpedia.net). On your first visit, choose passkey setup and verify your enrollment email. Use the saved passkey to sign in. Publishers can
upload main, page and mobile PNG, JPEG or WebP artwork (600 KiB each), add sponsored
HTTPS links and Arkpedia links, schedule or pause a campaign, restore the data
release version, and refresh the cached homepage, About, Support or Schedule.
The reader checks for campaign changes while the page is visible. Published
schedule corrections apply automatically.

Use the environment's accounts D1 database with migration
`0025_campaign_editor.sql`. Configure a Cloudflare Access self-hosted
application covering both `/dashboard/*` and `/api/dashboard/*` on the same
hostname with the same audience. The production application protects the entire admin hostname. The account
administrator manages the exact email allowlist in the **Arkpedia campaign editors**
policy in Cloudflare Zero Trust. Select only **Passkeys** for the application. Configure the worker's `ARKPEDIA_DASHBOARD_ORIGIN`,
`ARKPEDIA_DASHBOARD_ACCESS_ISSUER` (team HTTPS origin) and
`ARKPEDIA_DASHBOARD_ACCESS_AUD`. Use separate audiences and databases for
Preview and production. Missing Access configuration denies editor requests.

### Scheduling LootBar artwork

In **Campaigns**, select an existing LootBar campaign or choose **Duplicate**.
Set **Global headhunting banner** and review both times. Duplicating clears the
previous pool. A new Arknights draft shows this selector when the sponsor
name is LootBar. Choose **Save draft** to keep it private or **Schedule
campaign** to run it for the selected banner. **Restore published version**
removes saved overrides for a published campaign.

### Preparing an event campaign for another sponsor

For a new campaign, select a campaign and choose **Duplicate**, or start with **New draft**. Choose
**Follow a Global event** and select the event by name. Under **At event opening**,
choose the current campaign to replace or keep the other campaigns. A replacement
uses the same placements as its predecessor. The page-header and mobile-menu previews
show both variants, including the fallback when only page artwork is supplied.

**Save draft** keeps the artwork off the live site. Choose **Schedule campaign** to arm it. The incoming campaign waits for a
confirmed Global start and end. Its selected predecessor stays eligible through
a delayed opening, and the incoming campaign ends at the event close. Other
campaigns keep their own schedules. To schedule another handoff, select the
incoming campaign as the next one's predecessor.

### Campaign history

Open **Recent changes** for the latest admin save per campaign, newest first. Each
row shows the editor, local time, revision and changed fields. Select the campaign
name to open its history. Removed campaigns retain a read-only history.

Select a campaign and open **History** to see its admin saves. Choose a version
to see who saved it, when, which fields changed from the preceding saved snapshot,
and its page and mobile artwork. **Load older versions** continues the list.
**Published artwork** previews the current data release. A reset or removal entry
records the action without an artwork snapshot.

**Restore artwork** loads the selected images and descriptions into the editor.
Use the form’s save button to apply them and record a new revision under your
signed-in email. This keeps the campaign’s other settings, including its schedule. Switching campaigns before saving discards the staged restoration.

### Refreshing a public page

In **Maintenance**, compare the version served by Home, About, Support or Schedule
with the published content release. **Check versions** reads the four public pages.
**Refresh** regenerates one page and checks again. Select its name to inspect the
result on the public site. The last admin refresh time comes from the environment's
R2 bucket under `dashboard/page-refresh/`. Recording starts with this feature.
