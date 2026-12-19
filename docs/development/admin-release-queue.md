# Admin release queue

## Staged app builds

Production uses `ARKPEDIA_APP_RELEASE_MODE=staged`. Follow the
[release checklist](release-execution.md). Merge an app PR only after **Check**
passes on the exact merge tree against current `main`. The `main` push Check must
succeed for that exact commit. It can run validation or verify the ready PR's
evidence for the identical tree under the [browser policy](ci-impact-planning.md).
This covers `full`, `targeted` and `none`. Manual runs cannot replace this Check.

Workers Builds verifies the push Check before staging. From one OpenNext
build it uploads an inactive production version and a private, immutable review
copy on `release-review-arkpedia`. The review Worker has the Preview cache and
no production routes, account database or production credentials. Native
review URLs are enabled there while production version URLs stay disabled.

In Admin Releases, the maintainer uses **Queue checked build** with the merged
PR number and the pages to review. The links open the candidate's private copy.

Queue checked build requires a successful Workers Builds check before saving the
queue entry. On HTTP 403 or 429 from the public feed, Admin reads the same check
with the optional release Checks GitHub App. If the App is absent, Admin tries its
regular GitHub credential. Fine-grained personal access tokens cannot read the
Checks API, so configure the App to make the fallback available with that setup.
If neither lookup confirms success, a new entry stays unqueued.

When the maintainer chooses **Publish release**, Admin rechecks the latest
`main` Check, the Cloudflare staging receipt, the exact version and the production
baseline before activating the reviewed version without rebuilding. If the public
read returns HTTP 403 or 429 and the authenticated read is unavailable, Publish can reuse the
successful check already verified when that exact version was queued. Explicit
pending or failed checks block publication. A new main commit or a change to the
serving version invalidates an older candidate. Notes stay private until the
serving version and public health checks pass.

Nightly data preparation selects the compiler already serving production, so a
queued app build can wait without delaying data updates. The content publish gate
still checks the exact deployed compiler again before changing the live pointer.

### Initial configuration

To enable staged mode after validating the bootstrap build, follow these steps.

1. Verify the production D1 recovery point and apply `0036_staged_app_releases.sql`.
2. Put an account API token with Editor permission scoped to just the `arkpedia`
   Worker in the trusted production build environment as the secret
   `ARKPEDIA_APP_RELEASE_CLOUDFLARE_TOKEN`. Deploy the bootstrap build through its
   checked owner before enabling staged mode. The bootstrap installs that secret in
   the Worker and disables public production Version URLs. Subsequent staged uploads
   preserve the serving version's credential bindings.
3. Provision `release-review-arkpedia` with Native Preview URLs enabled and a
   deny-all base with no production routes. The checked build owner needs access
   to upload isolated review copies. The Admin token remains scoped to `arkpedia`.
4. Set `ARKPEDIA_APP_RELEASE_MODE=staged` in Workers Builds. Merge a checked candidate,
   verify the private review site through Admin, and queue it. Leave it pending for
   the maintainer to publish. Changes to routes, schedules, or database schemas use
   the applicable configuration or migration procedure.

A docs-only merge (`config/docs-only-paths.json`) skips Check and has nothing to stage. Its
Workers Build ends green with `"action": "unchanged"` when production already serves the same
code fingerprint. Publish a staged app release before a separate docs-only merge.
A new tip makes the pending version stale, and Workers Builds fails because no Check
covers the unpublished code.

### Authenticated Workers Builds check

- Register a private [GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)
  with repository **Checks: Read-only** and install it only on `arkpedia/arkpedia`.
- With maintainer approval, give the trusted production Workers Builds owner the
  `ARKPEDIA_RELEASE_QUEUE_CHECKS_APP` build secret. It is JSON containing numeric
  `appId`, numeric `installationId`, and the GitHub-generated RSA PEM as
  `privateKey`. Use the approved secret handoff for that value.
- The next checked staged build adds the runtime secret through the existing
  Worker version upload and verifies all existing secret bindings are preserved.
  Admin mints a short-lived installation token restricted to the canonical
  repository and Checks read permission. The regular GitHub credential still reads
  PRs, main and Actions. The private review copy receives only its derived review key.

Admin uses its existing Cloudflare Access sign-in to issue a short-lived ticket for
the selected immutable review host. The review deployment only gets a derived
per-source key. Every review request, including static assets, requires a cookie
issued after opening the build from Admin. The upload checks anonymous access is
closed before staging the production version.

For changes to Admin itself, queue `/admin-preview` with the relevant `tab` and
`view` query parameters. The private build renders the Admin demo with sample
data. Its controls do not write to the production dashboard.

## Preview-based queue during rollout

This earlier mode applies only to the Preview queue. In staged mode use
[Staged app builds](#staged-app-builds) above. The open PR and full artifact
requirements below are specific to the earlier mode.

The release candidate is an open, ready, checked PR in the canonical app repository.
Keep its code on the PR branch until the editor approves it. Publish that exact commit
to isolated Preview with the existing Preview workflow. In Admin → Releases, use
Queue Preview, enter the PR number, and list the affected reader-facing paths (for
example, `/pull-planner` and `/schedule?view=calendar`). Each candidate has Live and Preview
links. Preview can hold one checked source at a time. The queue shows when the source
to review has been replaced.

In this mode Publish requires an unexpired full Check artifact
(`checked-tree-<tree>`) for the exact merge tree against current main. Main can then reuse that Check, and its
normal production build and health checks still run.

The editor can add, preview, and save an optional update note. Marking it as a major
update also makes it eligible for the public pop-up after publication. The note stays
in the private release queue until the expected production commit and fingerprint are
verified and Cloudflare Workers Builds reports success. The queue polls while open.
Check status resumes verification after a reload. The published note is added to
the Announcements history and public feed in the same database transaction as
the release completion.

The active queue shows candidates that can still be acted on. Release history
contains published releases, earlier builds of the same PR, legacy non-versioned
Preview-queue entries in staged mode, stale builds older than the latest
published release, and stale builds whose exact commit GitHub confirms is
already included in production. Archived entries retain their draft notes and
metadata.

Releases opens on Queue. Use Releases → Announcements for standalone drafts,
image attachments, and published history. Saving a draft keeps it private until
you choose Publish update. To publish a note with a code release, attach it to
that release in Queue.

## Review and activation

This section covers the earlier Preview queue's demo, setup and PR merge path.

The Preview-only `/release-queue-preview` demo runs the same UI with per-browser
sample data and simulated publication. It can be tested without production admin
credentials, account data, or repository writes. The real API always requires the
production Cloudflare Access assertion and a same-origin JSON write.

Production activation is a separate maintainer-approved rollout:

1. Apply `0034_release_queue.sql` to the correct environment database after its usual
   recovery check. Never copy the production account database or credentials to Preview.
2. Configure the optional server-only `ARKPEDIA_RELEASE_QUEUE_GITHUB_TOKEN` using the
   approved production secret handoff. A fine-grained token for `arkpedia/arkpedia`
   needs Pull requests and Actions read access and Contents read and write. Cloudflare's
   public GitHub build check is read without a token. Keep repository
   protection rules in force. Without this credential, production Publish is disabled.
3. Make Admin publication the normal merge path for queued candidates. Keep the
   current checked-main Workers Builds owner and its deployment validation in place.

Publication revalidates the exact open PR, its checked Preview identity, and the
current main base. It verifies the two parents and tree of GitHub's computed PR
merge commit, then advances the main ref without force. A conflicting update or
repository rule fails the publication. GitHub can record an indirect PR merge when
its reviewed head is now on the target branch. A main Check still controls Cloudflare
production. Validate the indirect merge and matched Workers build in an approved
release before depending on the new path.

Only one release can be publishing at a time. Retry uses the same immutable commit
after a lost response. If main or the served build diverges, the queue marks the
release for review and holds its note. Use the existing Cloudflare recovery runbook
for code rollback and preserve the live account database. This version uses manual
publication. Runtime-content updates still use the established content release owner.

## Skin Planner

The nightly data importer stages documented CN OP prices and shop lineups in
`skin-shop-rotations.json` under `cnReview`. The content compiler prepares the
checked candidate for both planners. Releases → Skin Planner displays the prices,
source notices, and their shop batches. The live planners adopt the candidate
at the next noon in Europe/Zurich. The Worker cron refreshes the two planner
pages using the existing release-refresh secret. Ordinary revalidation can also
promote a due candidate. If the ready update is first seen after noon, it waits
until the next day so it can still be reviewed.

Hold preserves the current live snapshot and pauses subsequent candidate
publication too. Resume schedules the next Zurich noon. Publish now promotes
the reviewed candidate and resumes the regular schedule. Publishing changes a
single D1 record for both planners. New app deployments and confirmed Global
shop data follow their existing processes.

Admin Preview uses the recorded nightly replay in browser-local state. To enable
the real controls, deploy the app and apply `0035_skin_shop_review.sql` before
merging the importer handoff. An old database continues serving the base
planner catalogue. Preview rehearsal does not require a production migration.

## Navigation and page listing

Admin → Navigation edits the labels and order of the public menus and their
pages. Listed, Unlisted, and Scheduled remain per-page controls. Unlisted pages
stay reachable at their original URLs. The Unlisted pages view links directly
to them. Home and account utilities are outside the
menu editor.

The Preview workflow applies `0037_navigation_settings.sql` to its isolated
accounts database. Apply the same migration through the production account
migration workflow before using the editor on production. With an older
database, the public menu falls back to its built-in layout.

Admin → Music searches the published music catalogue and sets each song's
Stream-safe behaviour: Auto (the built-in rules in `lib/music/claimRisk.ts`),
Hidden or Plays. Verdicts are stored in the accounts database
(`0046_music_stream_safe.sql`) and reach readers through
`/api/music/stream-safe`, which the player loads once Stream-safe is on; a save
evicts its edge copy. The Preview workflow applies the migration to its
isolated database. Apply it through the production account migration workflow
before using the tab on production. Until then the tab reports that music
storage is unavailable, and the player keeps the built-in rules.
