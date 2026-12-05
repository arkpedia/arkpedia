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
test('entrance-only projection preserves all event paths, nested assets and shared runtime targets',()=>{
  const compact=bundledMediaMap(repo,old,native,{entrances,fullReferences:new Set()});
  const before={[repo]:{[old]:native}},after={[repo]:{[old]:compact}};
  for(const file of ['event-transitions/players/cn/act50side/abcdef123456/scene.json','event-transitions/players/cn/act50side/abcdef123456/audio/entrance.mp3','event-transitions/runtime/player.js','event-transitions/players/en/other/hash/scene.json']){
    assert.equal(mediaRevision(after,repo,old,file),mediaRevision(before,repo,old,file));
  }
  assert.ok(!Object.hasOwn(compact.overrides,'models/unrelated/123456abcdef')); 
  assert.equal(compact.baseRevision,native.baseRevision);
});
test('a time-based entrance keeps both physical folders in the scoped map', () => {
  const folder = 'event-transitions/players/en/act27sre/bd6f36d0c595';
  const timed = { ...entrances, entries: [{ folder, dayNight: { dayStart: 6, nightStart: 18 } }] };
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
test('duplicate historical model mappings can be omitted without raising the combined 64 KB limit',()=>{
  const oldMap={...native,overrides:{...native.overrides,...Object.fromEntries(Array.from({length:470},(_,i)=>[`models/char_${i}/abcdef123456`,physical]))}};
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
  await writeFile(join(root,'config/ccb-art.json'),JSON.stringify({repository:'arkpedia-image-assets',revision:old}));
  const large={...native,overrides:{...native.overrides,...Object.fromEntries(Array.from({length:470},(_,i)=>[`models/char_${i}/abcdef123456`,physical]))}};
  const mock=join(root,'readiness.mjs');
  await writeFile(mock,`globalThis.fetch=async input=>{const [,repository,revision]=String(input).match(/\\/__ready\\/([^/]+)\\/([a-f0-9]{40})$/);return new Response(JSON.stringify({version:1,repository,revision,...(repository===${JSON.stringify(repo)}?{native:${JSON.stringify(large)}}:{})}));};`);
  const run=()=>execFileSync(process.execPath,['--import',pathToFileURL(mock).href,fileURLToPath(new URL('../build/load-media-delivery.mjs',import.meta.url))],{cwd:root,env:{...process.env,ARKPEDIA_CONTENT_DISABLED:'0'},encoding:'utf8',stdio:'pipe'});
  run();const maps=JSON.parse(await readFile(join(root,'.cache/native-media-delivery.json'),'utf8'));
  assert.ok(Buffer.byteLength(JSON.stringify(maps))<MAX_MEDIA_DELIVERY_BYTES);
  assert.ok(Object.hasOwn(maps[repo][current].overrides,'models/char_0/abcdef123456'));
  assert.equal(mediaRevision(maps,repo,old,`${entrances.entries[0].folder}/audio/entrance.mp3`),physical);
  // An additional model consumer makes the old revision broad, so dropping its
  // model entries to squeeze under the budget must be refused instead.
  await writeFile(join(root,'data/dynamic-art.json'),JSON.stringify({...dynamic,other:dynamic.url.replace(current,old)}));
  assert.throws(run,/Command failed/);
});

test('dynamic-art and CCB UI art scope to their own subtrees while failing closed on unexpected paths', () => {
  const l2dWithExtra = {
    version: 1,
    baseRevision: base,
    overrides: {
      'models/char_002_amiya/abcdef123456': physical,
      'event-transitions/players/cn/act50side/abcdef123456': old,
      'dorm-scenes/scene_01': old,
      test: old,
    },
  };
  const dynamicArtText = JSON.stringify({
    models: {
      amiya: `https://raw.githubusercontent.com/arkpedia/${repo}/${current}/models/char_002_amiya/abcdef123456/model.json`,
    },
  });
  const compactL2d = bundledMediaMap(repo, current, l2dWithExtra, { dynamicArtText, fullReferences: new Set() });
  assert.deepEqual(Object.keys(compactL2d.overrides), ['models/char_002_amiya/abcdef123456']);
  assert.equal(mediaRevision({ [repo]: { [current]: compactL2d } }, repo, current, 'models/char_002_amiya/abcdef123456/model.json'), physical);

  // If dynamic-art ever mentions a non-models path, fail closed and keep the complete map.
  const unexpectedDynamic = JSON.stringify({
    extra: `https://raw.githubusercontent.com/arkpedia/${repo}/${current}/dorm-scenes/scene_01/scene.json`,
  });
  assert.equal(bundledMediaMap(repo, current, l2dWithExtra, { dynamicArtText: unexpectedDynamic, fullReferences: new Set() }), l2dWithExtra);

  // CCB UI art keeps only content-art/contingency-contract unless also referenced broadly.
  const imageRepo = 'arkpedia-image-assets';
  const imageNative = {
    version: 1,
    baseRevision: base,
    overrides: {
      'content-art/contingency-contract/runeicon': physical,
      'content-art/contingency-contract/recalrune': physical,
      'content-art/other': old,
      'six-star-icons': old,
      'stages-images': current,
    },
  };
  const ccbArt = { repository: imageRepo, revision: old, fullStagePreviewRevision: current };
  const compactCcb = bundledMediaMap(imageRepo, old, imageNative, { ccbArt, fullReferences: new Set() });
  assert.deepEqual(Object.keys(compactCcb.overrides).sort(), [
    'content-art/contingency-contract/recalrune',
    'content-art/contingency-contract/runeicon',
  ]);
  assert.equal(
    mediaRevision({ [imageRepo]: { [old]: compactCcb } }, imageRepo, old, 'content-art/contingency-contract/runeicon/icon.webp'),
    physical,
  );
  // Broad pin keeps full map.
  assert.equal(bundledMediaMap(imageRepo, old, imageNative, { ccbArt, fullReferences: new Set([`${imageRepo}/${old}`]) }), imageNative);
  // When revision also serves fullStagePreviewRevision, stages-images stays intact.
  const sharedCcb = bundledMediaMap(imageRepo, old, imageNative, {
    ccbArt: { repository: imageRepo, revision: old, fullStagePreviewRevision: old },
    fullReferences: new Set(),
  });
  assert.ok(Object.hasOwn(sharedCcb.overrides, 'stages-images'));
});
