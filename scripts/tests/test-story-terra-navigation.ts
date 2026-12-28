import assert from 'node:assert/strict';
import test from 'node:test';
import { bundledStoryLibrary, bundledStoryMap } from '../../lib/story/storyMapData';
import { TERRA_LIBRARY_PLACES } from '../../lib/story/terraAtlas';
import { buildTerraGraph, type TerraNode } from '../../lib/story/terraGraph';
import { storyline } from '../../lib/story/terraLayout';
import { localZoom, visibleTiles } from '../../lib/story/terraDetail';
import { TERRA_SITES } from '../../lib/story/terraAtlas';
import { previewCamera } from '../../lib/story/terraLocal';
import { linkedStory, resumeStory } from '../../lib/story/terraNavigation';

const { arcs, nodes, edges } = buildTerraGraph(bundledStoryMap());
const story = (id: string) => nodes.find(n => n.link?.story === id)!;
const owner = (node: TerraNode) => arcs.find(arc => arc.id === node.arcId)!;

test('Iberian arrows stay on the focused route and library-only events have no invented neighbors', () => {
  assert.equal(nodes.length, 115);
  assert.equal(edges.length, 83);
  for (const [from, to] of [['act18d3', 'act17side'], ['act17side', 'act34side']]) {
    assert.ok(edges.some(edge => edge.from === story(from).id && edge.to === story(to).id && edge.directed && !edge.dashed));
  }
  const library = bundledStoryLibrary();
  for (const id of Object.keys(TERRA_LIBRARY_PLACES)) {
    assert.ok(library.some(entry => entry.id === id));
    assert.equal(story(id), undefined);
  }
});

test('regional reading progress follows the solid local line and resumes a partial chapter first', () => {
  const enter = (id: string, read: string[], partial?: string, missing?: string) => {
    const start = story(id);
    const next = resumeStory(owner(start), start, edges, node => {
      const key = node.link?.story;
      if (!key || key === missing) return;
      return key === partial ? 'partial' : read.includes(key) ? 'read' : 'unread';
    });
    return next.link?.story;
  };
  const episodes = Array.from({ length: 9 }, (_, i) => 'main_' + i);
  assert.equal(enter('main_0', []), 'main_0');
  assert.equal(enter('main_0', ['main_0']), 'main_1');
  assert.equal(enter('main_0', ['main_0', 'main_1']), 'main_2');
  assert.equal(enter('main_2', []), 'main_2');
  assert.equal(enter('main_2', [], 'main_3'), 'main_3');
  assert.equal(enter('main_0', [], undefined, 'main_0'), 'main_1');
  assert.equal(enter('main_0', episodes.slice(0, 6), 'act4d0'), 'main_6');
  assert.equal(enter('main_0', episodes.slice(0, 7), 'act7d5'), 'act9d0');
  assert.equal(enter('main_0', [...episodes, 'act9d0']), 'main_0');
  assert.equal(enter('act16d5', ['act16d5'], 'act6d5'), 'act15side');
});

test('directional navigation follows the displayed main axis and original optional edges', () => {
  for (const compact of [false, true]) {
    const go = (id: string, key: string) => {
      const start = story(id);
      const { points } = storyline(owner(start), start, compact, nodes, edges, { width: compact ? 390 : 1366, height: 610 });
      return linkedStory(start, key, compact, points, edges)?.link?.story;
    };
    const next = compact ? 'ArrowDown' : 'ArrowRight';
    const back = compact ? 'ArrowUp' : 'ArrowLeft';
    const side = compact ? 'ArrowRight' : 'ArrowDown';
    assert.equal(go('main_0', back), undefined);
    assert.equal(go('main_5', next), 'main_6');
    assert.equal(go('main_6', back), 'main_5');
    assert.equal(go('main_5', side), 'act4d0');
    assert.equal(go('act16d5', next), 'act15side');
    assert.equal(go('act23side', side), 'act14mini');
    assert.equal(go('act23side', next), 'act31side');
  }
});

test('geographic previews frame each site and only load local scenes up close', () => {
  for (const frame of [{ width: 390, height: 790 }, { width: 1366, height: 710 }]) {
    const scale = frame.width < 560 ? .9 : 1.1;
    assert.equal(previewCamera('unknown', frame, scale), undefined);
    for (const [name, expected] of [['chernobog', 'chernobog'], ['lungmen', 'lungmen'], ['who-is-real', 'who-is-real'],
      ['iberia', 'under-tides'], ['sal-viento', 'under-tides'], ['gran-faro', 'stultifera-navis']]) {
      const center = previewCamera(name, frame, scale)!;
      const at = (zoom: number, x = 0) => visibleTiles(frame, center, scale, { x, y: 0, scale: zoom }, [], 1, false);
      assert.deepEqual(at(1), []);
      assert.ok(at(center.zoom).some(tile => tile.id === expected), name);
      assert.equal(at(center.zoom, 5000).length, 0);
    }
  }
});

test('local zoom resists boundary flicker and preserves the painting in short landscape views', () => {
  const center = { x: 923, y: 319.5 };
  const frame = { width: 568, height: 250 };
  const at = (scale: number, open: boolean) => visibleTiles(frame, center, 1, { x: 0, y: 0, scale }, [],
    1, false, localZoom(scale, open)).some(tile => tile.id === 'who-is-real');
  assert.equal(at(6.5, false), true);
  assert.equal(at(1.95, false), false);
  assert.equal(at(1.95, true), true);
  assert.equal(at(1.8, true), false);
});

test('a place link naming a specific story centers on its measured silhouette', () => {
  for (const site of TERRA_SITES) {
    const view = previewCamera(site.story, { width: 390, height: 650 }, .9);
    assert.equal(view?.x, site.focus.x, site.story);
    assert.equal(view?.y, site.focus.y, site.story);
  }
});
