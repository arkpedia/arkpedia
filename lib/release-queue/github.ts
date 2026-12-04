import { approvePilotRelease, approvePreviewSource } from '../../scripts/deploy/release-approval.mjs';
import { LIVE_ORIGIN, PREVIEW_ORIGIN, matchesStagedReview, validCommit, type ReleaseCandidate, type ReleaseEntry, type SuggestedRelease } from './types';
import { cloudflareReleases, ReleaseProviderError } from './cloudflare';
import { checksAppToken, GitHubError } from './github-auth';
import { inferReviewPaths } from './paths';

const repo = 'arkpedia/arkpedia';
const repositoryId = 1455377998;
const prefix = 'repos/' + repo;

const checkReadDenied = (error: unknown): error is GitHubError =>
  error instanceof GitHubError && (error.status === 403 || error.status === 429);

interface GitRepository { id?: number; full_name?: string }
interface PullRequest {
  number: number;
  state: string;
  draft: boolean;
  merged?: boolean;
  merged_at?: string | null;
  title: string;
  mergeable: boolean | null;
  merge_commit_sha: string | null;
  base: { ref: string; sha: string; repo: GitRepository };
  head: { sha: string; repo: GitRepository | null };
}

interface GitCommit { sha: string; tree: { sha: string }; parents: { sha: string }[] }

export function releaseGateway(token?: string, request: typeof fetch = fetch, cloudflareToken?: string, checksApp?: string) {
  let installationToken: Promise<string> | undefined;
  async function github<T>(path: string, init?: RequestInit, credential = token): Promise<T> {
    if (!path.startsWith(prefix + '/')) throw Error('Unexpected release repository.');
    const response = await request('https://api.github.com/' + path, {
      ...init,
      headers: {
        accept: 'application/vnd.github+json', 'user-agent': 'arkpedia-release-queue',
        'x-github-api-version': '2022-11-28', ...(credential && { authorization: 'Bearer ' + credential }),
        ...(init?.body && { 'content-type': 'application/json' }),
      },
      redirect: 'manual', signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) throw new GitHubError(response.status);
    return response.json() as Promise<T>;
  }

  async function identity(role: 'production' | 'staging') {
    const response = await request((role === 'production' ? LIVE_ORIGIN : PREVIEW_ORIGIN) + '/build-info.json', {
      headers: { 'cache-control': 'no-cache' }, redirect: 'manual', signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error('The build identity could not be read.');
    const info = await response.json() as { version: number; dirty: boolean; deploymentRole: string; commit: string; codeFingerprint: string };
    if (info.version !== 1 || info.dirty !== false || !validCommit(info.commit) ||
        info.deploymentRole !== role || !/^[a-f0-9]{64}$/.test(info.codeFingerprint)) throw Error('The build identity could not be verified.');
    return { source: info.commit, fingerprint: info.codeFingerprint };
  }

  async function main() {
    const result = await github<{ commit: { sha: string } }>(prefix + '/branches/main');
    if (!validCommit(result.commit.sha)) throw Error('Could not verify main.');
    return result.commit.sha;
  }

  async function includesRelease(source: string, live: string) {
    if (!validCommit(source) || !validCommit(live)) return false;
    if (source === live) return true;
    const compared = await github<{ status: string; merge_base_commit: { sha: string } }>(`${prefix}/compare/${source}...${live}?per_page=1`);
    return compared.status === 'ahead' && compared.merge_base_commit?.sha === source;
  }

  async function review(pullRequest: number, paths: string[]) {
    const [preview, pr, base] = await Promise.all([
      identity('staging'), github<PullRequest>(prefix + '/pulls/' + pullRequest), main(),
    ]);
    const ours = (entry: GitRepository | null) => entry?.id === repositoryId && entry.full_name === repo;
    if (pr.number !== pullRequest || !ours(pr.base.repo) || !ours(pr.head.repo) || pr.base.ref !== 'main' ||
        pr.base.sha !== base || pr.head.sha !== preview.source || pr.state !== 'open' || pr.draft) {
      throw Error('Preview must match the open, ready pull request against current main.');
    }
    const { checkRun } = await approvePreviewSource(preview.source, path => github(path));
    const candidate: ReleaseCandidate = { ...preview, base, pullRequest, title: pr.title, paths };
    // GitHub computes the test merge while the PR is open. Its parentage and tree
    // must match the reviewed candidate before it is eligible for a ref update.
    if (!pr.mergeable || !validCommit(pr.merge_commit_sha)) throw Error('GitHub has not confirmed an exact merge. Try again after the pull request is ready.');
    const [source, target] = await Promise.all([
      github<GitCommit>(prefix + '/git/commits/' + preview.source),
      github<GitCommit>(prefix + '/git/commits/' + pr.merge_commit_sha),
    ]);
    if (source.sha !== candidate.source || target.sha !== pr.merge_commit_sha || target.tree.sha !== source.tree.sha ||
        target.parents.length !== 2 || target.parents[0].sha !== base || target.parents[1].sha !== candidate.source) {
      throw Error('The merge tree differs from the reviewed Preview. Update the pull request and deploy it to Preview again.');
    }
    // Main's CI accepts this proof of a full Check on the identical tree.
    const artifactName = 'checked-tree-' + target.tree.sha;
    const { artifacts } = await github<{ artifacts: {
      name: string; expired: boolean; workflow_run?: { id: number };
    }[] }>(prefix + '/actions/artifacts?name=' + encodeURIComponent(artifactName) + '&per_page=20')
      .catch(() => ({ artifacts: [] }));
    const reusableCheck = artifacts.some(artifact => artifact.name === artifactName && artifact.expired === false &&
      artifact.workflow_run?.id === checkRun);
    return { candidate, target: target.sha, reusableCheck };
  }

  async function advance(target: string) {
    if (!token) throw Error('Production release credentials are unavailable.');
    const updated = await github<{ object: { sha: string } }>(prefix + '/git/refs/heads/main', {
      method: 'PATCH', body: JSON.stringify({ sha: target, force: false }),
    });
    if (updated.object.sha !== target) throw Error('GitHub did not confirm the reviewed commit.');
  }

  async function deployment(source: string): Promise<'pending' | 'success' | 'failed'> {
    const name = 'Workers Builds: arkpedia';
    type CheckRuns = { check_runs: {
      id: number; name: string; head_sha: string; app: { id: number } | null; status: string; conclusion: string | null;
    }[] };
    const path = prefix + '/commits/' + source + '/check-runs?filter=latest&check_name=' + encodeURIComponent(name);
    const { check_runs } = await github<CheckRuns>(path, undefined, '').catch(async (error: unknown) => {
      if ((!token && !checksApp) || !checkReadDenied(error)) throw error;
      try {
        const credential = checksApp ? await (installationToken ??= checksAppToken(checksApp, repositoryId, request)) : token;
        return await github<CheckRuns>(path, undefined, credential);
      } catch (authenticatedError) {
        // Retain the public denial for the previously verified queue-entry fallback.
        const message = authenticatedError instanceof GitHubError
          ? authenticatedError.message : 'GitHub did not confirm an authenticated Workers Builds check.';
        throw new GitHubError(error.status, message);
      }
    });
    const latest = check_runs.filter(check => check.name === name && check.head_sha === source && check.app?.id === 85455)
      .sort((left, right) => right.id - left.id)[0];
    if (latest?.status !== 'completed') return 'pending';
    return latest.conclusion === 'success' ? 'success' : 'failed';
  }

  const ownsRepository = (entry: GitRepository | null) => entry?.id === repositoryId && entry.full_name === repo;
  const cloudflare = cloudflareToken ? cloudflareReleases(cloudflareToken, request) : null;
  const staged = cloudflare && {
    async buildStatus() {
      const source = await main();
      const { workflow_runs: runs } = await github<{ workflow_runs: { status: string; conclusion: string }[] }>(
        `${prefix}/actions/workflows/check.yml/runs?event=push&branch=main&head_sha=${source}&per_page=1`);
      const run = runs[0];
      if (!run || run.status !== 'completed') return { source, state: 'checking' as const };
      if (run.conclusion !== 'success') return { source, state: 'needs_review' as const };
      const status = await deployment(source);
      if (status === 'pending') return { source, state: 'staging' as const };
      if (status === 'failed') return { source, state: 'needs_review' as const };
    },
    async ready(reviewed: readonly ReleaseEntry[] = []) {
      const source = await main();
      const { workflow_runs: runs } = await github<{ workflow_runs: { id: number; head_sha: string; conclusion: string }[] }>(
        `${prefix}/actions/workflows/check.yml/runs?event=push&branch=main&head_sha=${source}&per_page=1`);
      const run = runs[0];
      if (run?.head_sha !== source || run.conclusion !== 'success') return null;
      const candidate = await cloudflare.current(source, run.id);
      if (!candidate) return null;
      try {
        if (await deployment(source) !== 'success') return null;
      } catch (error) {
        if (!token || !checkReadDenied(error)) throw error;
        // Queue checked build saves a version only after Workers Builds succeeds.
        // Reuse that evidence for this exact queued version if the public feed refuses the read.
        const prior = reviewed.find(entry => entry.state === 'queued' && entry.target === null && matchesStagedReview(entry, candidate));
        if (!prior) throw error;
        if ((await identity('production')).source !== prior.base) return null;
      }
      await approvePilotRelease({ repository: repo, runId: run.id, source, github: path => github(path) });
      return candidate;
    },
    async review(pullRequest: number, paths: string[]) {
      const [pr, build, live] = await Promise.all([
        github<PullRequest>(prefix + '/pulls/' + pullRequest), staged?.ready(), identity('production'),
      ]);
      if (!build || !pr.merged || pr.number !== pullRequest || pr.base.ref !== 'main' || !ownsRepository(pr.base.repo)
        || !ownsRepository(pr.head.repo) || pr.merge_commit_sha !== build.source) {
        throw Error('Queue the merged pull request whose checked build is staged for release.');
      }
      const { source, fingerprint, reviewOrigin, version } = build;
      return { source, fingerprint, reviewOrigin, version, base: live.source, pullRequest, title: pr.title, paths };
    },
    async suggest(source: string): Promise<SuggestedRelease | null> {
      if (!validCommit(source)) return null;
      try {
        const pulls = await github<PullRequest[]>(`${prefix}/commits/${source}/pulls?per_page=5`);
        const pr = pulls.find(item => (item.merged || Boolean(item.merged_at))
          && item.base.ref === 'main'
          && ownsRepository(item.base.repo)
          && ownsRepository(item.head.repo)
          && item.merge_commit_sha === source);
        if (!pr) return null;
        const files = await github<{ filename: string }[]>(`${prefix}/pulls/${pr.number}/files?per_page=100`)
          .catch(() => []);
        return { source, pullRequest: pr.number, title: pr.title, paths: inferReviewPaths(files.map(file => file.filename)) };
      } catch {
        return null;
      }
    },
    activate: cloudflare.activate,
    verify: cloudflare.verify,
  };

  const rejected = (error: unknown) => (error instanceof GitHubError || error instanceof ReleaseProviderError) && [401, 403, 404, 409, 422].includes(error.status);
  return { review, advance, deployment, rejected, main, identity, includesRelease, enabled: !!(token || cloudflareToken), ...(staged && { staged }) };
}

type RawReleaseGateway = ReturnType<typeof releaseGateway>;
export type ReleaseGateway = Omit<RawReleaseGateway, 'staged'> & {
  staged?: Omit<NonNullable<RawReleaseGateway['staged']>, 'suggest'> & {
    suggest?: (source: string) => Promise<SuggestedRelease | null>;
  };
};
