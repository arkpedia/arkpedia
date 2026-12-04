import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { jwtVerify } from 'jose';
import { releaseMessage } from '../../deploy/staged-release.mjs';

export const stagedSource = 'a'.repeat(40);
export const stagedBase = 'b'.repeat(40);
export const stagedVersion = 'a0000000-0000-4000-8000-000000000001';
export const servingVersion = 'b0000000-0000-4000-8000-000000000001';
export const stagedPr = 172;
export const stagedReviewOrigin = 'https://immutable-arkpedia.cloudflare-1ff.workers.dev';

export function stagedChecksApp() {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const configuration = JSON.stringify({
    appId: 42, installationId: 210, privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }),
  });
  return { configuration, publicKey };
}

export function stagedReleaseProviders(githubToken: string | null = 'fixture-github', app?: ReturnType<typeof stagedChecksApp>) {
  const repo = { id: 1455377998, full_name: 'arkpedia/arkpedia' };
  const path = '.github/workflows/check.yml';
  const checkRun = 102;
  const fingerprint = 'f'.repeat(64);
  const owner = {
    source: stagedSource, fingerprint, checkRun, previousVersion: servingVersion,
    reviewOrigin: stagedReviewOrigin,
  };
  const state = {
    main: stagedSource, activeVersion: servingVersion, inactiveVersion: stagedVersion, productionSource: stagedBase,
    checkRun, authenticatedStatus: 200, publicStatus: 200, publicBuild: 'success',
    authenticatedCheckStatus: 403, authenticatedBuild: 'success',
  };
  const activation: { version: string; publicReads: number }[] = [];
  let publicReads = 0;
  let authenticatedReads = 0;
  let appMints = 0;
  const version = { id: stagedVersion, annotations: { 'workers/message': releaseMessage(owner) } };
  const check = {
    id: checkRun, workflow_id: 101, path, head_sha: stagedSource, repository: repo,
    head_repository: repo, event: 'push', head_branch: 'main', status: 'completed', conclusion: 'success',
  };

  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const auth = new Headers(init?.headers).get('authorization');
    if (url.origin === 'https://api.github.com') {
      if (url.pathname === '/app/installations/210/access_tokens') {
        assert.ok(app && auth);
        assert.ok(auth.startsWith('Bearer '));
        assert.equal(init?.method, 'POST');
        assert.equal(init?.redirect, 'manual');
        assert.deepEqual(JSON.parse(String(init?.body)), { repository_ids: [1455377998], permissions: { checks: 'read' } });
        const { payload } = await jwtVerify(auth.slice(7), app.publicKey, { algorithms: ['RS256'], issuer: '42' });
        assert.ok(payload.iat && payload.exp && payload.exp - payload.iat === 600);
        appMints++;
        return Response.json({ token: 'fixture-checks-installation', permissions: { checks: 'read' },
          expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString() });
      }
      const resource = url.pathname.replace('/repos/arkpedia/arkpedia/', '');
      if (resource === 'commits/' + stagedSource + '/check-runs') {
        assert.equal(url.searchParams.get('filter'), 'latest');
        assert.equal(url.searchParams.get('check_name'), 'Workers Builds: arkpedia');
        assert.equal(init?.redirect, 'manual');
        if (auth) {
          assert.equal(auth, app ? 'Bearer fixture-checks-installation' : 'Bearer ' + githubToken);
          authenticatedReads++;
        } else publicReads++;
        const status = auth ? state.authenticatedCheckStatus : state.publicStatus;
        const build = auth ? state.authenticatedBuild : state.publicBuild;
        return status !== 200
          ? Response.json({}, { status })
          : Response.json({ check_runs: [{ id: 1, name: 'Workers Builds: arkpedia', head_sha: build === 'stale' ? stagedBase : stagedSource,
            app: { id: 85455 }, status: build === 'pending' ? 'in_progress' : 'completed',
            conclusion: build === 'failed' ? 'failure' : 'success' }] });
      }
      assert.equal(auth, githubToken ? 'Bearer ' + githubToken : null);
      if (resource === 'branches/main') return Response.json({ commit: { sha: state.main } });
      if (resource === 'commits/' + stagedSource + '/pulls') return Response.json([{ number: stagedPr, title: 'Staged planner update',
        state: 'closed', merged_at: '2026-11-29T00:00:00Z', merge_commit_sha: stagedSource, base: { ref: 'main', repo }, head: { repo } }]);
      if (resource === 'pulls/' + stagedPr) return Response.json({ number: stagedPr, title: 'Staged planner update',
        merged: true, merge_commit_sha: stagedSource, base: { ref: 'main', repo }, head: { repo } });
      if (resource === 'pulls/' + stagedPr + '/files') return Response.json([
        { filename: 'pages/pull-planner.tsx' },
        { filename: 'components/dashboard/ReleaseQueue.tsx' },
      ]);
      if (resource === 'actions/workflows/check.yml/runs') return Response.json({ workflow_runs: [{ ...check, id: state.checkRun }] });
      if (resource === 'actions/workflows/check.yml') return Response.json({ id: 101, path, name: 'Check', state: 'active' });
      if (resource === 'actions/runs/' + checkRun) return Response.json(check);
      if (resource === 'actions/runs/' + checkRun + '/jobs') {
        if (state.authenticatedStatus === 403) return Response.json({}, { status: 403 });
        return Response.json({ total_count: 1, jobs: [{
          id: 200, name: 'seen', status: 'completed', conclusion: 'success',
          steps: [{ name: "Mark main green again when its pull request's Check vouches", conclusion: 'success' }],
        }] });
      }
    }
    if (url.origin === 'https://api.cloudflare.com') {
      assert.equal(auth, 'Bearer fixture-cloudflare');
      const resource = url.pathname.split('/workers/scripts/arkpedia/')[1];
      const provider = (result: object) => Response.json({ success: true, result });
      if (resource === 'versions') return provider({ items: [{ ...version, id: state.inactiveVersion }] });
      if (resource === 'versions/' + stagedVersion) return provider(version);
      if (resource === 'deployments') {
        if (init?.method === 'POST') {
          const request = JSON.parse(String(init.body));
          assert.deepEqual(request, { strategy: 'percentage', versions: [{ version_id: stagedVersion, percentage: 100 }] });
          activation.push({ version: stagedVersion, publicReads });
          state.activeVersion = stagedVersion;
          return provider(request);
        }
        return provider({ deployments: [{
          created_on: '2026-11-29T00:00:00Z', versions: [{ version_id: state.activeVersion, percentage: 100 }],
        }] });
      }
    }
    if (url.origin === 'https://www.arkpedia.net') {
      assert.equal(auth, null);
      const current = state.activeVersion === stagedVersion;
      if (url.pathname === '/build-info.json') return Response.json({
        version: 1, contentChannel: 'live', contentSchema: 2, commit: current ? stagedSource : state.productionSource,
        codeFingerprint: current ? fingerprint : 'b'.repeat(64), deploymentRole: 'production', dirty: false,
      });
      if (['/', '/schedule', '/story', '/base'].includes(url.pathname)) return new Response('Healthy');
      const headers = { 'cache-control': 'private, no-store' };
      if (url.pathname === '/api/auth/get-session') return Response.json(null, { headers });
      if (['/api/cloud-account', '/api/account-profile'].includes(url.pathname)) {
        return Response.json({ error: 'Sign in' }, { status: 401, headers });
      }
    }
    throw Error('Unexpected request in staged release fixture: ' + url.pathname);
  };

  return { fetcher, state, activation, publicReads: () => publicReads,
    checksReads: () => ({ public: publicReads, authenticated: authenticatedReads, minted: appMints }) };
}
