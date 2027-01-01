import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { pages, pathToTarget } from './browser-graph';
import {
  animationButtons, appearanceSkinId, assertDynamicArtIndex, cameraAt, coveredColumns, coveredFrame, coveredFrom, entranceBackground, entranceFrame, entranceTime, fadesAt,
  handoverIn, handoverOut, openingPlan, operatorDynamicArt, parseDynamicModel, pressPlan, restingView, viewBetween, viewOver, COVERED_BEAT,
  HANDOVER_IN_SECONDS, MIN_ENTRANCE_ASPECT,
  skinDynamicArt, type DynamicArtIndex,
} from '../../lib/skins/dynamicArt';
import { LIMITS, combine, followMatrix, frameAt, layerClock, layerPose, parseDynamicLayers, partRanges, wrapUnit, type DynamicLayer } from '../../lib/skins/dynamicLayers';
import { contentUrl } from '../../lib/content/urls';
import { readGolden } from '../particles/golden';
import { SPINE_RUNTIMES_LICENSE } from '../../lib/credits/spineLicense';
import { LINKS } from '../../lib/nav/navLinks';
import { INFO_TEXT } from '../../components/info/strings';

/*
 * Animated outfit art (lib/skins/dynamicArt.ts): the pointer each page attaches, how the focused
 * artwork view names and plays a model's animations, and that nothing of it loads with a page.
 * Which artwork has a Spine model is written by arkpedia-data's importer (its
 * scripts/sync/sync-dynamic-art.mjs, whose own test lives beside it).
 */

const COMMIT = 'a'.repeat(40);
const HOSHIGUMA_E2 = 'models/char_1044_hsgma2_2/0123456789ab/model.json';
const FUGUE = 'models/char_113_cqbw_epoque_7/ba9876543210/model.json';
const raw = (file: string, commit = COMMIT) => `https://raw.githubusercontent.com/arkpedia/arkpedia-l2d-assets/${commit}/${file}`;

/* --- the committed record ------------------------------------------------------------ */

test('the committed pointers are ones the pages accept, and a new model wakes the daily refresh', () => {
  assertDynamicArtIndex(JSON.parse(fs.readFileSync('data/dynamic-art.json', 'utf8')));
  // A new model wakes the refresh, like a new commit of any repository it reads. The stage
  // that writes the file is arkpedia-data's importer, whose own test lives beside it.
  assert.match(fs.readFileSync('scripts/content/refresh-fingerprint.mjs', 'utf8'), /'arkpedia\/arkpedia-l2d-assets'/);
});

test('the pages accept only model.json pointers at the file\'s own commit', () => {
  const index = (models: Record<string, string>, commit: string | null = COMMIT) => ({ schemaVersion: 1, repository: 'arkpedia/arkpedia-l2d-assets', commit, models });
  assert.throws(() => assertDynamicArtIndex(index({ 'char_1044_hsgma2#2': raw(HOSHIGUMA_E2, 'b'.repeat(40)) })), /not a model\.json at/);
  assert.throws(() => assertDynamicArtIndex(index({ 'char_1044_hsgma2#2': `https://example.com/${HOSHIGUMA_E2}` })), /not a model\.json at/);
  assert.throws(() => assertDynamicArtIndex(index({ 'char_1044_hsgma2#2': raw(HOSHIGUMA_E2) }, null)), /not a model\.json at/);
  assert.throws(() => assertDynamicArtIndex({ ...index({}), schemaVersion: 2 }), /schemaVersion 1/);
  // A local check may point at a model on this machine, and nothing else may.
  const local = index({ 'char_1044_hsgma2#2': 'http://127.0.0.1:8123/char_1044_hsgma2_2/model.json' });
  const before = process.env.ARKPEDIA_CONTENT_TEST;
  try {
    delete process.env.ARKPEDIA_CONTENT_TEST;
    assert.throws(() => assertDynamicArtIndex(local), /not a model\.json at/);
    process.env.ARKPEDIA_CONTENT_TEST = '1';
    assert.equal(assertDynamicArtIndex(local), local);
  } finally {
    if (before === undefined) delete process.env.ARKPEDIA_CONTENT_TEST; else process.env.ARKPEDIA_CONTENT_TEST = before;
  }
});

test('animated models use R2 while preserving their independently pinned source commit', () => {
  const release = { release: 'f'.repeat(64), baseUrl: 'https://example.invalid/release', assets: { 'arkpedia-image-assets': 'c'.repeat(40), 'arkpedia-skin-assets': 'd'.repeat(40) } };
  const expected = raw(HOSHIGUMA_E2).replace('https://raw.githubusercontent.com', 'https://assets.arkpedia.net');
  assert.equal(contentUrl(raw(HOSHIGUMA_E2)), expected);
  assert.equal(contentUrl(raw(HOSHIGUMA_E2), release), expected);
});

/* --- the pointers the pages attach ------------------------------------------------------ */

const INDEX: DynamicArtIndex = {
  schemaVersion: 1, repository: 'arkpedia/arkpedia-l2d-assets', commit: COMMIT,
  models: {
    'char_1044_hsgma2#2': raw(HOSHIGUMA_E2),
    'char_113_cqbw@epoque#7': raw(FUGUE),
    'char_1044_hsgma2@whirlwind#11': raw('models/char_1044_hsgma2_whirlwind_11/0123456789ab/model.json'),
  },
};
const HOSHIGUMA = { name: 'Hoshiguma the Breacher', internalName: 'char_1044_hsgma2' };
const SKINS = [
  { name: 'An Ultimate Flash', model: 'Hoshiguma the Breacher', image: '/six-star-skins/Hoshiguma the Breacher - An Ultimate Flash.webp', skinId: 'char_1044_hsgma2@whirlwind#11' },
  { name: 'Fugue', model: 'Lappland', image: '/six-star-skins/Lappland - Fugue.webp', skinId: 'char_113_cqbw@epoque#7' },
  { name: 'Unanimated', model: 'Hoshiguma the Breacher', image: '/six-star-skins/Hoshiguma the Breacher - Unanimated.webp', skinId: 'char_1044_hsgma2@other#3' },
];
const appearance = (label: string) => ({ label, fullPath: `/six-star-skins/${encodeURIComponent(`Hoshiguma the Breacher - ${label}`)}.webp` });

test('an operator page points Elite 2 at <internalName>#2, Base at #1, and an outfit at its skin record\'s id', () => {
  assert.equal(appearanceSkinId(HOSHIGUMA, appearance('Elite 2'), SKINS), 'char_1044_hsgma2#2');
  assert.equal(appearanceSkinId(HOSHIGUMA, appearance('Base'), SKINS), 'char_1044_hsgma2#1');
  assert.equal(appearanceSkinId(HOSHIGUMA, appearance('An Ultimate Flash'), SKINS), 'char_1044_hsgma2@whirlwind#11');
  // Matched by its art file too, when the label and the record's name differ in punctuation.
  assert.equal(appearanceSkinId(HOSHIGUMA, { label: 'An Ultimate Flash!', fullPath: appearance('An Ultimate Flash').fullPath }, SKINS), 'char_1044_hsgma2@whirlwind#11');
  // Elite 1 has no art of its own in the skin table, and an operator with no internal name none at all.
  assert.equal(appearanceSkinId(HOSHIGUMA, appearance('Elite 1'), SKINS), null);
  assert.equal(appearanceSkinId({ name: 'Hoshiguma the Breacher', internalName: null }, appearance('Elite 2'), SKINS), null);
  // Another operator's outfit of the same name is not this one's.
  assert.equal(appearanceSkinId({ name: 'Somebody', internalName: 'char_9_x' }, appearance('An Ultimate Flash'), SKINS), null);

  assert.deepEqual(operatorDynamicArt(INDEX, HOSHIGUMA, ['Base', 'Elite 2', 'An Ultimate Flash', 'Unanimated'].map(appearance), SKINS), {
    'Elite 2': raw(HOSHIGUMA_E2),
    'An Ultimate Flash': INDEX.models['char_1044_hsgma2@whirlwind#11'],
  });
});

test('/skins points each outfit at its model by skin id, and lists only the ones that have one', () => {
  assert.deepEqual(skinDynamicArt(INDEX, [...SKINS, { skinId: undefined }]), {
    'char_1044_hsgma2@whirlwind#11': INDEX.models['char_1044_hsgma2@whirlwind#11'],
    'char_113_cqbw@epoque#7': raw(FUGUE),
  });
  // An inherited property is no model.
  assert.deepEqual(skinDynamicArt(INDEX, [{ skinId: 'constructor' }, { skinId: 'toString' }]), {});
});

/* --- playing a model ------------------------------------------------------------------- */

test('the buttons: Start is Intro, Interact is Touch, Idle and Special keep their names, any other its own', () => {
  assert.deepEqual(animationButtons(['Special', 'Interact', 'Idle', 'Start', 'Smile']), [
    { name: 'Start', label: 'Intro' },
    { name: 'Idle', label: 'Idle' },
    { name: 'Interact', label: 'Touch' },
    { name: 'Special', label: 'Special' },
    { name: 'Smile', label: 'Smile' },
  ]);
  assert.deepEqual(animationButtons(['Idle', 'Interact', 'Special']).map((button) => button.label), ['Idle', 'Touch', 'Special']);
});

test('on opening: Start once and then Idle on a loop where the model has a Start, else Idle on a loop', () => {
  assert.deepEqual(openingPlan(['Idle', 'Interact', 'Special', 'Start'], false, false), { pose: 'Idle', entrance: false, intro: 'Start', loop: 'Idle' });
  assert.deepEqual(openingPlan(['Idle', 'Interact', 'Special'], false, false), { pose: 'Idle', entrance: false, intro: null, loop: 'Idle' });
  // Under reduced motion it stands still in the Idle pose until a button is pressed.
  assert.deepEqual(openingPlan(['Idle', 'Interact', 'Special', 'Start'], true, false), { pose: 'Idle', entrance: false, intro: null, loop: null });
  // A model with no Idle rests in its first animation.
  assert.deepEqual(openingPlan(['Relax', 'Interact'], false, false), { pose: 'Relax', entrance: false, intro: null, loop: 'Relax' });
});

test('an outfit with an entrance opens with it, then Start, then Idle; under reduced motion nothing plays', () => {
  const names = ['Idle', 'Interact', 'Special', 'Start'];
  assert.deepEqual(openingPlan(names, false, true), { pose: 'Idle', entrance: true, intro: 'Start', loop: 'Idle' });
  assert.deepEqual(openingPlan(names, true, true), { pose: 'Idle', entrance: false, intro: null, loop: null });
  // Intro is the whole sequence; every other button skips the entrance.
  assert.deepEqual(pressPlan('Start', names, false, true), { entrance: true, play: 'Start', loop: false, then: 'Idle' });
  assert.deepEqual(pressPlan('Start', names, true, true), { entrance: true, play: 'Start', loop: false, then: null });
  assert.deepEqual(pressPlan('Interact', names, false, true), { entrance: false, play: 'Interact', loop: false, then: 'Idle' });
  assert.deepEqual(pressPlan('Idle', names, false, true), { entrance: false, play: 'Idle', loop: true, then: null });
});

test('Touch plays Interact once and returns to Idle; under reduced motion nothing loops on its own', () => {
  const names = ['Idle', 'Interact', 'Special', 'Start'];
  assert.deepEqual(pressPlan('Interact', names, false, false), { entrance: false, play: 'Interact', loop: false, then: 'Idle' });
  assert.deepEqual(pressPlan('Special', names, false, false), { entrance: false, play: 'Special', loop: false, then: 'Idle' });
  assert.deepEqual(pressPlan('Start', names, false, false), { entrance: false, play: 'Start', loop: false, then: 'Idle' });
  assert.deepEqual(pressPlan('Idle', names, false, false), { entrance: false, play: 'Idle', loop: true, then: null });
  assert.deepEqual(pressPlan('Interact', names, true, false), { entrance: false, play: 'Interact', loop: false, then: null });
  assert.deepEqual(pressPlan('Idle', names, true, false), { entrance: false, play: 'Idle', loop: false, then: null });
});

test('a model.json is checked before anything is fetched on its word', () => {
  const model = {
    schemaVersion: 1, skinId: 'char_1044_hsgma2#2', dynIllustId: 'dyn_illust_char_1044_hsgma2', spineVersion: '3.8.99',
    skeleton: { file: 'skeleton.skel', format: 'binary', bytes: 1479999, sha256: '0'.repeat(64) },
    atlas: { file: 'skeleton.atlas', bytes: 28513, sha256: '0'.repeat(64) },
    textures: [{ file: 'page0.webp', width: 2396, height: 2396, bytes: 1, sha256: '0'.repeat(64) }],
    premultipliedAlpha: true,
    animations: { Idle: 9.333, Interact: 13.6, Special: 15 },
    bounds: { x: -1018, y: -218, width: 1976, height: 2027 },
    source: { server: 'en', bundle: 'arts/dynchars/char_1044_hsgma2_2.ab', md5: '0'.repeat(32), resVersion: 'x' },
  };
  const parsed = parseDynamicModel(model);
  assert.deepEqual(Object.keys(parsed.animations), ['Idle', 'Interact', 'Special']);
  assert.equal(parsed.textures[0].file, 'page0.webp');
  // Never a path out of the model's folder, never another schema.
  assert.throws(() => parseDynamicModel({ ...model, atlas: { file: '../other/skeleton.atlas' } }), /atlas/);
  assert.throws(() => parseDynamicModel({ ...model, textures: [{ file: 'https://example.com/x.webp', width: 1, height: 1 }] }), /textures/);
  assert.throws(() => parseDynamicModel({ ...model, schemaVersion: 2 }), /schemaVersion/);
  assert.throws(() => parseDynamicModel({ ...model, bounds: { x: 0, y: 0, width: 0, height: 0 } }), /bounds/);
  assert.equal(parsed.entrance, null);
  assert.equal(parseDynamicModel({ ...model, dynEntranceId: null, entrance: null }).entrance, null);

  // An entrance: its own skeleton, page and soundtrack, all inside the model's folder.
  const entrance = {
    skeleton: { file: 'entrance.skel', format: 'binary', bytes: 809093, sha256: '0'.repeat(64) },
    atlas: { file: 'entrance.atlas', bytes: 27085, sha256: '0'.repeat(64) },
    textures: [{ file: 'entrance-page0.webp', width: 2168, height: 2168, bytes: 1, sha256: '0'.repeat(64) }],
    animations: { Start: 22.333 },
    bounds: { x: -1044, y: -36, width: 2049, height: 1672 },
    audio: { file: 'entrance.mp3', duration: 22.772, bytes: 456098, sha256: '0'.repeat(64) },
  };
  const withEntrance = parseDynamicModel({ ...model, dynEntranceId: 'dyn_entrance_char_1012_skadi2_iteration#2', entrance });
  assert.deepEqual(withEntrance.entrance, {
    skeleton: { file: 'entrance.skel', format: 'binary' },
    atlas: { file: 'entrance.atlas' },
    textures: [{ file: 'entrance-page0.webp', width: 2168, height: 2168 }],
    animations: { Start: 22.333 },
    camera: null,
    audio: { file: 'entrance.mp3', duration: 22.772 },
    // A model exported before the entrance's scene (entranceVersion 1): none of it.
    end: null, background: null, maxAspect: null, layers: null,
  });
  assert.equal(parseDynamicModel({ ...model, entrance: { ...entrance, audio: null } }).entrance?.audio, null);
  assert.throws(() => parseDynamicModel({ ...model, entrance: { ...entrance, audio: { file: '../x.mp3', duration: 1 } } }), /entrance audio/);
  assert.throws(() => parseDynamicModel({ ...model, entrance: { ...entrance, animations: { Idle: 1 } } }), /entrance has no Start/);
  assert.throws(() => parseDynamicModel({ ...model, entrance: { ...entrance, textures: [] } }), /entrance textures/);

  // The mesh layers: a file in the model's folder, or none.
  assert.equal(parsed.layers, null);
  assert.deepEqual(parseDynamicModel({ ...model, layers: { file: 'layers.json', bytes: 2293, sha256: '0'.repeat(64) } }).layers, { file: 'layers.json' });
  assert.throws(() => parseDynamicModel({ ...model, layers: { file: '../layers.json' } }), /layers/);
  assert.throws(() => parseDynamicModel({ ...model, layers: { file: 'https://example.com/layers.json' } }), /layers/);
});

/* --- the mesh layers ------------------------------------------------------------------- */

const frame = (t: number, values: Record<number, number> = {}) => {
  const f = [t, 1, 0, 0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 0, 1, 0];
  for (const [i, v] of Object.entries(values)) f[Number(i)] = v;
  return f;
};
const quad = { uvs: [0, 1, 1, 1, 0, 0, 1, 0], colors: null, triangles: [0, 3, 1, 3, 0, 2], scroll: null, only: null, delay: 0, follow: null };
// Eyjafjalla's Summer Flowers FA394 shape: a sky behind the skeleton's first part, a glow on a bone
// between its parts, an Interact effect that starts 1.5 s in, a scrolling ribbon.
const LAYERS = {
  schemaVersion: 1,
  textures: [{ file: 'layer0.webp', width: 1024, height: 1024, bytes: 1, sha256: '0'.repeat(64), wrap: ['clamp', 'clamp'] },
    { file: 'layer1.webp', width: 512, height: 512, bytes: 1, sha256: '0'.repeat(64), wrap: ['repeat', 'repeat'] }],
  bounds: { x: -1028, y: -7, width: 2060, height: 1300 },
  separators: ['Agoat2_Braid_B_17'],
  draw: [
    { layer: { ...quad, name: 'bg_02', blend: 'alpha', texture: 1, color: [1, 1, 1, 1], vertices: [-672, 123, 400, 123, -672, 1200, 400, 1200], animation: null } },
    { part: 0 },
    { layer: { ...quad, name: 'glow', blend: 'add', texture: 0, color: null, vertices: [-1, -1, 1, -1, -1, 1, 1, 1],
      follow: { bone: 'hand', xy: true, rotation: true, localScale: false, mirrored: false, parent: [100, 0, 0, 100], position: [0, 0], angle: 0 },
      animation: { length: 2, loop: true, loopFrom: 0, frames: [frame(0), frame(1, { 11: 0 }), frame(2)] } } },
    { part: 1 },
    { layer: { ...quad, name: 'spark', blend: 'add', texture: 0, color: [2, 1, 1, 1], vertices: [0, 0, 10, 0, 0, 10, 10, 10], animation: null, only: 'Interact', delay: 1.5 } },
    { layer: { ...quad, name: 'ribbon', blend: 'alpha', texture: 1, color: [1, 1, 1, 1], vertices: [0, 0, 10, 0, 0, 10, 10, 10], animation: null, scroll: [-0.15, 0] } },
  ],
  omitted: { particles: 84, trails: 0, skinned: 0, hidden: 0, holders: 0, custom: [{ name: 'bg_cloud_01', reason: 'flow distortion (up to 0.06 UV, 30.7 texels)' }], externalTexture: [], other: [] },
};
const layerOf = (name: string) => {
  const entry = parseDynamicLayers(LAYERS).draw.find((e) => e.kind === 'layer' && e.layer.name === name);
  assert.ok(entry && entry.kind === 'layer');
  return entry.layer as DynamicLayer;
};

test('a layers.json is checked before its textures are fetched, and a layer this reader does not know is dropped alone', () => {
  const layers = parseDynamicLayers(LAYERS);
  assert.deepEqual(layers.draw.map((e) => (e.kind === 'part' ? e.index : e.kind === 'layer' ? e.layer.name : e.systems)), ['bg_02', 0, 'glow', 1, 'spark', 'ribbon']);
  assert.equal(layers.particles, null);
  assert.deepEqual(layers.textures.map((t) => t.file), ['layer0.webp', 'layer1.webp']);
  assert.deepEqual(layers.bounds, LAYERS.bounds);
  assert.equal(layers.skipped, 0);
  const sky = layerOf('bg_02');
  assert.ok(sky.vertices instanceof Float32Array && sky.triangles instanceof Uint16Array);
  // Never a path, never another schema, never a part or texture out of range.
  const textures = (file: string) => ({ ...LAYERS, textures: [{ ...LAYERS.textures[0], file }, LAYERS.textures[1]] });
  assert.throws(() => parseDynamicLayers(textures('../layer0.webp')), /textures\[0\]/);
  assert.throws(() => parseDynamicLayers(textures('https://example.com/layer0.webp')), /textures\[0\]/);
  assert.throws(() => parseDynamicLayers({ ...LAYERS, schemaVersion: 2 }), /schemaVersion 2/);
  assert.throws(() => parseDynamicLayers({ ...LAYERS, draw: [...LAYERS.draw, { part: 2 }] }), /part/);
  assert.throws(() => parseDynamicLayers({ ...LAYERS, draw: LAYERS.draw.filter((e) => !('part' in e)) }), /no skeleton part/);
  assert.throws(() => parseDynamicLayers({ ...LAYERS, bounds: null }), /bounds/);
  // One layer it does not understand (an unknown blend, a texture or vertex out of range) is left out, the rest draw.
  const odd = (change: Record<string, unknown>) => parseDynamicLayers({ ...LAYERS, draw: [{ layer: { ...LAYERS.draw[0].layer, ...change } }, ...LAYERS.draw.slice(1)] });
  for (const change of [{ blend: 'multiply' }, { texture: 2 }, { triangles: [0, 1, 4] }, { uvs: [0, 1] }, { only: 'Touch' }]) {
    const read = odd(change);
    assert.equal(read.skipped, 1, JSON.stringify(change));
    assert.equal(read.draw.length, LAYERS.draw.length - 1);
  }
});

test('the skeleton\'s parts follow the draw order: a separator starts its part, inactive slots are skipped', () => {
  const slot = (name: string, index: number, active = true) => ({ name, index, active });
  const order = [slot('a', 0), slot('b', 1), slot('sep', 4), slot('c', 2, false), slot('d', 3)];
  assert.deepEqual(partRanges(order, ['sep'], 2), [[0, 1], [4, 3]]);
  // The draw order moved the separator: the parts move with it, by position, not by name.
  assert.deepEqual(partRanges([slot('sep', 4), slot('a', 0)], ['sep'], 2), [null, [4, 0]]);
  // A renderer beyond the separators draws nothing; slots beyond the renderers are not drawn.
  assert.deepEqual(partRanges(order, [], 2), [[0, 3], null]);
  assert.deepEqual(partRanges(order, ['b', 'sep'], 2), [[0, 0], [1, 1]]);
  assert.deepEqual(partRanges([slot('a', 0, false)], [], 1), [null]);
});

test('a layer\'s timeline loops from loopFrom or holds, steps its switch, and follows its bone', () => {
  const timeline = { length: 2, loop: true, loopFrom: 0, frames: [frame(0, { 5: 0 }), frame(1, { 5: 10, 11: 0 }), frame(2, { 5: 0 })] };
  assert.equal(frameAt(timeline, 0.5)[4], 5);
  assert.equal(frameAt(timeline, 0.5)[10], 1, 'switched until the next frame');
  assert.equal(frameAt(timeline, 1.5)[10], 0);
  assert.equal(frameAt(timeline, 2.5)[4], 5, 'wraps');
  assert.equal(frameAt({ ...timeline, loopFrom: 1 }, 3.25)[4], 7.5, 'wraps to loopFrom after a prelude');
  assert.equal(frameAt({ ...timeline, loop: false }, 9)[4], 0, 'holds');

  const bone = { worldX: 10, worldY: 20, scaleX: 1, scaleY: 1, getWorldRotationX: () => 90 };
  const glow = layerOf('glow');
  const m = combine(followMatrix(glow.follow!, bone), [1, 0, 0, 1, 0, 0]);
  const close = (a: readonly number[], b: readonly number[]) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} vs ${b}`));
  close(m, [0, -100, 100, 0, 10, 20]);
  close(followMatrix({ ...glow.follow!, mirrored: true }, bone), [0, 100, -100, 0, 10, 20]);
  close(followMatrix({ ...glow.follow!, localScale: true }, { ...bone, scaleX: -1, getWorldRotationX: () => 0 }), [100, 0, 0, -100, 10, 20]);
});

test('layers show on their clocks: groups with their animation, after their delay, and still under reduced motion', () => {
  const idle = { playing: 'Idle', animationTime: 3, time: 3.5 };
  // The sky: always, as shipped.
  assert.deepEqual(layerPose(layerOf('bg_02'), idle)?.color, [1, 1, 1, 1]);
  // The glow runs on the illustration's clock and is switched off between 1 and 2 s of its loop.
  assert.equal(layerPose(layerOf('glow'), { ...idle, time: 0.5 })?.color[3], 1);
  assert.equal(layerPose(layerOf('glow'), { ...idle, time: 1.5 }), null);
  assert.ok(layerPose(layerOf('glow'), { ...idle, time: 2.5 }));
  // The Interact effect: only during Interact, from 1.5 s into it.
  const spark = layerOf('spark');
  assert.equal(layerPose(spark, idle), null);
  assert.equal(layerPose(spark, { playing: 'Interact', animationTime: 1, time: 9 }), null);
  assert.deepEqual(layerPose(spark, { playing: 'Interact', animationTime: 2, time: 9 })?.color, [2, 1, 1, 1]);
  // The ribbon scrolls with the clock; reduced motion holds every clock at 0, so it stands still.
  assert.deepEqual(layerPose(layerOf('ribbon'), { ...idle, time: 2 })?.uv, [1, 0.7, 1, 0]); // -0.3, wrapped
  assert.deepEqual(layerPose(layerOf('ribbon'), { playing: 'Idle', animationTime: 0, time: 0 })?.uv, [1, 0, 1, 0]);
  // A layer whose Animator the controller triggers plays that state's timeline from the animation's start.
  const triggered: DynamicLayer = { ...layerOf('glow'), animation: { ...layerOf('glow').animation!, states: {
    Special: { length: 1, loop: false, loopFrom: 0, frames: [frame(0, { 7: 0.5 }), frame(1, { 7: 0.25 })] },
  } } };
  assert.equal(layerPose(triggered, { playing: 'Special', animationTime: 0.5, time: 7 })?.color[0], 0.375);
  assert.equal(layerPose(triggered, { playing: 'Special', animationTime: 5, time: 7 })?.color[0], 0.25, 'holds its end');
  assert.equal(layerPose(triggered, { playing: 'Idle', animationTime: 1.5, time: 0.5 }), null, 'Idle restarts the default state');
});

/* --- the entrance's camera --------------------------------------------------------------- */

// Skadi's Red Countess, shortened: a close-up high on the scene, a cut under a dip to black at 3.6 s,
// and the pull-out that ends in a white flash; the hand-over colour is white.
const RED_COUNTESS = {
  frames: [[0, 11, 1170.1, 708.5, 0], [3.6, 10.2, 1151, 691.8, 0], [3.7, 301, 538.5, 691, 0], [22.333, -36.4, 803.8, 818.7, -10]],
  fades: [
    { color: [0, 0, 0], keys: [[0, 0], [3, 0.3], [3.6, 1], [3.95, 1], [5, 0]] },
    { color: [1, 1, 1], keys: [[0, 0], [20.3, 0], [21.867, 1], [22.333, 1]] },
  ],
  handover: [1, 1, 1],
};
const modelWith = (camera: unknown) => ({
  schemaVersion: 1, skinId: 'char_1012_skadi2@iteration#2', premultipliedAlpha: true,
  skeleton: { file: 'skeleton.skel', format: 'binary' }, atlas: { file: 'skeleton.atlas' },
  textures: [{ file: 'page0.webp', width: 2156, height: 2156 }], animations: { Idle: 16, Start: 2.667 },
  bounds: { x: -1005, y: 4, width: 1951, height: 1586 },
  entrance: {
    skeleton: { file: 'entrance.skel', format: 'binary' }, atlas: { file: 'entrance.atlas' },
    textures: [{ file: 'entrance-page0.webp', width: 2168, height: 2168 }], animations: { Start: 22.333 },
    camera, audio: null,
  },
});

test('an entrance camera is read from model.json, and anything malformed is refused', () => {
  const camera = parseDynamicModel(modelWith(RED_COUNTESS)).entrance?.camera;
  assert.ok(camera);
  assert.equal(camera.frames.length, 4);
  assert.deepEqual(camera.handover, [1, 1, 1]);
  // A model from before cameras, or an entrance the game names none for: the illustration's framing.
  assert.equal(parseDynamicModel(modelWith(null)).entrance?.camera, null);
  assert.equal(parseDynamicModel(modelWith(undefined)).entrance?.camera, null);
  const broken: [unknown, RegExp][] = [
    [{ ...RED_COUNTESS, frames: [] }, /camera frames/],
    [{ ...RED_COUNTESS, frames: [[0.5, 0, 0, 1, 0]] }, /camera frames/],
    [{ ...RED_COUNTESS, frames: [[0, 0, 0, 0, 0]] }, /camera frames/],
    [{ ...RED_COUNTESS, frames: [[0, 0, 0, 1]] }, /camera frames/],
    [{ ...RED_COUNTESS, frames: [[0, 0, 0, 1, 0], [0, 1, 1, 1, 0]] }, /camera frames/],
    [{ ...RED_COUNTESS, fades: [{ color: [0, 0, 2], keys: [[0, 0]] }] }, /camera fades/],
    [{ ...RED_COUNTESS, fades: [{ color: [0, 0, 0], keys: [] }] }, /camera fades/],
    [{ ...RED_COUNTESS, fades: [{ color: [0, 0, 0], keys: [[0, 1.5]] }] }, /camera fades/],
    [{ ...RED_COUNTESS, handover: [1, 1] }, /camera handover/],
  ];
  for (const [value, message] of broken) assert.throws(() => parseDynamicModel(modelWith(value)), message);
});

test('the camera interpolates between its keys, holds at both ends, and carries its roll', () => {
  const camera = parseDynamicModel(modelWith(RED_COUNTESS)).entrance!.camera!;
  assert.deepEqual(cameraAt(camera, 0), { x: 11, y: 1170.1, height: 708.5, roll: 0 });
  assert.deepEqual(cameraAt(camera, -1), cameraAt(camera, 0));
  assert.deepEqual(cameraAt(camera, 99), { x: -36.4, y: 803.8, height: 818.7, roll: -10 });
  const mid = cameraAt(camera, 1.8);
  assert.ok(Math.abs(mid.x - 10.6) < 1e-9 && Math.abs(mid.height - 700.15) < 1e-9);
  // The cut is a tenth of a second across, under the black.
  assert.ok(cameraAt(camera, 3.65).x > 150);
  assert.deepEqual(fadesAt(camera, 3.8), [[0, 0, 0, 1]]);
  assert.deepEqual(fadesAt(camera, 10), []);
  assert.deepEqual(fadesAt(camera, 22.333), [[1, 1, 1, 1]]);
});

test('the hand-over: the white flash already covers the end, so it only clears; with no fade the colour rises, then clears', () => {
  const camera = parseDynamicModel(modelWith(RED_COUNTESS)).entrance!.camera!;
  assert.equal(handoverIn(camera, 22.2, 22.333), null);
  assert.deepEqual(handoverOut(camera, 22.333), [1, 1, 1, 1]);
  // Wis'adel's: no fades, a black hand-over.
  const plain = parseDynamicModel(modelWith({ ...RED_COUNTESS, fades: [], handover: [0, 0, 0] })).entrance!.camera!;
  assert.equal(handoverIn(plain, 22.333 - HANDOVER_IN_SECONDS - 0.1, 22.333), null);
  assert.deepEqual(handoverIn(plain, 22.333 - HANDOVER_IN_SECONDS / 2, 22.333)?.slice(0, 3), [0, 0, 0]);
  assert.ok(Math.abs(handoverIn(plain, 22.333 - HANDOVER_IN_SECONDS / 2, 22.333)![3] - 0.5) < 1e-9);
  assert.deepEqual(handoverOut(plain, 22.333), [0, 0, 0, 1]);
  const none = parseDynamicModel(modelWith({ ...RED_COUNTESS, fades: [], handover: null })).entrance!.camera!;
  assert.equal(handoverIn(none, 22.3, 22.333), null);
  assert.equal(handoverOut(none, 22.333), null);
});

test('the view settles from the entrance onto the illustration\'s framing, which contains its bounds', () => {
  const bounds = { x: -1005, y: 4, width: 1951, height: 1586 };
  // A wide canvas fits the height; a narrow one the width, as the player always framed it.
  assert.deepEqual(restingView(bounds, 16 / 9), { x: -29.5, y: 797, height: 1586 * 1.02, roll: 0 });
  assert.ok(Math.abs(restingView(bounds, 1).height - 1951 * 1.02) < 1e-9);
  const from = { x: 0, y: 0, height: 800, roll: -10 }, to = restingView(bounds, 16 / 9);
  assert.deepEqual(viewBetween(from, to, 0), from);
  assert.deepEqual(viewBetween(from, to, 1), to);
  assert.deepEqual(viewBetween(from, to, 2), to);
  const half = viewBetween(from, to, 0.5);
  assert.ok(Math.abs(half.height - (800 + to.height) / 2) < 1e-9 && Math.abs(half.roll + 5) < 1e-9);
});

/* --- the entrance's scene, its time and the whole view ---------------------------------------- */

const entranceWith = (fields: Record<string, unknown>, camera: unknown = RED_COUNTESS) => {
  const model = modelWith(camera);
  return { ...model, entrance: { ...model.entrance, ...fields } };
};

test('an entrance\'s scene, time, clear colour and widest aspect are read (absent in an older model), and anything else is refused', () => {
  const entrance = parseDynamicModel(entranceWith({
    end: 12.4, voiceAt: 2, background: [0.338, 0.338, 0.338], maxAspect: 2,
    layers: { file: 'entrance/layers.json', bytes: 10, sha256: '0'.repeat(64) },
  })).entrance!;
  assert.equal(entrance.end, 12.4);
  assert.deepEqual(entrance.background, [0.338, 0.338, 0.338]);
  assert.equal(entrance.maxAspect, 2);
  assert.deepEqual(entrance.layers, { file: 'entrance/layers.json' });
  // An older model: none of them, and the entrance plays as before.
  const older = parseDynamicModel(modelWith(RED_COUNTESS)).entrance!;
  assert.deepEqual([older.end, older.background, older.maxAspect, older.layers], [null, null, null, null]);
  assert.equal(parseDynamicModel(entranceWith({ end: null, background: null, maxAspect: null, layers: null })).entrance!.layers, null);
  // A narrow scene is the frame's to clamp (as the assets validator allows any positive aspect), not a broken model.
  assert.equal(parseDynamicModel(entranceWith({ maxAspect: 0.5 })).entrance!.maxAspect, 0.5);
  // The scene's file lies in the folder's own entrance/ and nowhere else: never up, across, absolute or elsewhere.
  for (const file of ['layers.json', '../entrance/layers.json', 'entrance/../layers.json', 'entrance/sub/layers.json', '/entrance/layers.json',
    'https://example.com/entrance/layers.json', 'other/layers.json', 'entrance/layers.webp', 'entrance/.json']) {
    assert.throws(() => parseDynamicModel(entranceWith({ layers: { file } })), /entrance layers/, file);
  }
  for (const [fields, message] of [[{ end: 0 }, /entrance end/], [{ end: '12' }, /entrance end/], [{ background: [1, 1] }, /entrance background/],
    [{ background: [0, 0, 2] }, /entrance background/], [{ maxAspect: 0 }, /entrance maxAspect/], [{ maxAspect: Infinity }, /entrance maxAspect/]] as const) {
    assert.throws(() => parseDynamicModel(entranceWith(fields)), message, JSON.stringify(fields));
  }
  // The prefabs' template grey clears to the backdrop; a colour of the scene's own is kept.
  assert.equal(entranceBackground({ background: [0.338, 0.338, 0.338] }), null);
  assert.equal(entranceBackground({ background: [0.337, 0.337, 0.337] }), null);
  assert.equal(entranceBackground({ background: null }), null);
  assert.deepEqual(entranceBackground({ background: [1, 1, 1] }), [1, 1, 1]);
  assert.deepEqual(entranceBackground({ background: [0.761, 0.552, 0.457] }), [0.761, 0.552, 0.457]);
});

test('the illustration takes over when the game does: at `end`, or a beat after the fades cover the screen, never a long flat hold', () => {
  // Red Countess: white full from 21.867 s; the model says 22.333 (its Start's end).
  const camera = parseDynamicModel(modelWith(RED_COUNTESS)).entrance!.camera!;
  assert.ok(Math.abs(coveredFrom(camera, 22.333)! - 21.867) < 1 / 60 + 1e-9);
  assert.equal(coveredFrom(camera, 10), null, 'not covered there');
  assert.equal(coveredFrom(camera, 3.8)! <= 3.6 + 1 / 60, true, 'the dip to black is covered from 3.6 s');
  assert.equal(entranceTime({ camera, end: 22.333 }, 22.333), 22.333);
  // One More Story: its Start runs 15.5 s, its controller hands over at 12.4 s; the white is full from about 11.27 s.
  const story = { ...RED_COUNTESS, fades: [{ color: [1, 1, 1] as [number, number, number], keys: [[0, 0], [10, 0], [11.267, 1], [15.5, 1]] as [number, number][] }] };
  const storyCamera = parseDynamicModel(modelWith(story)).entrance!.camera!;
  assert.equal(entranceTime({ camera: storyCamera, end: 12.4 }, 15.5), 12.4);
  // Published before `end`: a beat after the white closes, not 4.2 s of white.
  const derived = entranceTime({ camera: storyCamera, end: null }, 15.5);
  assert.ok(Math.abs(derived - (11.267 + COVERED_BEAT)) < 1 / 60 + 1e-9, String(derived));
  // W Dali: the controller says 16.5 s, after Start's 14.667, the white full from 14.33 s: a beat after it, past Start's end.
  const dali = parseDynamicModel(modelWith({ ...story, fades: [{ color: [1, 1, 1], keys: [[0, 0], [13.5, 0], [14.333, 1], [16.5, 1]] }] })).entrance!.camera!;
  const leave = entranceTime({ camera: dali, end: 16.5 }, 14.667);
  assert.ok(leave >= 14.667 && leave <= 14.333 + COVERED_BEAT + 1 / 60, String(leave));
  // Passenger: 14.5 s, Start 11.667, its fades cover from 13.47: the skeleton holds its last pose until a beat after.
  const passenger = parseDynamicModel(modelWith({ ...story, fades: [{ color: [1, 1, 1], keys: [[0, 0], [12.5, 0], [13.467, 1], [14.5, 1]] }] })).entrance!.camera!;
  assert.ok(Math.abs(entranceTime({ camera: passenger, end: 14.5 }, 11.667) - (13.467 + COVERED_BEAT)) < 1 / 60 + 1e-9);
  // No fade covers the end (a white-out drawn by the scene's own layers, or a cut): the model's time, else Start's end.
  const plain = parseDynamicModel(modelWith({ ...RED_COUNTESS, fades: [] })).entrance!.camera!;
  assert.equal(entranceTime({ camera: plain, end: 18 }, 17.667), 18);
  assert.equal(entranceTime({ camera: plain, end: null }, 17.667), 17.667);
  assert.equal(entranceTime({ camera: null, end: null }, 9), 9);
});

test('an entrance fills the whole view: the camera\'s height kept, its width from the view, capped at its widest aspect and banded on a portrait phone', () => {
  const view = { x: 10, y: 20, height: 800, roll: 3 };
  // 16:10: the whole view is the frame.
  assert.deepEqual(entranceFrame(view, { width: 1440, height: 900 }, null), { view, frame: { x: 0, y: 0, width: 1440, height: 900 } });
  // Wider than the scene was made for: the frame narrows to it (centred); the camera's height still fills the view.
  const wide = entranceFrame(view, { width: 2400, height: 900 }, 2);
  assert.deepEqual(wide.frame, { x: 300, y: 0, width: 1800, height: 900 });
  assert.equal(wide.view.height, 800);
  // A portrait phone: the frame takes the width at MIN_ENTRANCE_ASPECT, a band across the middle, and the view shows more above and below.
  const phone = entranceFrame(view, { width: 390, height: 844 }, null);
  assert.equal(phone.frame.width, 390);
  assert.ok(Math.abs(phone.frame.height - 390 / MIN_ENTRANCE_ASPECT) < 1e-9);
  assert.ok(Math.abs(phone.frame.y - (844 - 390 / MIN_ENTRANCE_ASPECT) / 2) < 1e-9);
  assert.ok(Math.abs(phone.view.height - 800 * 844 / (390 / MIN_ENTRANCE_ASPECT)) < 1e-9);
});

test('a scene that ends inside a wide view is measured there, and its frame narrows to it, never inside 16:9', () => {
  // 8 x 2 pixels: two transparent columns on the left, one of the clear colour (black) on the right, the rest drawn.
  const px = (r: number, g: number, b: number, a: number) => [r, g, b, a];
  const row = [px(0, 0, 0, 0), px(0, 0, 0, 0), px(90, 80, 70, 255), px(90, 80, 70, 255), px(9, 9, 9, 255), px(90, 80, 70, 255), px(90, 80, 70, 255), px(0, 0, 0, 255)].flat();
  const data = [...row, ...row];
  assert.deepEqual(coveredColumns(data, 8, 2, [0, 0, 0]), { left: 2 / 8, right: 7 / 8 });
  // Without a clear colour, transparency and black are bare; a dark scene column in the middle never ends the scan.
  assert.deepEqual(coveredColumns(data, 8, 2, null), { left: 2 / 8, right: 7 / 8 });
  assert.deepEqual(coveredColumns(data, 8, 2, [1, 1, 1]), { left: 2 / 8, right: 7 / 8 });
  // Covering everything: the whole width.
  assert.deepEqual(coveredColumns(Array(8 * 2 * 4).fill(255), 8, 2, null), { left: 0, right: 1 });
  const full = { width: 2560, height: 1080 }, frame = { x: 0, y: 0, ...full };
  // Condolence on 21:9: drawn over the middle 16:9 only, so the frame is that.
  assert.deepEqual(coveredFrame(frame, full, { left: 0.125, right: 0.875 }), { x: 320, y: 0, width: 1920, height: 1080 });
  // Red Countess: drawn to the edges, so the frame stays whole.
  assert.deepEqual(coveredFrame(frame, full, { left: 0, right: 1 }), frame);
  // A scene bare inside 16:9 (a grey shot, a dark cut) is never cut inside it.
  assert.deepEqual(coveredFrame(frame, full, { left: 0.4, right: 0.6 }), { x: 320, y: 0, width: 1920, height: 1080 });
  // Covering a little past 16:9 on one side: the frame follows it.
  assert.deepEqual(coveredFrame(frame, full, { left: 0.05, right: 0.875 }), { x: 128, y: 0, width: 2112, height: 1080 });
});

test('the picture in the box, drawn over the whole view, lies exactly where it lay: the settle ends without a jump', () => {
  const box = { x: 200, y: 50, width: 800, height: 600 }, full = { x: 0, y: 0, width: 1440, height: 900 };
  // A world point's place on screen, through a view over a rectangle (y up in the world, down on screen).
  const onScreen = (v: { x: number; y: number; height: number; roll: number }, area: typeof box, px: number, py: number) => {
    const unit = v.height / area.height, r = (v.roll * Math.PI) / 180;
    const dx = px - v.x, dy = py - v.y;
    const right = (dx * Math.cos(r) + dy * Math.sin(r)) / unit, up = (-dx * Math.sin(r) + dy * Math.cos(r)) / unit;
    return [area.x + area.width / 2 + right, area.y + area.height / 2 - up];
  };
  for (const view of [{ x: -30, y: 797, height: 1617, roll: 0 }, { x: 5, y: 9, height: 400, roll: -10 }]) {
    const over = viewOver(view, box, full);
    for (const [px, py] of [[0, 0], [300, -200], [-700, 1200]]) {
      const [ax, ay] = onScreen(view, box, px, py), [bx, by] = onScreen(over, full, px, py);
      assert.ok(Math.abs(ax - bx) < 1e-6 && Math.abs(ay - by) < 1e-6, `${JSON.stringify(view)} (${px}, ${py}): ${ax},${ay} vs ${bx},${by}`);
    }
  }
});

/* --- particle runs -------------------------------------------------------------------- */

test('a layers.json\'s particle runs stand where the export put them, beside a particle file this reader reads', () => {
  const POINTER = { file: 'layerParticles.json', bytes: 100, sha256: '0'.repeat(64), version: 1 };
  const draw = [LAYERS.draw[0], { particles: [0, 1] }, LAYERS.draw[1], { particles: [3] }, ...LAYERS.draw.slice(2)];
  const read = parseDynamicLayers({ ...LAYERS, particles: POINTER, draw });
  assert.deepEqual(read.particles, { file: 'layerParticles.json' });
  assert.equal(read.skipped, 0);
  assert.deepEqual(read.draw.map((e) => (e.kind === 'part' ? e.index : e.kind === 'layer' ? e.layer.name : e.systems)), ['bg_02', [0, 1], 0, [3], 'glow', 1, 'spark', 'ribbon']);
  // No pointer, or one this reader does not read (a path, another version): no particles, each run skipped as unknown
  // (as the deployed readers skip them), the rest drawn as before.
  for (const particles of [undefined, null, { ...POINTER, file: '../layerParticles.json' }, { ...POINTER, file: 'https://example.com/layerParticles.json' },
    { ...POINTER, version: 2 }]) {
    const other = parseDynamicLayers({ ...LAYERS, particles, draw });
    assert.equal(other.particles, null, JSON.stringify(particles));
    assert.equal(other.skipped, 2);
    assert.deepEqual(other.draw.map((e) => e.kind), ['layer', 'part', 'layer', 'part', 'layer', 'layer']);
  }
  // A run that is not one (empty, not whole numbers, out of order, a system an earlier run named, past the cap) is skipped alone.
  for (const run of [[], [1.5], [2, 1], [1, 1], [-1], [LIMITS.particleSystems], 'x']) {
    const odd = parseDynamicLayers({ ...LAYERS, particles: POINTER, draw: [{ particles: [0, 1] }, { particles: run }, { particles: [5] }, ...LAYERS.draw] });
    assert.equal(odd.skipped, 1, JSON.stringify(run));
    assert.deepEqual(odd.draw.filter((e) => e.kind === 'particles').map((e) => e.kind === 'particles' && e.systems), [[0, 1], [5]]);
  }
  const later = parseDynamicLayers({ ...LAYERS, particles: POINTER, draw: [{ particles: [4] }, { particles: [2, 3] }, ...LAYERS.draw] });
  assert.equal(later.skipped, 1, 'runs list their systems in index order');
  // The particle textures are capped on their own: a layers.json at the layers' cap still has its particles.
  const full = Array.from({ length: LIMITS.textures }, (_, i) => ({ ...LAYERS.textures[1], file: `layer${i}.webp` }));
  assert.deepEqual(parseDynamicLayers({ ...LAYERS, textures: full, particles: POINTER, draw }).particles, { file: 'layerParticles.json' });
});

test('compat: today\'s file is drawn as the deployed reader draws it, and a file with particles draws the same layers in the same order, its runs between', () => {
  type Drawn = { draw: (number | string)[]; skipped: number; textures: string[]; bounds: unknown };
  const fixture = readGolden<{ today: { file: Record<string, unknown>; deployed: Drawn }; particles: { file: { draw: Record<string, unknown>[] }; deployed: Drawn } }>(
    'scripts/tests/fixtures/particles/compat.json.gz');
  const summary = (value: unknown): Drawn => {
    const read = parseDynamicLayers(value);
    return { draw: read.draw.flatMap((e): (number | string)[] => (e.kind === 'part' ? [e.index] : e.kind === 'layer' ? [e.layer.name] : [])), skipped: read.skipped,
      textures: read.textures.map((t) => t.file), bounds: read.bounds };
  };
  assert.deepEqual(summary(fixture.today.file), fixture.today.deployed);
  assert.equal(parseDynamicLayers(fixture.today.file).particles, null);
  const read = parseDynamicLayers(fixture.particles.file);
  assert.equal(read.skipped, 0, 'the new reader skips nothing');
  assert.deepEqual(read.particles, { file: 'layerParticles.json' });
  const runs = read.draw.filter((e) => e.kind === 'particles');
  assert.equal(runs.length, fixture.particles.deployed.skipped, 'each run is what the deployed reader skips');
  assert.ok(runs.length >= 20, `${runs.length} runs (Hoshiguma has 22)`);
  assert.deepEqual({ ...summary(fixture.particles.file), skipped: fixture.particles.deployed.skipped }, fixture.particles.deployed);
  // Every run where the file has it.
  fixture.particles.file.draw.forEach((entry, i) => {
    if (Object.hasOwn(entry, 'particles')) assert.deepEqual(read.draw[i], { kind: 'particles', systems: entry.particles }, `entry ${i}`);
  });
});

/* --- nothing loads with the page ------------------------------------------------------- */

const HOME_SPINE_LAYER = 'components/events/HomeSpineLayer.tsx';
const RUNTIME = 'lib/vendor/spine-3.8/spine-webgl.js';
const ENTRANCE_PROVIDER = 'components/events/EventEntranceProvider.tsx';
const ENTRANCE_PLAYER = 'lib/events/gameUiPlayer.ts';
const ENTRANCE_SPINE = 'lib/events/gameUiSpine.ts';
const STORY_SPINE = 'lib/story/storyPanelSpine.ts';
const ARTWORK = 'components/skins/DynamicArtwork.tsx';
const LAYER_RENDERER = 'components/skins/dynamicLayerRenderer.ts';
const PARTICLE_DATA = 'lib/skins/particleData.ts';
const PARTICLE_SIM = 'lib/skins/particleSim.ts';
const PARTICLE_GEOMETRY = 'lib/skins/particleGeometry.ts';
const PARTICLE_RENDERER = 'components/skins/particleRenderer.ts';
const LAYER_FILES = ['lib/skins/dynamicLayers.ts', LAYER_RENDERER, PARTICLE_DATA, PARTICLE_SIM, PARTICLE_GEOMETRY, PARTICLE_RENDERER];

test('no page loads the Spine runtime or the animated artwork with itself: only when the reader asks', () => {
  // Not vacuous: both pages that offer animated art do reach both, lazily.
  for (const page of ['pages/skins.tsx', 'pages/operators/[name].tsx']) {
    assert.deepEqual(pathToTarget(page, [ARTWORK]), [page, ...(page === 'pages/skins.tsx' ? ['components/skins/SkinDetailDialog.tsx'] : []), 'components/skins/SkinZoomOverlay.tsx', ARTWORK]);
    assert.equal(pathToTarget(page, [RUNTIME])?.at(-1), RUNTIME);
  }
  const eager = pages().flatMap((page) => {
    const chain = pathToTarget(page, [RUNTIME, ARTWORK, ...LAYER_FILES], { lazy: false });
    return chain ? [chain.join(' -> ')] : [];
  });
  assert.deepEqual(eager, [], 'A page bundle may not carry the Spine runtime or DynamicArtwork: import them with import() / next/dynamic.');

  // And in the source: the overlay brings the artwork in through next/dynamic, the artwork the
  // runtime through import(); chibi rendering and catalogue loading are lazy too.
  const overlay = fs.readFileSync('components/skins/SkinZoomOverlay.tsx', 'utf8');
  assert.match(overlay, /= dynamic\(\(\) => import\('\.\/DynamicArtwork'\), \{ ssr: false \}\)/);
  assert.doesNotMatch(overlay, /^import (?!type )[^\n]*['"]\.\/DynamicArtwork['"]/m);
  const artwork = fs.readFileSync(ARTWORK, 'utf8');
  assert.match(artwork, /import\('@\/lib\/vendor\/spine-3\.8\/spine-webgl'\)/);
  assert.doesNotMatch(artwork, /^import (?!type )[^\n]*spine-3\.8/m);
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) return at === path.join('lib', 'vendor') ? [] : walk(at);
    return /\.(tsx?|mjs|js)$/.test(entry.name) ? [at] : [];
  });
  // Type-only imports (the layer renderer's) are erased from the bundle.
  const naming = ['pages', 'components', 'lib'].flatMap(walk)
    .filter((file) => /vendor\/spine-3\.8/.test(fs.readFileSync(file, 'utf8').replace(/^import type [^\n]*$/gm, '')));
  assert.deepEqual(naming.sort(), [HOME_SPINE_LAYER, 'components/operators/ChibiCanvas.tsx', ARTWORK, 'lib/credits/spineLicense.ts', ENTRANCE_SPINE, 'lib/operators/chibiAnimations.ts', STORY_SPINE]);
  const sequence = 'components/story/StoryReaderPanelSequence.tsx';
  assert.equal(pathToTarget(sequence, [STORY_SPINE])?.at(-1), STORY_SPINE);
  assert.equal(pathToTarget(sequence, [STORY_SPINE], { lazy:false }), null);
  assert.equal(pathToTarget(STORY_SPINE, [RUNTIME], { lazy:false }), null);
  assert.equal(pathToTarget('pages/events/[slug].tsx', [RUNTIME])?.at(-1), RUNTIME);
  assert.deepEqual(pathToTarget(ENTRANCE_PROVIDER, [RUNTIME]), [ENTRANCE_PROVIDER, ENTRANCE_PLAYER, ENTRANCE_SPINE, RUNTIME]);
  assert.equal(pathToTarget(ENTRANCE_PLAYER, [RUNTIME], { lazy: false }), null);
  const homeSpine = fs.readFileSync(HOME_SPINE_LAYER, 'utf8');
  assert.match(homeSpine, /import\('@\/lib\/vendor\/spine-3\.8\/spine-webgl'\)/);
  assert.doesNotMatch(homeSpine, /^import (?!type )[^\n]*spine-3\.8/m);
  const chibiCatalogue = fs.readFileSync('lib/operators/chibiAnimations.ts', 'utf8');
  assert.match(chibiCatalogue, /import\('@\/lib\/vendor\/spine-3\.8\/spine-webgl'\)/);
  assert.doesNotMatch(chibiCatalogue, /^import (?!type )[^\n]*spine-3\.8/m);
  // The layers and the particle systems come in with the artwork, never on their own: the particle reader borrows
  // the layers' shader reader, the particle renderer the layers' programs and textures, and only the artwork and
  // the particle modules themselves import the simulator, the geometry and the renderer (type imports included).
  for (const [file, allowed] of [
    [LAYER_FILES[0], [ARTWORK, LAYER_RENDERER, PARTICLE_DATA, PARTICLE_GEOMETRY, PARTICLE_RENDERER]], [LAYER_RENDERER, [ARTWORK, PARTICLE_RENDERER]],
    [PARTICLE_DATA, [ARTWORK, PARTICLE_SIM, PARTICLE_GEOMETRY, PARTICLE_RENDERER]], [PARTICLE_SIM, [ARTWORK, PARTICLE_GEOMETRY, PARTICLE_RENDERER]],
    [PARTICLE_GEOMETRY, [ARTWORK, PARTICLE_RENDERER]], [PARTICLE_RENDERER, [ARTWORK]],
  ] as const) {
    const importers = ['pages', 'components', 'lib'].flatMap(walk).filter((other) => other !== file
      && new RegExp(`from '[^']*/${path.basename(file).replace(/\.tsx?$/, '')}'`).test(fs.readFileSync(other, 'utf8')));
    assert.deepEqual(importers.sort(), [...allowed].sort(), `${file} is imported only with the artwork`);
  }
});

/* --- the licence ----------------------------------------------------------------------- */

test('the Spine Runtimes License ships beside the runtime and on /credits, word for word', () => {
  assert.equal(SPINE_RUNTIMES_LICENSE, fs.readFileSync('lib/vendor/spine-3.8/LICENSE', 'utf8'));
  assert.match(SPINE_RUNTIMES_LICENSE, /^Spine Runtimes License Agreement\n/);
  assert.match(SPINE_RUNTIMES_LICENSE, /Copyright \(c\) 2013-2019, Esoteric Software LLC/);
  const credits = fs.readFileSync('pages/credits.tsx', 'utf8');
  // The disclosure's name is on the text layer (INFO_TEXT credits.spineLicence); the licence itself is not.
  assert.match(credits, /<summary[^>]*>\{t\('credits\.spineLicence'\)\}<\/summary>/);
  assert.equal(INFO_TEXT.messages['credits.spineLicence'], 'Spine Runtimes License');
  assert.match(credits, /<pre className="credits-licence">\{SPINE_RUNTIMES_LICENSE\}<\/pre>/);
  // Reachable from every page: the nav links it.
  assert.ok(LINKS.some((link) => link.href === '/credits'), 'the nav links /credits');
  // The vendored runtime says where it came from and that it is not to be changed without a licence.
  const readme = fs.readFileSync('lib/vendor/spine-3.8/README.md', 'utf8');
  assert.match(readme, /8b4844bd4b193ba9e54487ed397a777993cbad56/);
  assert.match(readme, /Do not modify these files unless a Spine licence is in force/);
  assert.match(fs.readFileSync(RUNTIME, 'utf8'), /\nexport \{ spine \};\n$/);
});

test('a scrolling layer wraps its offset into [0, 1), as the game\'s fract(_Time * speed) does', () => {
  assert.equal(wrapUnit(2.25), 0.25);
  assert.equal(wrapUnit(-0.25), 0.75);
  assert.ok(Object.is(wrapUnit(-0), 0));
  const ribbon = layerOf('ribbon');
  // -0.15 UV/s: after 60 s the unwrapped offset was -9, where a mediump varying steps by 2^-7.
  const at = (t: number) => layerPose(ribbon, { playing: 'Idle', animationTime: t, time: t })!.uv[1];
  assert.equal(at(60), 0);
  assert.ok(Math.abs(at(61) - 0.85) < 1e-9);
  assert.ok([0, 1, 59.5, 600.25].every((t) => at(t) >= 0 && at(t) < 1));
});

test('a layers.json asks for a bounded number of textures, draws and frames', () => {
  const many = Array.from({ length: LIMITS.textures + 1 }, (_, i) => ({ ...LAYERS.textures[1], file: `layer${i}.webp` }));
  assert.throws(() => parseDynamicLayers({ ...LAYERS, textures: many }), /textures/);
  const draws = [...LAYERS.draw, ...Array.from({ length: LIMITS.draw }, () => LAYERS.draw[0])];
  assert.throws(() => parseDynamicLayers({ ...LAYERS, draw: draws }), /draw/);
});

test('under reduced motion a pressed animation drives its own layers, held at its end; nothing else moves', () => {
  const track = (name: string, trackTime: number, timeScale = 1) => ({ name, trackTime, animationEnd: 1.2, timeScale });
  assert.deepEqual(layerClock(false, track('Idle', 3), 7), { playing: 'Idle', animationTime: 3, time: 7 });
  // Reduced motion: the still pose (timeScale 0) is frame 0; a pressed Interact plays, then holds at 1.2 s.
  assert.deepEqual(layerClock(true, track('Idle', 3, 0), 7), { playing: 'Idle', animationTime: 0, time: 0 });
  assert.deepEqual(layerClock(true, track('Interact', 0.6), 7), { playing: 'Interact', animationTime: 0.6, time: 0 });
  assert.deepEqual(layerClock(true, track('Interact', 5), 7), { playing: 'Interact', animationTime: 1.2, time: 0 });
  assert.deepEqual(layerClock(true, null, 7), { playing: null, animationTime: 0, time: 0 });
});

test('special illustration tags survive the manifest and are attached to the outfit and operator viewer', () => {
  const skinId = 'char_1041_angel2@iteration#6';
  const path = 'models/char_1041_angel2_iteration_6_sp_dyn/773ec69ee2c6/model.json';
  // The record as the importer files it: the outfit's own model, and the tagged one beside it.
  const data = assertDynamicArtIndex({ schemaVersion: 1, repository: 'arkpedia/arkpedia-l2d-assets', commit: COMMIT,
    models: { [skinId]: raw(FUGUE), [`${skinId}^sp_dyn`]: raw(path) } });
  const skins = [{skinId,model:'Exusiai the New Covenant',name:'The Legend Seeker',image:'/6-star-skins/Exusiai the New Covenant - The Legend Seeker.webp'}];
  assert.equal(skinDynamicArt(data,skins)[`${skinId}^sp_dyn`],raw(path));
  const appearance = {label:'The Legend Seeker',fullPath:skins[0].image};
  assert.equal(operatorDynamicArt(data,{name:skins[0].model,internalName:'char_1041_angel2'},[appearance],skins)['The Legend Seeker^sp_dyn'],raw(path));
});

test('older planner payloads receive artwork pointers and explicit nulls remain authoritative', async () => {
  const { withPlannerDynamicArt, withPullPlannerDynamicArt } = await import('../../lib/skins/dynamicArtFallback');
  const skinId = 'char_1041_angel2@iteration#6';
  const enriched = await withPlannerDynamicArt({catalogue:[{skinId} as {skinId:string;dynamic?:string|null;alternate?:string|null}]});
  assert.ok(enriched.catalogue[0].dynamic?.endsWith('/model.json'));
  assert.ok(enriched.catalogue[0].alternate?.includes('_sp_dyn/'));
  const explicit = await withPullPlannerDynamicArt({skinCatalogue:[{skinId,dynamic:null,alternate:null}]});
  assert.equal(explicit.skinCatalogue[0].skinId, skinId);
  assert.equal(explicit.skinCatalogue[0].dynamic, null);
  assert.equal(explicit.skinCatalogue[0].alternate, null);
  assert.ok((explicit.skinCatalogue[0] as {illustrator?:string}).illustrator);
  assert.ok((explicit.skinCatalogue[0] as {description?:string}).description);
});


test('account and friend payloads receive the same outfit and alternate artwork pointers', async () => {
  const { withFriendDynamicArt, loadDynamicArtIndex } = await import('../../lib/skins/dynamicArtFallback');
  const id = 'char_1041_angel2@iteration#6';
  const index = await loadDynamicArtIndex();
  const props = { skins: [{ id }, { id: 'unknown-outfit' }] };
  const enriched = await withFriendDynamicArt(props);
  assert.deepEqual(enriched.skins, [
    { id, dynamic: index.models[id], alternate: index.models[`${id}^sp_dyn`] },
    { id: 'unknown-outfit', dynamic: null, alternate: null },
  ]);
  assert.deepEqual(props.skins, [{ id }, { id: 'unknown-outfit' }]);
  const explicit = { skins: [{ id, dynamic: null, alternate: null }] };
  assert.equal(await withFriendDynamicArt(explicit), explicit);
});

test('shared outfit records carry every published animation and preserve their release pointers', async () => {
  const { withSkinArtwork, loadDynamicArtIndex } = await import('../../lib/skins/dynamicArtFallback');
  const index = await loadDynamicArtIndex();
  const ids = Object.keys(index.models).filter(id => !id.endsWith('^sp_dyn'));
  const oldRecords = [...ids.map(skinId => ({ skinId })), { skinId: 'unknown-outfit' }, {}];
  const enriched = await withSkinArtwork(oldRecords);
  for (let i = 0; i < ids.length; i++) {
    assert.equal(enriched[i].dynamic, index.models[ids[i]]);
    assert.equal(enriched[i].alternate, index.models[`${ids[i]}^sp_dyn`] ?? null);
  }
  assert.deepEqual(enriched.slice(-2), [{ skinId: 'unknown-outfit', dynamic: null, alternate: null }, { dynamic: null, alternate: null }]);
  assert.equal('dynamic' in oldRecords[0], false, 'does not mutate cached release data');
  const published = [{ skinId: ids[0], dynamic: 'release-pinned-model.json', alternate: null }, { skinId: ids[1], dynamic: null, alternate: null }];
  assert.equal(await withSkinArtwork(published), published, 'current release pointers and explicit absence stay authoritative');
});
