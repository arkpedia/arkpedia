import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import yaml from 'js-yaml';
import { verifyPlannerBundle, readPilotBuild, readPilotConfig, pilotBuildEnvironment } from '../deploy/cloudflare-pilot.mjs';

test('ready PRs check the real production Worker before merge without publication permissions', () => {
  const workflow = yaml.load(readFileSync('.github/workflows/check.yml', 'utf8'));
  const job = workflow.jobs['production-build'];
  assert.equal(job.needs, 'seen');
  assert.equal(job['runs-on'], 'ubuntu-latest', 'premerge builds cannot take the deploy-only NAS runner');
  assert.equal(job.if, workflow.jobs.check.if, 'same exact-tree reuse and draft rules as application checks');
  assert.deepEqual(job.permissions, { contents: 'read' });
  assert.equal(job.steps.find(step => step.run === 'npm run cf:build')?.env.NODE_OPTIONS, '--max-old-space-size=4096');
  assert.ok(job.steps.some(step => step.run === 'node scripts/content/pull-data.mjs'));
  const serialized = JSON.stringify(job);
  assert.doesNotMatch(serialized, /secrets\.|CLOUDFLARE_API_TOKEN|wrangler deploy|migrations apply/);
  const temp = job.steps.findIndex(step => step.name === 'Use disk-backed temporary storage');
  assert.ok(temp >= 0 && temp < job.steps.findIndex(step => step.run === 'npm ci'));
});

function fixture(t, value) {
  const directory = mkdtempSync(join(tmpdir(), 'arkpedia-pilot-test-'));
  const file = join(directory, 'config.json');
  writeFileSync(file, JSON.stringify(value));
  t.after(() => { unlinkSync(file); rmdirSync(directory); });
  return file;
}

test('pilot configuration retains the existing account, cache and queue resources', () => {
  const config = readPilotConfig();
  assert.equal(config.name, 'arkpedia');
  assert.equal(config.vars.ARKPEDIA_DEPLOYMENT_ROLE, 'production');
  assert.equal(config.vars.ARKPEDIA_CONTENT_CHANNEL, 'live');
  assert.deepEqual(config.triggers, { crons: ['17 4 * * *', '0 10,11 * * *', '*/5 * * * *'] });
});

for (const [name, change] of Object.entries({
  'new route': config => { config.routes = [{ pattern: 'arkpedia.net/*' }]; },
  're-enabled workers.dev': config => { config.workers_dev = true; },
  'changed statistics schedule': config => { config.triggers.crons = ['* * * * *']; },
  'environment override': config => { config.env = { production: {} }; },
  'different Worker': config => { config.name = 'arkpedia-staging'; },
  'different account': config => { config.account_id = 'another-account'; },
  'different database': config => { config.d1_databases[0].database_id = 'another-database'; },
  'missing request limits': config => { delete config.ratelimits; },
  'Preview request limit namespace': config => { config.ratelimits[0].namespace_id = '2026110101'; },
  'disabled production accounts': config => { delete config.vars.ARKPEDIA_ACCOUNTS_ENABLED; },
  'different cache': config => { config.r2_buckets[0].bucket_name = 'arkpedia-staging-cache'; },
  'wrong self reference': config => { config.services[0].service = 'arkpedia-staging'; },
  'changed queue migration': config => { config.migrations[0].tag = 'v2'; },
  'account-free staging role': config => { config.vars.ARKPEDIA_DEPLOYMENT_ROLE = 'staging'; },
  'different account origin': config => { config.vars.ARKPEDIA_AUTH_URL = 'https://untrusted.example'; },
  'development content': config => { config.vars.ARKPEDIA_CONTENT_CHANNEL = 'dev-live'; },
})) {
  test(`pilot check refuses ${name}`, t => {
    const config = readPilotConfig();
    change(config);
    assert.throws(() => readPilotConfig(fixture(t, config)));
  });
}

test('build environment removes credentials and content/test overrides without changing the parent', () => {
  const parent = { PATH: '/bin', CLOUDFLARE_API_TOKEN: 'dummy-only', BETTER_AUTH_SECRET: 'dummy-only', VERCEL_PROJECT_ID: 'dummy', ARKPEDIA_CONTENT_PILOT_ORIGIN: 'http://localhost:9999', ARKPEDIA_CONTENT_TEST: '1', ARKPEDIA_CONTENT_CHANNEL: 'dev-live', ARKPEDIA_DEPLOYMENT_ROLE: 'staging' };
  const before = { ...parent };
  Object.assign(parent, { TWITCH_CLIENT_ID: 'dummy', TWITCH_CLIENT_SECRET: 'dummy', YOUTUBE_API_KEY: 'dummy' });
  Object.assign(before, { TWITCH_CLIENT_ID: 'dummy', TWITCH_CLIENT_SECRET: 'dummy', YOUTUBE_API_KEY: 'dummy' });
  const child = pilotBuildEnvironment(parent);
  assert.deepEqual(parent, before);
  assert.deepEqual(child, { PATH: '/bin', ARKPEDIA_WORKER: '1', ARKPEDIA_CONTENT_CHANNEL: 'live', ARKPEDIA_DEPLOYMENT_ROLE: 'production' });
});

test('pilot build proof requires exact clean source and the live production contract', t => {
  const commit = 'a'.repeat(40);
  const valid = { commit, dirty: false, deploymentRole: 'production', contentChannel: 'live', contentSchema: 2, codeFingerprint: 'b'.repeat(64) };
  assert.deepEqual(readPilotBuild(commit, valid.codeFingerprint, fixture(t, valid)), valid);
  for (const override of [{ commit: 'c'.repeat(40) }, { dirty: true }, { deploymentRole: 'staging' }, { contentChannel: 'dev-live' }, { contentSchema: 1 }, { codeFingerprint: '' }, { codeFingerprint: 'c'.repeat(64) }]) {
    assert.throws(() => readPilotBuild(commit, valid.codeFingerprint, fixture(t, { ...valid, ...override })));
  }
});

test('legacy aliases lead directly to current public pages without chains', () => {
  const { routes } = JSON.parse(readFileSync('config/pilot-route-aliases.json', 'utf8'));
  assert.equal(routes['/free-op'], '/reward-tracker');
  assert.equal(routes['/planner'], '/operator-planner');
  assert.equal(routes['/community-hub'], '/world');
  for (const [source, destination] of Object.entries(routes)) {
    assert.notEqual(source, destination);
    assert.equal(routes[destination], undefined, `redirect cycle or chain at ${source}`);
    const candidates = [`pages${destination}.tsx`, `pages${destination}/index.tsx`];
    assert.ok(candidates.some(file => { try { readFileSync(file); return true; } catch { return false; } }), `missing canonical page ${destination}`);
  }
});

test('production enables accounts independently from the Preview-only optimizer', async () => {
  const { execFileSync } = await import('node:child_process');
  for (const [role, worker, accounts, optimizer] of [
    ['production', '1', '1', ''], ['staging', '1', '1', '1'], ['production', '', '1', ''],
  ]) {
    const result = JSON.parse(execFileSync(process.execPath, ['-e', 'console.log(JSON.stringify(require("./next.config.js")().env))'], {
      encoding: 'utf8', env: { ...process.env, ARKPEDIA_DEPLOYMENT_ROLE: role, ARKPEDIA_WORKER: worker },
    }));
    assert.equal(result.ARKPEDIA_CLOUD_ACCOUNTS, accounts);
    assert.equal(result.ARKPEDIA_BASE_OPTIMIZER, optimizer);
    assert.equal(result.ARKPEDIA_PREVIEW, role === 'staging' ? '1' : '');
  }
  const wrapper = readFileSync('scripts/deploy/production-worker.mjs', 'utf8');
  assert.match(wrapper, /protectPreviewRequest\(request, env/);
  assert.match(wrapper, /export \{ DOQueueHandler \}/);
});

test('production planner requires historical IS1 and matching snapshots for every advertised season', t => {
  const dir = mkdtempSync(join(tmpdir(), 'arkpedia-planner-test-'));
  const files = new Set();
  t.after(() => {
    for (const file of files) unlinkSync(join(dir, file));
    rmdirSync(dir);
  });
  const write = (file, value) => {
    writeFileSync(join(dir, file), JSON.stringify(value));
    files.add(file);
  };
  const themes = [2, 3, 4, 5, 6, 7].map(id => ({ id }));
  write('themes.json', { themes });
  assert.throws(() => verifyPlannerBundle(dir), /theme-1.json/);
  write('theme-1.json', { id: 1 });
  for (const season of [1, 2, 3, 4, 5, 6, 7]) {
    write(`stages-${season}.json`, { season, stages: [{}], difficulties: [{}] });
    write(`runs-${season}.json`, { season, artifacts: [{}] });
  }
  verifyPlannerBundle(dir);
  write('themes.json', { themes: themes.slice(1) });
  assert.throws(() => verifyPlannerBundle(dir), /IS2 missing/);
  write('themes.json', { themes: [...themes, { id: 8 }] });
  assert.throws(() => verifyPlannerBundle(dir), /stages-8.json/);
  write('stages-8.json', { season: 8, stages: [{}], difficulties: [{}] });
  write('runs-8.json', { season: 7, artifacts: [{}] });
  assert.throws(() => verifyPlannerBundle(dir), /Incomplete IS8/);
});
