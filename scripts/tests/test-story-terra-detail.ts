import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTerraGraph } from '../../lib/story/terraGraph';
import { bundledStoryMap } from '../../lib/story/storyMapData';
import { landmarkRing, terraYaw, scenePlace, tileTransform, countryLabel, nearestLandmark, TERRA_ANCHORS, TERRA_LANDMARKS, TERRA_PLACES, TERRA_STORY_SITES, TERRA_SITES } from '../../lib/story/terraAtlas';
import { LANDMARK_ACCENTS, overviewEffects, reconcileLayers, visibleGround, visibleTiles, type Layer, type Tile } from '../../lib/story/terraDetail';

const center = { x: 745, y: 236 };
const frame = { width: 390, height: 844 };
const view = (scale: number, old: Tile[] = [], limited = false) =>
  visibleTiles(frame, center, .9, { x: 0, y: 0, scale }, old, 3, limited);

test('Terra keeps the base atlas on entry and shallow zoom, then refines adjacent cities together', () => {
  assert.deepEqual(view(1), []);
  assert.deepEqual(view(1.56), []);
  const medium = view(2.2);
  const full = view(4, medium);
  for (const id of ['chernobog', 'lungmen', 'kazdel']) {
    assert.equal(medium.find(t => t.id === id)?.level, 'medium');
    assert.equal(full.find(t => t.id === id)?.level, 'full');
  }
  assert.ok(view(1.7, medium).length);
  assert.deepEqual(view(1.2, medium), []);
  assert.equal(view(3.3, full)[0].level, 'full');
  assert.equal(view(3.3, medium)[0].level, 'medium');
});

test('a sliver at either viewport edge can sharpen, every tile matches its world footprint and accepts taps', () => {
  const unique = new Set<string>();
  for (const [id, { focus, localOnly }] of Object.entries(TERRA_LANDMARKS)) {
    if (id === 'yan') continue;
    const at = (x: number, old: Tile[] = []) => visibleTiles(frame, focus, 1, { x, y: 0, scale: 6.5 }, old, 2, false);
    const model = at(0)[0];
    assert.deepEqual(model, { id, level: 'full' });
    unique.add(model.id);
    if (localOnly) assert.equal(nearestLandmark(focus.x, focus.y), undefined, id);
    else {
      const { ground } = TERRA_LANDMARKS[id];
      assert.ok(ground);
      for (const [x, y, z] of ground.cells) assert.equal(nearestLandmark(x, y + 7 - z), id);
    }
    for (const dir of [-1, 1]) {
      const edge = frame.width / 2 + focus.radius * 6.5;
      assert.ok(at(dir * (edge - 1)).some(t => t.id === id));
      assert.ok(at(dir * (edge + 20), [model]).some(t => t.id === id));
      assert.ok(!at(dir * (edge + 80), [model]).some(t => t.id === id));
    }
  }
  assert.equal(unique.size, TERRA_SITES.length);
});

test('wide screens respect decode limits, including low-memory and data-saver budgets', () => {
  for (const limited of [false, true]) {
    const targets = visibleTiles({ width: 4800, height: 3500 }, center, 1, { x: 0, y: 0, scale: 3.5 }, [], 2, limited);
    assert.equal(targets.length, limited ? 12 : 20);
    assert.equal(targets.filter(t => t.level === 'full').length, limited ? 3 : 6);
    assert.equal(reconcileLayers([], targets, limited ? 2 : 3).length, limited ? 2 : 3);
  }
});

test('the dense northern cities retain a decoded fallback with and without the regional sheet', () => {
  const frame = { width: 1440, height: 940 };
  for (const shared of [true, false]) {
    const at = (scale: number, old: Tile[] = []) => visibleTiles(frame, terraYaw(598, 418), frame.width / 1060,
      { x: 180 * (1 - scale), y: -300 * (1 - scale), scale }, old, 1, false, true, shared);
    const previous = at(shared ? 2.1 : 2.8);
    const next = at(5.8, previous);
    for (const id of ['chernobog', 'lungmen']) {
      assert.equal(previous.find(t => t.id === id)?.level, 'medium');
      assert.equal(next.find(t => t.id === id)?.level, 'full');
      const ready: Layer = { id, level: 'medium', state: 'ready' };
      assert.ok(reconcileLayers([ready, { id, level: 'full', state: 'failed' }], next, 3).includes(ready));
    }
    assert.ok(previous.length <= 20 && next.length <= 20 && next.reduce((sum, t) => sum + (t.level === 'full' ? 4 : 1), 0) <= 38);
  }
});

test('fine detail supersedes the prior tile only after decode, including failed or cancelled transitions', () => {
  const base: Layer = { id: 'lungmen', level: 'medium', state: 'ready' };
  const next: Tile = { id: 'lungmen', level: 'full' };
  const loading = reconcileLayers([base], [next], 2);
  assert.deepEqual(loading, [base, { ...next, state: 'loading' }]);
  assert.deepEqual(reconcileLayers(loading, [], 2), []);
  const failed = reconcileLayers([base, { ...next, state: 'failed' }], [next], 2);
  assert.equal(failed[0], base);
  assert.deepEqual(reconcileLayers(failed, [next], 2), failed);
  assert.deepEqual(reconcileLayers([base, { ...next, state: 'ready' }], [next], 2), [{ ...next, state: 'ready' }]);
});

test('zoom keeps regional names close to the skyline after the wide view', () => {
  for (const [id, pin] of Object.entries(TERRA_ANCHORS)) {
    const focus = TERRA_LANDMARKS[id]?.focus;
    if (!focus) continue;
    assert.equal(countryLabel(id, false), pin);
    const close = countryLabel(id, true);
    assert.ok(Math.hypot(close.x - focus.x, close.y - focus.y) < 55, id);
  }
});

test('the small scroll is outside the global hit map and only sharpens with local Yan stories', () => {
  const id = 'who-is-real';
  const { focus, size, x, y } = TERRA_LANDMARKS[id];
  assert.equal(size, 64);
  assert.ok(Math.abs(focus.x - x) < size / 2 && Math.abs(focus.y - y) < size / 2);
  assert.ok(focus.radius < TERRA_LANDMARKS.sui.focus.radius);
  assert.equal(nearestLandmark(focus.x, focus.y), undefined);
  const tiles = (scale: number, local: boolean) =>
    visibleTiles(frame, focus, 1, { x: 0, y: 0, scale }, [], 1, true, local);
  assert.ok(!tiles(1.96, false).some(t => t.id === id));
  assert.ok(!tiles(6.5, false).some(t => t.id === id));
  assert.deepEqual(tiles(2.1, true)[0], { id, level: 'medium' });
  assert.deepEqual(tiles(6.5, true)[0], { id, level: 'full' });
  assert.ok(!tiles(1, true).length);
});

test('the art source, regional label and chapter target remain distinct', () => {
  assert.equal(TERRA_PLACES.main_4, 'chernobog');
  assert.notEqual(TERRA_STORY_SITES.main_4, 'lungmen');
  assert.equal(TERRA_PLACES['1stact'], 'kazimierz');
  for (const id of ['act5d0', 'act6d5', 'act13mini']) assert.equal(TERRA_PLACES[id], 'lungmen');
  assert.equal(TERRA_PLACES.act34side, 'aegir');
  for (const [id, key] of [['act18d3', 'under-tides'], ['act17side', 'stultifera-navis'], ['act39side', 'iberia']]) {
    assert.equal(TERRA_PLACES[id], 'iberia');
    assert.equal(TERRA_STORY_SITES[id], key);
  }
  for (const site of TERRA_SITES) {
    assert.equal(TERRA_STORY_SITES[site.story], site.key);
    const [l, t, r, b] = site.bounds;
    const half = site.size / 2;
    assert.ok(site.x - half < l && r < site.x + half && site.y - half < t && b < site.y + half, site.key);
    assert.ok(l < site.focus.x && site.focus.x < r && t < site.focus.y && site.focus.y < b, site.key);
  }
});

test('overview lights use only visible baked landmarks, never local-only scenes', () => {
  const frame = { width: 1400, height: 910 };
  const effects = overviewEffects(frame, { x: 600, y: 420 }, 1, { x: 0, y: 0, scale: 1 });
  assert.ok(effects.length >= 3 && effects.length <= 5);
  for (const id of effects) assert.equal(TERRA_LANDMARKS[id.split(':')[0]].localOnly, false);
  assert.deepEqual(overviewEffects(frame, center, 1, { x: 9000, y: 0, scale: 1 }), []);
});

test('regional accents preserve overview anchors and stay on their intended miniatures', () => {
  for (const site of TERRA_SITES) {
    const accents = LANDMARK_ACCENTS[site.key];
    for (const [i, accent] of accents.entries()) {
      const original = site.effects[i];
      if (original) assert.equal(accent.kind, original.kind, site.key);
      if (accent.cue) assert.equal(accent.kind, accent.cue === 'dust' ? 'mist' : 'glow', site.key);
      if (accent.cue || !original) {
        assert.ok(Math.hypot(accent.x - site.focus.x, accent.y - site.focus.y) < site.focus.radius, site.key);
      }
    }
  }
  assert.equal(LANDMARK_ACCENTS.kjerag.filter(a => a.kind === 'snow').length, 1);
  assert.equal(LANDMARK_ACCENTS.laterano.filter(a => a.kind === 'water').length, 1);
  assert.equal(LANDMARK_ACCENTS['crimson-castle'].filter(a => a.cue === 'flicker').length, 2);
  assert.equal(LANDMARK_ACCENTS['vigilo-bridge'].filter(a => a.cue === 'scan').length, 2);
});

test('native ground is requested only for the closest cells, with hysteresis, no fit load, and no constrained devices', () => {
  const frame = { width: 1440, height: 900 };
  const focus = TERRA_LANDMARKS['under-tides'].focus;
  const cells = (scale: number, limited = false, old: Tile[] = []) =>
    visibleGround(frame, focus, 1, { scale, x: 0, y: 0 }, old, limited, true);
  assert.deepEqual(cells(1), []);
  assert.deepEqual(cells(2.3), []);
  assert.deepEqual(cells(5, true), []);
  const near = cells(3);
  assert.equal(near.length, 6);
  assert.equal(near[0].id, '3-3');
  assert.equal(reconcileLayers([], near, 2).length, 2);
  assert.deepEqual(cells(2.7), []);
  assert.ok(cells(2.7, false, near).length);
  assert.deepEqual(cells(1, false, near), []);
  assert.deepEqual(visibleGround(frame, focus, 8, { scale: 1, x: 0, y: 0 }, [], false, true), []);
  assert.ok(visibleGround(frame, focus, 6, { scale: 1, x: 0, y: 0 }, [], false, false).length);
});

test('the shared sheet leaves scarce slots for nearby close-ups and falls back to individual tiles on failure', () => {
  const focus = TERRA_LANDMARKS['who-is-real'].focus;
  const at = (scale: number, shared: boolean) => visibleTiles({ width: 1366, height: 768 },
    focus, 1, { x: 0, y: 0, scale }, [], 1, true, true, shared);
  assert.equal(at(2.05, true).filter(t => TERRA_LANDMARKS[t.id].localOnly).length, 0);
  assert.equal(at(2.05, false)[0].id, 'who-is-real');
  assert.deepEqual(at(5, true)[0], { id: 'who-is-real', level: 'full' });
  assert.ok(at(5, true).length <= 12);
  assert.ok(at(5, true).filter(t => t.level === 'full').length <= 3);
});

test('a focused route sharpens nearby world buildings without adding unrelated stories', () => {
  const id = 'zwillingsturme';
  for (const limited of [false, true]) {
    const tiles = visibleTiles({ width: 1095, height: 600 }, TERRA_LANDMARKS[id].focus, 5,
      { x: 0, y: -110, scale: 1 }, [], 1, limited, false, false, id);
    assert.deepEqual(tiles[0], { id, level: 'full' });
    assert.equal(tiles.find(t => t.id === 'laterano')?.level, 'full');
    assert.ok(tiles.slice(1).every(t => !TERRA_LANDMARKS[t.id].localOnly));
    assert.ok(tiles.length <= (limited ? 4 : 7));
  }
});

test('the same close-up stays sharp near both edges of a limited phone, even beyond 155 pixels', () => {
  const id = 'lake-silberneherze';
  const focus = TERRA_LANDMARKS[id].focus;
  for (const dir of [-1, 1]) {
    const at = (scale: number, x: number, old: Tile[] = []) => visibleTiles(frame, focus, .9,
      { x: x * dir, y: 0, scale }, old, 2, true, true, true);
    const close = at(6.5, 0);
    assert.equal(at(2.8, 175).find(t => t.id === id)?.level, 'medium');
    assert.equal(at(6.5, 175).find(t => t.id === id)?.level, 'full');
    assert.equal(at(6.5, 175, close).find(t => t.id === id)?.level, 'full');
  }
});

test('at maximum zoom every landmark can sharpen near all four viewport edges within budget', () => {
  for (const { key, focus } of TERRA_SITES) for (const limited of [false, true]) {
    const frame = limited ? { width: 390, height: 730 } : { width: 1366, height: 670 };
    for (const [dx, dy] of [[.45, 0], [-.45, 0], [0, .45], [0, -.45]]) {
      const camera = { x: dx * frame.width, y: dy * frame.height, scale: 6.5 };
      const tiles = visibleTiles(frame, focus, limited ? .9 : 1, camera, [], 2, limited, true, true);
      assert.ok(tiles.some(t => t.id === key), key);
      assert.ok(tiles.reduce((sum, t) => sum + (t.level === 'full' ? 4 : 1), 0) <= (limited ? 21 : 38));
    }
  }
});


test('story-only scenes use the miniature location independently of the reading group', () => {
  for (const [story, group, place] of [
    ['main_3', 'chernobog', 'lungmen-outskirts'],
    ['main_6', 'chernobog', 'lungmen'],
    ['main_7', 'chernobog', 'chernobog'],
    ['act18d0', 'kazdel', 'sargon'],
    ['rogue_1', 'crimson-troupe', 'victoria'],
    ['act45side', 'castle-of-dreams', 'victoria'],
    ['rogue_2', 'aegir', 'southern-sea'],
    ['act25side', 'rhine-lab', 'columbia'],
    ['act16d5', 'sui', 'sui'],
    ['act50side', '', 'sargon'],
  ]) assert.equal(scenePlace(story, group), place, story);
});

test('all 97 map foundations use unique whole terrain cells with a centred model and matching crop', () => {
  const cells = new Set<string>();
  for (const site of TERRA_SITES) {
    const { ground, key, x, y, size, focus } = site;
    assert.ok(ground, key);
    const ring = landmarkRing(site);
    assert.ok(ring, key);
    const scale = 88 / focus.radius;
    assert.ok(Math.abs(ring.x - 100 - (ground.x - focus.x) * scale) < 1e-6, key);
    assert.ok(Math.abs(ring.y - 100 - (ground.y + 7 - ground.z - focus.y) * scale) < 1e-6, key);
    assert.ok(Math.abs(ring.x - 100) + ring.radius * 100 / 96 < 100, key);
    assert.ok(Math.abs(ring.y - 100) + ring.radius * .75 * 100 / 96 < 100, key);
    assert.equal(ring.silhouette.split(' ').length, site.outline.length);
    // At full lift the roof must lie inside the projected orbit.
    const top = 100 + (Math.min(...site.outline.map(point => point[1])) - focus.y) * scale;
    assert.ok(ring.y - ring.rise < top && ring.y - ring.rise + ring.radius * .68 * .75 > top, key);
    const expected = site.localOnly ? [2, 3, 2] : [3, 5, 6, 5, 3];
    const counts = expected.map(() => 0);
    let sx = 0, sy = 0;
    for (const [cx, cy, z] of ground.cells) {
      const p = terraYaw(cx, cy, true);
      const row = Math.round(p.y / 9.75);
      const col = Math.round(p.x / 15 - (row % 2) / 2);
      assert.ok(Math.abs(p.y - row * 9.75) < 1e-6 && Math.abs(p.x - (col + (row % 2) / 2) * 15) < 1e-6, key);
      assert.ok(!cells.has(row + ':' + col), key);
      cells.add(row + ':' + col);
      const i = Math.round((p.y - terraYaw(ground.x, ground.y, true).y) / 9.75) + Math.floor(counts.length / 2);
      counts[i]++;
      sx += cx;
      sy += cy;
      // The full perimeter, including each southern tip, stays inside
      // both the reticle and the shared full/medium/sprite crop.
      for (const [dx, dy] of [[0, -6.5], [7.5, -3.25], [7.5, 3.25], [0, 6.5], [-7.5, 3.25], [-7.5, -3.25]]) {
        const corner = terraYaw(p.x + dx, p.y + dy);
        const u = corner.x, v = corner.y + 7 - z;
        assert.ok(Math.abs(u - x) < size / 2 && Math.abs(v - y) < size / 2, key);
        assert.ok(Math.hypot(u - focus.x, v - focus.y) <= focus.radius + .01, key);
        // Check the drawn inner arc against each corner independently of
        // the helper's estimate from cell centres and the hex radius.
        const reach = Math.hypot(u - ground.x, (v - ground.y - 7 + ground.z) / .75);
        assert.ok(reach * scale < ring.radius * 94 / 96, key);
        const hit = nearestLandmark(cx + .975 * (u - cx), cy + 7 - z + .975 * (corner.y - cy));
        assert.equal(hit, site.localOnly ? undefined : key, key);
      }
    }
    assert.deepEqual(counts, expected, key);
    assert.ok(Math.hypot(sx / ground.cells.length - ground.x, sy / ground.cells.length - ground.y) < 1e-6, key);
    assert.equal(tileTransform(site), `translate(${x - size / 2}px, ${y - size / 2}px)`);
  }
  assert.equal(cells.size, 74 * 7 + 23 * 22);
});

test('each scene occupies its named region or an explicit mobile, frontier or offshore setting', () => {
  const { nodes } = buildTerraGraph(bundledStoryMap());
  const groups = new Map(nodes.map(n => [n.link?.story, n.arcId]));
  const names: Record<string, string> = {
    sui: 'Yan', lungmen: 'Yan', chernobog: 'Ursus', bolivar: 'Bolívar', leithania: 'Leithanien', 'rim-billiton': 'Rim Billiton',
  };
  const sea = new Set(['aegir', 'caerula-arbor', 'stultifera-navis']);
  const neutral = new Set(['core-city', 'command-tower', 'abandoned-mine', 'joklumarkar-gate']);
  for (const { key, story, ground } of TERRA_SITES) {
    const place = scenePlace(story, groups.get(story) ?? '');
    assert.ok(ground && place, key);
    assert.equal(ground.surface === 'sea', sea.has(key), key);
    if (place === 'rhodes-island') {
      assert.equal(ground.surface, 'land', key);
      continue;
    }
    const nation = names[place] ?? place[0].toUpperCase() + place.slice(1);
    assert.equal(ground.region, sea.has(key) || neutral.has(key) ? null : nation, key);
  }
});

test('the Aquapit cascade stops above the lakeside spray on the cutaway', () => {
  const accents = LANDMARK_ACCENTS['ideal-city'];
  const water = accents.find(a => a.kind === 'water')!;
  const mist = accents.find(a => a.kind === 'mist')!;
  assert.ok(water.cascade);
  assert.ok(Math.abs(water.x - mist.x) < water.width / 2);
  assert.ok(mist.y - water.y > water.height / 2);
  assert.ok(mist.y - water.y < water.height);
});
