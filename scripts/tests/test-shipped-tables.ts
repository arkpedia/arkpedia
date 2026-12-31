import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { SHIPPED_TABLES, readShippedTable } from '../../lib/content/shippedTable';
import { GUIDE_DRAFTS, RECORD_DRAFTS, SHIPPED, STARTER_PACKS, shipTables } from '../build/ship-tables.mjs';
import { recordDrafts, starterPack } from '../../lib/i18n/starterPacks';
import { guideDrafts, guideSources } from '../../lib/i18n/guideDraftPacks';

/* The Worker reads these tables from its static files rather than compiling them into handler.mjs
   (lib/content/shippedTable.ts): regional-schedules.json was 3.45 MB of a 20.48 MB bundle. */

const tempRoot = (files: Record<string, string>) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arkpedia-shipped-'));
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return root;
};

test('a shipped table is read from data/ where it is on disk, and from the static files where it is not', async () => {
  const asked: string[] = [];
  const assets = { fetch: async (request: Request) => { asked.push(new URL(request.url).pathname); return new Response('{"from":"assets"}', { status: 200 }); } };
  const onDisk = tempRoot({ 'data/regional-schedules.json': '{"from":"disk"}' });
  assert.deepEqual(await readShippedTable('regional-schedules.json', { root: onDisk, assets }), { from: 'disk' });
  assert.deepEqual(asked, [], 'prerendering and the export never ask the binding');
  const worker = tempRoot({});
  assert.deepEqual(await readShippedTable('regional-schedules.json', { root: worker, assets }), { from: 'assets' });
  assert.deepEqual(asked, ['/_tables/regional-schedules.json']);
  const missing = { fetch: async () => new Response('', { status: 404 }) };
  await assert.rejects(readShippedTable('regional-schedules.json', { root: worker, assets: missing }), /HTTP 404/);
});

test('off the Worker a file missing from disk is an error, never a call for the Cloudflare context', async () => {
  // getCloudflareContext({ async: true }) under `next start` starts a platform proxy that hands
  // every later route emulated bindings; the guard must refuse before importing OpenNext.
  await assert.rejects(readShippedTable('regional-schedules.json', { root: tempRoot({}) }), /read only on the Worker/);
});

test('the build copies exactly the tables the reader names into public/_tables, which git ignores', () => {
  assert.deepEqual([...SHIPPED].sort(), [...SHIPPED_TABLES].sort());
  const root = tempRoot({...Object.fromEntries(SHIPPED.map(file=>[`data/${file}`,file==='regional-schedules.json'?'{"version":1,"servers":{}}':'[]'])),
    [`${GUIDE_DRAFTS}/ja.json`]:'{"char_002_amiya":{}}', [`${GUIDE_DRAFTS}/sources.json`]:'{}', [`${GUIDE_DRAFTS}/README.md`]:'not json', [`${STARTER_PACKS}/ja.json`]:'{"chrome:skip":"スキップ"}', [`${RECORD_DRAFTS}/ja.json`]:'{}'});
  assert.deepEqual(shipTables(root), [...SHIPPED.map(file=>`public/_tables/${file}`), 'public/_guide-drafts/ja.json', 'public/_guide-drafts/sources.json', 'public/_starter-packs/ja.json', 'public/_record-drafts/ja.json']);
  assert.equal(fs.readFileSync(path.join(root, 'public/_starter-packs/ja.json'), 'utf8'), '{"chrome:skip":"スキップ"}');
  assert.equal(fs.readFileSync(path.join(root, 'public/_guide-drafts/ja.json'), 'utf8'), '{"char_002_amiya":{}}');
  assert.equal(fs.readFileSync(path.join(root, 'public/_tables/regional-schedules.json'), 'utf8'), '{"version":1,"servers":{}}');
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  for(const builder of ['build-operator-search.ts','build-community-stage-catalogue.ts','build-dps-enemies.ts'])assert.ok(pkg.scripts['generate:public'].indexOf(builder)<pkg.scripts['generate:public'].indexOf('ship-tables.mjs'),'generate catalogues before shipping them');
  assert.ok(fs.readFileSync('.gitignore', 'utf8').split('\n').includes('/public/_tables/'));
  assert.ok(fs.readFileSync('.gitignore', 'utf8').split('\n').includes('/public/_guide-drafts/'));
  assert.ok(fs.readFileSync('.gitignore', 'utf8').split('\n').includes('/public/_starter-packs/'));
  assert.ok(fs.readFileSync('.gitignore', 'utf8').split('\n').includes('/public/_record-drafts/'));
  // A pin from before the glossary's stage has no game-terms.json: everything else still ships.
  const folders = { [`${GUIDE_DRAFTS}/sources.json`]: '{}', [`${STARTER_PACKS}/ja.json`]: '{}', [`${RECORD_DRAFTS}/ja.json`]: '{}' };
  const older = tempRoot({ ...folders, ...Object.fromEntries(SHIPPED.filter(file => file !== 'game-terms.json').map(file => [`data/${file}`, '[]'])) });
  assert.deepEqual(shipTables(older).filter(file => file.startsWith('public/_tables/')), SHIPPED.filter(file => file !== 'game-terms.json').map(file => `public/_tables/${file}`));
  const required = tempRoot({ ...folders, ...Object.fromEntries(SHIPPED.filter(file => file !== 'event-rewards.json').map(file => [`data/${file}`, '[]'])) });
  assert.throws(() => shipTables(required), /ENOENT/, 'any other table is still required');
});

test("the site text's AI translations are read from disk where they are, from the static files on the Worker, and never compiled in", async () => {
  const asked: string[] = [];
  const assets = { fetch: async (request: Request) => { asked.push(new URL(request.url).pathname); return new Response('{"from":"assets"}', { status: 200 }); } };
  assert.deepEqual(await starterPack('ja', { root: tempRoot({ [`${STARTER_PACKS}/ja.json`]: '{"from":"disk"}' }), assets }), { from: 'disk' });
  assert.deepEqual(asked, []);
  assert.deepEqual(await starterPack('ko', { root: tempRoot({}), assets }), { from: 'assets' });
  assert.deepEqual(asked, ['/_starter-packs/ko.json']);
  assert.equal(await starterPack('xx', { root: tempRoot({}), assets }), null, 'a language with no pack asks nothing');
  await assert.rejects(starterPack('fr', { root: tempRoot({}), assets: { fetch: async () => new Response('', { status: 404 }) } }), /HTTP 404/);
  assert.deepEqual(await recordDrafts('ja', { root: tempRoot({ [`${RECORD_DRAFTS}/ja.json`]: '{"from":"disk"}' }), assets }), { from: 'disk' });
  assert.deepEqual(await recordDrafts('ko', { root: tempRoot({}), assets }), { from: 'assets' });
  assert.deepEqual(asked, ['/_starter-packs/ko.json', '/_record-drafts/ko.json']);
  assert.equal(await recordDrafts('xx', { root: tempRoot({}), assets }), null);
  // A page's own modules are compiled for the server too (pages router), so no code may import them.
  const importers = spawnSync('git', ['grep', '-lE', String.raw`(import\(|from ).*(i18n/)?(starter|record-drafts)/`, '--', 'components', 'lib', 'pages'], { encoding: 'utf8' }).stdout.trim();
  assert.equal(importers, '', `read the packs through starterPacks.ts or /_starter-packs/, never import them: ${importers}`);
});

test("the guides' AI drafts are read from disk where they are, from the static files on the Worker, and never compiled in", async () => {
  const asked: string[] = [];
  const assets = { fetch: async (request: Request) => { asked.push(new URL(request.url).pathname); return new Response('{"from":"assets"}', { status: 200 }); } };
  const onDisk = tempRoot({ [`${GUIDE_DRAFTS}/ja.json`]: '{"from":"disk"}' });
  assert.deepEqual(await guideDrafts('ja', { root: onDisk, assets }), { from: 'disk' });
  assert.deepEqual(asked, []);
  const worker = tempRoot({});
  assert.deepEqual(await guideDrafts('ja', { root: worker, assets }), { from: 'assets' });
  assert.deepEqual(await guideSources({ root: worker, assets }), { from: 'assets' });
  assert.deepEqual(asked, ['/_guide-drafts/ja.json', '/_guide-drafts/sources.json']);
  assert.equal(await guideDrafts('xx', { root: worker, assets }), null, 'a language with no drafts asks nothing');
  await assert.rejects(guideDrafts('ko', { root: worker, assets: { fetch: async () => new Response('', { status: 404 }) } }), /HTTP 404/, 'a draft the Worker cannot read is an error, not an empty guide');
  const result = await build({ entryPoints: ['lib/i18n/guideDraftPacks.ts', 'lib/i18n/guideReader.ts'], bundle: true, write: false,
    outdir: '.cache/shipped-table-test', platform: 'node', format: 'esm', packages: 'external', metafile: true });
  assert.ok(!Object.keys(result.metafile!.inputs).some(file => file.includes('guide-drafts/')), 'the drafts stay out of handler.mjs');
  // A page's own modules are compiled for the server too (pages router), so no code may import them.
  const importers = spawnSync('git', ['grep', '-lE', String.raw`(import\(|from ).*guide-drafts/`, '--', 'components', 'lib', 'pages'], { encoding: 'utf8' }).stdout.trim();
  assert.equal(importers, '', `read the drafts through guideDraftPacks.ts or /_guide-drafts/, never import them: ${importers}`);
});

test('Worker artwork packing restores the original file order, duplicates, paths and hashes', () => {
  const pack = createRequire(import.meta.url)('../build/worker-asset-index.cjs') as (source: string) => string;
  const mixed = {
    files: ['root.ico', 'icons/a.png', 'icons/b.png', 'icons/sub/複雑.webp', 'icons/c.png', 'icons/a.png', 'end.svg'],
    hashes: { 'root.ico': '01234567', 'icons/sub/複雑.webp': '89abcdef' },
  };
  for (const source of [JSON.stringify(mixed), fs.readFileSync('data/assets/public-asset-index.json', 'utf8')]) {
    const output = { exports: {} };
    runInNewContext(pack(source), { module: output });
    assert.deepEqual(structuredClone(output.exports), JSON.parse(source));
  }
});

test('stage and farming code keep the stage index out of the Worker', async () => {
  const result = await build({
    entryPoints: ['lib/stages/stages.ts', 'lib/stages/stageContents.ts', 'lib/farming/farmingSources.ts', 'pages/stages/content/[id].tsx'],
    bundle: true, write: false, outdir: '.cache/shipped-table-test', platform: 'node', format: 'esm',
    packages: 'external', metafile: true, loader: { '.css': 'empty' },
  });
  const inputs = Object.keys(result.metafile.inputs);
  assert.ok(!inputs.includes('public/stages-index.json'));
});

test("the Worker's build leaves the regional table out of the server code", () => {
  const source = fs.readFileSync('lib/time/regionalServer.ts', 'utf8');
  assert.doesNotMatch(source, /^import [^\n]*@\/data\/regional-schedules\.json/m, 'no static import: webpack would compile it in everywhere');
  assert.match(source, /process\.env\.ARKPEDIA_WORKER === '1'\s*\?\s*readShippedTable/, 'the constant is tested at the call site, the import in the other branch');
});

test('Worker shop and campaign APIs keep page-only catalogues out of the separate API bundle', async () => {
  const result = await build({
    entryPoints: ['pages/api/account-import/event-shops.ts', 'pages/api/dashboard/campaigns.ts', 'pages/api/sponsor-campaigns.ts'],
    bundle: true, write: false, outdir: '.cache/shipped-table-test', platform: 'node', format: 'esm',
    packages: 'external', metafile: true, define: { 'process.env.ARKPEDIA_WORKER': '"1"' },
  });
  const inputs = Object.keys(result.metafile.inputs);
  assert.ok(inputs.includes('lib/pulls/releasedPlannerEvents.ts'), 'older releases still resolve projected shop windows');
  assert.ok(inputs.includes('lib/dashboard/publishedCampaignEvents.ts'), 'campaigns still follow published windows');
  assert.deepEqual(inputs.filter(file => /^data\/(?:assets\/public-asset-index|skins|pull-sources|headhunting_banners)\.json$/.test(file)), []);
});

test('production compilation leaves community catalogues and the Preview snapshot out of Worker code',async()=>{
  for(const preview of ['', '1']){
    const result=await build({entryPoints:['lib/polls/pull-poll-catalogue.ts','lib/community/catalogues.ts','lib/community/preview-statistics.ts','lib/music/youtubeContextServer.ts','lib/operators/operatorTextServer.ts'],
      bundle:true,write:false,outdir:'.cache/shipped-table-test',platform:'node',format:'esm',packages:'external',metafile:true,
      define:{'process.env.ARKPEDIA_WORKER':'"1"','process.env.ARKPEDIA_PREVIEW':JSON.stringify(preview)}});
    const inputs=Object.keys(result.metafile!.inputs);
    assert.ok(!inputs.some(file=>file.endsWith('lib/pulls/schedule.ts') || /data\/(?:pull-sources|headhunting_banners)\.json$/.test(file)), 'poll rosters come from published pages or ASSETS');
    assert.ok(!inputs.some(file=>/data\/(?:operator-translations|combat-keywords|combat-keyword-supplement|base-skill-glossary)\.json$/.test(file)), 'operator text supplements come from ASSETS instead of the cold-start bundle');
    assert.ok(!inputs.some(file=>/data\/(?:community-.*|account)-catalogue\.json$/.test(file)),'catalogues come from ASSETS');
    assert.ok(!inputs.some(file=>file.endsWith('lib/music/youtubeContextLocal.ts') || /data\/(?:skins|skin-availability-windows|skin-shop-rotations)\.json$/.test(file)), 'video relevance reads published records; local source fallbacks stay out of the Worker');
    assert.equal(inputs.some(file=>file.endsWith('config/preview-community-statistics.json')),preview==='1','only Preview compiles its snapshot');
  }
});

test("the Worker's build reads the free rewards catalogue and the DPS enemy presets from its static files", async () => {
  // 0.79 MB and 0.45 MB of handler.mjs on 2026-12-15, when it was 10 KB under its budget.
  const result = await build({ entryPoints: ['lib/pulls/sources.ts', 'lib/pulls/freeRewardCatalogue.ts', 'pages/reward-tracker.tsx', 'pages/dps-calculator.tsx'],
    bundle: true, write: false, outdir: '.cache/shipped-table-test', platform: 'node', format: 'esm', packages: 'external', metafile: true,
    loader: { '.css': 'empty', '.module.css': 'empty' }, define: { 'process.env.ARKPEDIA_WORKER': '"1"' } });
  const inputs = Object.keys(result.metafile!.inputs);
  assert.deepEqual(inputs.filter(file => /data\/(?:free-rewards|dps-enemy-presets)\.json$/.test(file)), [], 'read through readShippedTable on the Worker');
  for (const file of ['lib/pulls/sources.ts', 'pages/reward-tracker.tsx', 'pages/events/[slug].tsx', 'pages/dps-calculator.tsx']) {
    const source = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(source, /^import [^\n]*@\/data\/(?:free-rewards|dps-enemy-presets)\.json/m, `${file}: no static import, webpack would compile it in everywhere`);
    // A dynamic import is allowed only in the other branch of the Worker constant, as in readFreeRewardCatalogue.
    assert.doesNotMatch(source, /import\(['"]@\/data\/free-rewards\.json/, `${file}: read it through readFreeRewardCatalogue`);
  }
});

test('event rewards remain intact through build copying and the Worker ASSETS fallback', async () => {
  const rewards = {
    globalHomeCosmetics: { tm_example: { name: 'Preview theme', purchasePacks: ['preview_pack'] } },
    events: { collab: { packs: [{ source: 'CN', offers: [{ name: 'Preview pack', contents: [{ name: 'Orundum', count: 600 }] }] }] } },
  };
  const bytes = JSON.stringify(rewards);
  const root = tempRoot({...Object.fromEntries(SHIPPED.map(file => [`data/${file}`, file === 'event-rewards.json' ? bytes : '[]'])), [`${GUIDE_DRAFTS}/sources.json`]: '{}', [`${STARTER_PACKS}/ja.json`]: '{}', [`${RECORD_DRAFTS}/ja.json`]: '{}'});
  shipTables(root);
  const copied = fs.readFileSync(path.join(root, 'public/_tables/event-rewards.json'), 'utf8');
  assert.equal(copied, bytes);
  fs.rmSync(path.join(root, 'data'), { recursive: true });
  const actual = await readShippedTable('event-rewards.json', { root, assets: { fetch: async request => {
    assert.equal(new URL(request.url).pathname, '/_tables/event-rewards.json');
    return new Response(copied);
  } } });
  assert.deepEqual(actual, rewards);
  const page = fs.readFileSync('pages/events/[slug].tsx', 'utf8');
  assert.doesNotMatch(page, /import\(['"]@\/data\/event-rewards\.json/);
  assert.match(page, /readShippedTable<CosmeticRewardData>\('event-rewards.json'\)/);
});

test('event store fallbacks read the same shipped records instead of bundling the catalogue', async () => {
  const stores = { events: { collab: { region: 'CN', stores: [] } } };
  const bytes = JSON.stringify(stores);
  const root = tempRoot({...Object.fromEntries(SHIPPED.map(file => [`data/${file}`, file === 'event-stores.json' ? bytes : '[]'])), [`${GUIDE_DRAFTS}/sources.json`]: '{}', [`${STARTER_PACKS}/ja.json`]: '{}', [`${RECORD_DRAFTS}/ja.json`]: '{}'});
  shipTables(root);
  assert.equal(fs.readFileSync(path.join(root, 'public/_tables/event-stores.json'), 'utf8'), bytes);
  fs.rmSync(path.join(root, 'data'), { recursive: true });
  const actual = await readShippedTable('event-stores.json', { root, assets: { fetch: async request => {
    assert.equal(new URL(request.url).pathname, '/_tables/event-stores.json');
    return new Response(bytes);
  } } });
  assert.deepEqual(actual, stores);
  const page = fs.readFileSync('pages/events/[slug].tsx', 'utf8');
  assert.doesNotMatch(page, /import\(['"]@\/data\/event-stores\.json/);
  assert.match(page, /readShippedTable<EventStoresFile>\('event-stores.json'\)/);
});

test('IS ships matched season pairs only and drops obsolete snapshots on rebuild', async () => {
  const root = tempRoot({
    ...Object.fromEntries(SHIPPED.map(file => [`data/${file}`, '[]'])),
    [`${GUIDE_DRAFTS}/sources.json`]: '{}', [`${STARTER_PACKS}/ja.json`]: '{}', [`${RECORD_DRAFTS}/ja.json`]: '{}',
    'data/is-planner/theme-1.json': '{"id":1}',
    'data/is-planner/stages-2.json': '{"season":2}',
    'data/is-planner/stages-6.json': '{"season":6}',
    'data/is-planner/runs-6.json': '{"season":6}',
    'public/_tables/is-planner/runs-2.json': '{"season":2}',
  });
  shipTables(root);
  assert.deepEqual(fs.readdirSync(path.join(root, 'public/_tables/is-planner')).sort(), ['runs-6.json', 'stages-6.json', 'theme-1.json']);
  fs.writeFileSync(path.join(root, 'data/is-planner/runs-2.json'), '{"season":4}');
  assert.throws(() => shipTables(root), /Wrong season/);
  const result = await build({ entryPoints: ['pages/api/is-planner/[season].ts'], bundle: true, write: false,
    platform: 'node', format: 'esm', packages: 'external', metafile: true, define: { 'process.env.ARKPEDIA_WORKER': '"1"' } });
  assert.equal(Object.keys(result.metafile!.inputs).some(file => file.includes('data/is-planner/')), false);
});

test('Worker code leaves the story fallback and profile avatar catalogue in static files', async () => {
  const result = await build({
    entryPoints: ['lib/story/storyMapData.ts', 'lib/cloud-account/profile-api.ts'],
    bundle: true, write: false, outdir: '.cache/shipped-story-profile-test', platform: 'node',
    format: 'esm', packages: 'external', metafile: true, define: { 'process.env.ARKPEDIA_WORKER': '"1"' },
  });
  const embedded = Object.keys(result.metafile!.inputs).filter(file =>
    /data\/(story-map|story-chapters|story-library|profile-avatars)\.json$/.test(file));
  assert.deepEqual(embedded, []);
  const { bundledStoryMap, bundledStoryLibrary, shippedStoryMap, shippedStoryLibrary, shippedStoryChapters } =
    await import('../../lib/story/storyMapData');
  const { storyLibraryArt } = await import('../../lib/story/storyLibraryArt');
  const map = await shippedStoryMap();
  assert.deepEqual(map, bundledStoryMap());
  assert.deepEqual(storyLibraryArt(await shippedStoryLibrary(), map), bundledStoryLibrary());
  assert.deepEqual(await shippedStoryChapters(), JSON.parse(fs.readFileSync('data/story-chapters.json', 'utf8')));
});
