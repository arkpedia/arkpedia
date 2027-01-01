import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bundledMediaMap } from '../build/bundled-media-map.mjs';
import { mediaRevision, validateMediaDelivery, MAX_MEDIA_DELIVERY_BYTES } from '../../lib/assets/mediaDelivery.mjs';
const repo='arkpedia-l2d-assets', old='a'.repeat(40), current='b'.repeat(40), base='c'.repeat(40), physical='d'.repeat(40);
const entrances={baseUrl:`https://assets.arkpedia.net/arkpedia/${repo}/${old}/`,entries:[{folder:'event-transitions/players/cn/act50side/abcdef123456'}]};
const native={version:1,baseRevision:base,overrides:{
  'event-transitions/players/cn/act50side/abcdef123456':physical,
  'event-transitions/players/cn/act50side/abcdef123456/audio':physical,
  'event-transitions/runtime':old,
  'models/unrelated/123456abcdef':old,
}};
test('shared preview and poll roots retain nested overrides, the original base and scoped v2 files', () => {
  const image = 'arkpedia-image-assets';
  const scope = { fullReferences: new Set(), imageRoots: new Map([[`${image}/${old}`, new Set(['stages-images', 'headhunting-banner-images'])]]) };
  const broad = { version: 1, baseRevision: base, overrides: {
    'stages-images': old, 'stages-images/ch1': physical, 'stages-images-copy': current,
    'headhunting-banner-images': current, 'unrelated-icons': old,
  } };
  const result = bundledMediaMap(image, old, broad, scope);
  assert.deepEqual(Object.keys(result.overrides), ['stages-images', 'stages-images/ch1', 'headhunting-banner-images']);
  for (const path of ['stages-images/map.webp', 'stages-images/ch1/1.webp', 'stages-images/ch2/2.webp', 'headhunting-banner-images/A #1.webp']) {
    assert.equal(mediaRevision({ [image]: { [old]: result } }, image, old, path, true),
      mediaRevision({ [image]: { [old]: broad } }, image, old, path, true));
  }
  const v2 = { ...broad, version: 2, files: {
    [physical]: { 'stages-images': ['map.webp'], 'stages-images-copy': ['ignored.webp'] },
    [old]: { 'stages-images/ch1': ['1.webp'], 'headhunting-banner-images': ['A #1.webp'] },
    [current]: { 'unrelated-icons': ['ignore.webp'] },
  } };
  const compact = bundledMediaMap(image, old, v2, scope);
  assert.deepEqual(compact, { ...result, version: 2, files: {
    [physical]: { 'stages-images': ['map.webp'] }, [old]: v2.files[old],
  } });
  for (const path of ['stages-images/map.webp', 'stages-images/ch1/1.webp', 'stages-images/ch1/2.webp', 'headhunting-banner-images/A%20%231.webp']) {
    assert.equal(mediaRevision({ [image]: { [old]: compact } }, image, old, path),
      mediaRevision({ [image]: { [old]: v2 } }, image, old, path));
  }
  scope.fullReferences.add(`${image}/${old}`);
  assert.equal(bundledMediaMap(image, old, broad, scope), broad);
  assert.equal(bundledMediaMap(image, old, v2, scope), v2);
});
test('entrance-only projection preserves all event paths, nested assets and shared runtime targets',()=>{
  const compact=bundledMediaMap(repo,old,native,{entrances,fullReferences:new Set()});
  const before={[repo]:{[old]:native}},after={[repo]:{[old]:compact}};
  for(const file of ['event-transitions/players/cn/act50side/abcdef123456/scene.json','event-transitions/players/cn/act50side/abcdef123456/audio/entrance.mp3','event-transitions/runtime/player.js']){
    assert.equal(mediaRevision(after,repo,old,file),mediaRevision(before,repo,old,file));
  }
  assert.ok(!Object.hasOwn(compact.overrides,'models/unrelated/123456abcdef'));
  // Re-basing picks the most frequent target among event-transitions groups (physical), shrinking overrides.
  assert.equal(compact.baseRevision,physical);
  assert.ok(!Object.hasOwn(compact.overrides,'event-transitions/players/cn/act50side/abcdef123456'));
});
test('a time-based entrance keeps both physical folders in the scoped map', () => {
  const folder = 'event-transitions/players/en/act27sre/bd6f36d0c595';
  const timed = { ...entrances, entries: [{ folder, variants: [{ suffix: 'day' }, { suffix: 'night' }] }] };
  const maps = { ...native, overrides: {
    ...native.overrides, [folder + '/day']: physical, [folder + '/night']: current,
  } };
  const compact = bundledMediaMap(repo, old, maps, { entrances: timed, fullReferences: new Set() });
  const result = { [repo]: { [old]: compact } };
  assert.equal(mediaRevision(result, repo, old, folder + '/day/scene.json'), physical);
  assert.equal(mediaRevision(result, repo, old, folder + '/night/menu.webp'), current);
  assert.ok(!Object.hasOwn(compact.overrides, 'models/unrelated/123456abcdef'));
});
test('broad game-data use, other revisions and unrecognized catalogue layouts retain complete maps',()=>{
  const fullReferences=new Set([`${repo}/${old}`]);
  assert.equal(bundledMediaMap(repo,old,native,{entrances,fullReferences}),native);
  assert.equal(bundledMediaMap(repo,current,native,{entrances,fullReferences:new Set()}),native);
  for(const catalogue of [{baseUrl:entrances.baseUrl},{...entrances,entries:[]},{...entrances,entries:[{folder:'models/operator/hash'}]},{...entrances,entries:[{folder:'event-transitions/../models'}]}]){
    assert.equal(bundledMediaMap(repo,old,native,{entrances:catalogue,fullReferences:new Set()}),native);
  }
});
test('duplicate historical model mappings can be omitted without raising the combined limit',()=>{
  const oldMap={...native,overrides:{...native.overrides,...Object.fromEntries(Array.from({length:960},(_,i)=>[`models/char_${i}/abcdef123456`,physical]))}};
  const currentMap={...oldMap,baseRevision:physical};
  const original={[repo]:{[old]:oldMap,[current]:currentMap}};
  assert.ok(Buffer.byteLength(JSON.stringify(original))>MAX_MEDIA_DELIVERY_BYTES);
  assert.throws(()=>validateMediaDelivery(original),/size/);
  const compact={[repo]:{[old]:bundledMediaMap(repo,old,oldMap,{entrances,fullReferences:new Set([`${repo}/${current}`])}),[current]:currentMap}};
  validateMediaDelivery(compact);
  assert.ok(Buffer.byteLength(JSON.stringify(compact))<MAX_MEDIA_DELIVERY_BYTES);
  assert.deepEqual(compact[repo][current],currentMap);
});
test('malformed readiness is rejected even when its unused fields would be omitted',()=>{
  assert.throws(()=>bundledMediaMap(repo,old,{...native,overrides:{...native.overrides,'../bad':physical}},{entrances,fullReferences:new Set()}),/Invalid/);
  assert.throws(()=>bundledMediaMap(repo,old,{...native,unexpected:true},{entrances,fullReferences:new Set()}),/Invalid/);
});
test('dorm-scenes scoping keeps only dorm-scenes overrides and unions with entrances when sharing a revision', () => {
  const dormRev = 'e'.repeat(40);
  const dormScenes = { baseUrl: `https://assets.arkpedia.net/arkpedia/${repo}/${dormRev}/`, themes: ['furni_set_Airship', 'furni_set_yanPrivateSchool'] };
  const dormNative = {
    version: 1,
    baseRevision: base,
    overrides: {
      'dorm-scenes/furni_set_Airship': dormRev,
      'dorm-scenes/furni_set_yanPrivateSchool': physical,
      'event-transitions/runtime': old,
      'models/unrelated/123456abcdef': old,
    },
  };
  const compact = bundledMediaMap(repo, dormRev, dormNative, { entrances, dormScenes, fullReferences: new Set() });
  assert.equal(mediaRevision({ [repo]: { [dormRev]: compact } }, repo, dormRev, 'dorm-scenes/furni_set_Airship/scene.json'), dormRev);
  assert.equal(mediaRevision({ [repo]: { [dormRev]: compact } }, repo, dormRev, 'dorm-scenes/furni_set_yanPrivateSchool/floor.webp'), physical);
  assert.ok(!Object.hasOwn(compact.overrides, 'event-transitions/runtime'));
  assert.ok(!Object.hasOwn(compact.overrides, 'models/unrelated/123456abcdef'));
  // When both entrances and dormScenes share the same revision, keep the union of both prefixes.
  const sharedDorm = { ...dormScenes, baseUrl: entrances.baseUrl };
  const union = bundledMediaMap(repo, old, dormNative, { entrances, dormScenes: sharedDorm, fullReferences: new Set() });
  assert.ok(Object.hasOwn(union.overrides, 'dorm-scenes/furni_set_Airship'));
  assert.ok(Object.hasOwn(union.overrides, 'event-transitions/runtime'));
  assert.ok(!Object.hasOwn(union.overrides, 'models/unrelated/123456abcdef'));
  // Full reference retains complete map.
  assert.equal(bundledMediaMap(repo, dormRev, dormNative, { entrances, dormScenes, fullReferences: new Set([`${repo}/${dormRev}`]) }), dormNative);
  // Uniform-target dormScenes rebases to that target and collapses overrides to {}.
  const uniformNative = {
    version: 1,
    baseRevision: base,
    overrides: {
      'dorm-scenes': dormRev,
      'dorm-scenes/furni_set_Airship': dormRev,
      'dorm-scenes/furni_set_yanPrivateSchool': dormRev,
      'models/unrelated/123456abcdef': old,
    },
  };
  const collapsed = bundledMediaMap(repo, dormRev, uniformNative, { entrances, dormScenes, fullReferences: new Set() });
  assert.equal(collapsed.baseRevision, dormRev);
  assert.deepEqual(collapsed.overrides, {});
  for (const theme of dormScenes.themes) {
    assert.equal(mediaRevision({ [repo]: { [dormRev]: collapsed } }, repo, dormRev, `dorm-scenes/${theme}/scene.json`), dormRev);
  }
});

test('the real build loader scopes an independent entrance revision but never drops catalogue mappings',async t=>{
  const {mkdtemp,mkdir,writeFile,readFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');const {join}=await import('node:path');
  const {fileURLToPath,pathToFileURL}=await import('node:url');const {execFileSync}=await import('node:child_process');
  const root=await mkdtemp(join(tmpdir(),'bundled-media-limit-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'data/assets'),{recursive:true});await mkdir(join(root,'config'));
  await writeFile(join(root,'data/assets/revisions.json'),JSON.stringify({'arkpedia-image-assets':old}));
  const dynamic={url:`https://raw.githubusercontent.com/arkpedia/${repo}/${current}/models/char_0/abcdef123456/model.json`};
  await writeFile(join(root,'data/dynamic-art.json'),JSON.stringify(dynamic));
  for(const file of ['chibi-art','medal-set-layouts'])await writeFile(join(root,`data/${file}.json`),'{}');
  await writeFile(join(root,'config/event-entrances.json'),JSON.stringify(entrances));
  await writeFile(join(root,'config/community-project-art.json'),JSON.stringify({repository:'arkpedia-image-assets',revision:old}));
  await writeFile(join(root,'config/pull-poll-art.json'),'{}');
  await writeFile(join(root,'config/interface-art.json'),JSON.stringify({repository:'arkpedia-image-assets',revision:old}));
  await writeFile(join(root,'config/story-motion.json'),JSON.stringify({repository:'arkpedia-image-assets',revision:null}));
  await writeFile(join(root,'config/endfield-poll-items.json'),'{}');
  await writeFile(join(root,'config/ccb-art.json'),JSON.stringify({repository:'arkpedia-image-assets',revision:old}));
  const large={...native,overrides:{...native.overrides,...Object.fromEntries(Array.from({length:960},(_,i)=>[`models/char_${i}/abcdef123456`,physical]))}};
  const mock=join(root,'readiness.mjs');
  await writeFile(mock,`globalThis.fetch=async input=>{const [,repository,revision]=String(input).match(/\\/__ready\\/([^/]+)\\/([a-f0-9]{40})$/);return new Response(JSON.stringify({version:1,repository,revision,files:1,bytes:1,shards:{['1'.repeat(64)]:'2'.repeat(64)},...(repository===${JSON.stringify(repo)}?{native:${JSON.stringify(large)}}:{})}));};`);
  const run=()=>execFileSync(process.execPath,['--import',pathToFileURL(mock).href,fileURLToPath(new URL('../build/load-media-delivery.mjs',import.meta.url))],{cwd:root,env:{...process.env,ARKPEDIA_CONTENT_DISABLED:'0'},encoding:'utf8',stdio:'pipe'});
  run();const maps=JSON.parse(await readFile(join(root,'.cache/native-media-delivery.json'),'utf8'));
  assert.ok(Buffer.byteLength(JSON.stringify(maps))<MAX_MEDIA_DELIVERY_BYTES);
  assert.ok(Object.hasOwn(maps[repo][current].overrides,'models/char_0/abcdef123456'));
  assert.equal(mediaRevision(maps,repo,old,`${entrances.entries[0].folder}/audio/entrance.mp3`),physical);
  // An additional model consumer makes the old revision broad, so dropping its
  // model entries to squeeze under the budget must be refused instead.
  await writeFile(join(root,'data/dynamic-art.json'),JSON.stringify({...dynamic,other:dynamic.url.replace(current,old)}));
  assert.throws(run,/Command failed/);
  // Even a build with bundled game records still serves its images from native R2.
  await writeFile(join(root,'data/dynamic-art.json'),JSON.stringify(dynamic));
  const disabled=async extra=>{execFileSync(process.execPath,['--import',pathToFileURL(mock).href,fileURLToPath(new URL('../build/load-media-delivery.mjs',import.meta.url))],{cwd:root,env:{...process.env,ARKPEDIA_CONTENT_DISABLED:'1',ARKPEDIA_PINNED_MEDIA:'',...extra},encoding:'utf8',stdio:'pipe'});return JSON.parse(await readFile(join(root,'.cache/native-media-delivery.json'),'utf8'));};
  assert.deepEqual(await disabled({}),maps);
  assert.ok(Object.hasOwn((await disabled({ARKPEDIA_PINNED_MEDIA:'1'}))[repo][current].overrides,'models/char_0/abcdef123456'));
});
