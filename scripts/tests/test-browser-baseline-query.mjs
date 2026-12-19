import test from 'node:test';
import assert from 'node:assert/strict';
import { baselineForCommit, passed } from '../ci/browser-relevant.mjs';
import { fullBaselineAncestor, revalidateFullBaseline, recentlyAudited } from '../ci/browser-baseline.mjs';

const repository = 'arkpedia/arkpedia', commit = 'a'.repeat(40), tree = 'b'.repeat(40), head = 'c'.repeat(40);
const failureQuery = '/workflows/browser-audit.yml/runs?branch=main&status=failure&per_page=100';
const noFailures = { workflow_runs: [], total_count: 0 };
const failedAudit = { path: '.github/workflows/browser-audit.yml', head_branch: 'main', head_sha: commit,
  repository: { full_name: repository }, conclusion: 'failure', updated_at: '2026-12-19T03:55:00Z' };
const run = () => ({ id: 10, status: 'completed', conclusion: 'success', event: 'push', path: '.github/workflows/check.yml',
  head_sha: commit, head_branch: 'main', repository: { full_name: repository }, head_repository: { full_name: repository } });
const job = () => ({ id: 20, run_id: 10, name: 'check', status: 'completed', conclusion: 'success',
  steps: [{ name: 'Desktop and mobile browser regressions', status: 'completed', conclusion: 'success' }] });
function fixtures({ workflow = run(), jobs = [job()], artifacts = [], associated = [], mergeTree = tree } = {}) {
  const query = path => {
    if (path.includes('/workflows/check.yml/runs?')) return { workflow_runs: workflow.event === 'pull_request' ? [] : [workflow] };
    if (path.includes('/workflows/browser-audit.yml/runs?')) return noFailures;
    if (path.includes('/actions/artifacts?')) return { artifacts };
    if (path.includes('/jobs?')) return { jobs, total_count: jobs.length };
    if (path.endsWith('/actions/runs/10')) return workflow;
    if (path.includes('/pulls?')) return associated;
    if (path.includes('/git/commits/')) return { tree: { sha: mergeTree } };
    if (path.includes('/compare/')) return { status: 'diverged', merge_base_commit: { sha: head } };
    assert.fail(`Unexpected API call: ${path}`);
  };
  return { query, treeOf: () => tree };
}

test('baseline lookup accepts actual full push execution but rejects green draft and partial jobs', () => {
  const proof = baselineForCommit(commit, repository, 'main', fixtures());
  assert.equal(proof.runId, 10); assert.equal(proof.coverage, 'full');
  for (const jobs of [[], [{ ...job(), name: 'draft' }], [{ ...job(), conclusion: 'skipped' }],
    [{ ...job(), steps: [{ name: 'Selected browser regressions', status: 'completed', conclusion: 'success' }] }],
    [{ ...job(), steps: [{ ...job().steps[0], conclusion: 'skipped' }] }]]) {
    assert.equal(passed(commit, repository, 'main', fixtures({ jobs })), false);
  }
  assert.equal(passed(commit, repository, '', fixtures()), false);
  const complete = fixtures();
  assert.equal(passed(commit, repository, 'main', { ...complete, query: path => path.includes('/jobs?')
    ? { jobs: [job()], total_count: 2 } : complete.query(path) }), false, 'truncated jobs cannot establish unique full execution');
});

test('merged PR metadata hydration requires matching repository, head, base and actual merge tree', () => {
  const workflow = { ...run(), event: 'pull_request', head_sha: head, head_branch: 'feature', pull_requests: [] };
  const artifact = { id: 30, expired: false, name: `checked-tree-${tree}`, workflow_run: { id: 10 } };
  const pr = { head: { sha: head, repo: { full_name: repository } }, base: { ref: 'main', repo: { full_name: repository } },
    merged_at: '2026-10-24T22:00:00Z', merge_commit_sha: commit };
  const options = overrides => fixtures({ workflow, artifacts: [artifact], associated: [pr], ...overrides });
  assert.equal(baselineForCommit(commit, repository, 'main', options()).artifactId, 30);
  for (const associated of [[], [pr, pr], [{ ...pr, merged_at: null }], [{ ...pr, head: { ...pr.head, sha: 'd'.repeat(40) } }],
    [{ ...pr, base: { ...pr.base, ref: 'dev' } }], [{ ...pr, head: { ...pr.head, repo: { full_name: 'fork/arkpedia' } } }]]) {
    assert.equal(passed(commit, repository, 'main', options({ associated })), false);
  }
  assert.equal(passed(commit, repository, 'main', options({ mergeTree: 'd'.repeat(40) })), false);
  assert.equal(passed(commit, repository, 'main', options({ artifacts: [{ ...artifact, expired: true }] })), false);
  assert.equal(passed(commit, repository, 'main', options({ jobs: [{ ...job(), conclusion: 'skipped' }] })), false);
});

test('ancestor lookup skips a newer partial result and preserves the older full comparison base', () => {
  const newest = 'd'.repeat(40), newestTree = 'e'.repeat(40);
  const newerRun = { ...run(), id: 11, head_sha: newest };
  const original = fixtures().query;
  let partialReads = 0;
  const query = path => {
    if (path.includes('/workflows/check.yml/runs?head_sha=')) return { workflow_runs: [newerRun] };
    if (path.endsWith('/actions/artifacts?per_page=100')) return { artifacts: [] };
    if (path.endsWith('/runs?status=success&per_page=100')) return { workflow_runs: [newerRun, run()] };
    if (path.includes('/runs/11/jobs?')) {
      partialReads++;
      return { total_count: 1, jobs: [{ ...job(), run_id: 11, steps: [{ name: 'Selected browser regressions', status: 'completed', conclusion: 'success' }] }] };
    }
    return original(path);
  };
  const proof = fullBaselineAncestor([{ commit: newest, tree: newestTree }, { commit, tree }], repository, 'main', { query });
  assert.equal(proof.commit, commit); assert.equal(proof.tree, tree);
  assert.equal(partialReads, 1, 'the history fallback reuses already checked jobs');
  assert.equal(fullBaselineAncestor([], repository, 'main', { query }), null);
});

test('a verified newest ancestor needs no broad history or unrelated job pages', () => {
  const calls = [];
  const query = path => {
    calls.push(path);
    if (path.endsWith(failureQuery)) return noFailures;
    if (path.includes('/runs?head_sha=' + commit)) return { workflow_runs: [run()] };
    if (path.includes('/runs/10/jobs?')) return { total_count: 1, jobs: [job()] };
    assert.fail(path);
  };
  assert.deepEqual(fullBaselineAncestor([{ commit, tree }], repository, 'main', { query }),
    baselineForCommit(commit, repository, 'main', fixtures()));
  assert.equal(calls.length, 3);
  for (const missing of ['workflow_runs', 'artifacts']) {
    const malformed = path => path.endsWith(failureQuery) ? noFailures : missing === 'artifacts' && path.includes('/workflows/') ? { workflow_runs: [] } : {};
    assert.throws(() => fullBaselineAncestor([{ commit, tree }], repository, 'main', { query: malformed }),
      new RegExp('Missing ' + missing));
  }
});

test('a failed audit blocks a stale full Check, history fallback and recorded baseline until a fresh full pass', () => {
  const workflow = { ...run(), created_at: '2026-12-19T02:30:00Z' };
  const original = fixtures({ workflow });
  const proof = baselineForCommit(commit, repository, 'main', original);
  const query = path => path.endsWith(failureQuery)
    ? { total_count: 1, workflow_runs: [failedAudit] } : original.query(path);
  const history = [{ commit, tree }];
  assert.equal(fullBaselineAncestor(history, repository, 'main', { query }), null);
  assert.equal(revalidateFullBaseline(proof, { query }), null);
  workflow.run_started_at = '2026-12-19T04:04:00Z';
  assert.deepEqual(fullBaselineAncestor(history, repository, 'main', { query }), proof);
  assert.deepEqual(revalidateFullBaseline(proof, { query }), proof);
  for (const response of [{}, { total_count: 1, workflow_runs: [] },
    { total_count: 1, workflow_runs: [{ ...failedAudit, updated_at: 'unknown' }] }]) {
    assert.throws(() => fullBaselineAncestor(history, repository, 'main', {
      query: path => path.endsWith(failureQuery) ? response : original.query(path),
    }), /failed browser audit/);
  }
});

test('a later rerun on an older revision cannot hide or repair a newer failed main revision', () => {
  const bad = 'f'.repeat(40), old = commit;
  const workflow = { ...run(), created_at: '2026-12-19T04:04:00Z' };
  const failures = [{ ...failedAudit, head_sha: bad }, { ...failedAudit, head_sha: old, updated_at: '2026-12-19T04:10:00Z' }];
  const original = fixtures({ workflow }).query;
  const query = path => {
    if (path.endsWith(failureQuery)) return { total_count: 2, workflow_runs: failures };
    if (path.endsWith('/compare/' + bad + '...' + old)) return { status: 'behind', merge_base_commit: { sha: old } };
    if (path.endsWith('/compare/' + bad + '...' + head)) return { status: 'ahead', merge_base_commit: { sha: bad } };
    return original(path);
  };
  const find = (...commits) => fullBaselineAncestor(commits.map(commit => ({ commit, tree })), repository, 'main', { query });
  workflow.head_sha = bad;
  assert.equal(find(bad, old), null, 'a rerun that finished red at 04:10 invalidates a 04:04 green run');
  workflow.head_sha = old;
  workflow.run_started_at = '2026-12-19T04:15:00Z';
  assert.equal(find(bad, old), null, 'a green rerun of the older source excludes the regression');
  workflow.head_sha = bad;
  assert.equal(find(bad, old).commit, bad);
  workflow.head_sha = head;
  assert.equal(find(head, bad, old).commit, head);
});

test('truncated old failure history only invalidates proof within its potential rerun window', () => {
  const workflow = { ...run(), created_at: '2026-12-19T04:04:00Z' };
  const original = fixtures({ workflow }).query;
  const failed = { ...failedAudit, created_at: '2026-10-05T03:17:00Z' };
  const query = path => path.endsWith(failureQuery)
    ? { total_count: 106, workflow_runs: Array.from({ length: 100 }, () => failed) } : original(path);
  const find = () => fullBaselineAncestor([{ commit, tree }], repository, 'main', { query });
  assert.equal(find().commit, commit);
  failed.created_at = '2026-12-10T03:17:00Z';
  assert.equal(find(), null);
});

test('nightly skip requires actual full execution on this SHA in six days with no later audit failure', () => {
  const audit = { ...run(), path: failedAudit.path, event: 'schedule', created_at: '2026-12-18T03:17:00Z' };
  const auditJob = { ...job(), name: 'audit', steps: [{ ...job().steps[0], name: 'Exhaustive desktop and mobile audit' }] };
  const recent = (source = audit, checked = auditJob, failures = noFailures) => recentlyAudited(commit, repository, 'main', {
    treeOf: () => tree, now: Date.parse('2026-12-19T05:00:00Z'),
    query: path => {
      if (path.endsWith(failureQuery)) return failures;
      if (path.includes('status=success')) return { workflow_runs: [source] };
      if (path.includes('/jobs?')) return { total_count: 1, jobs: [checked] };
      assert.fail(path);
    },
  });
  assert.equal(recent(), true);
  assert.equal(recent({ ...audit, created_at: '2026-12-12T03:17:00Z' }), false);
  assert.equal(recent({ ...audit, head_sha: head }), false);
  assert.equal(recent(audit, { ...auditJob, conclusion: 'skipped' }), false);
  assert.equal(recent(audit, { ...auditJob, steps: [] }), false);
  const failure = { total_count: 1, workflow_runs: [failedAudit] };
  assert.equal(recent(audit, auditJob, failure), false);
  assert.equal(recent({ ...audit, created_at: '2026-12-19T04:30:00Z' }, auditJob, failure), true);
});

test('recorded baseline is revalidated against its own source and actual tree', () => {
  const proof = baselineForCommit(commit, repository, 'main', fixtures());
  const original = fixtures().query;
  const query = path => path.includes('/git/commits/') ? { tree: { sha: tree } } : original(path);
  assert.deepEqual(revalidateFullBaseline(proof, { query }), proof);
  assert.equal(revalidateFullBaseline({ ...proof, jobId: 999 }, { query }), null);
  assert.equal(revalidateFullBaseline(proof, { query: path => path.includes('/git/commits/') ? { tree: { sha: 'f'.repeat(40) } } : original(path) }), null);
});

test('history-only PR head updates retain proof only with old-head ancestry and the tested merge tree', () => {
  const newer = 'd'.repeat(40);
  const workflow = { ...run(), event: 'pull_request', head_sha: head, pull_requests: [] };
  const artifact = { id: 30, expired: false, name: `checked-tree-${tree}`, workflow_run: { id: 10 } };
  const associated = [{ head: { sha: newer, repo: { full_name: repository } }, base: { ref: 'main', repo: { full_name: repository } },
    merged_at: '2026-10-24T22:00:00Z', merge_commit_sha: commit }];
  const original = fixtures({ workflow, artifacts: [artifact], associated });
  const query = path => path.includes('/compare/') ? { status: 'ahead', merge_base_commit: { sha: head } } : original.query(path);
  assert.equal(baselineForCommit(commit, repository, 'main', { ...original, query }).runId, 10);
  assert.equal(passed(commit, repository, 'main', original), false);
});

test('ancestor discovery finds full execution past the first hundred runs and revalidates nightly evidence', () => {
  const audit = { ...run(), event: 'schedule', path: '.github/workflows/browser-audit.yml' };
  const auditJob = { ...job(), name: 'audit', steps: [{ name: 'Exhaustive desktop and mobile audit', status: 'completed', conclusion: 'success' }] };
  const calls = [];
  const query = path => {
    calls.push(path);
    if (path.endsWith(failureQuery)) return noFailures;
    if (path.includes('/actions/artifacts?')) return { artifacts: [] };
    if (path.includes('/workflows/check.yml/')) return { workflow_runs: [] };
    if (path.includes('/workflows/browser-audit.yml/')) return { workflow_runs: path.endsWith('&page=2') ? [audit] : Array.from({ length: 100 }, (_, i) => ({ ...audit, id: 1000 + i, head_sha: 'd'.repeat(40) })) };
    if (path.includes('/jobs?')) return { total_count: 1, jobs: [auditJob] };
    if (path.includes('/git/commits/')) return { tree: { sha: tree } };
    if (path.endsWith('/runs/10')) return audit;
    assert.fail(path);
  };
  const proof = fullBaselineAncestor([{ commit, tree }], repository, 'main', { query });
  assert.equal(proof.event, 'schedule');
  assert.ok(calls.some(path => path.endsWith('&page=2')));
  assert.deepEqual(revalidateFullBaseline(proof, { query }), proof);
});
