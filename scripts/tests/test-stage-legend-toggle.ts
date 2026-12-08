import './css-modules';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ContentTablesContext } from '../../lib/content/context';
import StageDetailPanel, { type StageDetailData } from '../../components/stages/StageDetailPanel';

(globalThis as { React?: typeof React }).React = React;

const FIXTURE: StageDetailData = {
  stage: {
    slug: 'test-1',
    id: 'main_01-01',
    code: 'T-1',
    name: 'Test Stage',
    description: null,
    stage_type: 'main',
    chapter: 1,
    variant: null,
    order: 1,
    zone: null,
    act: null,
    event: null,
    available_on: null,
    content: null,
    battle: {
      max_life: 3,
      unit_limit: 8,
      initial_dp: 10,
      max_dp: 99,
      dp_per_second: 1,
      dp_recovery_interval_seconds: 1,
    },
    difficulty: null,
    enemies: null,
    drops: [],
    sanity_cost: 6,
    exp: null,
    exp_3star: null,
    lmd: null,
    lmd_3star: null,
    preview: null,
    geometryKey: 'test-1',
  },
  geometry: {
    slug: 'test-1',
    rows: 2,
    cols: 2,
    tileLegend: [
      { key: 'tile_start', height: 'low', walkable: true, deployable: 'none', flyable: true },
      { key: 'tile_road', height: 'low', walkable: true, deployable: 'melee', flyable: true },
      { key: 'tile_end', height: 'low', walkable: true, deployable: 'none', flyable: true },
    ],
    tileGrid: [
      [0, 1],
      [1, 2],
    ],
    routes: [],
    waves: [
      {
        index: 0,
        duration: 10,
        pre_delay: 0,
        post_delay: 0,
        max_wait_for_next_wave: 0,
        spawns: [
          { enemy: 'Originium Slug', count: 1, interval: 1, time: 0, route: 0 },
        ],
      },
    ],
    spawnTiles: [{ key: 'tile_start', row: 0, col: 0, routes: [0] }],
    objectiveTiles: [{ key: 'tile_end', row: 1, col: 1, routes: [0] }],
    enemyConfigurations: [],
    suppliedUnits: { fixed_squad: [], deployable_tokens: [] },
    hasConditionalSpawns: false,
  },
  borrowedGeometryFrom: null,
  enemyDetails: {},
  dropIcons: {},
  previewFile: null,
  emergency: null,
  devices: [],
  playbackPaths: {
    0: {
      points: [[0, 0], [1, 0], [1, 1]],
      distances: [0, 1, 2],
      length: 2,
      breaks: [],
      flying: false,
      holds: [],
      nodes: [[0, 0], [1, 1]],
    },
  },
  family: [],
};

test('Legend toggle exposes aria-expanded, aria-pressed, and aria-controls matching the legend overlay', () => {
  const html = renderToStaticMarkup(
    createElement(
      ContentTablesContext.Provider,
      { value: { 'stage-tile-legend': { tile_road: { name: 'Ground', description: 'Deployable melee tile' } } } },
      createElement(StageDetailPanel, { ...FIXTURE, now: Date.parse('2026-12-08T00:00:00Z') })
    )
  );

  const buttonMatch = html.match(/<button[^>]*>Legend<\/button>/);
  assert.ok(buttonMatch, 'renders the Legend toggle button');
  const buttonTag = buttonMatch[0];
  assert.match(buttonTag, /type="button"/);
  assert.match(buttonTag, /aria-pressed="false"/);
  assert.match(buttonTag, /aria-expanded="false"/);
  const controls = buttonTag.match(/aria-controls="([^"]+)"/)?.[1];
  assert.ok(controls, 'Legend button sets aria-controls');

  const overlayMatch = html.match(new RegExp(`<div id="${controls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>`));
  assert.ok(overlayMatch, 'legend overlay carries the id referenced by aria-controls');
  assert.match(overlayMatch[0], /class="stage-legend-overlay"/);
  assert.match(overlayMatch[0], /aria-hidden="true"/);
  assert.match(overlayMatch[0], /tabindex="-1"/);
});

test('StageDetailPanel does not gate the legend overlay on !playing', () => {
  const source = fs.readFileSync('components/stages/StageDetailPanel.tsx', 'utf8');
  assert.doesNotMatch(
    source,
    /legendOpen\s*&&\s*!playing/,
    'legend overlay visibility must not be suppressed while playback is running'
  );
  assert.match(
    source,
    /className=\{`stage-legend-overlay\$\{legendOpen \? ' open' : ''\}`\}/,
    'legend overlay open class follows legendOpen directly'
  );
});
