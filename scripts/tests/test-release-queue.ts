import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { releaseGateway, type ReleaseGateway } from '../../lib/release-queue/github';
import { inferReviewPaths } from '../../lib/release-queue/paths';
import { releaseQueue } from '../../lib/release-queue/service';
import { releaseStore } from '../../lib/release-queue/store';
import { liveRelease, releaseStanding, reviewPaths, type ReleaseCandidate, type ReleaseCommand, type ReleaseEntry, type ReleaseQueueData } from '../../lib/release-queue/types';
import { readPublishedUpdates } from '../../lib/site-updates/store';
import { stagedChecksApp, stagedPr, stagedReleaseProviders, stagedSource, stagedVersion, servingVersion } from './helpers/staged-release-providers';

const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const C = 'c'.repeat(40);
const T = 'd'.repeat(40);
const fingerprint = 'f'.repeat(64);
const actor = 'editor@example.invalid';
const candidate: ReleaseCandidate = { source: A, base: B, fingerprint, pullRequest: 172, title: 'Planner changes', paths: ['/pulls'] };
const note = { title: 'The new planner', body: 'A smaller layout.', major: true, images: [] };

test('the Worker can read the Cloudflare staging inventory without forwarding credentials through redirects', async () => {
  const version = 'a0000000-0000-4000-8000-000000000001';
  const baseline = 'b0000000-0000-4000-8000-000000000001';
  const reviewOrigin = 'https://review-arkpedia.cloudflare-1ff.workers.dev';
  const owner = { source: A, fingerprint, checkRun: 123, previousVersion: baseline, reviewOrigin };
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { cloudflareReleases, ReleaseProviderError } from './lib/release-queue/cloudflare.ts';
      export default { async fetch() {
        try {
          return Response.json(await cloudflareReleases('fixture-token').current('${A}', 123));
        } catch (error) {
          if (!(error instanceof ReleaseProviderError)) throw error;
          return Response.json({ providerStatus: error.status }, { status: 503 });
        }
      } }` },
    bundle: true, format: 'esm', write: false,
  });
  let redirect = false;
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true, compatibilityDate: '2026-10-19', script: outputFiles[0].text,
    outboundService: async request => {
      const url = new URL(request.url);
      assert.equal(url.origin, 'https://api.cloudflare.com');
      assert.equal(request.headers.get('authorization'), 'Bearer fixture-token');
      if (url.pathname.endsWith('/versions')) {
        if (redirect) return new Response(null, { status: 302, headers: { location: 'https://untrusted.invalid' } });
        return Response.json({ success: true, result: { items: [{ id: version, annotations: {
          'workers/message': 'arkpedia-main-release-v1:' + JSON.stringify(owner),
        } }] } });
      }
      assert.ok(url.pathname.endsWith('/deployments'));
      return Response.json({ success: true, result: { deployments: [{ created_on: '2026-11-29T00:00:00Z',
        versions: [{ version_id: baseline, percentage: 100 }] }] } });
    },
  }));
  try {
    const ready = await mf.dispatchFetch('http://localhost');
    assert.equal(ready.status, 200);
    assert.deepEqual(await ready.json(), { ...owner, version });
    redirect = true;
    const rejected = await mf.dispatchFetch('http://localhost');
    assert.equal(rejected.status, 503);
    assert.deepEqual(await rejected.json(), { providerStatus: 302 });
  } finally { await mf.dispose(); }
});

test('the Worker signs a PKCS#1 Checks App request and checks the acknowledged installation', async () => {
  const app = stagedChecksApp();
  const fixture = stagedReleaseProviders('fixture-github', app);
  fixture.state.publicStatus = 403;
  fixture.state.authenticatedCheckStatus = 200;
  const { outputFiles } = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { releaseGateway } from './lib/release-queue/github.ts';
      export default { async fetch(_, env) {
        const status = await releaseGateway('fixture-github', fetch, 'fixture-cloudflare', env.CHECKS_APP).deployment('${stagedSource}');
        return Response.json({ status });
      } }` },
    bundle: true, format: 'esm', platform: 'node', write: false,
  });
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true, compatibilityDate: '2026-10-19', compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
    script: outputFiles[0].text, bindings: { CHECKS_APP: app.configuration },
    outboundService: async request => fixture.fetcher(request.url, {
      method: request.method, headers: Object.fromEntries(request.headers.entries()), redirect: 'manual',
      ...(request.method === 'POST' ? { body: await request.text() } : {}),
    }),
  }));
  try {
    const response = await worker.dispatchFetch('http://localhost');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'success' });
    assert.deepEqual(fixture.checksReads(), { public: 1, authenticated: 1, minted: 1 });
  } finally { await worker.dispose(); }
});

function database() {
  const sqlite = new DatabaseSync(':memory:');
  for (const migration of ['0033_site_updates', '0034_release_queue', '0036_staged_app_releases']) {
    sqlite.exec(readFileSync('migrations/accounts/' + migration + '.sql', 'utf8'));
  }
  function prepare(sql: string, args: SQLInputValue[] = []) {
    const stmt = sqlite.prepare(sql);
    return {
      bind: (...args: SQLInputValue[]) => prepare(sql, args),
      first: async () => stmt.get(...args) ?? null,
      all: async () => ({ results: stmt.all(...args) }),
      run: () => stmt.run(...args),
    };
  }
  const db = { prepare, batch: async (queries: ReturnType<typeof prepare>[]) => {
    sqlite.exec('BEGIN');
    try {
      const results = queries.map(query => query.run());
      sqlite.exec('COMMIT');
      return results;
    } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  } } as unknown as D1Database;
  return { db, sqlite, close: () => sqlite.close() };
}

test('an older publication already in flight can still confirm its live fingerprint without a new deployment', async () => {
  const { db, close } = database();
  try {
    const store = releaseStore(db);
    await store.queue(candidate, actor);
    await store.saveNote((await store.read(A))!, note, actor);
    await store.start((await store.read(A))!, C, actor);
    let live = { source: B, fingerprint: 'a'.repeat(64) };
    let healthy = false;
    const gateway: ReleaseGateway = {
      identity: async () => live,
      deployment: async () => healthy ? 'success' : 'pending',
      main: async () => C,
      includesRelease: async () => false,
      rejected: () => false,
    };
    const queue = releaseQueue(store, gateway);
    assert.equal((await store.read(A))?.state, 'publishing');
    await queue.run({ action: 'refresh', source: A, revision: 3 }, actor);
    assert.deepEqual(await readPublishedUpdates(db, false), []);
    live = { source: C, fingerprint };
    await queue.run({ action: 'refresh', source: A, revision: 3 }, actor);
    assert.deepEqual(await readPublishedUpdates(db, false), []);
    healthy = true;
    await Promise.all([queue.run({ action: 'refresh', source: A, revision: 3 }, actor),
      queue.run({ action: 'refresh', source: A, revision: 3 }, actor)]);
    assert.equal((await store.read(A))?.state, 'published');
    assert.deepEqual((await readPublishedUpdates(db, true)).map(update => update.title), [note.title]);
  } finally { close(); }
});

test('one release in flight blocks another without dropping either draft', async () => {
  const { db, close } = database();
  try {
    const store = releaseStore(db);
    await store.queue(candidate, actor);
    await store.queue({ ...candidate, source: T }, actor);
    assert.ok(await store.start((await store.read(A))!, C, actor));
    assert.equal(await store.start((await store.read(T))!, C, actor), null);
    assert.equal((await store.read(T))?.state, 'queued');
  } finally { close(); }
});

test('publishing a newer build archives earlier copies of the same PR and retains their drafts', async () => {
  const { db, close } = database();
  try {
    const store = releaseStore(db);
    await store.queue(candidate, actor);
    await store.saveNote((await store.read(A))!, note, actor);
    await store.queue({ ...candidate, source: T }, actor);
    await store.start((await store.read(T))!, C, actor);
    await store.finish((await store.read(T))!);
    assert.equal((await store.read(A))?.state, 'superseded');
    assert.deepEqual((await store.read(A))?.note, note);
    assert.deepEqual((await store.list()).map(row => row.state).sort(), ['published', 'superseded']);
  } finally { close(); }
});

test('staged publication distinguishes a rejection from a lost response and verifies the exact Worker', async () => {
  const { db, close } = database();
  try {
    const store = releaseStore(db);
    const version = 'a0000000-0000-4000-8000-000000000001';
    const previousVersion = 'a0000000-0000-4000-8000-000000000002';
    const reviewOrigin = 'https://immutable-arkpedia.cloudflare-1ff.workers.dev';
    const staged = { ...candidate, version, reviewOrigin };
    let ready: (typeof staged & { previousVersion: string; checkRun: number }) | null = { ...staged, previousVersion, checkRun: 180 };
    let healthy = false;
    let rejectActivation = true;
    let verifications = 0;
    const rejection = new Error('Cloudflare rejected the deployment');
    const activated: string[] = [];
    const unused = async () => { throw Error('Unexpected lookup.'); };
    const gateway: ReleaseGateway = {
      identity: async () => ({ source: B, fingerprint: candidate.fingerprint }),
      deployment: unused, main: unused, rejected: error => error === rejection,
      includesRelease: async (source, live) => source === T && live === B,
      staged: {
        buildStatus: async () => ({ source: A, state: 'checking' }),
        ready: async () => ready,
        review: async () => staged,
        activate: async (id, baseline) => {
          assert.equal(baseline, previousVersion);
          if (rejectActivation) throw rejection;
          activated.push(id);
          throw new TypeError('Connection closed before the response arrived');
        },
        verify: async () => { verifications++; return healthy ? 'success' : 'pending'; },
      },
    };
    const queue = releaseQueue(store, gateway);
    await store.queue({ ...candidate, source: T, pullRequest: 171 }, actor);
    await queue.run({ action: 'queue', pullRequest: 172, paths: ['/pulls'] }, actor);
    const snap = await queue.snapshot();
    assert.equal(snap.entries.find(row => row.source === T)?.state, 'superseded');
    assert.equal(snap.readySource, A);
    assert.equal(snap.liveSource, B);
    const checked = ready;
    ready = null;
    const checking = await queue.snapshot();
    assert.equal(checking.readySource, null);
    assert.deepEqual(checking.build, { source: A, state: 'checking' });
    ready = checked;
    await queue.run({ action: 'save-note', source: A, revision: 1, note }, actor);
    await assert.rejects(queue.run({ action: 'publish', source: A, revision: 1 }, actor), /changed/);
    ready = { ...ready, reviewOrigin: 'https://different-release-review-arkpedia.cloudflare-1ff.workers.dev' };
    assert.equal((await queue.snapshot()).readySource, null);
    await assert.rejects(queue.run({ action: 'publish', source: A, revision: 2 }, actor), /staged build or its production base changed/);
    ready = { ...ready, reviewOrigin, version: previousVersion };
    await assert.rejects(queue.run({ action: 'publish', source: A, revision: 2 }, actor), /staged build or its production base changed/);
    assert.deepEqual(activated, []);
    ready = { ...ready, version };
    await assert.rejects(queue.run({ action: 'publish', source: A, revision: 2 }, actor), /Cloudflare rejected the deployment/);
    const queued = (await store.read(A))!;
    assert.equal(queued.state, 'queued');
    assert.equal(verifications, 0);
    rejectActivation = false;
    const pending = await queue.run({ action: 'publish', source: A, revision: queued.revision }, actor);
    assert.deepEqual(activated, [version]);
    assert.equal(pending.entries.find(row => row.source === A)?.state, 'publishing');
    assert.equal(verifications, 1);
    assert.deepEqual(await readPublishedUpdates(db, false), []);
    healthy = true;
    await queue.run({ action: 'refresh', source: A, revision: queued.revision + 1 }, actor);
    assert.equal((await store.read(A))?.state, 'published');
    assert.deepEqual(activated, [version]);
    assert.deepEqual((await readPublishedUpdates(db, true)).map(update => update.title), [note.title]);
  } finally { close(); }
});

test('Admin publishes the exact checked stage when GitHub rate-limits the public Workers Builds feed', async () => {
  const { db, close } = database();
  try {
    const { fetcher, state, activation, publicReads } = stagedReleaseProviders();
    const store = releaseStore(db);
    const gateway = releaseGateway('fixture-github', fetcher, 'fixture-cloudflare');
    const queue = releaseQueue(store, gateway);
    const queueBuild: ReleaseCommand = { action: 'queue', pullRequest: stagedPr, paths: ['/pull-planner'] };
    const publish = { action: 'publish', source: stagedSource, revision: 1 } as const;
    state.publicBuild = 'pending';
    await assert.rejects(queue.run(queueBuild, actor), /Queue the merged pull request/);
    state.publicBuild = 'failed';
    await assert.rejects(queue.run(queueBuild, actor), /Queue the merged pull request/);
    state.publicBuild = 'success';
    state.publicStatus = 403;
    await assert.rejects(queue.run(queueBuild, actor), /GitHub returned HTTP 403/);
    assert.equal(await store.read(stagedSource), null);
    state.publicStatus = 200;
    await queue.run(queueBuild, actor);
    for (const status of ['pending', 'failed']) {
      state.publicBuild = status;
      assert.equal((await queue.snapshot()).readySource, null);
      await assert.rejects(queue.run(publish, actor), /staged build or its production base changed/);
    }
    state.publicBuild = 'success';
    state.publicStatus = 403;
    await assert.rejects(gateway.deployment(stagedSource), /GitHub returned HTTP 403/);
    assert.equal((await queue.snapshot()).readySource, stagedSource);
    state.publicStatus = 429;
    assert.equal((await queue.snapshot()).readySource, stagedSource);
    state.publicStatus = 403;

    const uncredentialed = stagedReleaseProviders(null);
    uncredentialed.state.publicStatus = 403;
    const withoutToken = releaseQueue(store, releaseGateway(undefined, uncredentialed.fetcher, 'fixture-cloudflare'));
    assert.equal((await withoutToken.snapshot()).readySource, null);
    await assert.rejects(withoutToken.run(publish, actor), /GitHub returned HTTP 403/);
    assert.deepEqual(uncredentialed.activation, []);

    state.inactiveVersion = 'a0000000-0000-4000-8000-000000000002';
    assert.equal((await queue.snapshot()).readySource, null);
    await assert.rejects(queue.run(publish, actor), /GitHub returned HTTP 403/);
    state.inactiveVersion = stagedVersion;
    state.main = T;
    await assert.rejects(queue.run(publish, actor), /staged build or its production base changed/);
    state.main = stagedSource;
    state.checkRun++;
    await assert.rejects(queue.run(publish, actor), /staged build or its production base changed/);
    state.checkRun--;
    state.activeVersion = 'b0000000-0000-4000-8000-000000000002';
    await assert.rejects(queue.run(publish, actor), /staged build or its production base changed/);
    state.activeVersion = servingVersion;
    const productionSource = state.productionSource;
    state.productionSource = T;
    await assert.rejects(queue.run(publish, actor), /staged build or its production base changed/);
    state.productionSource = productionSource;
    state.authenticatedStatus = 403;
    await assert.rejects(queue.run(publish, actor), /GitHub returned HTTP 403/);
    assert.deepEqual(activation, []);
    assert.equal((await store.read(stagedSource))?.state, 'queued');

    state.authenticatedStatus = 200;
    const publicReadsBeforePublish = publicReads();
    const result = await queue.run(publish, actor);
    assert.deepEqual(activation, [{ version: stagedVersion, publicReads: publicReadsBeforePublish + 1 }]);
    assert.equal(result.entries.find(row => row.source === stagedSource)?.state, 'published');
    assert.equal((await store.read(stagedSource))?.target, stagedSource);
  } finally { close(); }
});

test('a new release can only queue from exact authenticated Checks evidence after a public 403', async () => {
  const { db, close } = database();
  try {
    const app = stagedChecksApp();
    const store = releaseStore(db);
    const { fetcher, state, activation, checksReads } = stagedReleaseProviders('fixture-github', app);
    const gateway = releaseGateway('fixture-github', fetcher, 'fixture-cloudflare', app.configuration);
    const queue = releaseQueue(store, gateway);
    const queueBuild: ReleaseCommand = { action: 'queue', pullRequest: stagedPr, paths: ['/pull-planner'] };
    const publish: ReleaseCommand = { action: 'publish', source: stagedSource, revision: 1 };

    state.publicBuild = 'failed';
    assert.equal(await gateway.deployment(stagedSource), 'failed');
    assert.deepEqual(checksReads(), { public: 1, authenticated: 0, minted: 0 });
    state.publicStatus = 403;
    const invalidApp = releaseQueue(store, releaseGateway('fixture-github', fetcher, 'fixture-cloudflare', '{}'));
    await assert.rejects(invalidApp.run(queueBuild, actor), /did not confirm an authenticated Workers Builds check/);
    assert.equal(checksReads().minted, 0);
    await assert.rejects(queue.run(queueBuild, actor), /GitHub returned HTTP 403/);
    state.authenticatedCheckStatus = 200;
    for (const outcome of ['pending', 'failed', 'stale']) {
      state.authenticatedBuild = outcome;
      assert.equal((await queue.snapshot()).readySource, null);
      await assert.rejects(queue.run(queueBuild, actor), /Queue the merged pull request/);
      assert.equal(await store.read(stagedSource), null);
    }
    state.authenticatedBuild = 'success';
    const before = await queue.snapshot();
    assert.equal(before.previewSource, stagedSource);
    assert.equal(before.readySource, null);
    const queued = await queue.run(queueBuild, actor);
    assert.equal(queued.readySource, stagedSource);
    assert.equal((await store.read(stagedSource))?.version, stagedVersion);

    state.authenticatedBuild = 'failed';
    await assert.rejects(queue.run(publish, actor), /staged build or its production base changed/);
    assert.equal(activation.length, 0);
    state.authenticatedBuild = 'success';
    state.publicStatus = 429;
    const result = await queue.run(publish, actor);
    assert.equal(result.entries.find(row => row.source === stagedSource)?.state, 'published');
    assert.deepEqual(activation.map(item => item.version), [stagedVersion]);
    assert.equal((await store.read(stagedSource))?.target, stagedSource);
    assert.equal(checksReads().minted, 1);
  } finally { close(); }
});

test('release links preserve reader routes and exclude other origins and private APIs', () => {
  assert.deepEqual(reviewPaths(['/pulls', '/schedule?view=calendar', '/pulls']), ['/pulls', '/schedule?view=calendar']);
  for (const invalid of ['//www.arkpedia.net', '/%2fexample.com', '/api/dashboard/releases', '/%61pi/site-updates', '/foo/../dashboard', '/\\example.com']) {
    assert.throws(() => reviewPaths([invalid]));
  }
});

test('GitHub credentials alone cannot queue or publish, and legacy drafts remain in history', async () => {
  const { db, close } = database();
  try {
    const store = releaseStore(db);
    await store.queue(candidate, actor);
    await store.saveNote((await store.read(A))!, note, actor);
    const calls: string[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      calls.push(`${init?.method ?? 'GET'} ${input}`);
      return Response.json({ version: 1, dirty: false, deploymentRole: 'production', commit: B, codeFingerprint: fingerprint });
    };
    const queue = releaseQueue(store, releaseGateway('fixture-github', fetcher));
    const history = await queue.snapshot();
    assert.equal(history.publicationEnabled, false);
    assert.equal(history.liveSource, B);
    assert.equal(history.previewSource, null);
    assert.equal(history.readySource, null);
    assert.equal(history.entries[0].state, 'superseded');
    assert.deepEqual(history.entries[0].note, note);
    await assert.rejects(queue.run({ action: 'queue', pullRequest: 172, paths: ['/pulls'] }, actor), /publication is unavailable/);
    await assert.rejects(queue.run({ action: 'publish', source: A, revision: 2 }, actor), /publication is unavailable/);
    assert.deepEqual(calls, ['GET https://www.arkpedia.net/build-info.json']);
    assert.deepEqual(await readPublishedUpdates(db, false), []);
    assert.equal((await store.read(A))?.state, 'queued');
  } finally { close(); }
});

test('inferReviewPaths maps changed repo files to deduplicated reader-facing routes', () => {
  assert.deepEqual(
    inferReviewPaths([
      'pages/pulls.tsx',
      'pages/game-modes/ccb.tsx',
      'pages/index.tsx',
      'pages/operators/[id].tsx',
      'pages/events/[slug].tsx',
      'pages/stages/[...slug].tsx',
    ]),
    ['/pull-planner', '/game-modes/ccb', '/', '/operators', '/events', '/stages'],
  );

  assert.deepEqual(
    inferReviewPaths([
      'pages/api/dashboard/releases.ts',
      'pages/dashboard/campaigns.tsx',
      'pages/dev/ui.tsx',
      'pages/_app.tsx',
      'pages/404.tsx',
      'components/dashboard/ReleaseQueue.tsx',
      'lib/release-queue/github.ts',
      'lib/site-updates/types.ts',
      'lib/skin-shop-review/store.ts',
      'lib/page-visibility/store.ts',
      'lib/sponsors/store.ts',
    ]),
    ['/admin-preview'],
  );

  assert.deepEqual(
    inferReviewPaths([
      'components/ccb/Board.tsx',
      'lib/dps/calc.ts',
      'pages/dps-calculator.tsx',
      'components/gacha/Sim.tsx',
      'styles/skins/Card.module.css',
      'components/schedule/Timeline.tsx',
      'lib/base/optimizer.ts',
      'components/music/Player.tsx',
      'lib/enemies/data.ts',
    ]),
    ['/dps-calculator', '/game-modes/ccb', '/gacha-simulator', '/skins', '/events', '/base', '/music', '/stages'],
  );

  assert.deepEqual(
    inferReviewPaths([
      'components/community/Grid.tsx',
      'components/offline-events/Map.tsx',
      'components/polls/Chart.tsx',
      'components/home/Hero.tsx',
      'pages/operators/index.tsx',
    ]),
    ['/operators', '/world', '/polls', '/'],
  );

  assert.deepEqual(inferReviewPaths(['README.md', 'pages/api/health.ts', 'scripts/deploy/check.mjs']), ['/']);

  const manyFiles = Array.from({ length: 15 }, (_, index) => `pages/route-${index}.tsx`);
  const capped = inferReviewPaths(manyFiles);
  assert.equal(capped.length, 8);
  assert.deepEqual(capped, manyFiles.slice(0, 8).map((_, index) => `/route-${index}`));
});

test('review suggestions use the owning tool before the enclosing folder or the changelog', () => {
  const calculator = ['/recruitment', '/recruitment/popout'];
  for (const file of [
    'components/recruitment/RecruitmentTool.tsx', 'styles/recruitment/recruitment.css',
    'lib/gacha/recruitmentCalc.ts', 'lib/gacha/recruitmentPageData.ts',
    'lib/gacha/recruitmentPool.ts', 'lib/gacha/recruitmentViewState.ts',
  ]) assert.deepEqual(inferReviewPaths([file]), calculator, file);

  assert.deepEqual(inferReviewPaths(['lib/changelog/latest.ts', 'lib/pulls/recruitmentCertificates.ts']), ['/pull-planner', '/whats-new']);
  assert.deepEqual(inferReviewPaths(['lib/minigames/recruitmentLogic.ts', 'pages/games/recruitment-guesser.tsx']), ['/games/recruitment-guesser']);
  assert.deepEqual(inferReviewPaths(['lib/gacha/gachaEngine.ts', 'pages/gacha.tsx', 'styles/gacha/gacha.css']), ['/gacha-simulator']);
  assert.deepEqual(inferReviewPaths(['lib/gacha/bannerSchedule.ts', 'pages/pulls.tsx']), ['/schedule', '/pull-planner']);
  assert.deepEqual(inferReviewPaths(['pages/recruitment/popout.tsx']), ['/recruitment/popout']);
  assert.deepEqual(inferReviewPaths(['scripts/tests/test-recruitment.ts', 'tests/browser/recruitment-preview.spec.ts']), ['/']);

  const crowded = inferReviewPaths([
    'lib/changelog/entries.ts', 'pages/%61pi/private.tsx', 'components/ccb/Board.tsx',
    'styles/skins/Card.module.css', 'components/music/Player.tsx', 'lib/enemies/data.ts',
    'components/home/Hero.tsx', 'lib/dps/calc.ts', 'lib/base/optimizer.ts',
    'lib\\gacha\\recruitmentCalc.ts', 'pages/recruitment.tsx',
  ]);
  assert.deepEqual(crowded, [...calculator, '/game-modes/ccb', '/skins', '/music', '/stages', '/', '/dps-calculator']);
});

test('staged recruitment changes suggest both calculator views and preserve edited review links', async () => {
  const { db, close } = database();
  try {
    const { fetcher } = stagedReleaseProviders();
    // PR #525 did not touch either page entry point. Shared UI, translations
    // and test filenames should not select a feature of their own.
    const files = [
      'components/recruitment/RecruitmentTool.tsx', 'components/recruitment/strings.ts',
      'components/ui/ActionPopover.tsx', 'components/ui/useAnchoredPopover.ts',
      'lib/changelog/entries.ts', 'lib/changelog/latest.ts', 'lib/gacha/recruitmentCalc.ts',
      'lib/i18n/starter/ja.json', 'scripts/tests/test-recruitment.ts',
      'styles/recruitment/recruitment.css', 'tests/browser/recruitment-preview.spec.ts',
    ];
    const recruitment: typeof fetch = async (input, init) => {
      if (new URL(String(input)).pathname.endsWith('/pulls/' + stagedPr + '/files')) {
        return Response.json(files.map(filename => ({ filename })));
      }
      return fetcher(input, init);
    };
    const store = releaseStore(db);
    const queue = releaseQueue(store, releaseGateway('fixture-github', recruitment, 'fixture-cloudflare'));
    assert.deepEqual((await queue.snapshot()).suggested?.paths, ['/recruitment', '/recruitment/popout', '/whats-new']);
    const edited = ['/recruitment#tag=Elemental'];
    await queue.run({ action: 'queue', pullRequest: stagedPr, paths: edited }, actor);
    assert.deepEqual((await store.read(stagedSource))?.paths, edited);
  } finally { close(); }
});

test('staged snapshot suggests the unqueued merged PR and clears suggestion once queued', async () => {
  const { db, close } = database();
  try {
    const app = stagedChecksApp();
    const store = releaseStore(db);
    const { fetcher, state } = stagedReleaseProviders('fixture-github', app);
    state.authenticatedCheckStatus = 200;
    const gateway = releaseGateway('fixture-github', fetcher, 'fixture-cloudflare', app.configuration);
    const queue = releaseQueue(store, gateway);

    const before = await queue.snapshot();
    assert.equal(before.readySource, null);
    assert.equal(before.liveSource, state.productionSource);
    assert.deepEqual(before.suggested, {
      source: stagedSource,
      pullRequest: stagedPr,
      title: 'Staged planner update',
      paths: ['/pull-planner', '/admin-preview'],
    });

    const queued = await queue.run({ action: 'queue', pullRequest: stagedPr, paths: before.suggested!.paths }, actor);
    assert.equal(queued.readySource, stagedSource);
    assert.equal(queued.suggested, null);
  } finally { close(); }
});

test('staged snapshot ignores suggestion errors without failing the queue load', async () => {
  const { db, close } = database();
  try {
    const store = releaseStore(db);
    const { fetcher } = stagedReleaseProviders();
    const failingFetcher: typeof fetch = async (input, init) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/commits/' + stagedSource + '/pulls')) {
        return Response.json({ message: 'Forbidden' }, { status: 403 });
      }
      return fetcher(input, init);
    };
    const gateway = releaseGateway('fixture-github', failingFetcher, 'fixture-cloudflare');
    const queue = releaseQueue(store, gateway);
    const snap = await queue.snapshot();
    assert.equal(snap.previewSource, stagedSource);
    assert.equal(snap.readySource, null);
    assert.equal(snap.suggested, null);
  } finally { close(); }
});

test('stale needs_review rows from earlier PRs archive once a newer release is published while recent failures stay visible', async () => {
  const { db, sqlite, close } = database();
  try {
    const store = releaseStore(db);
    const oldFailed = '1'.repeat(40);
    const publishedSrc = '2'.repeat(40);
    const recentFailed = '3'.repeat(40);
    const version = 'a0000000-0000-4000-8000-000000000010';
    const reviewOrigin = 'https://immutable-arkpedia.cloudflare-1ff.workers.dev';

    await store.queue({ ...candidate, source: oldFailed, pullRequest: 185, title: 'Old amended PR', version, reviewOrigin }, actor);
    await store.start((await store.read(oldFailed))!, oldFailed, actor);
    await store.needsReview((await store.read(oldFailed))!);
    sqlite.prepare('UPDATE release_queue SET updated_at = ? WHERE source = ?').run(1_000, oldFailed);

    await store.queue({ ...candidate, source: publishedSrc, pullRequest: 278, title: 'Latest published release', version, reviewOrigin }, actor);
    await store.start((await store.read(publishedSrc))!, publishedSrc, actor);
    await store.finish((await store.read(publishedSrc))!);
    sqlite.prepare('UPDATE release_queue SET updated_at = ? WHERE source = ?').run(2_000, publishedSrc);

    await store.queue({ ...candidate, source: recentFailed, pullRequest: 279, title: 'Recent failed release', version, reviewOrigin }, actor);
    await store.start((await store.read(recentFailed))!, recentFailed, actor);
    await store.needsReview((await store.read(recentFailed))!);
    sqlite.prepare('UPDATE release_queue SET updated_at = ? WHERE source = ?').run(3_000, recentFailed);

    assert.equal((await store.read(oldFailed))?.state, 'superseded');
    assert.equal((await store.read(publishedSrc))?.state, 'published');
    assert.equal((await store.read(recentFailed))?.state, 'needs_review');

    const listed = await store.list();
    assert.deepEqual(listed.map(row => [row.source, row.state]), [
      [recentFailed, 'needs_review'],
      [publishedSrc, 'published'],
      [oldFailed, 'superseded'],
    ]);

    const unused = async () => { throw Error('Unexpected lookup.'); };
    const gateway: ReleaseGateway = {
      identity: async () => ({ source: publishedSrc, fingerprint }),
      deployment: unused, main: unused, rejected: () => false,
      // Simulate pre-rebase/amended SHAs that are NOT git ancestors of live main.
      includesRelease: async () => false,
      staged: {
        buildStatus: async () => undefined,
        ready: async () => null,
        review: async () => { throw Error('unused'); },
        activate: async () => { throw Error('unused'); },
        verify: async () => 'pending',
      },
    };
    const snap = await releaseQueue(store, gateway).snapshot();
    assert.equal(snap.entries.find(row => row.source === oldFailed)?.state, 'superseded');
    assert.equal(snap.entries.find(row => row.source === publishedSrc)?.state, 'published');
    assert.equal(snap.entries.find(row => row.source === recentFailed)?.state, 'needs_review');
  } finally { close(); }
});

test('staged snapshot archives legacy preview and older queued builds while keeping the ready build queued', async () => {
  const { db, sqlite, close } = database();
  try {
    const store = releaseStore(db);
    const legacyPreview = '4'.repeat(40);
    const oldStaged = '5'.repeat(40);
    const publishedSrc = '6'.repeat(40);
    const currentReady = '7'.repeat(40);
    const currentVersion = 'a0000000-0000-4000-8000-000000000020';
    const previousVersion = 'a0000000-0000-4000-8000-000000000019';
    const reviewOrigin = 'https://immutable-arkpedia.cloudflare-1ff.workers.dev';

    // Legacy non-versioned Preview-queue row (even with a newer timestamp than published).
    await store.queue({ ...candidate, source: legacyPreview, pullRequest: 185, title: 'Legacy Preview entry' }, actor);
    sqlite.prepare('UPDATE release_queue SET updated_at = ? WHERE source = ?').run(4_000, legacyPreview);

    // Older staged queued build from an earlier PR (not an ancestor of live main).
    await store.queue({ ...candidate, source: oldStaged, pullRequest: 199, title: 'Stale staged build', version: 'a0000000-0000-4000-8000-000000000018', reviewOrigin }, actor);
    sqlite.prepare('UPDATE release_queue SET updated_at = ? WHERE source = ?').run(1_000, oldStaged);

    // Published production release.
    await store.queue({ ...candidate, source: publishedSrc, pullRequest: 278, title: 'Live production release', version: previousVersion, reviewOrigin }, actor);
    await store.start((await store.read(publishedSrc))!, publishedSrc, actor);
    await store.finish((await store.read(publishedSrc))!);
    sqlite.prepare('UPDATE release_queue SET updated_at = ? WHERE source = ?').run(2_000, publishedSrc);

    // Current ready staged build.
    const readyBuild = { ...candidate, source: currentReady, base: publishedSrc, pullRequest: 280, title: 'Current ready build', version: currentVersion, reviewOrigin };
    await store.queue(readyBuild, actor);
    sqlite.prepare('UPDATE release_queue SET updated_at = ? WHERE source = ?').run(3_000, currentReady);

    let compareCalls = 0;
    const unused = async () => { throw Error('Unexpected lookup.'); };
    const gateway: ReleaseGateway = {
      identity: async () => ({ source: publishedSrc, fingerprint }),
      deployment: unused, main: unused, rejected: () => false,
      includesRelease: async () => { compareCalls++; return false; },
      staged: {
        buildStatus: async () => undefined,
        ready: async () => ({ ...readyBuild, previousVersion, checkRun: 280 }),
        review: async () => readyBuild,
        activate: async () => { throw Error('unused'); },
        verify: async () => 'pending',
      },
    };

    const snap = await releaseQueue(store, gateway).snapshot();
    assert.equal(snap.readySource, currentReady);
    assert.equal(snap.entries.find(row => row.source === currentReady)?.state, 'queued');
    assert.equal(snap.entries.find(row => row.source === legacyPreview)?.state, 'superseded');
    assert.equal(snap.entries.find(row => row.source === oldStaged)?.state, 'superseded');
    assert.equal(snap.entries.find(row => row.source === publishedSrc)?.state, 'published');
    assert.equal(compareCalls, 0);
  } finally { close(); }
});

test('where the newest build stands is one rule for the queue and the overview', () => {
  const row = (source: string, state: ReleaseEntry['state'], rest: Partial<ReleaseEntry> = {}): ReleaseEntry => ({
    ...candidate, source, note: null, target: null, revision: 1, state, ...rest,
  });
  const data = (rest: Partial<ReleaseQueueData>): ReleaseQueueData => ({ entries: [], previewSource: null, readySource: null, publicationEnabled: true, staged: true, ...rest });
  const suggested = { source: C, pullRequest: 175, title: 'A staged build', paths: ['/pulls'] };
  const stands = (rest: Partial<ReleaseQueueData>) => { const { at, kind, step } = releaseStanding(data(rest)); return { at, kind, step }; };

  assert.deepEqual(stands({ publicationEnabled: false }), { at: -1, kind: 'idle', step: 'unavailable' });
  assert.deepEqual(stands({ publicationEnabled: false, entries: [row(T, 'published')] }), { at: -1, kind: 'idle', step: 'unavailable' });
  assert.deepEqual(stands({}), { at: 5, kind: 'done', step: 'up_to_date' });
  assert.deepEqual(stands({ entries: [row(T, 'published')] }), { at: 5, kind: 'done', step: 'up_to_date' });
  // A publication in flight comes before everything else the answer holds.
  assert.deepEqual(stands({ entries: [row(A, 'publishing'), row(B, 'queued')], readySource: B, suggested }), { at: 4, kind: 'running', step: 'publishing' });
  assert.deepEqual(stands({ entries: [row(A, 'queued')], readySource: A, previewSource: A, suggested }), { at: 4, kind: 'next', step: 'ready' });
  // A staged build is suggested until the queue holds a queued row for it.
  assert.deepEqual(stands({ suggested }), { at: 3, kind: 'next', step: 'suggested' });
  assert.equal(releaseStanding(data({ suggested })).suggested, suggested);
  assert.deepEqual(stands({ entries: [row(C, 'queued')], previewSource: C, suggested }), { at: 3, kind: 'next', step: 'queued' });
  assert.deepEqual(stands({ build: { source: A, state: 'checking' } }), { at: 1, kind: 'running', step: 'checking' });
  assert.deepEqual(stands({ build: { source: A, state: 'staging' } }), { at: 2, kind: 'running', step: 'staging' });
  assert.deepEqual(stands({ build: { source: A, state: 'needs_review' } }), { at: 1, kind: 'stuck', step: 'build_needs_review' });
  // A queued build that is not the one on the review copy cannot be reviewed as it stands.
  assert.deepEqual(stands({ entries: [row(A, 'queued')], previewSource: B }), { at: 3, kind: 'stuck', step: 'needs_review' });
  assert.deepEqual(stands({ entries: [row(A, 'needs_review')] }), { at: 3, kind: 'stuck', step: 'needs_review' });

  // The live build is the one production reports; without a report, the newest published.
  const older = row(A, 'published', { pullRequest: 170, updatedAt: 1 });
  const newer = row(B, 'published', { pullRequest: 171, updatedAt: 2 });
  assert.equal(liveRelease(data({ entries: [older, newer] }))?.source, B);
  assert.equal(liveRelease(data({ entries: [older, newer], liveSource: A }))?.source, A);
  assert.equal(liveRelease(data({ entries: [older, newer], liveSource: C })), null);
  assert.equal(liveRelease(data({ entries: [row(A, 'queued')] })), null);
});
