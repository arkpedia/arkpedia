#!/usr/bin/env node
// Execute the existing suites proportionally; only completed coverage can become evidence.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { browserPlan, dependencyIndex } from './browser-plan.mjs';
import { dataReaders, releaseBrowserPlan, specRoutes } from './release-browser-plan.mjs';
import { coveragePlan, executionEvidence } from './browser-coverage.mjs';
import { parseNameStatus, relevantFiles } from './browser-relevant.mjs';
import { fullBaselineAncestor, revalidateFullBaseline } from './browser-baseline.mjs';
import { BROWSER_POLICY, POLICY_FILES, policyFingerprint, validateBrowserEvidence } from './browser-evidence.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16_000_000 }).trim();
const api = path => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 16_000_000 }));
const read = path => { try { return fs.readFileSync(path, 'utf8'); } catch { return null; } };
const PLAN = '.cache/browser-plan.json', REPORT = '.cache/browser-results.json', EVIDENCE = '.cache/browser-evidence.json';

// Git's human-readable format quotes Unicode, tabs and newlines. Never
// classify those escape sequences as actual paths or trim filename spaces.
export function browserGitInputs(base, cwd = process.cwd()) {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  const raw = (...args) => decoder.decode(execFileSync('git', args, { cwd, maxBuffer: 16_000_000 }));
  return {
    changes: parseNameStatus(raw('diff', '--name-status', '-z', '-M', base, 'HEAD')),
    dirty: raw('diff', '--name-only', '-z', 'HEAD').split('\0').filter(Boolean),
    tracked: raw('ls-files', '-z').split('\0').filter(Boolean),
  };
}

/** Content lives outside Git now, but its validated hydrated JSON still supplies
 * real import edges. Missing files and generated executable code remain unknown. */
export function hydratedBrowserFiles(tracked, root = process.cwd()) {
  const files = new Set(tracked);
  const walk = folder => {
    const directory = path.join(root, folder);
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const file = `${folder}/${entry.name}`;
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile() && entry.name.endsWith('.json')) files.add(file);
    }
  };
  for (const folder of ['data', 'public']) walk(folder);
  return files;
}

/** The live-content build only redirects these generated type references. Any other edit stays dirty. */
export function canonicalNextTypeRewrite(head, working) {
  if (typeof head !== 'string' || typeof working !== 'string') return false;
  let expected = head.replaceAll('\r\n', '\n');
  const actual = working.replaceAll('\r\n', '\n');
  if (expected.includes('\r') || actual.includes('\r')) return false;
  for (const name of ['routes', 'root-params']) {
    const from = `import "./.next/types/${name}.d.ts";`;
    if (expected.split(from).length !== 2) return false;
    expected = expected.replace(from, `import "./.next-live/types/${name}.d.ts";`);
  }
  return actual === expected;
}

export function unexpectedBrowserInputs(paths, readHead, readWorking) {
  return paths.filter(path => path !== 'next-env.d.ts' || !canonicalNextTypeRewrite(readHead(path), readWorking(path)));
}

export function currentPolicy() {
  return policyFingerprint(Object.fromEntries(POLICY_FILES.map(path => [path, git('rev-parse', `HEAD:${path}`)])));
}

/**
 * Which Checks may run less than the full browser suite: a same-repository PR, and a push to
 * main that no PR Check vouched for (main moved under the PR between its Check and its merge,
 * so the merged tree is new). Both are measured from the newest full-browser ancestor; main's
 * first parent is the main it was merged onto, as a PR merge result's is. A manual run, a
 * fork's PR and any other push keep the full suite.
 */
export function laneScope({ event, ref, headRepository, repository }) {
  if (!repository) return null;
  if (event === 'pull_request') return headRepository === repository ? 'pull_request' : null;
  return event === 'push' && ref === 'refs/heads/main' ? 'main' : null;
}

export function lanePlan({ metadata, baseline, changes, specs, relevant, dependencies, routes, readers,
  read, readAtBaseline, inventory, forceFull = false, releaseProfile = false }) {
  const policyChange = changes.find(change => POLICY_FILES.includes(change.path));
  const inputs = { changes, specs, relevant, dependencies, routes, readers, read, readAtBaseline, baselineVerified: !!baseline };
  let plan = browserPlan({ ...inputs, forceFull: forceFull || !!policyChange });
  if (policyChange) plan.reason = 'Browser policy changed: ' + policyChange.path;
  else if (releaseProfile && !forceFull && baseline) plan = releaseBrowserPlan(plan, inputs);
  const coverage = coveragePlan(plan, inventory);
  return { schema: 1, policy: BROWSER_POLICY, ...metadata, baseline, comparisonBase: baseline?.commit ?? null,
    analysisReason: coverage.reason, coverage };
}

export function completeLane(plan, report, { query = api } = {}) {
  const coverage = plan.coverage.lane === 'none' ? {
    policy: plan.coverage.policy, inventorySha256: plan.coverage.inventorySha256, lane: 'none', outcome: 'no-browser-impact',
    counts: { passed: 0, skipped: 0, expectedFailed: 0 }, caseMilliseconds: 0, reusableCheckProof: false,
    selected: plan.coverage.selected, omitted: plan.coverage.omitted, completionAudit: plan.coverage.completionAudit,
  } : executionEvidence(plan.coverage, report);
  const record = validateBrowserEvidence({ ...plan, coverage }, { tree: plan.tree, policySha256: plan.policySha256,
    repository: plan.repository, baseRef: plan.baseRef, runId: plan.runId });
  // An audit may have failed while the selected shards were running.
  if (coverage.lane !== 'full' && !revalidateFullBaseline(record.baseline, { query })) {
    throw Error('Full browser baseline is no longer valid. Rerun all Check jobs to replan coverage.');
  }
  return record;
}

function plan(fullAudit) {
  const event = process.env.GITHUB_EVENT_NAME;
  const repository = process.env.GITHUB_REPOSITORY;
  const baseRef = event === 'pull_request' ? process.env.GITHUB_BASE_REF : process.env.GITHUB_REF_NAME;
  const metadata = { commit: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}'), repository, baseRef,
    runId: Number(process.env.GITHUB_RUN_ID), policySha256: currentPolicy() };
  if (!repository || !baseRef || !Number.isSafeInteger(metadata.runId) || metadata.runId < 1) throw new Error('Missing trusted workflow identity');
  let baseline = null, changes = [], tracked = [], forceFull = true, fallbackReason;
  const scope = fullAudit ? null : laneScope({ event, ref: process.env.GITHUB_REF, headRepository: process.env.BROWSER_HEAD_REPOSITORY, repository });
  const mainPush = scope === 'main', scoped = scope !== null;
  if (scoped) {
    try {
      const base = git('cat-file', '-p', 'HEAD').match(/^parent ([a-f0-9]{40})$/m)?.[1];
      if (!base) throw new Error(mainPush ? 'Missing main parent' : 'Missing PR merge parent');
      git('fetch', '--no-tags', '--quiet', '--depth=250', 'origin', base);
      const ancestors = git('log', '--first-parent', '--max-count=200', '--format=%H %T', base)
        .split('\n').map(line => { const [commit, tree] = line.split(' '); return { commit, tree }; });
      baseline = fullBaselineAncestor(ancestors, repository, baseRef, { query: api });
      if (!baseline) throw new Error('No trusted full-browser ancestor in bounded history');
      // Include all changes since the full baseline, including earlier targeted merges.
      const inputs = browserGitInputs(baseline.commit);
      changes = inputs.changes;
      tracked = inputs.tracked;
      const { dirty } = inputs;
      const unexpected = unexpectedBrowserInputs(dirty,
        path => execFileSync('git', ['show', `HEAD:${path}`], { encoding: 'utf8' }), read);
      if (unexpected.length) throw new Error(`Uncommitted generated inputs require full coverage: ${unexpected.slice(0, 5).join(', ')}`);
      if (dirty.length) console.error('Verified canonical Next live-build type references; no other generated input changed.');
      forceFull = false;
    } catch (error) { fallbackReason = error.message; }
  } else fallbackReason = fullAudit ? 'Exhaustive browser audit' : 'Manual, branch push, fork or unknown context requires full coverage';
  const inventory = JSON.parse(execFileSync(process.execPath, ['node_modules/playwright/cli.js', 'test', '--list', '--reporter=json'],
    { encoding: 'utf8', maxBuffer: 16_000_000 }));
  const files = forceFull ? [] : hydratedBrowserFiles(tracked);
  const specs = [...files].filter(path => /^tests\/browser\/.*\.spec\.ts$/.test(path));
  const readAtBaseline = file => {
    if (!baseline) return null;
    try {
      return execFileSync('git', ['cat-file', 'blob', `${baseline.commit}:${file}`],
        { encoding: 'utf8', maxBuffer: 16_000_000, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch { return null; }
  };
  // Full runs (including nightly audits) need the entire inventory, not a dependency scan.
  const impact = forceFull || changes.some(change => POLICY_FILES.includes(change.path)) ? {} : {
    relevant: relevantFiles(files, read), dependencies: dependencyIndex(files, read), routes: specRoutes(specs, read),
    readers: file => dataReaders(file, files, read), read, readAtBaseline,
  };
  const result = lanePlan({ metadata, baseline, changes, specs, inventory, forceFull, releaseProfile: scoped, ...impact });
  if (fallbackReason) result.analysisReason = fallbackReason;
  fs.mkdirSync('.cache', { recursive: true });
  fs.writeFileSync(PLAN, JSON.stringify(result, null, 2));
  fs.writeFileSync('.cache/browser-test-list.txt', result.coverage.testList);
  console.error(`Browser lane ${result.coverage.lane}: ${result.analysisReason}; ${result.coverage.selected.length} selected, ${result.coverage.omitted.length} omitted.`);
  console.log(`lane=${result.coverage.lane}`);
}

function complete() {
  const input = JSON.parse(fs.readFileSync(PLAN, 'utf8'));
  if (input.tree !== git('rev-parse', 'HEAD^{tree}') || input.commit !== git('rev-parse', 'HEAD')
    || input.policySha256 !== currentPolicy() || input.runId !== Number(process.env.GITHUB_RUN_ID)
    || input.repository !== process.env.GITHUB_REPOSITORY) throw new Error('Browser plan identity changed');
  const record = completeLane(input, input.coverage.lane === 'none' ? undefined : JSON.parse(fs.readFileSync(REPORT, 'utf8')));
  fs.writeFileSync(EVIDENCE, JSON.stringify(record, null, 2));
  console.log(`Validated ${record.coverage.lane} browser evidence: ${record.coverage.selected.length} executed identities; ${record.coverage.omitted.length} explicitly omitted.`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
    `\n### Browser coverage\n\nLane: **${record.coverage.lane}**. ${record.analysisReason}\n\nSelected: ${record.coverage.selected.length}; omitted: ${record.coverage.omitted.length}. `
    + `Passed: ${record.coverage.counts.passed}; intentional skips: ${record.coverage.counts.skipped}; expected failures: ${record.coverage.counts.expectedFailed}.\n\n`
    + `Full baseline: ${record.baseline ? `${record.baseline.commit} (run ${record.baseline.runId})` : 'not required for a full run'}.\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv[2] === 'plan') plan(process.argv[3] === '--full');
    else if (process.argv[2] === 'complete') complete();
    else throw new Error('Use plan or complete');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
