import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { browserGitInputs, lanePlan, laneScope, completeLane, canonicalNextTypeRewrite, unexpectedBrowserInputs, hydratedBrowserFiles } from '../ci/browser-lane.mjs';
import { dependencyIndex } from '../ci/browser-plan.mjs';
import { coveragePlan } from '../ci/browser-coverage.mjs';

const metadata = { commit: 'a'.repeat(40), tree: 'b'.repeat(40), repository: 'arkpedia/arkpedia', baseRef: 'main',
  runId: 40, policySha256: 'c'.repeat(64) };
const baseline = { coverage: 'full', commit: 'd'.repeat(40), tree: 'e'.repeat(40), repository: metadata.repository,
  baseRef: 'main', runId: 10, jobId: 20, artifactId: 30, event: 'pull_request', sourceCommit: 'f'.repeat(40) };
const specs = ['nav-bar.spec.ts', 'mobile-touch-nav.spec.ts', 'navigation-continuity.spec.ts', 'story-library.spec.ts',
  'layout-census.spec.ts', 'layout-census-after.spec.ts', 'other-feature.spec.ts'];

test('Git inputs preserve Unicode, whitespace, tabs and newlines including both sides of renames', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-diff-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=ci@example.com',
    '-c', 'commit.gpgSign=false', ...args], { cwd: root });
  const old = 'docs/old\tfile.md', next = 'pages/maß\nnew.tsx', spaced = ' white space ';
  git('init', '-q');
  for (const directory of ['docs', 'pages']) fs.mkdirSync(path.join(root, directory));
  fs.writeFileSync(path.join(root, old), 'moved');
  fs.writeFileSync(path.join(root, spaced), 'unchanged');
  git('add', '.'); git('commit', '-qm', 'before');
  git('mv', old, next); git('commit', '-qm', 'after');
  fs.writeFileSync(path.join(root, next), 'dirty');
  const inputs = browserGitInputs('HEAD^', root);
  assert.deepEqual(inputs.changes, [old, next].map(path => ({ status: 'R100', path })));
  assert.deepEqual(inputs.tracked, [spaced, next]);
  assert.deepEqual(inputs.dirty, [next]);
  assert.equal(lanePlan({ ...input(), changes: inputs.changes }).coverage.lane, 'full');
});

test('validated hydrated JSON participates in the import graph without admitting untracked executable code', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-inputs-'));
  try {
    fs.mkdirSync(path.join(root, 'data'), { recursive: true });
    fs.writeFileSync(path.join(root, 'data/record.json'), '{}');
    fs.writeFileSync(path.join(root, 'data/untracked.js'), 'export default 1');
    const sources = { 'pages/feature.ts': "import record from '../data/record.json'", 'package.json': '{}', 'tsconfig.json': '{}' };
    const files = hydratedBrowserFiles(Object.keys(sources), root);
    const index = dependencyIndex(files, file => sources[file] ?? fs.readFileSync(path.join(root, file), 'utf8'));
    assert.deepEqual(index.unreadable, []);
    assert(index.consumers.get('data/record.json').has('pages/feature.ts'));
    assert(!files.has('data/untracked.js'));
    fs.rmSync(path.join(root, 'data/record.json'));
    assert(dependencyIndex(hydratedBrowserFiles(Object.keys(sources), root), file => sources[file]).unreadable.length > 0);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test('policy and runner changes require the full suite even alongside focused specs', () => {
  for (const path of ['.github/workflows/check.yml', '.github/workflows/browser-audit.yml',
    '.github/actions/setup-playwright-chromium/action.yml', 'scripts/ci/browser-starter-packs.mjs',
    'scripts/ci/browser-lane.mjs', 'scripts/ci/browser-shards.mjs', 'playwright.config.ts']) {
    const args = input(['tests/browser/story-library.spec.ts', path]);
    const plan = lanePlan({ ...args, releaseProfile: true, expeditedProfile: true });
    assert.equal(plan.coverage.lane, 'full', path);
    assert.match(plan.analysisReason, /Browser policy changed/);
    assert.equal(plan.coverage.omitted.length, 0);
  }
});

test('only complete canonical Next live type rewrites are accepted; other dirty inputs remain guarded', () => {
  const head = '/// <reference types="next" />\nimport "./.next/types/routes.d.ts";\nimport "./.next/types/root-params.d.ts";\n';
  const live = head.replaceAll('./.next/types/', './.next-live/types/');
  assert.equal(canonicalNextTypeRewrite(head, live), true);
  assert.equal(canonicalNextTypeRewrite(head, live.replaceAll('\n', '\r\n')), true);
  for (const current of [head, live.replace('.next-live/types/routes', '.next/types/routes'),
    `${live}import "./unexpected-types";\n`, live.replace('types/root-params', 'types/other'), `${live} `, null]) {
    assert.equal(canonicalNextTypeRewrite(head, current), false);
  }
  assert.equal(canonicalNextTypeRewrite(`${head}import "./.next/types/routes.d.ts";\n`, live), false);
  const paths = ['next-env.d.ts', 'data/quarantine.json', 'components/story/StoryMapView.tsx'];
  assert.deepEqual(unexpectedBrowserInputs(paths, () => head, () => live), paths.slice(1));
  assert.deepEqual(unexpectedBrowserInputs(paths, () => head, () => `${live}// unexpected\n`), paths);
});
function inventory(executed = false) {
  const suites = [];
  for (const file of specs) {
    const projects = file === 'layout-census-after.spec.ts' ? ['after-census'] : ['desktop', 'mobile'];
    const title = file === 'layout-census.spec.ts' ? '/story, dark theme' : file.replace('.spec.ts', '');
    suites.push({ title: file, column: 0, specs: [{ title, file, tests: projects.map(projectName => ({ projectName,
      ...(executed ? { expectedStatus: 'passed', status: 'expected', results: [{ duration: 10, status: 'passed', errors: [] }] } : {}) })) }] });
  }
  return { suites, errors: [] };
}
function input(changes = ['components/story/StoryMapView.tsx']) {
  return { metadata, baseline, changes: changes.map(path => ({ status: 'M', path })), specs: specs.map(file => `tests/browser/${file}`),
    relevant: new Set(), dependencies: { consumers: new Map(), unreadable: [], effects: new Set() }, inventory: inventory() };
}
function selectedReport(plan) {
  const lines = new Set(plan.coverage.selected.map(item => item.line));
  const result = inventory(true);
  for (const suite of result.suites) for (const spec of suite.specs) {
    spec.tests = spec.tests.filter(item => lines.has(`[${item.projectName}] › ${spec.file} › ${spec.title}`));
  }
  return result;
}

// The merge coordinator has only HEAD, so deleted-head PR recovery and
// source validation must use API records without local Git history.
function query(path) {
  const repo = { full_name: metadata.repository };
  if (path.includes('status=failure')) return { total_count: 0, workflow_runs: [] };
  if (path.includes('/git/commits/')) return { tree: { sha: baseline.tree } };
  if (path.endsWith('/actions/runs/10')) return { id: 10, status: 'completed', conclusion: 'success',
    event: 'pull_request', path: '.github/workflows/check.yml', created_at: '2026-12-19T02:00:00Z',
    head_sha: baseline.sourceCommit, repository: repo, head_repository: repo, pull_requests: [] };
  if (path.includes('/pulls?')) return [{ head: { repo, sha: baseline.sourceCommit }, base: { repo, ref: 'main' },
    merged_at: '2026-12-19T02:50:00Z', merge_commit_sha: baseline.commit }];
  if (path.endsWith('/artifacts/30')) return { id: 30, workflow_run: { id: 10 }, expired: false, name: 'checked-tree-' + baseline.tree };
  if (path.includes('/jobs?')) return { total_count: 1, jobs: [{ id: 20, run_id: 10, name: 'check',
    status: 'completed', conclusion: 'success', steps: [
      { name: 'Desktop and mobile browser regressions', status: 'completed', conclusion: 'success' },
    ] }] };
  assert.fail(path);
}

test('a nightly failure during a Check invalidates both targeted and no-impact completion', () => {
  const stale = path => path.includes('status=failure') ? { total_count: 1, workflow_runs: [{
    path: '.github/workflows/browser-audit.yml', head_branch: 'main', head_sha: baseline.commit,
    repository: { full_name: metadata.repository }, conclusion: 'failure', updated_at: '2026-12-19T03:55:00Z',
  }] } : query(path);
  for (const args of [input(), input(['scripts/imports/isolated.py'])]) {
    const plan = lanePlan(args);
    assert.throws(() => completeLane(plan, selectedReport(plan), { query: stale }), /no longer valid/);
    assert.throws(() => completeLane(plan, selectedReport(plan), { query: () => { throw Error('offline'); } }), /offline/);
  }
});

test('scoped lane executes core/family/census identities and records the full ancestor', () => {
  const plan = lanePlan(input());
  assert.equal(plan.coverage.lane, 'targeted');
  assert.equal(plan.comparisonBase, baseline.commit);
  assert.ok(plan.coverage.selected.some(item => item.file === 'layout-census.spec.ts'));
  assert.ok(plan.coverage.omitted.some(item => item.file === 'layout-census-after.spec.ts'));
  const completed = completeLane(plan, selectedReport(plan), { query });
  assert.equal(completed.coverage.counts.passed, completed.coverage.selected.length);
  assert.equal(completed.coverage.outcome, 'executed-contracts-satisfied');
});

test('large selections preserve exactly the affected cases when they exceed 1,200 tests', () => {
  const args = input();
  const story = args.inventory.suites.find(suite => suite.title === 'story-library.spec.ts');
  const specimen = story.specs[0];
  story.specs = Array.from({ length: 601 }, (_, index) => ({ ...specimen, title: `story case ${index}` }));
  const plan = lanePlan(args);
  assert.equal(plan.coverage.lane, 'targeted');
  assert.equal(plan.coverage.selected.filter(test => test.file === 'story-library.spec.ts').length, 1202);
  assert.ok(plan.coverage.omitted.some(test => test.file === 'other-feature.spec.ts'));
  assert.equal(plan.coverage.completionAudit, 'omitted-requires-full-census');
});

test('manual/unknown/shared policy and absent baselines retain complete execution', () => {
  for (const args of [{ ...input(), forceFull: true }, { ...input(), baseline: null }, input(['styles/core/shared.css']), input(['scripts/ci/browser-lane.mjs'])]) {
    const plan = lanePlan(args);
    assert.equal(plan.coverage.lane, 'full'); assert.equal(plan.coverage.omitted.length, 0);
    assert.equal(completeLane(plan, selectedReport(plan)).coverage.completionAudit, 'included');
  }
});

test('collection/missing/extra/failed execution cannot create a completed ledger', () => {
  const plan = lanePlan(input());
  const collection = selectedReport(plan);
  for (const suite of collection.suites) for (const spec of suite.specs) for (const item of spec.tests) delete item.results;
  assert.throws(() => completeLane(plan, collection), /execution|retry/i);
  const missing = selectedReport(plan);
  missing.suites.find(suite => suite.specs[0].tests.length).specs[0].tests.shift();
  assert.throws(() => completeLane(plan, missing), /identities/);
  assert.throws(() => completeLane(plan, inventory(true)), /identities/);
  const failed = selectedReport(plan);
  const first = failed.suites.find(suite => suite.specs[0].tests.length).specs[0].tests[0];
  first.status = 'unexpected'; first.results[0].status = 'failed';
  assert.throws(() => completeLane(plan, failed), /contract/);
});

test('no-impact tooling records zero executed tests and every explicit omission', () => {
  const plan = lanePlan(input(['scripts/imports/isolated.py']));
  assert.equal(plan.coverage.lane, 'none');
  const completed = completeLane(plan, undefined, { query });
  assert.equal(completed.coverage.outcome, 'no-browser-impact'); assert.equal(completed.coverage.selected.length, 0);
  assert.ok(completed.coverage.omitted.length > 0);
  assert.throws(() => completeLane({ ...plan, baseline: null }), /baseline/);
});

test('completion rejects a tampered plan inventory even when selected cases passed', () => {
  const plan = lanePlan(input());
  const tampered = structuredClone(plan); tampered.coverage.inventorySha256 = '0'.repeat(64);
  assert.throws(() => completeLane(tampered, selectedReport(plan)), /digest/);
  const full = { ...plan, coverage: coveragePlan({ lane: 'full', selected: [], omitted: [], domains: [], reason: 'full' }, inventory()) };
  assert.equal(completeLane(full, inventory(true)).coverage.omitted.length, 0);
});

test('a same-repository PR and an unvouched push to main are scoped; manual runs, forks and other pushes run everything', () => {
  const repository = 'arkpedia/arkpedia';
  assert.equal(laneScope({ event: 'pull_request', headRepository: repository, repository }), 'pull_request');
  assert.equal(laneScope({ event: 'push', ref: 'refs/heads/main', repository }), 'main');
  assert.equal(laneScope({ event: 'pull_request', headRepository: 'someone/arkpedia', repository }), null);
  assert.equal(laneScope({ event: 'push', ref: 'refs/heads/ci/faster-check', repository }), null);
  assert.equal(laneScope({ event: 'workflow_dispatch', ref: 'refs/heads/main', repository }), null);
  assert.equal(laneScope({ event: 'push', ref: 'refs/heads/main', repository: '' }), null);
});
