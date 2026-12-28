import assert from 'node:assert/strict';
import test from 'node:test';
import fixture from './fixtures/gacha-release.json';
import { CATEGORIES, displayCategory, groupSimulatorBanners } from '../../lib/gacha/bannerCategories';
import { getMechanicType } from '../../lib/gacha/realGachaBanners';
import { bannerTimingLabel } from '../../lib/gacha/bannerTimingLabel';
import { bannerDisplayName } from '../../lib/gacha/bannerDisplayName';
import type { HeadhuntingBanner } from '../../lib/gacha/headhuntingBanners';

test('Limited includes every crossover and limited record once without changing records or mechanics', () => {
  const banners = fixture.props.banners as unknown as HeadhuntingBanner[];
  const original = JSON.stringify(banners);
  const groups = groupSimulatorBanners(banners, Date.parse('2026-09-25T00:00:00Z'));
  assert.ok(!CATEGORIES.includes('crossover' as never));
  const crossover = banners.filter(b => getMechanicType(b) === 'crossover');
  assert.ok(crossover.length);
  assert.ok(groups.limited.some(b => getMechanicType(b) === 'limited'));
  for (const b of crossover) {
    assert.equal(displayCategory(b), 'limited');
    assert.equal(groups.limited.filter(value => value === b).length, 1);
    assert.equal(getMechanicType(b), 'crossover');
  }
  assert.equal(JSON.stringify(banners), original);
});

test('Kernel celebrations follow the first-unowned mechanic with or without a client pool ID', () => {
  const banners = fixture.props.banners as unknown as HeadhuntingBanner[];
  const groups = groupSimulatorBanners(banners, Date.parse('2026-09-25T00:00:00Z'));
  const runs = banners.filter(b => b.name.startsWith('Celebration - Kernel'));
  assert.equal(runs.length, 3);
  for (const run of runs) {
    assert.ok(groups.celebration.includes(run) && !groups.kernel.includes(run));
    assert.equal(run.pull_type, 'kernel');
  }
  const renamed = { ...runs[0], name: 'Renamed', globalPoolId: 'CLASSIC_ATTAIN_EN_40_0_1' };
  assert.equal(displayCategory(renamed), 'celebration');
  assert.equal(displayCategory({ ...renamed, globalPoolId: 'CLASSIC_DOUBLE_EN_40_0_1' }), 'kernel');
  assert.ok(groups.kernelLocating.some(b => b.name.includes('Kernel Locating')));
  assert.ok(groups.limited.some(b => b.name.startsWith('[Celebration]')));
});

test('timing labels distinguish client datamines, estimates, official windows and CN', () => {
  const b = { global_date: '2026/10/30–2026/11/13', cn_date: '2026/05/15–2026/05/29' } as HeadhuntingBanner;
  assert.equal(bannerTimingLabel({ ...b, globalScheduleStatus: 'datamined' }), `Datamined Global · ${b.global_date}`);
  assert.equal(bannerTimingLabel({ ...b, global_date_estimated: true }), `Estimated Global (CN-based) · ${b.global_date}`);
  assert.equal(bannerTimingLabel({ ...b, cn_date: null, global_date_estimated: true }), `Estimated Global · ${b.global_date}`);
  assert.equal(bannerTimingLabel({ ...b, globalScheduleStatus: 'announced' }), b.global_date);
  assert.equal(bannerTimingLabel({ ...b, global_date: null }), `CN · ${b.cn_date}`);
});

test('bannerDisplayName strips Global suffix and normalizes lowercase [jo] prefix without mutating keys', () => {
  assert.equal(bannerDisplayName('[jo] Joint Operation 22'), 'Joint Operation 22');
  assert.equal(bannerDisplayName('[jo] Special Run'), '[JO] Special Run');
  assert.equal(bannerDisplayName('Standard Pool #180 (Global)'), 'Standard Pool #180');
  assert.equal(bannerDisplayName('Joint Operation #21'), 'Joint Operation #21');
});
