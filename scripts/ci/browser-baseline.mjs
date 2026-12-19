// Trusted full execution lookup. A green workflow alone may be draft or partial.
import { execFileSync } from 'node:child_process';
import { fullBrowserBaseline } from './full-browser-baseline.mjs';
import { ARTIFACT_PREFIX } from './browser-evidence.mjs';
const api = path => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', maxBuffer: 16_000_000 }));
const treeOf = commit => execFileSync('git', ['rev-parse', `${commit}^{tree}`], { encoding: 'utf8' }).trim();

// Runs are ordered by creation, but rerunning an older audit can move its
// failure past a newer Check. The replacement must cover the failed branch
// revision and start after every visible failure, including those reruns.
export function afterLastAuditFailure(repository, baseRef, query = api) {
  const { workflow_runs: runs, total_count: count } = query(
    `repos/${repository}/actions/workflows/browser-audit.yml/runs?branch=${encodeURIComponent(baseRef)}&status=failure&per_page=100`);
  if (!Number.isSafeInteger(count) || count < 0 || !Array.isArray(runs) || runs.length !== Math.min(count, 100)) {
    throw Error('Missing failed browser audit inventory');
  }
  if (!runs.length) return () => true;
  let cutoff = 0;
  for (const failed of runs) {
    const finished = Date.parse(failed.updated_at);
    if (failed.path !== '.github/workflows/browser-audit.yml' || failed.head_branch !== baseRef
      || failed.repository?.full_name !== repository || failed.conclusion !== 'failure'
      || !/^[a-f0-9]{40}$/.test(failed.head_sha) || !Number.isFinite(finished)) throw Error('Invalid failed browser audit');
    cutoff = Math.max(cutoff, finished);
  }
  // GitHub permits reruns for 30 days. Allow another day for execution.
  // Older failures outside this page cannot invalidate newer proof forever.
  if (count > runs.length) {
    const oldest = Date.parse(runs.at(-1).created_at);
    if (!Number.isFinite(oldest)) throw Error('Incomplete failed browser audit history');
    cutoff = Math.max(cutoff, oldest + 31 * 86400_000);
  }
  const failedSource = runs[0].head_sha;
  return (run, commit = run.head_sha) => {
    if (!(Date.parse(run.run_started_at ?? run.created_at) > cutoff) || !/^[a-f0-9]{40}$/.test(commit)) return false;
    if (commit === failedSource) return true;
    const comparison = query(`repos/${repository}/compare/${failedSource}...${commit}`);
    return ['ahead', 'identical'].includes(comparison.status) && comparison.merge_base_commit?.sha === failedSource;
  };
}

// A skipped workflow has no full browser proof and cannot refresh this window.
export function recentlyAudited(commit, repository, baseRef, { query = api, treeOf: readTree = treeOf, now = Date.now() } = {}) {
  const current = afterLastAuditFailure(repository, baseRef, query);
  const { workflow_runs: runs } = query(`repos/${repository}/actions/workflows/browser-audit.yml/runs?head_sha=${commit}&status=success&per_page=10`);
  const tree = readTree(commit);
  return runs.some(run => run.path === '.github/workflows/browser-audit.yml' && run.head_sha === commit
    && Date.parse(run.created_at) >= now - 6 * 86400_000 && current(run)
    && fullRunProof({ run, repository, baseRef, commit, tree, query, allowAudit: true }));
}

export function hydrateProofPullRequest(run, { repository, baseRef, tree, query = api }) {
  // GitHub may clear this association after the merged head branch is deleted.
  if (run.event === 'pull_request' && Array.isArray(run.pull_requests) && !run.pull_requests.length) {
    if (!/^[a-f0-9]{40}$/.test(run.head_sha ?? '')) return null;
    const associated = query(`repos/${repository}/commits/${run.head_sha}/pulls?per_page=100`);
    if (!Array.isArray(associated) || associated.length >= 100) return null;
    const matches = [];
    for (const pr of associated) {
      if (pr.head?.repo?.full_name !== repository || !/^[a-f0-9]{40}$/.test(pr.head.sha ?? '')
        || pr.base?.repo?.full_name !== repository || pr.base.ref !== baseRef || !pr.merged_at
        || !/^[a-f0-9]{40}$/.test(pr.merge_commit_sha ?? '')) continue;
      if (pr.head.sha !== run.head_sha) {
        // A history-only update can change the head SHA while preserving the tested
        // tree. Require the old head in that history, plus the actual merged tree.
        const comparison = query(`repos/${repository}/compare/${run.head_sha}...${pr.head.sha}`);
        if (!['ahead', 'identical'].includes(comparison.status) || comparison.merge_base_commit?.sha !== run.head_sha) continue;
      }
      if (query(`repos/${repository}/git/commits/${pr.merge_commit_sha}`).tree?.sha === tree) matches.push(pr);
    }
    if (matches.length !== 1) return null;
    return { ...run, pull_requests: matches };
  }
  return run;
}

export function fullRunProof({ run, artifact, repository, baseRef, commit, tree, query = api, jobsCache = new Map(), allowAudit = false }) {
  if (!run?.id || run.status !== 'completed' || run.conclusion !== 'success' || (run.path !== '.github/workflows/check.yml' && !(allowAudit && run.path === '.github/workflows/browser-audit.yml'))
    || run.repository?.full_name !== repository || run.head_repository?.full_name !== repository
    || run.event === 'pull_request' && !artifact) return null;
  const record = hydrateProofPullRequest(run, { repository, baseRef, tree, query });
  if (!record) return null;
  if (!jobsCache.has(run.id)) {
    const response = query(`repos/${repository}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`);
    jobsCache.set(run.id, Array.isArray(response.jobs) && response.total_count === response.jobs.length ? response.jobs : []);
  }
  return fullBrowserBaseline({ run: record, jobs: jobsCache.get(run.id), repository, baseRef, commit, tree, artifact, allowAudit });
}

export function baselineForCommit(commit, repository, baseRef, { query = api, treeOf: readTree = treeOf, allowAudit = false } = {}) {
  if (!baseRef) return null;
  const current = afterLastAuditFailure(repository, baseRef, query);
  const tree = readTree(commit), jobsCache = new Map();
  for (const workflow of allowAudit ? ['check.yml', 'browser-audit.yml'] : ['check.yml']) {
    const { workflow_runs: runs } = query(`repos/${repository}/actions/workflows/${workflow}/runs?head_sha=${commit}&status=success&per_page=10`);
    if (!Array.isArray(runs)) throw new Error('Missing workflow_runs inventory');
    for (const run of runs) {
      if (run.head_sha !== commit || run.path !== `.github/workflows/${workflow}` || !current(run, commit)) continue;
      const proof = fullRunProof({ run, repository, baseRef, commit, tree, query, jobsCache, allowAudit });
      if (proof) return proof;
    }
  }
  const { artifacts } = query(`repos/${repository}/actions/artifacts?name=${ARTIFACT_PREFIX}${tree}&per_page=20`);
  if (!Array.isArray(artifacts)) throw new Error('Missing artifacts inventory');
  for (const artifact of artifacts) {
    if (artifact.expired !== false || !Number.isSafeInteger(artifact.workflow_run?.id)) continue;
    const run = query(`repos/${repository}/actions/runs/${artifact.workflow_run.id}`);
    if (!current(run, commit)) continue;
    const proof = fullRunProof({ run, artifact, repository, baseRef, commit, tree, query, jobsCache, allowAudit });
    if (proof) return proof;
  }
  return null;
}

/** Bound API work, but do not let a busy first page hide older full execution. */
export function pagedRecords(query, path, key, maxPages = 10) {
  const records = [];
  for (let page = 1; page <= maxPages; page++) {
    const response = query(page === 1 ? path : `${path}&page=${page}`);
    if (!Array.isArray(response[key])) throw new Error(`Missing ${key} inventory`);
    records.push(...response[key]);
    if (response[key].length < 100) break;
  }
  return records;
}

/** Callers supply actual first-parent history, newest first; no assumed-green flag exists. */
export function fullBaselineAncestor(ancestors, repository, baseRef, { query = api } = {}) {
  if (!Array.isArray(ancestors) || !ancestors.length || ancestors.some(value => !/^[a-f0-9]{40}$/.test(value.commit) || !/^[a-f0-9]{40}$/.test(value.tree))) return null;
  // Most PRs start directly on a fully checked merge. Verify its exact SHA
  // and tree before paging through unrelated runs. A partial or missing
  // result still needs the complete bounded search, newest ancestor first.
  const cache = new Map();
  const cached = path => {
    if (!cache.has(path)) cache.set(path, query(path));
    return cache.get(path);
  };
  const latest = ancestors[0];
  const proof = baselineForCommit(latest.commit, repository, baseRef, { query: cached, treeOf: () => latest.tree, allowAudit: true });
  if (proof) return proof;
  const artifacts = pagedRecords(query, `repos/${repository}/actions/artifacts?per_page=100`, 'artifacts');
  const runs = ['check.yml', 'browser-audit.yml'].flatMap(workflow =>
    pagedRecords(query, `repos/${repository}/actions/workflows/${workflow}/runs?status=success&per_page=100`, 'workflow_runs'));
  const indexed = path => {
    if (/\/workflows\/(?:check|browser-audit)\.yml\/runs\?head_sha=/.test(path)) {
      const sha = new URLSearchParams(path.split('?')[1]).get('head_sha');
      const workflow = path.includes('/browser-audit.yml/') ? '.github/workflows/browser-audit.yml' : '.github/workflows/check.yml';
      return { workflow_runs: runs.filter(run => run.head_sha === sha && run.path === workflow) };
    }
    if (path.includes('/actions/artifacts?name=')) {
      const name = new URLSearchParams(path.split('?')[1]).get('name');
      return { artifacts: artifacts.filter(artifact => artifact.name === name) };
    }
    return cached(path);
  };
  for (const ancestor of ancestors) {
    if (!artifacts.some(artifact => artifact.name === `${ARTIFACT_PREFIX}${ancestor.tree}` && artifact.expired === false)
      && !runs.some(run => run.head_sha === ancestor.commit)) continue;
    const proof = baselineForCommit(ancestor.commit, repository, baseRef, { query: indexed, treeOf: () => ancestor.tree, allowAudit: true });
    if (proof) return proof;
  }
  return null;
}

/** Revalidate the recorded source itself, not a substitute later green run. */
export function revalidateFullBaseline(proof, { query = api } = {}) {
  if (!proof || !Number.isSafeInteger(proof.runId)) return null;
  if (query(`repos/${proof.repository}/git/commits/${proof.commit}`).tree?.sha !== proof.tree) return null;
  const run = query(`repos/${proof.repository}/actions/runs/${proof.runId}`);
  const artifact = proof.artifactId === null ? undefined : query(`repos/${proof.repository}/actions/artifacts/${proof.artifactId}`);
  const actual = fullRunProof({ run, artifact, repository: proof.repository, baseRef: proof.baseRef, commit: proof.commit, tree: proof.tree, query, allowAudit: true });
  if (!actual || !Object.keys(actual).every(key => actual[key] === proof[key])) return null;
  return afterLastAuditFailure(proof.repository, proof.baseRef, query)(run, proof.commit) ? actual : null;
}
