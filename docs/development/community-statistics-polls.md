# Community statistics and skin ratings

Live-results artwork opens the shared full-screen still/animated viewer from the podium, tier list, both ranking tables and statistics details. Names remain separate statistics actions. Returning preserves the selected results view, filters, scroll and keyboard focus. A nested viewer returns to the existing statistics dialog.

Production ranking snapshots share anonymous aggregates through the existing private page-cache R2 bucket and refresh daily. A one-row removal epoch invalidates withdrawn contributions immediately. Conditional leases coalesce rebuilds across isolates; see the daily snapshot lifecycle below. The cache stores no account identities or replay contents, and retains bounded backoff for [R2’s per-key write limit](https://developers.cloudflare.com/r2/platform/limits/).

These features are approved for production publication as of 2026-11-05. `/community/statistics`, `/polls` and
`/polls/favourite-skins` are public. Drip Awards retains its subtitle:
“A very serious poll, for serious poll testing”. Power Scale remains a closed results
page; this revision does not reopen or redesign its voting.

## Community statistics

The existing **Contribute to community stats** choice covers roster and replay
aggregates. Private saving alone does not enable statistics. Withdrawal is checked on
every aggregate read. Each roster/replay cohort needs ten contributing game accounts.

Each operator’s sample includes only accounts whose latest import is on or after that
operator’s release on their server. This applies after the ten-account threshold for
the selected region or All. The overall contributor count stays unchanged. Zero owners
among eligible imports means 0% ownership. No eligible imports means no ranking.
Roster imports supply upgrade counts. Ownership ranks only six-star operators.
Levelling and Elite 2 rankings use regular Amiya; Guard and Medic forms are excluded
rather than added to her ownership or promotion count. Skill and operator-usage
rankings retain those forms because they have different skills and battle behaviour.
Individual skill rankings show their actual skill icons on cards, podiums and rows.

Skill mastery ranks each existing skill's M3 count for operators of four stars and
higher. M9 requires three skills at M3. E2 level 90 applies only to six stars. E0 level
1 excludes unknown builds from its percentage denominator. Absolute and Relative
show totals and documented percentages; Ascending and Descending order both cards and
dialogs. Class and rarity filter operators without rebasing the comparison sample.
Equal values share a rank. Filters, search, the open ranking and mode are URL-backed.

Replay summaries use one archived run per game-account namespace/stage: latest summary
update, then a deterministic user-ID tie break. Identities stay private. Migration
0015 creates the summary table and installs insert/update triggers. Existing
archives are backfilled separately with `scripts/community/backfill-replay-summaries.py`
in resumable batches of at most 250; the original all-row backfill exceeded production
D1 CPU limits. Action codes 0, 1 and 2 mean deploy, retreat and manual skill activation.
Summaries hold at most 64 known character IDs. Automatic/passive skill triggers are
not inferred. Archive deletion cascades to its summary. Migration 0017 adds covering indexes for
cohort and counter reads. Queries deduplicate compact keys before reading units and
union deployments per public stage before resolving operator names, avoiding an
expensive per-unit catalogue join at production volume. Production serves four shared daily ranking snapshots (All regions, Global, JP, KR)
from the existing private R2 page-cache bucket under `community-rankings/v3/`.
The production Worker's **04:17 UTC** daily trigger refreshes music first through
its own service binding, then refreshes the four cohorts one at a time and runs
Patreon sync last. It waits 20 seconds after each snapshot attempt to spread out D1 work.
Larger scheduled ranking rebuilds also pause between expensive replay query
phases. A day/cohort-scoped HMAC authenticates
that internal refresh; public clients cannot force expensive aggregation. Private
review has no cron or production database access.

Migration 0018 adds a one-row consent/removal epoch, maintained by triggers. Each
public read checks that single row, rather than scanning account revisions. Normal
imports and uploads wait for the next daily refresh. Opt-outs, account deletion,
contributed game-account replacement, and replay deletion invalidate old snapshots
immediately. A rebuild rechecks the epoch before publishing its result. A new epoch
supersedes an old in-flight R2 lease; an expired owner cannot overwrite newer totals.

Conditional R2 writes coalesce refreshes across isolates. A fresh snapshot lasts
24 hours. If the daily job is delayed, a consent-matched snapshot younger than
48 hours can serve immediately while one background refresh replaces it. Failed
refreshes never replace a good snapshot; failures of the forced scheduled refresh
are reported, and an unchanged safe prior result remains available within the
48-hour limit. Missing or consent-invalid snapshots require one bounded rebuild;
no stale consent fallback is allowed. Stage-specific requests use a five-minute
in-isolate cache limited to 64 entries per database. The page shows
its capture time and starts its read without the former 250 ms delay.

Operators and Trends request only the roster. Each region first checks its fresh
daily snapshot for a complete roster. On a miss a separate `roster-` slot holds
the same consent epoch, a conditional lease and the roster projection. This path
skips replay and clear scans. Only a full calculation can publish a daily snapshot.
Replay coverage counts distinct stages per namespace. Battle metrics still select
the newest run with the same tie breaker as before.

With no eligible prior result, the lease owner retries a D1 overload once after
10.1 seconds. A second overload records a 30-second retry time for that slot and
epoch. A withdrawal or authorized scheduled refresh can supersede it. Waiters use
jittered delays up to 2.5 seconds for at most 35 seconds. A busy or deferred read
returns 503 with `Retry-After` and `private, no-store`. Waiters and publishers
recheck consent after delays, including throttled R2 writes.

Operator Usage includes uploaded auto-deploy data only. Clears from stages that
cannot save auto-deploys are excluded. Stage clears sum `completeTimes` counters
from those auto-deploy records, taking the largest nonnegative
integer for duplicate game-account/stage uploads. Missing counters are omitted.
Stage coverage counts distinct known stages with a recorded operator deployment in
a successful saved run. A stage counts once across contributors. Historical squads
cannot be inferred from lifetime counters, so current teams are never multiplied by
those counters. Bench presence counts squad appearances without a deployment.

The staging role may serve the explicitly approved anonymous production snapshot in
`config/preview-community-statistics.json`. Its capture time is shown in help.
Production ignores it. The SELECT-only
exporter returns public operator/stage identities and closed aggregate counts, never
user IDs, namespaces, rosters or replay payloads. It parses archives in small disjoint
stage batches to stay within D1 resource limits.

## Persistent 1–10 skin ratings

Users can rate any number of catalogue outfits from 1 to 10, revisit them later,
change scores or clear individual ratings. A successful response saves each change
to that Arkpedia account independently. The gallery has search, Rated/Unrated
filters and saved progress. The detail dialog has the outfit artwork, rating scale,
Previous/Next navigation and clear/retry controls. Failed choices remain visibly
unsaved until recovered. Reload restores acknowledged server saves.

The poll builders read generated, bundled public catalogues rather than source-file
loaders, so an older content release can safely fall back without runtime `data/` files.

The current API is `/api/cloud-account/polls/favourite-skins?mode=ratings`. GET exposes
only aggregate totals and, for the authenticated session, its own ratings/revisions.
Public results never include individual ratings or account identities. Rating and
clearing require an Arkpedia session, completed profile, matching owner, same-origin
JSON, a known catalogue skin and an integer score in range. Existing account and
ingress limits remain active.

Migration `0016_skin_ratings.sql` adds `skin_poll_rating`, keyed by poll/account/skin.
Each row has its own optimistic revision, so editing one skin does not block another.
A cleared score remains a null tombstone to stop stale devices resurrecting it.
Conflicts retain the attempted score and offer an explicit reload of the saved value.
Account deletion cascades to ratings. The old top-five test table and version-one API
remain intact for compatibility; ranked ballots are not converted into invented
1–10 ratings. The new rating test starts fresh.

Results rank mean scores and show rating counts. Operator results pool all ratings
on their outfits. Exact equal averages share rank; rating count and name settle
presentation order. These are account ratings, not verified unique humans. Reads
refresh every 30 seconds while visible and on return/focus. Refreshes preserve pending
and failed edits. A session change remounts its private state.

The overview shows current skin-rating leaders and recorded Power Scale leaders in
second/first/third order, with first in the centre. Empty live results show an empty
state rather than substituting featured outfits. Live leaders refresh with the public
rating data. Both cards retain direct rating/ranking actions. Shared panel, heading,
control, artwork and podium primitives provide both themes and reduced-motion support.

## Publication and verification

Production uses `arkpedia-prod-accounts`. Private review has no account database.
Production reads shared daily aggregates of opted-in contributions;
the approved fixed QA snapshot remains staging-only. Migration 0018 is additive;
apply it to production after verifying its recovery bookmark and before deploying
the daily reader. Existing private account/save/replay rows are untouched. Code
rollback ignores the new epoch table and uses the old v1 cache namespace. The user's
2026-11-05 production release request authorizes additive migrations 0015–0017, followed
by a complete bounded backfill and the checked-main production release owner. Capture the database recovery bookmark
privately before applying the additive migrations. Code recovery must preserve newer
database writes. The base optimizer stays disabled in production.

SQLite regressions cover authentication, validation, averages, independent saves,
per-skin revisions, clearing, stale writes, account isolation/deletion and preservation
of earlier test ballots. Display regressions cover skill eligibility/icons, Amiya
forms, six-star ownership, percentage denominators and sort ties. Browser journeys
cover saving more than five outfits, reload/resume, editing, clearing, failed writes,
conflicts, account switching, public results, artwork, navigation and both themes at
desktop/mobile sizes. Fixture votes are not real account writes.

The production Worker reads public operator, stage, poll and account catalogues from
its ASSETS binding through `readShippedTable`. Build generation precedes static-table
shipping. Production compiles out the staging snapshot; its size is not loaded by
every cold isolate. The Worker size budget remains unchanged.

Rating-popup artwork opens the shared full-screen still/animated viewer. Closing it
returns to the same skin and score, with focus restored to the artwork trigger. Back
controls return to the skin list, ranking list or poll overview as appropriate.
Unselected stage filters are omitted from statistics URLs; the empty `stage=` form
failed on the deployed browser path even though the canonical request succeeded.

## Admin poll controls

In **Admin → Polls**, save each poll independently. Pull or Skip and Drip Awards accept
a UTC closing time or **Never**. Results can be shown live, published when voting
closes, or hidden indefinitely. Hiding the poll removes it from the directory and
disables both voting and results at its direct link. Existing votes are retained
when a poll closes, is hidden or reopens. Power Scale is an archive with display
controls only. These are publication controls for Arkpedia's poll pages; historical
Power Scale data has already been released publicly.

The dashboard and voting API use the environment's accounts D1 database (migration
0029). Public requests check the saved policy before serving an aggregate, including
cached results and legacy skin ballots. Open pages refresh on focus and every 30
seconds, and request the new state at the scheduled close.

Public poll projections stay fresh for five minutes. A refresh owner compares
its serialized public result with the previous projection and reports `initial`,
`changed` or `unchanged`. Equivalent results in a different order can count as a
change. This measurement does not skip a scan or extend the lifetime of a result.
The [skin rating index](skin-rating-index.md) has a separate rollback procedure.

## API diagnostics

Filter the Worker's sampled application records on `message = arkpedia_api`.
Group by endpoint, status, outcome, dependency, stage and error class. Include
200 fallbacks when assessing availability. For ranking reads compare scope and
miss reason with phase timings, total duration and retries. Count
`ranking-refresh` records separately from reader requests, since a stale read
can finish before its background refresh. Poll records cover refreshes only.
The records omit account IDs, query parameters, SQL, bodies and exception text.
Use endpoint response counts for overall rates and D1 query measurements for
rows read. These samples alone cannot explain historical 503s.
