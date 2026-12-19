# Arkpedia accounts

Google and Discord sign-in, profiles and cloud saves are available on
[www.arkpedia.net](https://www.arkpedia.net). Local imports, plans, backups
and music also work without an Arkpedia account.

| Environment | Account access |
| --- | --- |
| Production | `https://www.arkpedia.net` uses only `arkpedia-prod-accounts`. |
| [Shared Preview](native-preview.md) | `https://preview.arkpedia.net` uses only `arkpedia-preview-accounts`. The [base optimizer](account-base-optimizer.md) remains Preview-only. |
| [Private staged review](admin-release-queue.md#staged-app-builds) | Review copies have no account database, provider credentials or live sign-in. |

Arkpedia uses Better Auth with Cloudflare D1. Keep identities, credentials,
sessions and databases isolated. R2 page and audio caches must never store
account records or credentials.

## Saving and privacy

[Yostar imports](account-import-transport.md) stay in the browser by default.
Settings and plans, pull history and imported game data each require an
independent choice. **Save imported game data** covers the game snapshot.
Pulls use a separate archive and **Save pull history** permission. Saving
[auto-deploys to the cloud](#optional-auto-deploy-archive) requires an
additional choice under **Import / export**.
[Community sharing](community-sharing.md) has its own consent.

Confirm category removal. Turning off game-data saving removes the cloud
snapshot and cloud auto-deploys while preserving local imports and independent
pull history. Deleting all cloud saves also removes the archive and pauses
saving on every device.

Yostar email, codes, tokens and device identity stay browser-local. A closed upload
key list and recursive credential rejection protect the API. Provider login/session
storage is separate; OAuth tokens are encrypted and requests must not be logged.
Never include account data in public content releases, static payloads or analytics.

New users explicitly choose a unique username. Google/Discord names and pictures
are not their public profile. An imported Doctor name is only an explicit suggestion;
optional friend tag/server data is private and does not prove game-account ownership.
AccountActions owns the single login/setup/settings popup. Sign-in returns to the
originating same-site route, preserving its filters and anchor. A new user chooses
a username, then must confirm the three independent saving choices before any
snapshot or pull-archive upload. All categories start unchecked; saving nothing
is a valid choice. `cloud_save.syncReviewed` persists completion on the server,
so a fresh tab, reload or another device cannot bypass the required popup. Escape,
backdrop clicks and route changes cannot dismiss this step. Failed confirmation
keeps the choices visible and uploads blocked; the explicit Save choices action
commits all categories atomically with the current owner/revision. The API rejects
premature uploads, including requests from older tabs. Consent withdrawal and
account/data deletion remain available. A paused save stays paused.

Migration 0005 preserves existing profiles' choices and data, while unfinished
and newly created accounts require review. Optional friend tags and pictures stay
in later settings. After consent, normal account-switch and save-conflict rules
apply before selected browser data is uploaded. Google/Discord login never starts
a Yostar import or fetches game replays.

Provider linking requires an existing account and cannot remove the last login.
Deletion requires typed confirmation and a fresh provider session.

Pull archives use account/server/game UID namespaces, retaining an unknown-UID
legacy namespace. Union preserves maximum known draw multiplicity rather than
deduplicating repeated operators. Bounded chunk uploads, revision/nonce CAS and
owner-qualified archive revision checks protect concurrent devices and account
switches. An import archives earlier history before replacing its game snapshot.

Visible/focused clients automatically sync selected locally held data at 15-second
intervals. This never fetches Yostar history. Import regularly inside its 90-day
window. Restore remounts only page content; theme and player preferences update via
the restore event while the music engine stays mounted.

## Configuration and deployment boundaries

The Worker needs `ARKPEDIA_ACCOUNTS_DB`, the exact `ARKPEDIA_AUTH_URL` origin,
`BETTER_AUTH_SECRET` (at least 32 characters), and configured provider client IDs
and secrets. Keep secrets in Worker runtime configuration, never public build vars
or committed files. `.dev.vars.example` lists local names without real credentials.
Register each exact `/api/auth/callback/google` and `/api/auth/callback/discord`
URL with its provider. A different hostname's cookies do not transfer sessions.

`accountsEnv()` in `lib/cloud-account/server.ts` accepts production only with
the production role, `ARKPEDIA_ACCOUNTS_ENABLED=1` and the canonical www auth
origin. `wrangler.jsonc` binds the production database. Shared Preview uses
the staging role and the isolated `previews.d1_databases` binding in
`wrangler.preview.jsonc`. Keep its noindex policy and publish it only through
the [shared Preview workflow](native-preview.md). Production changes use
[staged Admin Releases](admin-release-queue.md#staged-app-builds).

For a reviewed account-enabled configuration with an empty D1 array, the helper
prepares only its non-secret binding and origin:

```sh
node scripts/accounts/configure.mjs --config <reviewed-config.jsonc> --database-id <uuid> --database-name <reviewed-name> --origin https://<exact-host>
```

All options are explicit; the file must be inside this checkout. Existing bindings
and isolated staging are refused. Review the resulting diff before any deployment.
The helper creates no remote resource and never migrates data or copies secrets.

Before an approved migration, verify the recovery point and migration ledger
for the intended database. Preserve identities, provider links, consent,
revisions, archives and the encryption secret.

The [cost and security review](account-cost-security-review.md) and
[promotion review](account-main-promotion-review.md) describe the earlier
Preview-only rollout. The pilot hostname `arkpedia-cf.mocchibird.com` is
retired. Preserve existing identities, databases and secrets. Never bind
retained pilot data to Preview or copy its users there.

## Verification

`scripts/tests/test-cloud-accounts.ts` exercises real local SQLite through the D1
adapter: migrations/backfill, auth schema, origin and owner isolation, consent/CAS
races, profile uniqueness, archive retention and deletion. Browser tests cover
onboarding, independent saving, account switches, reauthentication, unavailable
deployments and playback-safe restore. Mocked browser auth is not provider acceptance.

Use synthetic fixtures for automated checks. For an authorized sign-in test,
use the isolated shared Preview and disposable accounts. Check the affected
production journey after publication. A private staged review cannot exercise
live account flows.

## Account protection

`server.ts` requires a session created within five minutes for `/link-social` and
`/revoke-other-sessions`, checked against server-side session storage. The existing
fresh-session requirements for unlinking/deletion remain. Account settings offers
**Sign out other devices** and directs stale sessions to an already linked provider.
A provider return does not automatically perform the requested sensitive action.

Production and shared Preview apply separate ingress limits of 6,000 requests
per minute per Cloudflare location and 300 per minute per Cloudflare-supplied
IP. Cross-zone Worker requests share a Cloudflare IP and use only the aggregate
cap. These approximate limits cannot guarantee a global spending cap. Never trust a client-supplied forwarded IP to bypass the aggregate cap.
Keep rate-limit namespaces separate between deployments.

Authenticated custom APIs additionally use atomic D1 limits across all locations
and devices: 120 cloud reads, 60 cloud writes, 30 profile operations and 10 removals
per account per minute. Removal has its own allowance. Counters are bounded to four
rows per account and cascade on account deletion. Responses include `Retry-After`;
cloud sync waits before retrying throttled/unavailable requests. Existing 15-second
successful polling is unchanged; revision-only polling remains a cost improvement.

Migration `0004_account_protection.sql` adds the counters and archive usage tracking.
Archive growth is bounded to 64 game-account namespaces, 100,000 draws and 16 MiB of
accounted row content (including a fixed per-row allowance), whichever is reached
first. This is a payload quota, not total D1 disk usage including indexes. The
900 KB snapshot/upload limits remain. Triggers maintain usage transactionally;
quota failure rolls back the full save batch, including its revision. Re-importing
known rows does not consume duplicate quota. Consent withdrawal/deletion reclaims
space. Existing over-quota records survive migration unchanged; new growth is
refused and the reader can export before deleting cloud data. No old migration is
rerun and no existing identity, provider link or secret is replaced.

Preview responses enforce a seven-day HSTS policy without `includeSubDomains` or
preload, plus CSP restrictions on objects, framing, base URLs and form targets.
Script restrictions are **report-only**, observed during browser QA; they are not
an enforced XSS barrier yet. No CSP reports or reader URLs are sent to a third party.
Do not enforce the script policy until inline bootstrap scripts and external players
have been checked across the static/ISR site. The wrapper preserves `no-referrer`
on auth endpoints, including after Next's shared headers.

### Recovery and acceptance

The Preview publication workflow verifies a D1 Time Travel bookmark through its dedicated API endpoint before applying
pending migrations to the fixed isolated Preview database, then publishes the same
checked source. The bookmark stays in the runner's temporary recovery file; do not
log account data or credentials. A temporary migration-only configuration exposes exactly the verified Preview binding to Wrangler, whose migration command does not read nested `previews` bindings. If recovery verification fails, migration and
publication stop. Inspect the provider's current Time Travel retention before an
incident; do not assume backups last forever.

A code rollback may leave the additive schema in place. Do not restore the active
database merely to roll back code: doing so can discard later saves. An intentional
incident restore needs a chosen recovery point and preservation of subsequent data.
Keep the auth encryption secret available; replacing it can invalidate sessions or
make stored provider tokens unreadable. Do not copy Preview data into production.

The SQLite/D1-adapter tests exercise limits, quota rollback, preservation of old data,
session expiry/revocation and restoration of a synthetic database backup with its
identities, provider links, session and saves. They do not prove a hosted restore
or a real provider login. Complete Google/Discord round trips, link/unlink and
cross-device restore/deletion on disposable accounts remain manual acceptance.

### Optional auto-deploy archive

Leave **Include auto-deploys and save to my account** unchecked to import
without fetching replays. After a successful import, **Sync auto-deploys**
still downloads them locally without an Arkpedia account.

Checking that option starts downloads after a successful import and saves
replays through `/api/cloud-account/auto-deploys`. Cloud saving requires
reviewed, unpaused imported-game-data saving.
Arkpedia sign-in never starts game traffic. Migration `0006_auto_deploys.sql`
adds bounded, per-user replay rows and quota accounting. Consent withdrawal and
account deletion reclaim these rows. Server-side compare-and-swap and monotonic
stage-counter checks reject stale writes; credential fields are rejected before
storage. See [the transport contract](account-import-transport.md#optional-auto-deploy-sync)
for queue pacing, retention, limitations and separate export behavior.

### Profile pictures

Account pictures are catalogue IDs in `arkpedia_profile.avatarId` (migration 0013),
updated through the authenticated, same-origin, owner-bound profile PATCH. Apply
the migration before serving the new application. The API accepts only catalogue
IDs and null for the default; pictures are validated again before rendering.

This is profile identity, separate from cloud-save categories and their replacement
contract. Old clients changing a username or uploading a cloud snapshot preserve it.
Deleting the account removes the profile row; deleting cloud saves does not.
Guest pictures remain in `arkpedia:profile-avatar-v1` and are never automatically
adopted by a signed-in account. Select a picture while signed in to save it there.
