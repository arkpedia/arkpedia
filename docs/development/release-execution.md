# Release execution

Production uses [staged Admin Releases](admin-release-queue.md#staged-app-builds).
Keep the PR head, merge tree, merged commit and staged version identifiable
through each step. Shared [Preview](native-preview.md) is only for a requested
demo or isolated sign-in test.

1. **Prepare the PR.** Branch from current `main`, finish focused validation
   and open a PR into `main`. Record the affected paths and
   [UX checks](ux-review.md). Mark it ready for review.
2. **Check the merge tree.** Follow the identified run with
   `gh run watch RUN_ID --exit-status`. Require an explicit success for the
   exact merge tree against current `main`. Confirm the head and base still
   match before merging. The [browser policy](ci-impact-planning.md) explains
   `full`, `targeted` and `none`, including failed audit invalidation.
3. **Verify staging.** Follow the **Check** for the exact `main` push. It can
   verify the PR evidence for that tree or run validation again. Confirm that
   Workers Builds succeeded and staged the inactive version for that commit.
4. **Review the candidate.** In [Admin Releases](https://admin.arkpedia.net/dashboard/campaigns?tab=releases)
   the maintainer uses **Queue checked build** with the merged PR number and
   affected paths. Open the private review links and verify the requested
   journeys. Keep the build queued until publication is authorized.
5. **Publish and verify.** The maintainer uses **Publish release** to activate
   the reviewed version. Compare the clean commit and code fingerprint at
   [build-info.json](https://www.arkpedia.net/build-info.json) with the candidate.
   Run [release status](release-status.md) and repeat the affected journeys on www.
   For a content change, confirm the rendered page adopted the expected records.

## If a gate fails

Inspect the failed step before retrying. If the PR head or base changes, verify
the new merge tree. If Workers Builds times out waiting for Check, first confirm
the exact push Check succeeded and the commit is still current, then retry that
build. Never substitute a manual Check, direct Worker upload or second publisher.
A changed `main` tip or production version requires review of the current candidate.

Changes limited to `docs/**` or Markdown skip Check and stage no application.
Publish a pending app version before a separate docs-only merge. The
[content compiler](runtime-content.md) follows the commit serving www, so publish
new app code before any dependent content.
