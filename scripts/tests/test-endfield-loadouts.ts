import assert from 'node:assert/strict';
import { test } from 'node:test';
import { snapshotRecords } from '../../endfield/lib/files';
import { operatorBuildData } from '../../endfield/lib/pageData';
import { createBuild } from '../../endfield/lib/build';
import { packLoadouts, unpackLoadouts, compareStats } from '../../endfield/lib/savedLoadouts';

test('local snapshots round trip shared settings and preserve unavailable rows', async t => {
  const props = await operatorBuildData(snapshotRecords, null);
  const id = 'chr_0040_sweetpie';
  if (!props?.operators.find(op => op.id === id)?.skills[0].ranks.length) return t.skip('Snapshot predates skill ranks');
  const build = { ...createBuild(id), skillRanks: [2, 4, 8, 12] };
  const unavailable = [['Other build', 'operator=removed&gear=unavailable']];
  const encoded = packLoadouts([{ name: 'Kay', build }], unavailable);
  const { items, unavailable: retained } = unpackLoadouts(encoded, props);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].build, build);
  assert.deepEqual(retained, unavailable);
  assert.equal(packLoadouts(items, retained), encoded);
  assert.deepEqual(JSON.parse(packLoadouts([], retained)), unavailable);
  assert.throws(() => unpackLoadouts('not JSON', props));
});

test('saved, new and lost bonuses are compared by name, without changing sheet order or the input', () => {
  const row = (name: string, value: number) => ({ name, value, percent: true, base: 10 });
  const current = [row('Critical Rate', 14), row('Nature DMG Bonus', 45)];
  const previous = [row('All DMG Bonus', 25), row('Critical Rate', 18)];
  assert.deepEqual(compareStats(current, previous).map(r => [r.name, r.value - r.base]), [
    ['Critical Rate', -4], ['Nature DMG Bonus', 45], ['All DMG Bonus', -25],
  ]);
  assert.equal(current[0].base, 10);
  assert.equal(previous[0].value, 25);
});
