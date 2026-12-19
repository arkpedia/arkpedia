import assert from 'node:assert/strict';
import test from 'node:test';
import { enemyTargets } from '../../lib/dps/enemyTargets';
import { selectableEnemies, withEnemyMotion } from '../../lib/dps/enemyMotion';

test('DPS enemy presets preserve explicit motion values and inherit each omitted field from level zero', () => {
  const enemies = new Map(enemyTargets().map(enemy => [enemy.id, enemy.levels]));
  const find = (id: string, level = 0) => enemies.get(id)!.find(row => row.level === level)!;
  const motion = (id: string, level = 0) => {
    const row = find(id, level);
    return [row.moveSpeed, row.massLevel, row.frozenImmune];
  };
  assert.equal(find('enemy_10028_vtswd').stunImmune, false);
  assert.equal(find('enemy_10171_ssttz', 1).stunImmune, false);
  assert.equal(find('enemy_1515_bsnake', 1).stunImmune, true);
  assert.deepEqual(motion('enemy_10028_vtswd'), [0, 0, false]);
  assert.deepEqual(motion('enemy_10171_ssttz', 1), [0.6, 5, false]);
  assert.deepEqual(motion('enemy_1016_diaman', 1), [0.75, 2, undefined]);
  assert.equal(find('enemy_1523_mandra', 1).moveSpeed, 0.45);
  assert.equal(find('enemy_1236_bouncy').massLevel, -2);
  assert.deepEqual(motion('enemy_10009_sggem'), [undefined, undefined, true]);
  assert.ok(!('moveSpeed' in find('enemy_10009_sggem')));
  assert.ok(!('massLevel' in find('enemy_10009_sggem')));
  assert.ok(!('frozenImmune' in find('enemy_1000_gopro', 1)));
});

test('older page snapshots inherit only missing combat fields by enemy and level, skipping fresh reads', async () => {
  const current = enemyTargets().filter(e => e.id === 'enemy_10171_ssttz' || e.name === 'Patriot');
  const old = current.toReversed().map(e => ({ ...e, levels: e.levels.toReversed().map(l => ({
    level: l.level, tier: l.tier, def: 5, res: 9, elementalRes: 0, injuryRes: 0, frozenImmune: false,
  })) }));
  let reads = 0;
  const load = async () => { reads++; return current; };
  const enriched = await withEnemyMotion(old, load);
  const patriot = enriched.find(e => e.name === 'Patriot')!.levels.find(l => l.level === 0)!;
  assert.deepEqual([patriot.moveSpeed, patriot.massLevel, patriot.frozenImmune, patriot.def], [.4, 7, false, 5]);
  assert.equal(enriched.find(e => e.id === 'enemy_10171_ssttz')!.levels.find(l => l.level === 1)!.moveSpeed, .6);
  assert.equal(patriot.stunImmune, false);
  assert.equal(await withEnemyMotion(enriched, load), enriched);
  assert.equal(reads, 1);
});

test('legacy enemy stubs stay intact and only usable levels require the shipped table', async () => {
  type Presets = Parameters<typeof withEnemyMotion>[0];
  const legacy = [{ id: 'published-enemy' }, { id: 'stub', levels: {} }, { id: 'empty', levels: [null, {}] }] as unknown as Presets;
  assert.equal(await withEnemyMotion(legacy, async () => assert.fail('No level to enrich')), legacy);
  const mixed = [...legacy, { id: 'known', levels: [null, { level: 0, moveSpeed: 0 }] }] as unknown as Presets;
  const fresh = [...legacy, { id: 'known', levels: [null, { level: 0, moveSpeed: 1, stunImmune: false }] }] as unknown as Presets;
  const result = await withEnemyMotion(mixed, async () => fresh);
  assert.deepEqual(result.slice(0, legacy.length), legacy);
  assert.deepEqual(result.at(-1)?.levels, [null, { level: 0, moveSpeed: 0, stunImmune: false }]);
});

test('the enemy picker skips unreadable presets and retains the usable levels of mixed snapshots', () => {
  const valid = { level: 1, tier: 'Elite', def: 0, res: 0 };
  const enemy = { id: 'known', name: 'Known', code: null, levels: [null, {}, valid] };
  const source = [{ id: 'published-enemy' }, { id: 'empty', levels: [] }, null, enemy];
  const choices = selectableEnemies(source as unknown as Parameters<typeof selectableEnemies>[0]);
  assert.deepEqual(choices, [{ ...enemy, levels: [valid] }]);
  assert.equal(enemy.levels.length, 3);
});
