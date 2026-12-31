import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import yaml from 'js-yaml';
import { failedSources, recordBody, recoveryPlan } from '../content/release-failure.mjs';
import { importsPlan, isBusy, unpublishedPlan, UNPUBLISHED_AFTER_HOURS } from '../content/editorial-watch.mjs';

// 2026-10-13: an editorial commit failed three main compiles; a run of data main that did not
// contain it succeeded and closed "Content release failing" as Recovered, and the edit and two
// later ones stayed unpublished for nine hours with no open issue.
const editorial = 'e'.repeat(40);
const later = 'f'.repeat(40);
const dataMain = 'a'.repeat(40);
const descendant = 'd'.repeat(40);

test('a failure records the source commit it compiled, and keeps the ones before it', () => {
  const first = recordBody({ body: 'Prepare content release ended with failure: run 1', source: editorial });
  assert.deepEqual(failedSources(first), [editorial]);
  const second = recordBody({ body: 'Prepare content release ended with failure: run 2', previous: first, source: later });
  assert.deepEqual(failedSources(second), [editorial, later], 'a second failing commit is not lost to the one-comment-a-day limit');
  assert.match(second, /run 2/);
  assert.equal(failedSources(recordBody({ body: 'again', previous: second, source: editorial })).length, 2, 'no duplicates');
  assert.equal(recordBody({ body: 'failed before the data checkout\n' }), 'failed before the data checkout', 'no source, no list');
});

test('only a run that compiled every failing source closes the issue', () => {
  const body = recordBody({ body: 'failed', source: editorial });
  // contains(sha, head): is sha in head's history.
  const history = { [descendant]: [editorial], [dataMain]: [] };
  const contains = (sha, head) => (history[head] ?? []).includes(sha);
  assert.deepEqual(recoveryPlan({ body, head: dataMain, contains }), { close: false, missing: [editorial] },
    'a run of data main that does not contain the editorial commit is not a recovery');
  assert.deepEqual(recoveryPlan({ body, head: editorial, contains }), { close: true, missing: [] });
  assert.deepEqual(recoveryPlan({ body, head: descendant, contains }), { close: true, missing: [] });
  assert.deepEqual(recoveryPlan({ body, head: null, contains }).close, false, 'a run that compiled nothing it can name recovers nothing');
  assert.deepEqual(recoveryPlan({ body: 'failed before the data checkout', head: dataMain, contains }), { close: true, missing: [] },
    'a failure that named no source still closes on any success, as before');
  const two = recordBody({ body: 'failed', previous: body, source: later });
  assert.deepEqual(recoveryPlan({ body: two, head: descendant, contains }).missing, [later]);
});

test('editorial edits not in data main for over two hours raise "Editorial edits unpublished"', () => {
  const now = new Date('2026-10-13T18:00:00Z');
  const commit = (sha, at, message) => ({ sha, commit: { message, committer: { date: at } } });
  const stuck = { status: 'ahead', commits: [commit(editorial, '2026-10-13T08:17:00Z', 'Give three operators palette recipes\n\nbody'),
    commit(later, '2026-10-13T09:00:00Z', 'Translate base skills')] };
  const plan = unpublishedPlan(stuck, now);
  assert.equal(plan.open, true);
  assert.match(plan.body, new RegExp(`over ${UNPUBLISHED_AFTER_HOURS} hours`));
  assert.match(plan.body, /`eeeeeeeeeeee` Give three operators palette recipes\n/);
  assert.doesNotMatch(plan.body, /body|08:17|2026-10-13/, 'subjects only, and no times: an unchanged backlog edits nothing');
  assert.equal(unpublishedPlan(stuck, now).body, plan.body);
  assert.equal(unpublishedPlan({ ...stuck, status: 'diverged' }, now).body, plan.body, 'main moving past the branch hides nothing');
  const fresh = { status: 'ahead', commits: [commit(later, '2026-10-13T17:30:00Z', 'Just pushed')] };
  assert.deepEqual(unpublishedPlan(fresh, now), { open: false, waiting: true }, 'an edit minutes old is still on its way');
  for (const status of ['identical', 'behind']) assert.deepEqual(unpublishedPlan({ status }, now), { open: false }, 'published: close');
});

test('only an unpublished, marked import head can request early preparation', () => {
  const at = (status, ...subjects) => ({ status, commits: subjects.map(subject => ({ commit: { message: `${subject}\n\nStages: story-map` } })) });
  for (const tag of ['patch', 'ready']) {
    const subject = `Import game records (2026-10-30, ${tag})`;
    for (const status of ['ahead', 'diverged']) {
      assert.equal(importsPlan(at(status, subject)).request, true);
      assert.equal(importsPlan(at(status, subject), true).request, false, 'not while main prepares');
    }
    for (const status of ['identical', 'behind', 'unknown']) assert.equal(importsPlan(at(status, subject)).request, false);
    for (const last of ['Import game records (2026-10-30)', 'Import game records (invalid, ready)', 'Unrelated change']) {
      assert.equal(importsPlan(at('ahead', subject, last)).request, false, 'only the latest commit counts');
    }
  }
  assert.equal(importsPlan(null).request, false, 'no imports branch');
});

test('the immediate watcher, scheduled fallback and success callback share one guarded dispatch path', t => {
  const watcher = yaml.load(fs.readFileSync('.github/workflows/editorial-content.yml', 'utf8'));
  assert.ok(watcher.on.workflow_dispatch);
  assert.ok(Object.values(watcher.on.workflow_dispatch.inputs).every(input => !input.required));
  assert.deepEqual(watcher.on.schedule, [{ cron: '7,37 * * * *' }]);
  assert.deepEqual(watcher.concurrency, { group: 'editorial-content', 'cancel-in-progress': false });
  assert.match(watcher.jobs.watch.if, /github\.ref_name == 'main'/);
  const step = watcher.jobs.watch.steps.find(step => step.run === 'node scripts/content/editorial-watch.mjs');
  assert.match(step.env.ARKPEDIA_AFTER_RUN, /inputs\.after_run/);
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'editorial-watch-'));
  t.after(() => fs.rmSync(bin, { recursive: true, force: true }));
  // Only this stub is on PATH. Emit every actual workflow request to the test process.
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh
case "$1 $2" in
  'issue list') echo '[]' ;;
  'api repos/arkpedia/arkpedia-data/commits/main') echo '{"sha":"base"}' ;;
  'api repos/arkpedia/arkpedia-data/commits/editorial') echo '{"sha":"edit"}' ;;
  'api repos/arkpedia/arkpedia-data/compare/base...edit') echo "$EDITORIAL" ;;
  'api repos/arkpedia/arkpedia-data/compare/base...imports') echo "$IMPORTS" ;;
  'api repos/arkpedia/arkpedia/actions/workflows/prepare-content.yml/runs?branch=main&per_page=30') echo "$RUNS" ;;
  'workflow run') echo "$*" ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
  function requests({ runs = [], after = '', editorial = { status: 'behind' }, status = 'diverged' } = {}) {
    const head = { commit: { message: 'Import game records (2026-10-30, ready)' } };
    const env = {
      PATH: bin, GITHUB_REPOSITORY: 'arkpedia/arkpedia', ARKPEDIA_AFTER_RUN: after,
      EDITORIAL: JSON.stringify(editorial), IMPORTS: JSON.stringify({ status, commits: [head] }),
      RUNS: JSON.stringify({ workflow_runs: runs }),
    };
    return execFileSync(process.execPath, ['scripts/content/editorial-watch.mjs'], { encoding: 'utf8', env })
      .split('\n').filter(line => line.startsWith('workflow run '));
  }
  const prepare = 'workflow run prepare-content.yml --repo arkpedia/arkpedia --ref main';
  const refresh = [`${prepare} -f data_ref=imports -f refresh_upstream=true -f merge_main=true`];
  assert.deepEqual(requests(), refresh);
  assert.deepEqual(requests({ editorial: { status: 'ahead', ahead_by: 1, files: [{ filename: 'source/edit.json' }] } }),
    [`${prepare} -f data_ref=edit -f refresh_upstream=false -f merge_main=true`], 'editorial edits take priority');
  const runs = [{ id: 8, status: 'in_progress' }];
  assert.deepEqual(requests({ runs }), [], 'a simultaneous poll defers to the active preparation');
  assert.deepEqual(requests({ runs, after: '8' }), refresh, 'the successful editorial preparation immediately rechecks imports');
  assert.deepEqual(requests({ runs, after: '8', status: 'behind' }), [], 'publication ends the callback chain');
  assert.deepEqual(requests({ runs: [...runs, { id: 9, status: 'queued' }], after: '8' }), [], 'a second preparation is pending');
});

test('the run that asked the watcher to look again is not counted as busy', () => {
  const runs = [{ id: 7, status: 'in_progress' }, { id: 6, status: 'completed' }];
  assert.equal(isBusy(runs), true);
  assert.equal(isBusy(runs, '7'), false);
  assert.equal(isBusy([...runs, { id: 8, status: 'queued' }], '7'), true, 'another main run still is');
});

test('the workflow rebuilds stale palettes without the refresh, recovers by source, and re-asks the watcher only after success', () => {
  const workflow = yaml.load(fs.readFileSync('.github/workflows/prepare-content.yml', 'utf8'));
  assert.deepEqual(workflow.on.schedule, [{ cron: '57 19 * * *' }]);
  const steps = workflow.jobs.prepare.steps;
  const at = name => steps.findIndex(step => step.name === name);
  const rebuild = steps[at('Rebuild palettes whose review or recipe changed')];
  assert.ok(rebuild, 'an editorial compile rebuilds the palettes whose review or recipe changed');
  assert.match(rebuild.run, /build-color-palettes\.py --revisions data\/assets\/revisions\.json --if-stale/);
  assert.match(rebuild.if, /steps\.refresh\.outcome == 'skipped'/, 'only when the refresh, which has the palettes stage, did not run');
  assert.ok(at('Refresh supported upstream records') < at('Rebuild palettes whose review or recipe changed')
    && at('Rebuild palettes whose review or recipe changed') < at('Validate and compile data (no website build)'));
  assert.match(steps[at('Report the failed release')].run, /release-failure\.mjs record .*--source "\$\{SOURCE_HEAD:-none\}"/);
  assert.match(steps[at('Close the failed-release report')].run, /release-failure\.mjs recover .*--source "\$\{SOURCE_HEAD:-none\}"/);
  assert.doesNotMatch(steps[at('Close the failed-release report')].run, /alert-issue\.mjs close --alert "content-release-failing/);
  const handoff = workflow.jobs['notify-editorial'];
  assert.equal(handoff.if, "${{ !cancelled() && github.ref_name == 'main' && needs.prepare.result == 'success' }}");
  assert.match(handoff.steps[0].run, /gh workflow run editorial-content\.yml .*--ref main -f "after_run=\$GITHUB_RUN_ID"/);
});
