import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  isRunCommit, STORY_MAP_RUN_TITLE, storyMapPhase, storyMapPhaseMoving,
  type ImportRun, type ImportsHead,
} from '../../lib/dashboard/storyMapRefresh';
import {
  startStoryMapCompile, startStoryMapRefresh, storyMapGitHub, storyMapRefreshStatus, StoryMapRefreshError,
  type SiteFacts,
} from '../../lib/dashboard/storyMapRefreshServer';

const now = Date.parse('2026-12-07T12:00:00Z');
const run = (extra: Partial<ImportRun> = {}): ImportRun => ({
  id: 7, title: STORY_MAP_RUN_TITLE, status: 'completed', conclusion: 'success', url: 'https://github.com/arkpedia/arkpedia-data/actions/runs/7',
  createdAt: '2026-12-07T11:00:00Z', updatedAt: '2026-12-07T11:06:00Z', startedAt: '2026-12-07T11:00:10Z', ...extra,
});
const compileRun = (extra: Partial<ImportRun> = {}): ImportRun => ({
  id: 42, title: 'Prepare content release', status: 'in_progress', conclusion: null,
  url: 'https://github.com/arkpedia/arkpedia/actions/runs/42',
  createdAt: '2026-12-07T11:10:00Z', updatedAt: '2026-12-07T11:15:00Z', startedAt: '2026-12-07T11:10:05Z', ...extra,
});
const ours: ImportsHead = { sha: 'a'.repeat(40), message: 'Import game records (2026-12-07, patch)\n\nStages: story-map', committedAt: '2026-12-07T11:05:00Z' };

test('the phase follows the run from GitHub through compile to the Story page', () => {
  const facts = { configured: true, now, head: ours };
  assert.equal(storyMapPhase({ ...facts, configured: false, run: run() }), 'unconfigured');
  assert.equal(storyMapPhase({ ...facts, run: null }), 'idle');
  assert.equal(storyMapPhase({ ...facts, run: run({ status: 'queued', conclusion: null }) }), 'queued');
  assert.equal(storyMapPhase({ ...facts, run: run({ status: 'in_progress', conclusion: null }) }), 'importing');
  assert.equal(storyMapPhase({ ...facts, run: run({ conclusion: 'failure' }) }), 'import-failed');
  assert.equal(storyMapPhase({ ...facts, run: run({ conclusion: 'cancelled' }) }), 'import-failed');
  // Import succeeded on imports branch, no compile started yet -> waiting-compile.
  assert.equal(storyMapPhase({ ...facts, run: run(), includesHead: false }), 'waiting-compile');
  // An active prepare-content.yml run -> compiling.
  assert.equal(storyMapPhase({ ...facts, run: run(), includesHead: false, compileRun: compileRun({ status: 'queued' }) }), 'compiling');
  assert.equal(storyMapPhase({ ...facts, run: run(), includesHead: false, compileRun: compileRun({ status: 'in_progress' }) }), 'compiling');
  // A failed compile started after head.committedAt -> compile-failed.
  assert.equal(storyMapPhase({ ...facts, run: run(), includesHead: false, compileRun: compileRun({ status: 'completed', conclusion: 'failure' }) }), 'compile-failed');
  // A failed compile from before head.committedAt does not taint the new import -> waiting-compile.
  assert.equal(storyMapPhase({
    ...facts, run: run(), includesHead: false,
    compileRun: compileRun({ status: 'completed', conclusion: 'failure', createdAt: '2026-12-07T10:00:00Z', startedAt: '2026-12-07T10:00:05Z' }),
  }), 'waiting-compile');
  // A manual compile started when no recent import exists still surfaces as compiling.
  assert.equal(storyMapPhase({ ...facts, run: null, compileRun: compileRun({ status: 'in_progress' }) }), 'compiling');
  assert.equal(storyMapPhase({ ...facts, now: now + 2 * 86_400_000, run: run(), compileRun: compileRun({ status: 'queued' }) }), 'compiling');
  // Published and live once the release includes the import commit.
  assert.equal(storyMapPhase({ ...facts, run: run(), includesHead: true, published: 'r2', storyServed: 'r1' }), 'published');
  assert.equal(storyMapPhase({ ...facts, run: run(), includesHead: true, published: 'r2', storyServed: 'r2' }), 'live');
  // A day later the run is history.
  assert.equal(storyMapPhase({ ...facts, now: now + 2 * 86_400_000, run: run() }), 'idle');

  assert.equal(storyMapPhaseMoving('waiting-compile'), true);
  assert.equal(storyMapPhaseMoving('compiling'), true);
  assert.equal(storyMapPhaseMoving('compile-failed'), false);
});

test('a run that changed nothing, or whose commit a later import replaced, reads as unchanged', () => {
  const facts = { configured: true, now, run: run(), includesHead: true };
  assert.equal(storyMapPhase({ ...facts, head: { ...ours, message: 'Import game records (2026-12-06)' } }), 'unchanged');
  assert.equal(storyMapPhase({ ...facts, head: null }), 'unchanged');
  // An older stage-only commit (yesterday's refresh) is not this run's.
  assert.equal(isRunCommit({ ...ours, committedAt: '2026-12-06T11:05:00Z' }, run()), false);
  assert.equal(isRunCommit({ ...ours, message: 'Import game records (2026-12-07, patch)\n\nStages: catalogue' }, run()), false);
  assert.equal(isRunCommit(ours, run()), true);
});

type Call = { url: string; method: string; body?: string; auth: string };
function fakeGitHub(responses: Record<string, unknown>, calls: Call[] = []) {
  const request = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = init?.headers as Record<string, string>;
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body as string | undefined, auth: headers.authorization });
    const key = Object.keys(responses).find(path => url.includes(path));
    if (!key) return new Response('', { status: 404 });
    const value = responses[key];
    return typeof value === 'number' ? new Response(null, { status: value }) : Response.json(value);
  }) as typeof fetch;
  return { github: storyMapGitHub('token-x', request), calls };
}
const rawRun = (extra: Record<string, unknown> = {}) => ({
  id: 7, display_title: STORY_MAP_RUN_TITLE, event: 'workflow_dispatch', status: 'completed', conclusion: 'success',
  html_url: 'https://github.com/arkpedia/arkpedia-data/actions/runs/7', created_at: '2026-12-07T11:00:00Z',
  updated_at: '2026-12-07T11:06:00Z', run_started_at: '2026-12-07T11:00:10Z', ...extra,
});
const rawCompileRun = (extra: Record<string, unknown> = {}) => ({
  id: 42, display_title: 'Prepare content release', event: 'workflow_dispatch', status: 'completed', conclusion: 'success',
  html_url: 'https://github.com/arkpedia/arkpedia/actions/runs/42', created_at: '2026-12-07T11:10:00Z',
  updated_at: '2026-12-07T11:30:00Z', run_started_at: '2026-12-07T11:10:05Z', ...extra,
});
const site = (release: string, served: string, revision = 'b'.repeat(40)): SiteFacts => ({
  pointer: async () => ({ release, revision }), storyServed: async () => served,
});

test('the status reads the run, the compile run, the imports head and the published release', async () => {
  const { github, calls } = fakeGitHub({
    'actions/workflows/import.yml/runs': { workflow_runs: [rawRun({ id: 9, display_title: 'Import game records', event: 'schedule', status: 'in_progress', conclusion: null }), rawRun()] },
    'actions/workflows/prepare-content.yml/runs': { workflow_runs: [rawCompileRun()] },
    'branches/imports': { commit: { sha: ours.sha, commit: { message: ours.message, committer: { date: ours.committedAt } } } },
    [`compare/${ours.sha}...${'b'.repeat(40)}`]: { status: 'ahead' },
  });
  const status = await storyMapRefreshStatus(github, site('r2', 'r2'), now);
  assert.equal(status.phase, 'live');
  assert.equal(status.compileConfigured, true);
  assert.equal(status.run?.id, 7);
  assert.equal(status.compileRun?.id, 42);
  assert.equal(status.busy?.id, 9, 'the nightly running now is reported, so the button waits');
  assert.ok(calls.every(call =>
    (call.url.startsWith('https://api.github.com/repos/arkpedia/arkpedia-data/')
      || call.url.startsWith('https://api.github.com/repos/arkpedia/arkpedia/'))
    && call.auth === 'Bearer token-x'));
  assert.equal((await storyMapRefreshStatus(github, site('r2', 'r1'), now)).phase, 'published');
});

test('status degrades gracefully when arkpedia/arkpedia returns 403 or 404', async () => {
  for (const code of [403, 404]) {
    const { github } = fakeGitHub({
      'actions/workflows/import.yml/runs': { workflow_runs: [rawRun()] },
      'actions/workflows/prepare-content.yml/runs': code,
      'branches/imports': { commit: { sha: ours.sha, commit: { message: ours.message, committer: { date: ours.committedAt } } } },
      [`compare/${ours.sha}...${'b'.repeat(40)}`]: { status: 'behind' },
    });
    const status = await storyMapRefreshStatus(github, site('r1', 'r1'), now);
    assert.equal(status.configured, true);
    assert.equal(status.compileConfigured, false);
    assert.equal(status.compileRun, null);
    assert.equal(status.phase, 'waiting-compile');
  }
});

test('status distinguishes waiting-compile, compiling, and compile-failed from prepare-content.yml runs', async () => {
  const baseResponses = {
    'actions/workflows/import.yml/runs': { workflow_runs: [rawRun()] },
    'branches/imports': { commit: { sha: ours.sha, commit: { message: ours.message, committer: { date: ours.committedAt } } } },
    [`compare/${ours.sha}...${'b'.repeat(40)}`]: { status: 'behind' },
  };
  const waiting = fakeGitHub({ ...baseResponses, 'actions/workflows/prepare-content.yml/runs': { workflow_runs: [] } });
  const waitingStatus = await storyMapRefreshStatus(waiting.github, site('r1', 'r1'), now);
  assert.equal(waitingStatus.phase, 'waiting-compile');
  assert.equal(waitingStatus.compileRun, null);

  const running = fakeGitHub({
    ...baseResponses,
    'actions/workflows/prepare-content.yml/runs': { workflow_runs: [rawCompileRun({ status: 'in_progress', conclusion: null })] },
  });
  const runningStatus = await storyMapRefreshStatus(running.github, site('r1', 'r1'), now);
  assert.equal(runningStatus.phase, 'compiling');
  assert.equal(runningStatus.compileRun?.id, 42);

  const failed = fakeGitHub({
    ...baseResponses,
    'actions/workflows/prepare-content.yml/runs': { workflow_runs: [rawCompileRun({ status: 'completed', conclusion: 'failure' })] },
  });
  const failedStatus = await storyMapRefreshStatus(failed.github, site('r1', 'r1'), now);
  assert.equal(failedStatus.phase, 'compile-failed');
  assert.equal(failedStatus.compileRun?.id, 42);
});

test('without a token GitHub is never asked', async () => {
  const status = await storyMapRefreshStatus(null, site('r2', 'r2'), now);
  assert.deepEqual([status.configured, status.compileConfigured, status.phase, status.compileRun], [false, false, 'unconfigured', null]);
});

test('a refresh starts only when no import is queued or running, with fixed inputs', async () => {
  const busy = fakeGitHub({ 'actions/workflows/import.yml/runs': { workflow_runs: [rawRun({ status: 'queued', conclusion: null, display_title: 'Import game records', event: 'schedule' })] } });
  await assert.rejects(startStoryMapRefresh(busy.github), (error: unknown) => error instanceof StoryMapRefreshError && error.status === 409 && /Another import/.test(error.message));
  assert.ok(!busy.calls.some(call => call.method === 'POST'));

  const idle = fakeGitHub({ 'actions/workflows/import.yml/runs': { workflow_runs: [rawRun()] }, 'actions/workflows/import.yml/dispatches': 204 });
  await startStoryMapRefresh(idle.github);
  const post = idle.calls.find(call => call.method === 'POST');
  assert.equal(post?.url, 'https://api.github.com/repos/arkpedia/arkpedia-data/actions/workflows/import.yml/dispatches');
  assert.deepEqual(JSON.parse(post?.body ?? '{}'), { ref: 'main', inputs: { stages: 'story-map' } });
});

test('manual compile dispatches prepare-content.yml with fixed inputs and refuses when import or compile is active', async () => {
  const importBusy = fakeGitHub({
    'actions/workflows/import.yml/runs': { workflow_runs: [rawRun({ status: 'in_progress', conclusion: null })] },
    'actions/workflows/prepare-content.yml/runs': { workflow_runs: [] },
  });
  await assert.rejects(startStoryMapCompile(importBusy.github), (error: unknown) => error instanceof StoryMapRefreshError && error.status === 409 && /import/i.test(error.message));
  assert.ok(!importBusy.calls.some(call => call.method === 'POST'));

  const compileBusy = fakeGitHub({
    'actions/workflows/import.yml/runs': { workflow_runs: [rawRun()] },
    'actions/workflows/prepare-content.yml/runs': { workflow_runs: [rawCompileRun({ status: 'queued', conclusion: null })] },
  });
  await assert.rejects(startStoryMapCompile(compileBusy.github), (error: unknown) => error instanceof StoryMapRefreshError && error.status === 409 && /compile/i.test(error.message));
  assert.ok(!compileBusy.calls.some(call => call.method === 'POST'));

  const noAccess = fakeGitHub({
    'actions/workflows/import.yml/runs': { workflow_runs: [rawRun()] },
    'actions/workflows/prepare-content.yml/runs': 403,
  });
  await assert.rejects(startStoryMapCompile(noAccess.github), (error: unknown) => error instanceof StoryMapRefreshError && error.status === 403);
  assert.ok(!noAccess.calls.some(call => call.method === 'POST'));

  const idle = fakeGitHub({
    'actions/workflows/import.yml/runs': { workflow_runs: [rawRun()] },
    'actions/workflows/prepare-content.yml/runs': { workflow_runs: [rawCompileRun()] },
    'actions/workflows/prepare-content.yml/dispatches': 204,
  });
  await startStoryMapCompile(idle.github);
  const post = idle.calls.find(call => call.method === 'POST');
  assert.equal(post?.url, 'https://api.github.com/repos/arkpedia/arkpedia/actions/workflows/prepare-content.yml/dispatches');
  assert.deepEqual(JSON.parse(post?.body ?? '{}'), {
    ref: 'main',
    inputs: { data_ref: 'imports', merge_main: 'true', refresh_upstream: 'true' },
  });
});

test('the run name the tab looks for is the one import.yml gives a story-map run', () => {
  // arkpedia-data's import.yml: run-name "Import stages: {0}" with the stages input.
  assert.equal(STORY_MAP_RUN_TITLE, 'Import stages: story-map');
  const source = fs.readFileSync('lib/dashboard/storyMapRefresh.ts', 'utf8');
  assert.match(source, /STORY_MAP_STAGES = 'story-map'/);
});
