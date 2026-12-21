import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import archive from '../../config/ccb-archive.json';
import type { BattleplanSeason } from '../../lib/ccb/types';
import { parseBattleplanUrl } from '../../lib/ccb/urlState';
import { stageBrowserLink, stageHref, stageToolHref } from '../../lib/stages/stageLinks';

test('each Battleplan stage opens its earliest available map, including the 01-04 rerun', () => {
  const seen = new Set<string>();
  for (const season of archive.seasons) {
    for (const map of season.maps) {
      if (seen.has(map.stage)) continue;
      seen.add(map.stage);
      const href = stageHref(map.stage, false);
      assert.equal(href, `/game-modes/ccb?season=${season.id}&map=${map.id}#ccb-stage`);
      const target = parseBattleplanUrl(new URL(href, 'https://arkpedia.invalid').search, archive.seasons as unknown as BattleplanSeason[], false, []);
      assert.equal(target.seasonId, season.id);
      assert.equal(target.mapId, map.id);
    }
  }
  assert.equal(seen.size, 18);
});

test('ordinary stages, legacy CC and maps missing from the tool retain browser navigation', () => {
  for (const slug of ['1-7', 'level_crisis_01-01', 'level_crisis_v2_01-06', 'level_crisis_v2_06-01', 'level_rogue6_1-1', 'x/y']) {
    assert.equal(stageToolHref(slug, true), undefined);
    const href = `/stages/browse?s=${encodeURIComponent(slug)}`;
    assert.equal(stageHref(slug, true), href);
    assert.deepEqual(stageBrowserLink(slug, true, true), { href, shallow: true, scroll: false });
  }
});

test('global IS numbering and the exact variant survive a switch out of the stage browser', () => {
  for (const [slug, season] of [
    ['isw-no_level_obt_roguelike_ro1_level_rogue1_1-1', 2],
    ['level_rogue4_b-9', 5],
    ['isw-no_level_obt_roguelike_ro5_dlc1_level_rogue5_1-1_dlc1', 6],
  ] as const) {
    const href = `/game-modes/is?season=${season}&stage=${slug}`;
    assert.equal(stageHref(slug, true), href);
    assert.deepEqual(stageBrowserLink(slug, true, true), { href });
    const fallback = `/stages/browse?s=${slug}`;
    assert.equal(stageHref(slug, false), fallback);
    assert.equal(stageToolHref(slug, false), undefined);
    assert.deepEqual(stageBrowserLink(slug, false, true), { href: fallback, shallow: true, scroll: false });
  }
});

test('a later theme\'s stage records open its planner season too', () => {
  const slug = 'isw-no_level_obt_roguelike_ro6_level_rogue6_1-1';
  assert.equal(stageHref(slug, true), `/game-modes/is?season=7&stage=${slug}`);
});

test('all available planner variants open the correct season', { skip: !existsSync('data/is-planner') }, () => {
  for (const season of [2, 3, 4, 5, 6]) {
    const book = JSON.parse(readFileSync(`data/is-planner/stages-${season}.json`, 'utf8'));
    for (const stage of book.stages) {
      for (const { slug } of stage.variants) {
        assert.equal(stageHref(slug, true), `/game-modes/is?season=${season}&stage=${slug}`);
      }
    }
  }
});
