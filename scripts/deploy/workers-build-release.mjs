#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { approvePilotRelease } from './pilot-release-gate.mjs';
import { publishPilotRelease } from './pilot-release.mjs';
import { createPilotProvider, PILOT, readPilotIdentity } from './pilot-release-provider.mjs';
import { readPilotConfig, readPilotBuild } from './cloudflare-pilot.mjs';
import { readContentReaders } from './deploy-targets.mjs';
import { codeFingerprint, uncommittedChanges } from '../content/code-fingerprint.mjs';
import { uploadAppReview } from './app-review-upload.mjs';

const REPOSITORY = 'arkpedia/arkpedia';
// The clean replacement, not the private archive retaining the old PR objects.
const REPOSITORY_ID = 1455377998;
const requireValue = (value, message) => { if (!value) throw new Error(`Workers build release refused: ${message}`); };

export function workersBuildSource(environment, head) {
  requireValue(environment.WORKERS_CI === '1' && environment.CI === 'true'
    && environment.WORKERS_CI_BRANCH === 'main'
    && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(environment.WORKERS_CI_BUILD_UUID ?? ''),
  'only a main Cloudflare Workers Build may publish production');
  requireValue(environment.ARKPEDIA_DEPLOYMENT_OWNER === 'cloudflare-builds', 'Cloudflare deployment ownership is not enabled');
  const source = environment.WORKERS_CI_COMMIT_SHA;
  requireValue(/^[a-f0-9]{40}$/.test(source ?? '') && head === source, 'checkout differs from Cloudflare source');
  return source;
}

export function githubReader({ request = fetch, token = process.env.GH_TOKEN } = {}) {
  return async path => {
    requireValue(path.startsWith(`repos/${REPOSITORY}/`) || path === `repos/${REPOSITORY}`, 'unexpected GitHub resource');
    const response = await request(`https://api.github.com/${path}`, {
      headers: { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28',
        'user-agent': 'arkpedia-workers-build', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      redirect: 'error', signal: AbortSignal.timeout(30_000),
    });
    requireValue(response.ok, `GitHub verification returned HTTP ${response.status}`);
    return response.json();
  };
}

const mainCheckRun = async (source, github) =>
  (await github(`repos/${REPOSITORY}/actions/workflows/check.yml/runs?event=push&branch=main&head_sha=${source}&per_page=1`)).workflow_runs?.[0];

/**
 * A docs-only push skips Check (config/docs-only-paths.json) but still starts a Workers
 * Build, which has no Check to wait for. The code fingerprint leaves docs out, so when
 * production already serves this build's fingerprint there is nothing to release. Null means
 * the normal release path decides: the commit has a Check, or it carries code production does
 * not serve (docs merged on top of an unpublished release), which no Check here covers.
 */
export async function alreadyServedBuild({ source, build, github, identity = readPilotIdentity }) {
  if (await mainCheckRun(source, github)) return null;
  const live = await identity().catch(() => null);
  if (live?.codeFingerprint !== build.codeFingerprint) return null;
  return { action: 'unchanged', source, fingerprint: build.codeFingerprint, servedSource: live.commit };
}

export async function checkedWorkersBuild(source, github) {
  requireValue(/^[a-f0-9]{40}$/.test(source ?? ''), 'invalid source');
  const repository = await github(`repos/${REPOSITORY}`);
  requireValue(repository.id === REPOSITORY_ID && repository.full_name === REPOSITORY
    && repository.default_branch === 'main', 'canonical repository is not the clean replacement');
  const run = await mainCheckRun(source, github);
  requireValue(Number.isSafeInteger(run?.id) && run.id > 0 && run.head_sha === source,
    'no main Check for this source; retry the Cloudflare build after Check succeeds');
  // A newer pending/failed rerun must not fall back to an older green run.
  return approvePilotRelease({ repository: REPOSITORY, runId: run.id, source, github });
}

const WAITABLE_CHECK_ERRORS = new Set([
  'Pilot release refused: Check is not successful and complete',
  'Workers build release refused: no main Check for this source; retry the Cloudflare build after Check succeeds',
]);

export async function waitForCheckedWorkersBuild(
  source,
  github,
  { waitMs = 0, pollMs = 15_000, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), now = () => Date.now() } = {},
) {
  const deadline = now() + waitMs;
  let lastError;
  for (;;) {
    try {
      return await checkedWorkersBuild(source, github);
    } catch (error) {
      lastError = error;
      if (!(waitMs > 0) || !WAITABLE_CHECK_ERRORS.has(error?.message) || now() >= deadline) throw error;
      const main = await github(`repos/${REPOSITORY}/branches/main`).catch(() => null);
      if (main?.commit?.sha && main.commit.sha !== source) throw error;
      const runs = await github(`repos/${REPOSITORY}/actions/workflows/check.yml/runs?event=push&branch=main&head_sha=${source}&per_page=1`).catch(() => null);
      const summary = runs?.workflow_runs?.[0];
      const run = summary?.id ? await github(`repos/${REPOSITORY}/actions/runs/${summary.id}`).catch(() => summary) : null;
      if (run?.status === 'completed') {
        if (run.conclusion === 'success') return checkedWorkersBuild(source, github);
        throw error;
      }
      const delay = Math.min(pollMs, Math.max(0, deadline - now()));
      if (delay <= 0) throw lastError;
      await sleep(delay);
    }
  }
}

export async function deployWorkersBuild({ source, build, github, provider, sleep, checkWaitMs = 0, checkPollMs = 15_000 }) {
  const checked = await waitForCheckedWorkersBuild(source, github, { waitMs: checkWaitMs, pollMs: checkPollMs, ...(sleep ? { sleep } : {}) });
  return publishPilotRelease({ source, checkRun: checked.checkRun, build, provider, sleep,
    approve: async () => {
      const current = await checkedWorkersBuild(source, github);
      requireValue(current.checkRun === checked.checkRun, 'Check changed during release');
    } });
}

export async function stageWorkersBuild({ source, build, github, provider, review = uploadAppReview, sleep, checkWaitMs = 0, checkPollMs = 15_000 }) {
  const { checkRun } = await waitForCheckedWorkersBuild(source, github, { waitMs: checkWaitMs, pollMs: checkPollMs, ...(sleep ? { sleep } : {}) });
  const previous = provider.observe();
  await provider.health(previous);
  const reviewOrigin = await review(source);
  const current = await checkedWorkersBuild(source, github);
  requireValue(current.checkRun === checkRun, 'Check changed during staging');
  const owner = { source, fingerprint: build.codeFingerprint, checkRun, previousVersion: previous.id, reviewOrigin };
  const version = await provider.stage(owner);
  return { action: 'staged', ...owner, version: version.id };
}

async function main() {
  const source = workersBuildSource(process.env, execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim());
  requireValue(uncommittedChanges().length === 0, 'checkout changed after the build');
  readPilotConfig();
  requireValue(readContentReaders().some(reader => reader.url === PILOT.origin && reader.branch === 'main' && reader.live),
    'production is not registered as a main content reader');
  const build = readPilotBuild(source, codeFingerprint(source));
  execFileSync(process.execPath, ['scripts/deploy/check-public-assets-ready.mjs'], { stdio: 'inherit' });
  const github = githubReader();
  const release = process.env.ARKPEDIA_APP_RELEASE_MODE === 'staged' ? stageWorkersBuild : deployWorkersBuild;
  const result = await alreadyServedBuild({ source, build, github })
    ?? await release({ source, build, github, provider: createPilotProvider(), checkWaitMs: 12 * 60_000, checkPollMs: 15_000 });
  mkdirSync('.cache', { recursive: true });
  writeFileSync('.cache/workers-build-release.json', JSON.stringify({ ...result, cloudflareBuild: process.env.WORKERS_CI_BUILD_UUID }, null, 2) + '\n');
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(JSON.stringify({ action: 'failed', reason: error.message, ...(error.recovery ? { recovery: error.recovery } : {}) }));
    process.exitCode = 1;
  });
}
