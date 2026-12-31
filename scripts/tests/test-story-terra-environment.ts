import assert from 'node:assert/strict';
import test from 'node:test';
import { patches } from '../../components/story/TerraEnvironment';
import { TERRA_SITES } from '../../lib/story/terraAtlas';

test('Each painted site has its own uniquely keyed, bounded environment layer', () => {
  assert.deepEqual(patches.map(p => p.anchor).sort(), TERRA_SITES.map(s => s.key).sort());
  assert.equal(new Set(patches.map(p => p.name)).size, patches.length);
  assert.ok(!patches.some(p => p.name === 'lungmen-roads'));
  for (const site of TERRA_SITES) {
    const { bounds: [left, top, width, height] } = patches.find(p => p.anchor === site.key)!;
    assert.ok(Number.isInteger(width) && Number.isInteger(height), site.key);
    assert.ok(width > 0 && height > 0 && width * height < 23000, site.key);
    const [l, t, r, b] = site.bounds;
    assert.ok(left < r && top < b && left + width > l && top + height > t, site.key);
  }
});

test('Factory sparks follow the projected furnace without a second set of machine parts', () => {
  for (const key of ['victoria', 'highbury']) {
    const patch = patches.find(p => p.anchor === key)!;
    const site = TERRA_SITES.find(s => s.key === key)!;
    const opening = site.effects.find(effect => effect.kind === 'glow')!;
    const translations: number[][] = [];
    const particles: number[][] = [];
    const brush = {
      save() {}, restore() {},
      translate(x: number, y: number) { translations.push([x, y]); },
      fillRect(x: number, y: number, w: number, h: number) { particles.push([x, y, w, h]); },
    } as unknown as CanvasRenderingContext2D;
    patch.light(brush, true, 0);
    assert.ok(translations.some(([x, y]) => x === opening.x && y === opening.y));
    assert.ok(particles.length && particles.every(([, , w, h]) => w < 1 && h < 1));
    const initial = particles.splice(0);
    patch.light(brush, true, 1);
    assert.notDeepEqual(particles, initial);
  }
});
