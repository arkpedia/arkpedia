# Browser coverage policy

For an app PR, require a successful **Check** on the exact merge tree against
current `main`. The summary records the selected browser lane, reason, full
baseline, selected and omitted cases, passes, intentional skips and expected
failures. Changes confined to `docs/**` or Markdown skip the workflow entirely.

| Browser lane | Required execution |
| --- | --- |
| `full` | All browser cases and the global after-census guard |
| `targeted` | All selected cases, with every omission recorded |
| `none` | Zero browser cases, with every omission justified and validated |

All three lanes require regression, static, content, Worker build and browser
site build checks. Only `full` establishes a new browser baseline. A successful
`targeted` or `none` Check can satisfy the same exact-tree gate under the current
policy. Report the actual coverage when sharing results.

| Context or change | Browser coverage |
| --- | --- |
| Same-repository draft | Quick source and regression feedback. Mark the PR ready to run the remaining gates. |
| Known feature, page or locally scoped CSS Module | Core navigation and consent, feature journeys, visiting tests and affected visual checks on desktop and mobile |
| Recognized starter language edits | Affected pages and owners, language and translation tests, and shared journeys |
| Changed browser spec | The changed spec and core journeys, with a full census when route scope is unclear |
| Literal changelog data | Shared journeys, changelog and affected routes |
| Tooling proven outside the site and test dependency graph | Zero browser cases with every omission recorded |
| App shell, global CSS, APIs, dependencies, browser policy, shared fixtures or uncertain impact | Full |
| Fork, manual Check or missing trusted baseline | Full |
| Main push without reusable exact-tree proof | Same coverage rules as a ready PR, including all changes since the last verified full run |

After merge, the `main` push Check must validate that source or explicitly verify
the PR evidence for the same tree. Only that successful push Check authorizes
[staging](admin-release-queue.md#staged-app-builds). Draft feedback, manual runs,
browser audits and the former `release:expedite` label cannot authorize a release.

## Selection and execution

`browser-lane.mjs` compares the prospective merge tree with the newest verified
full run among the base branch's last 200 first-parent commits. This includes
earlier targeted merges. Git paths use NUL separators to preserve both sides of
renames, whitespace and non-ASCII names. Missing history, unexpected generated
changes or an unavailable baseline API cause a full run.

When a PR mixes code and documentation, edits to existing contributor guides
in `components/README.md`, `lib/README.md`, `styles/README.md` or
`workers/edge/README.md` can keep the same browser coverage as the code alone.
The planner must be able to read each guide and complete its dependency scan
without finding a possible reader in the app, build scripts or browser tests.
An inconclusive scan or a possible reader requires full coverage. Adding,
copying, renaming or deleting a guide also triggers the full suite, as does
changing other Markdown in a runtime folder.

`browser-plan.mjs` traces reverse imports through TypeScript and hydrated JSON.
`release-browser-plan.mjs` combines those readers with known feature families,
spec names, route literals and browser helpers. It requires full coverage for
unknown readers, dynamic shared effects and files reaching more than 12 pages.
`browser-starter-packs.mjs` compares the old and new language files and checks
changed keys against their catalogue owners. Ambiguous packs require a full run.

`browser-coverage.mjs` selects real Playwright identities from the JSON inventory.
Every affected layout census route keeps its registered states, themes and
projects. Route-specific motion cases follow the same scope. Generic motion
cases stay selected and directly editing the motion spec keeps all its cases.
Incomplete inventories or unknown census naming require full coverage.
Account changes retain authentication, import, cross-device and playback checks.

Regression tests, static checks, the production Worker build, live-content checks
and the pinned browser site build run in parallel. Browser jobs start when that
site is ready. The final `check` job waits for every required verdict. Each runner
restores the same GNU tar and Zstandard level 5 archive. The manifest binds the
commit, tree, workflow run, lockfile, fixture pins and archive checksum. The
desktop zoom extension and unknown cases get full Chromium. Other known headless
cases use Playwright's shell. Caches separate OS, architecture, browser manifest
and installation mode, and Playwright checks binaries even on cache hits.

Full coverage uses eight runners. Targeted coverage uses one to eight runners
with three Playwright workers each. Up to 450 seconds of estimated case work
fits on one runner. Larger selections use at least two runners when possible,
including selections over 1,200 tests. The target per worker is the greater of
150 seconds and the longest serial file. A project and file stay together, except
for the parallel layout census. Estimates affect placement only. Each selected
identity must run exactly once with the existing assertions and zero retries.

The coordinator recomputes the partition, checks the exact shard set, source,
run and report checksums, and validates every outcome. Missing results, extra
cases, interruptions and retries fail Check. Full runs also combine all census
records and must pass the global after-census guard once. Partial runs explicitly
record that omission. Collection output alone cannot prove execution.

## Nightly audit and proof reuse

Browser audit runs daily at 03:17 UTC. It may skip an unchanged main commit with
verified full audit execution in the last six days. Skips never refresh that
window. Manual audits always run. The audit requires the pinned fixtures, all
eight runners and the full census guard. It creates no deployment approval.

A failed audit invalidates older full proof and any partial proof relying on it.
A replacement full run must cover the failed main revision and start after the
latest failure, even when an older audit was rerun more recently. The lookup
checks the latest 100 failed runs. For truncated history it also waits out [GitHub's 30-day rerun window](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs)
for older entries plus one day for execution. If a nightly fails while a partial
Check runs, the coordinator rejects the stale baseline. Rerun all Check jobs to
compute a fresh plan.

A successful same-repository ready PR Check with full coverage uploads
`checked-tree-<tree>`. The `targeted` and `none` lanes upload
`checked-policy-tree-<tree>-<policy-hash>` with `browser-evidence.json`. Both last
seven days. Only actual full execution can establish a new baseline. Historical
full proofs remain valid when their execution, source and provenance match.

`already-checked.mjs` uses Node builtins to verify the exact tree, repository,
workflow and successful PR run. Partial reuse also requires the current policy
fingerprint, target branch, validated ledger, independent gates and every runner
predicted by the selected cases. It revalidates the recorded full source and
its ancestry. Cleared PR associations require matching merged PR metadata and
the actual merge tree. Missing, expired or inaccessible proof runs Check again.

## Refresh browser timings

`browser-shards.mjs` balances the largest serial groups first. New files default
to three seconds per case. Overrides use median seconds per listed case including
intentional skips when the default misses by at least 40 seconds on either
project. Refresh them from three recent successful full Checks and reserve two
others for comparison. Set the five variables below to those run IDs.

```sh
for run in "$PROFILE_A" "$PROFILE_B" "$PROFILE_C" "$HOLDOUT_A" "$HOLDOUT_B"
do
  gh run download "$run" --pattern 'browser-result-*' -D ".cache/timings/$run"
done
node scripts/ci/browser-timings.mjs profile ".cache/timings/$PROFILE_A" ".cache/timings/$PROFILE_B" ".cache/timings/$PROFILE_C"
# Review SPEC_SECONDS, then compare with the reserved runs.
node scripts/ci/browser-timings.mjs replay ".cache/timings/$HOLDOUT_A" ".cache/timings/$HOLDOUT_B"
```

Replay estimates the longest worker from recorded case durations. Measure
elapsed time separately on Actions to include builds, setup and contention.
