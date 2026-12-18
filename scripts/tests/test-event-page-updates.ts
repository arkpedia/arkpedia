import './css-modules';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import React, { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ImageConfigContext } from 'next/dist/shared/lib/image-config-context.shared-runtime';
import { imageConfigDefault } from 'next/dist/shared/lib/image-config';
import { eventPageFixture } from './event-page-fixture';
import { prayDays, tableRewardStores, TABLE_REWARD_LABEL, type TableRewardGroup } from '../../lib/events/tableRewards';
import { wishingWallOrundum } from '../../lib/pulls/wishingWall';
import { totalRewards } from '../../lib/events/rewardTotals';
import { rewardSummary } from '../../lib/events/rewardSummary';
import { RewardSummaryCard } from '../../components/events/RewardSummary';
import { EventVideos, visibleEventVideos } from '../../components/events/EventVideos';
import { buildDormHotspots, classifyFurnitureHotspot } from '../../components/events/EventDormPreview';
import { buildWalkGrid, findWalkPath, orientDormWallpaper } from '../../components/events/Dorm3DStage';
import SkinZoomOverlay from '../../components/skins/SkinZoomOverlay';
import type { EventVideo } from '../../lib/events/eventVideos';

(globalThis as { React?: typeof React }).React = React;
const render = (element: ReactElement) => renderToStaticMarkup(
  createElement(ImageConfigContext.Provider, { value: { ...imageConfigDefault, unoptimized: true } }, eventPageFixture(element)),
);

test('Item 1: Wishing Wall (pray), login, free-rolls, and banner-gift all count into rewardTotals and total pulls', () => {
  const groups: TableRewardGroup[] = [
    { kind: 'login', title: 'Login event', source: 'test', items: [{ name: 'Orundum', count: 1200, kind: 'currency', id: '4003' }] },
    { kind: 'banner-gift', title: 'Limited 10x', source: 'test', items: [{ name: 'Limited Headhunting Permit (ten-roll)', count: 1, kind: 'permit', id: 'tkt10' }] },
    { kind: 'free-rolls', title: 'Daily free rolls', source: 'test', region: 'CN', days: 14, items: [{ name: 'Daily free headhunting roll', count: 14, kind: 'free-roll', id: 'free-roll' }] },
    { kind: 'pray', title: 'Wishing Wall', source: 'test', start: '2026-05-01T08:00:00Z', end: '2026-05-15T07:59:59Z', items: [] },
  ];
  assert.equal(TABLE_REWARD_LABEL.pray, 'Wishing Wall');
  assert.equal(prayDays(groups[3]), 14);
  const expectedAvg = wishingWallOrundum(14, 'average');
  const stores = tableRewardStores(groups, () => null);
  const totals = totalRewards(stores);
  assert.equal(totals.find((t) => t.name === 'Orundum')?.total, 1200, 'guaranteed Orundum stays separate');
  assert.equal(totals.find((t) => t.name === 'Wishing Wall Orundum (avg)')?.total, expectedAvg, 'Wishing Wall Orundum (avg) is separate');
  assert.equal(totals.find((t) => t.name === 'Daily free headhunting roll')?.total, 14);

  const summary = rewardSummary(stores, {
    groups: [],
    operators: new Set(),
    outfits: new Set(),
    furniture: new Set(),
    kinds: new Map(),
  }, []);
  const hhRow = summary.rows.find((r) => r.label === 'Headhunting');
  assert.ok(hhRow?.total, 'Headhunting row carries computed pull total');
  assert.ok(hhRow.items.some((i) => i.name === 'Orundum' && i.count === 1200));
  assert.ok(hhRow.items.some((i) => i.name === 'Wishing Wall Orundum (avg)' && i.count === expectedAvg));
  assert.equal(hhRow.total.unit, 'pulls · incl. OP');
  const expectedPulls = 10 + 14 + (1200 + expectedAvg) / 600;
  assert.ok(Math.abs(hhRow.total.value - expectedPulls) < 0.01);
});

test('Item 2: RewardSummaryCard renders Total pulls · incl. OP, daily free roll clock overlay, and Wishing Wall ~avg badge', () => {
  const html = render(createElement(RewardSummaryCard, {
    eventName: '[Celebration] Test Event',
    summary: {
      sources: ['Login event', 'Headhunting', 'Wishing Wall'],
      rows: [
        {
          label: 'Headhunting',
          items: [
            { name: 'Orundum', count: 6000, iconPath: '/material-icons/Orundum.webp' },
            { name: 'Wishing Wall Orundum (avg)', count: 8170, iconPath: '/material-icons/Orundum.webp' },
            { name: 'Daily free headhunting roll', count: 14, iconPath: '/material-icons/Headhunting Permit.webp' },
            { name: 'Originite Prime', count: 10, iconPath: '/material-icons/Originite Prime.webp' },
          ],
        },
      ],
    },
  }));
  assert.match(html, /reward-summary-total/);
  assert.match(html, /reward-summary-tile-daily"[^>]*>daily</, 'daily free roll carries daily tag');
  assert.match(html, /reward-summary-tile-avg"[^>]*>avg</, 'Wishing Wall Orundum carries avg badge');
  assert.match(html, /~8,170/, 'Wishing Wall Orundum uses ~ prefix');
  assert.match(html, /×6,000/, 'guaranteed Orundum uses × prefix');
  assert.match(html, /Total 40\.62 pulls · incl\. OP/);
});

test('Item 4: CN PVs show only when no Global PVs exist and render Bilibili + CN/JP Voice badges', () => {
  const cnVideos: EventVideo[] = [
    { videoId: 'BV1xx411c7mD', bvid: 'BV1xx411c7mD', platform: 'bilibili', voice: 'cn', region: 'CN', kind: 'trailer', title: 'CN PV (CN Voice)', published: '2026-04-20T00:00:00Z' },
    { videoId: 'BV1yy411c7mE', bvid: 'BV1yy411c7mE', platform: 'bilibili', voice: 'jp', region: 'CN', kind: 'trailer', title: 'CN PV (JP Voice)', published: '2026-04-20T00:00:00Z' },
  ];
  const enVideo: EventVideo = { videoId: '1pQ8W0LftHU', platform: 'youtube', region: 'EN', kind: 'trailer', title: 'Global Trailer', published: '2026-10-12T00:00:00Z' };
  assert.equal(visibleEventVideos(cnVideos).length, 2);
  assert.deepEqual(visibleEventVideos([enVideo, ...cnVideos]).map((v) => v.videoId), ['1pQ8W0LftHU']);

  const html = render(createElement(EventVideos, { videos: cnVideos, run: 'launch' }));
  assert.match(html, /CN Voice/);
  assert.match(html, /JP Voice/);
  assert.match(html, /bilibili\.com\/video\/BV1xx411c7mD/);
  assert.doesNotMatch(html, /<iframe/, 'Bilibili embeds stay lazy until clicked');
});

test('Item 6: Dorm furniture hotspots classify English and CN sit, sleep, and inspect pieces', () => {
  assert.equal(classifyFurnitureHotspot({ name: 'Cozy Leather Sofa' }), 'sit');
  assert.equal(classifyFurnitureHotspot({ name: 'Bunk Bed' }), 'sleep');
  assert.equal(classifyFurnitureHotspot({ name: 'Antique Bookshelf' }), 'inspect');
  assert.equal(classifyFurnitureHotspot({ name: '翡绿沙发' }), 'sit');
  assert.equal(classifyFurnitureHotspot({ name: '翡绿搁脚凳' }), 'sit');
  assert.equal(classifyFurnitureHotspot({ name: '单人床' }), 'sleep');
  const spots = buildDormHotspots([
    { id: '1', name: 'Wall Lamp', obtain: null, comfort: 50 },
    { id: '2', name: 'Wooden Chair', obtain: null, comfort: 80 },
    { id: '3', name: 'Daybed', obtain: null, comfort: 120 },
  ]);
  assert.deepEqual(spots.map((s) => s.action), ['sit', 'sleep', 'inspect']);
});

test('Dorm wallpaper reads left to right without shifting side walls or a corrected scene', () => {
  const positions = new Float32Array([34, 0, 0, 0, 0, 0, 34, 0, 10]);
  const normals = new Float32Array([0, 0, -1, 0, 0, -1, 1, 0, 0]);
  const source = new Float32Array([0.025, 0.2, 0.95, 0.2, 0.1, 0.9]);
  const corrected = orientDormWallpaper(positions, normals, source);
  assert.deepEqual(corrected, new Float32Array([0.95, 0.2, 0.025, 0.2, 0.1, 0.9]));
  assert.equal(orientDormWallpaper(positions, normals, corrected), corrected);
});

test('Item 6: 34x10 Dorm walkability grid blocks FLOOR furniture, keeps CARPET walkable, and BFS routes around obstacles', () => {
  const grid = buildWalkGrid({
    room: { width: 34, height: 10, depth: 10 },
    placements: [
      { furnitureId: 'table', name: 'Table', location: 'FLOOR', type: 'TABLE', subType: 'NONE', action: 'inspect', width: 4, depth: 4, height: 2, x: 10, y: 0, z: -2 },
      { furnitureId: 'rug', name: 'Carpet', location: 'CARPET', type: 'CARPET', subType: 'NONE', action: 'inspect', width: 6, depth: 4, height: 0, x: 15, y: 0, z: -3 },
    ],
  });
  // Table footprint (x=10..13, z'=2..5) is blocked; Carpet (x=15..20, z'=3..6) is walkable.
  assert.equal(grid.blocked[3 * 34 + 11], 1);
  assert.equal(grid.blocked[4 * 34 + 17], 0);
  // Path from left of table (8.5, 3.5) to right of table (16.5, 3.5) must route around blocked cells.
  const path = findWalkPath(grid, 8.5, 3.5, 16.5, 3.5);
  assert.ok(path.length >= 2, 'path detours around obstacle');
  for (const [wx, wz] of path) {
    const gx = Math.floor(wx), gz = Math.floor(wz);
    assert.equal(grid.blocked[gz * 34 + gx], 0, `waypoint (${gx},${gz}) must be walkable`);
  }
});

test('Item 8: SkinZoomOverlay renders prev/next arrows and positionLabel only when cycling is provided', () => {
  const withNav = render(createElement(SkinZoomOverlay, {
    image: '/skins/test.webp',
    name: 'Test Skin',
    dynamic: null,
    onPrev: () => {},
    onNext: () => {},
    positionLabel: '2 / 12',
    onClose: () => {},
  }));
  assert.match(withNav, /aria-label="Previous skin"/);
  assert.match(withNav, /aria-label="Next skin"/);
  assert.match(withNav, /2 \/ 12/);

  const withoutNav = render(createElement(SkinZoomOverlay, {
    image: '/skins/test.webp',
    name: 'Test Skin',
    dynamic: null,
    onClose: () => {},
  }));
  assert.doesNotMatch(withoutNav, /aria-label="Previous skin"/);
  assert.doesNotMatch(withoutNav, /aria-label="Next skin"/);
});
