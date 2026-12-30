# Regional schedules

`lib/time/servers.mjs` remains the sole fixed-offset/reset policy. The imported account is the sole server preference. `data/regional-schedules.json` contains **independent client facts**, not translated Global timestamps.

`importer/scripts/sync/sync-regional-schedules.mjs` runs after the event-window reconciliation in arkpedia-data's nightly import (its `docs/importer.md`). It reads EN/JP/KR from the same immutable ArknightsAssets mirror pin as the rest of the refresh. English activity IDs join canonical English event names to regional activities. Banner pool IDs use the client's explicit EN/JP/KR region token; absent IDs/windows are not inferred from a title, a localization gap or a clock offset. Ambiguous activity matches are omitted.

JP official news and KR's official Naver event board can correct maintenance/preloading openings. A correction requires the named regional record, its own calendar day, one unambiguous opening within twelve hours of the client timestamp, and an unchanged regional close. Announced corrections survive a feed outage or a notice leaving the bounded recent feed. Source URLs remain with the facts. A failed regional refresh preserves that region's previous snapshot and reports quarantine; first publication requires JP and KR snapshots.

Permanent RA themes are joined by sandbox topic ID and retain their own regional launch date without a timed event close. Official English notices also correct Global maintenance preloading before the content is published.

Japanese sale paragraphs are parsed separately from login rewards and event-stage windows. Only explicitly named OP outfits enter a shop. Reviewed Korean image-only announcements live in `importer/config/regional-shop-windows.json`, with their own source, inventory and exact interval; this is a supplement, not an inference that every Global shop exists in Korea. Unlisted regional inventories remain unscheduled. In particular, a Fashion Review count alone does not establish all of its individual outfit IDs.

The content release carries route-specific projections through the shared `regional-schedules` table. No browser bundle imports the snapshot. Old releases receive the deployment's seed until the next content refresh publishes the table. Runtime consumers use the selected account and preserve canonical banner names and reward IDs, so changing server does not rename saved goals or erase manual claims.

Selected Next pages pack each server's schedule independently in
`lib/time/regionalPage.ts`. The page decoder restores those rows before the
shared table provider and any inventory or stage references use them.
When inspecting HTML or editing a navigation fixture, follow the
[page restoration order](runtime-content.md#large-catalogues-in-next-pages)
before reading any of the nested tables.

Reader pages that call `stripRegionalTimingSources` leave the importer's source index and per-window provenance URLs in the release. They keep each window's timing status, localized names and artwork. Home resolves the carousel's per-server unlocks before dropping the raw outfit history. Farming retains windows by the union of material, shop and stage event names. The gallery reconciles Global sales once, then applies the selected server's overrides. Both planners keep the complete shop inventories for matching. Reward Tracker reuses its forecast rows only when they exactly match the backlog, including past beginner programmes.

Server rendering does not know the selected account. Timed rewards remain in page props until every evidenced regional close has passed; the browser then selects its native window. A Global close must not prune a reward still available in JP or KR.

| Surface | Regional facts and behavior |
| --- | --- |
| Navigation/account income | Existing shared server policy: fixed wall clock, 04:00 daily reset, Monday weekly reset, 04:00 first-of-month shop rollover, selected account. |
| Supplies and chip ticker | Client `weeklyAdditionInfo`, reset weekday, and region-specific force-open campaigns. Saturday Sniper/Caster availability follows the client. |
| Home | Regional activity/banner windows, event stores, repeatable event-farming stages and verified outfit windows. |
| Gacha | Regional pool dates, lineups, art and notice links. Canonical names remain stable for saved links. |
| Schedule/list/event detail | Regional banner windows and lineups, marked event fallbacks and separate CN event history. The list updates at closing and on focus. |
| Farming guide | Regional event stages and distinct event-store closes. |
| Stage Terminal/rail | Regional activity windows; account switching does not discard a manual stage selection. |
| Regular Tasks | Client Annihilation rotations and SSS seasons, with exclusive closing instants. The ticker uses the actual selected-client SSS season; its older 28-day Global table is only compatibility data. |
| Pull Planner | Regional banners/events/shops, daily/weekly income and banner-only freebies at the owning server's reset. Manual holdings, dates and targets remain saved. |
| Skin Planner/Skins | Explicit regional shop acquisition windows; missing inventories stay unscheduled. Stage closes never stand in for outfit-sale closes. |
| Reward Tracker | Timed client sign-in windows matched to stable claim IDs and matching item inventories. Unknown Global announcement gifts are not presented as regional claims. Permanent/manual progress remains intact. |

Exact closes are exclusive. Client final seconds are normalized to the exclusive minute boundary; a notice's final printed minute includes that whole minute. Never reinterpret a calendar date as a host-local instant.

## Banner evidence

For JP and KR, the regional pool supplies its own time window, featured and
returning operators, rule ID, free pulls, art and official links. A window
without a lineup is dated but pending and cannot be simulated. A missing window
is unscheduled, including in the calendar feed. Deep links remain addressable
without inheriting a Global or CN date. A saved goal keeps its canonical key.

Simulator and certificate estimates use the same local operator pools.
An explicit regional Standard addition takes priority. For a tracked regular
operator without a local admission date, the model uses the end of their local
debut banner. This estimate stays out of operator records. Older unfeatured
operators retain the historical availability model. Planner odds require a
supported local rule. A Global guarantee or exchange never enables local odds.

## Event list and calendar

The Schedule menu opens Events at `/schedule` or Calendar at
`/schedule?view=calendar`. The list's Past selector opens `/schedule?past=1`.
`ScheduleEventList` keeps the loaded archive rows available for Back navigation.
Past lists confirmed finished events, excluding forecasts, permanent launches
and banner-only entries.

In `lib/schedule/`, `scheduleViewAt` keeps Global row order and derives the list,
calendar and drawer from the same regional windows. A confirmed Global event date can
appear as a labeled fallback on JP or KR. This applies only to events. When an estimated banner start
passes without confirmation, its calendar bar disappears. `schedulePresentation` shares
localized titles and art while links retain canonical event and banner names.

`liveTileNamesAt` fixes poster tile sizes at the initial request time. The
reader clock and account server continue to update LIVE badges, list membership
and expiring planner links. A live banner may close before its event.
`scripts/tests/test-schedule-view.ts` covers these boundaries, legacy rows,
pagination and empty states.

The content export keeps the complete Schedule catalogue. At request time,
`scheduleBannerSelection` keeps banners named by calendar entries or planner
links, explicitly linked banners, and every featured or limited candidate for
`getBannerForEvent`. A pair on the same day can make a match ambiguous.
Apply the same names to every server, including local-only windows. Never
select by the current server or today's dates. The outfit dialog retains its
release text, Fashion Review dates, translation IDs and artwork. Gallery
search aliases, regional release timestamps and series logos stay out of the
Schedule response. See `scripts/tests/test-schedule-page-data.ts`.

## Calendar subscriptions

The Schedule toolbar’s **Sync calendar / .ics** dialog offers a subscribable URL and a
one-time download. `/api/calendar.ics?server=en&predicted=1&birthdays=0` reads the current
verified content release; it does not require another application deployment when
event dates change. Supported servers are `en`, `jp`, and `kr`. The optional
`download=1` flag adds an attachment disposition; the underlying calendar is identical.
Calendar apps control refresh timing (the feed suggests six hours).

Event titles explicitly begin with `[Confirmed]` or `[Predicted]`. CN-based forecasts
also say `(CN estimate)`. JP/KR windows without local confirmation use `(Global
fallback)` when based on confirmed Global dates; they never become locally confirmed
merely because Global has a date. `predicted=0` excludes these forecasts. Confirmed
instants are UTC; forecasts and dates without exact times use all-day entries with an
exclusive end. Permanent mode launches occupy one day. Withdrawn/expired forecasts
are omitted. Optional birthdays recur yearly without reminders.

UIDs depend on the server and event identity, not dates or confirmation status, so
rescheduling and confirmation update existing subscribed entries. Release timestamps
provide stable revision metadata; HTTP ETags allow conditional refreshes. Failed
content reads return 503 rather than an empty successful feed. Downloads are snapshots
and do not subscribe the user's calendar. The feed is public and contains no account,
planner budget, or personal goal data.

`scripts/tests/test-calendar-feed.ts` covers date/status handling, regional fallbacks,
stable UIDs, escaping and UTF-8 folding. `tests/browser/calendar-subscription.spec.ts`
covers subscription options, download responses, keyboard closure and narrow dialogs.

Regression coverage includes Japanese/Korean maintenance corrections, ambiguous/unnamed notices, paid-shop versus login deadlines, Saturday/Sunday daily rotation, force-open expiry, regional banner-only free pulls, manual budgets and claim IDs, truncated inputs, and SSS season boundaries. Browser tests cross JP/KR closes while Global stays open and switch the same page between account servers. Use a browser timezone different from every game server and test desktop/mobile.
