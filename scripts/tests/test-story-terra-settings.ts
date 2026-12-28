import assert from 'node:assert/strict';
import test from 'node:test';
import { readTerraSettings, terraBudget, type TerraSettings } from '../../lib/story/terraSettings';
import { fullTiles, reconcileLayers, visibleLandmarks, visibleTiles } from '../../lib/story/terraDetail';
import { TERRA_LANDMARKS } from '../../lib/story/terraAtlas';

const auto = readTerraSettings(null, null, false);
const fast = { compact: false, limited: false, slow: false, reduced: false, saver: false };

test('map defaults, legacy pause and explicit settings survive invalid values', () => {
  assert.deepEqual(auto, { quality: 'auto', animation: 'auto' });
  assert.deepEqual(readTerraSettings('bad', null, true), { quality: 'auto', animation: 'off' });
  assert.deepEqual(readTerraSettings('high', 'auto', true), { quality: 'high', animation: 'auto' });
  assert.deepEqual(readTerraSettings(null, 'bad', false), auto);
});

test('quality and animation are independent while system and connection limits prevail', () => {
  for (const compact of [false, true]) {
    const device = { ...fast, compact };
    const high = { quality: 'low', animation: 'high' } as const;
    assert.equal(terraBudget(auto, device).meshes, compact ? 1 : 3);
    assert.equal(terraBudget(high, device).meshes, compact ? 4 : 8);
    for (const cap of [{ reduced: true }, { saver: true }]) {
      const budget = terraBudget(high, { ...device, ...cap });
      assert.equal(budget.meshes, 0);
      assert.equal(budget.accents, 0);
    }
    assert.equal(terraBudget(high, { ...device, slow: true }).meshes, 0);
    assert.equal(terraBudget(auto, { ...device, limited: true }).accents, 0);
    assert.equal(terraBudget({ ...auto, animation: 'low' }, device).accents, 6);
    assert.equal(terraBudget({ quality: 'high', animation: 'off' }, device).meshes, 0);
  }
});

test('high promotes earlier, low caps the map at medium, selected stories are always full', () => {
  const id = 'chernobog';
  for (const limited of [false, true]) {
    const at = (quality: Exclude<TerraSettings['quality'], 'ultra'>, scale: number, selected?: string) =>
      visibleTiles({ width: 1440, height: 820 }, TERRA_LANDMARKS[id].focus, 1, { x: 0, y: 0, scale },
        [], 1, limited, true, true, selected, quality);
    assert.equal(at('auto', 3.8)[0].level, 'medium');
    assert.equal(at('high', 3.8)[0].level, 'full');
    assert.ok(at('low', 7.5).every(t => t.level === 'medium'));
    assert.equal(at('low', 1, id)[0].level, 'full');
    const dense = at('high', 3.8);
    assert.ok(dense.reduce((total, t) => total + (t.level === 'full' ? 4 : 1), 0) <= (limited ? 21 : 56));
  }
});

test('Ultra removes model limits on opt-in while respecting connection and motion preferences', () => {
  const ultra = readTerraSettings('ultra', 'ultra', true);
  assert.deepEqual(ultra, { quality: 'ultra', animation: 'ultra' });
  for (const limited of [true, false]) {
    const device = { ...fast, limited, compact: limited };
    const budget = terraBudget(ultra, device);
    assert.equal(budget.quality, 'ultra');
    assert.equal(budget.limited, false);
    assert.equal(budget.all, true);
    assert.equal(budget.meshes, Infinity);
    assert.equal(budget.accents, Infinity);
    for (const cap of [{ saver: true }, { slow: true }, { reduced: true }]) {
      const capped = terraBudget(ultra, { ...device, ...cap });
      assert.equal(capped.all, false);
      assert.equal(capped.meshes, 0);
      assert.equal(capped.quality === 'ultra', !!cap.reduced);
    }
    const paused = terraBudget({ ...ultra, animation: 'off' }, device);
    assert.equal(paused.quality, 'ultra');
    assert.equal(paused.accents, 0);
    assert.equal(paused.meshes, 0);
  }
});

test('Ultra includes partial silhouettes, respects zoom reveals and bounds parallel work only', () => {
  const camera = { x: 0, y: 0, scale: 1 };
  const center = { x: 600, y: 400 };
  const frame = { width: 1800, height: 1600 };
  const world = visibleLandmarks(frame, center, 1, camera, false);
  assert.equal(world.length, 23);
  const regional = visibleLandmarks(frame, center, 1, camera, true);
  assert.equal(regional.length, 97);
  const selected = 'zwillingsturme';
  const story = visibleLandmarks(frame, center, 1, camera, false, selected);
  assert.deepEqual([...world, selected].sort(), story.slice().sort());
  assert.equal(fullTiles(story, selected)[0].id, selected);
  const targets = fullTiles(regional);
  assert.equal(targets.length, 97);
  assert.ok(targets.every(tile => tile.level === 'full'));
  let layers = reconcileLayers([], targets, 4);
  assert.equal(layers.length, 4);
  for (let step = 0; step < targets.length; step++) {
    const pending = layers.filter(t => t.state === 'loading');
    assert.ok(pending.length > 0 && pending.length <= 4);
    pending[0].state = 'ready';
    layers = reconcileLayers(layers, targets, 4);
  }
  assert.equal(layers.length, 97);
  assert.ok(layers.every(t => t.state === 'ready'));
  const [left, top] = TERRA_LANDMARKS[selected].bounds;
  const overlaps = (delta: number) => visibleLandmarks({ width: 100, height: 100 },
    { x: left - 50 + delta, y: top - 50 + delta }, 1, camera, true).includes(selected);
  assert.ok(overlaps(.01));
  assert.ok(!overlaps(-.01));
});

test('slow Auto keeps the smaller decode budget without changing saved presets', () => {
  const slow = { ...fast, slow: true };
  assert.equal(terraBudget(auto, slow).limited, true);
  assert.equal(terraBudget(auto, slow).meshes, 0);
  assert.equal(terraBudget(auto, fast).limited, false);
  assert.equal(terraBudget({ ...auto, quality: 'high' }, slow).limited, false);
  const ultra = { quality: 'ultra', animation: 'ultra' } as const;
  assert.equal(terraBudget(ultra, slow).limited, true);
  assert.equal(terraBudget(ultra, fast).all, true);
});
