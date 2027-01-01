import assert from 'node:assert/strict';
import test from 'node:test';
import { bundledStoryLibrary, bundledStoryMap } from '../../lib/story/storyMapData';
import { nearestLandmark, scenePlace, TERRA_LIBRARY_PLACES, TERRA_ANCHORS, TERRA_HEIGHT, TERRA_LABELS, TERRA_LANDMARKS, TERRA_PLACES, TERRA_SITES, TERRA_STORY_SITES, TERRA_WIDTH } from '../../lib/story/terraAtlas';
import { buildTerraGraph, standaloneStory } from '../../lib/story/terraGraph';
import { ROUTE_ARROW, connector, focusLandmark, inspectLandmark, storyDetailScale, storyline, type Point } from '../../lib/story/terraLayout';

const { arcs, nodes, edges } = buildTerraGraph(bundledStoryMap());

// Check the SVG path that the detail layer actually draws, including turns.
function vertices(path: string) {
  return path.slice(1).split('L').map(pair => {
    const [x, y] = pair.split(',').map(Number);
    assert.ok(Number.isFinite(x) && Number.isFinite(y));
    return { x, y };
  });
}

const side = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

for (const frame of [{ width: 1080, height: 540 }, { width: 320, height: 360 }]) {
  const compact = frame.width < 560;
  test(`every ${frame.width}×${frame.height} storyline connects the correct covers without crossing cards or other arrows`, () => {
    const shown = new Set();
    for (const arc of arcs) for (const active of arc.nodes) {
      const layout = storyline(arc, active, compact, nodes, edges, frame);
      const { points, width, height } = layout;
      const gap = (p: Point, card: Point) => Math.max(Math.abs(p.x - card.x) - width / 2, Math.abs(p.y - card.y) - height / 2);
      const segments: [Point, Point][] = [];
      const ends: Point[] = [];
      for (const edge of edges) {
        const from = points.find(point => point.node.id === edge.from);
        const to = points.find(point => point.node.id === edge.to);
        if (edge.from === active.id || edge.to === active.id) assert.ok(from && to, active.title);
        if (!from || !to) continue;
        const name = `${arc.name} / ${from.node.title} → ${to.node.title}`;
        const path = connector(from, to, layout);
        assert.ok(path, name);
        shown.add(edge);
        const route = vertices(path);
        const first = route[0], last = route.at(-1)!;
        assert.ok(Math.abs(gap(first, from) - 6) < 0.001 && Math.abs(gap(last, to) - 6) < 0.001, name);
        if (edge.directed) {
          const shaft = vertices(connector(from, to, layout, true)!);
          assert.deepEqual(shaft.slice(0, -1), route.slice(0, -1), name);
          const start = shaft.at(-2)!, notch = shaft.at(-1)!;
          // Even the 34-unit corridor has a visible forward shaft. The
          // trailing point of the marker, not its tip, meets the stroke.
          const dx = last.x - start.x, dy = last.y - start.y;
          const length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length;
          assert.ok((notch.x - start.x) * ux + (notch.y - start.y) * uy >= 4.99, name);
          const head = ROUTE_ARROW.tip - ROUTE_ARROW.notch;
          const tip = { x: notch.x + head * ux, y: notch.y + head * uy };
          assert.ok(Math.abs(side(start, last, tip)) < .001, name);
          assert.ok(Math.abs(gap(tip, to) - 11) < .001, name);
          assert.ok(gap(tip, to) - .75 - 6 >= 4, `arrow touches focus ring at ${name}`);
        }
        assert.ok(ends.every(end => distance(end, first) > 15 && distance(end, last) > 15), `shared tip at ${name}`);
        ends.push(first, last);
        for (let i = 1; i < route.length; i++) {
          const a = route[i - 1], b = route[i];
          const length = distance(a, b);
          assert.ok(length >= 20, `no room for arrow at ${name}`);
          for (const [c, d] of segments) {
            assert.ok(side(a, b, c) * side(a, b, d) >= 0 || side(c, d, a) * side(c, d, b) >= 0, `crossing at ${name}`);
          }
          segments.push([a, b]);
          // Inspect every pixel independently of the intersection algorithm.
          for (let k = 0; k <= length; k++) {
            const p = { x: a.x + (b.x - a.x) * k / length, y: a.y + (b.y - a.y) * k / length };
            assert.ok(points.every(card => gap(p, card) > (card === from || card === to ? 5 : 9)), name);
          }
        }
      }
    }
    assert.equal(shown.size, edges.length);
  });
}

test('all selections including both Chernobog branches fit on phones and in short desktop frames', () => {
  for (const [width, height] of [[320, 360], [280, 256], [320, 180], [320, 195], [720, 196], [1080, 540]]) {
    const compact = width < 560;
    for (const arc of arcs) for (const active of arc.nodes) {
      const layout = storyline(arc, active, compact, nodes, edges, { width, height });
      const selected = layout.points.find(p => p.node === active)!;
      const name = `${active.title} at ${width}×${height}`;
      const left = width / 2 + selected.x - layout.center.x - layout.width / 2;
      const top = height / 2 + selected.y - layout.center.y - layout.height / 2;
      assert.ok(left >= 63 && left + layout.width <= width - 8, name);
      assert.ok(top >= 8 && top + layout.height <= height - 8, name);
      assert.ok(left >= 279 || top >= 63, 'picker over ' + name);
      if (compact && height < 228) assert.ok(left + layout.width <= width - 155, 'zoom over ' + name);
      for (const p of layout.points) {
        if (p === selected) continue;
        assert.ok(Math.abs(p.x - selected.x) >= layout.width + 30 || Math.abs(p.y - selected.y) >= layout.height + 30, name);
      }
    }
  }
});

test('every geographic storyline has a map target and multi-region labels do not imply a single point', () => {
  const unpinned = arcs.filter(arc => !TERRA_ANCHORS[arc.id]).map(arc => arc.id);
  assert.deepEqual(unpinned.sort(), ['castle-of-dreams', 'crimson-troupe', 'standalone', 'unplaced']);
  for (const { x, y } of Object.values(TERRA_ANCHORS)) {
    assert.ok(x > 0 && x < TERRA_WIDTH && y > 0 && y < TERRA_HEIGHT);
  }
  for (const [id, location] of Object.entries(TERRA_PLACES)) {
    assert.ok(nodes.some(node => node.link?.story === id), id);
    assert.ok(TERRA_LABELS[location], location);
    assert.equal(!!TERRA_ANCHORS[location], !['chernobog-lungmen', 'walk-in-the-dust', 'rhodes-island', 'infy-icefield'].includes(location), location);
  }
});

test('the long optional route from Operational Intelligence has both ends on screen when they fit', () => {
  const arc = arcs.find(item => item.id === 'chernobog')!;
  const active = arc.nodes.find(node => node.link?.story === 'act4d0')!;
  const frame = { width: 1024, height: 516 };
  const { points, center, width, height } = storyline(arc, active, false, nodes, edges, frame);
  for (const id of ['act4d0', 'main_7']) {
    const point = points.find(p => p.node.link?.story === id)!;
    assert.ok(Math.abs(point.x - center.x) + width / 2 < frame.width / 2);
    assert.ok(Math.abs(point.y - center.y) + height / 2 < frame.height / 2);
  }
});

test('story close-ups frame the model near the middle without covering cards or paths', () => {
  // Measure each real miniature once, including library-only models. A card
  // without its own model has no inspection geometry to include here.
  const extras = bundledStoryLibrary().filter(entry => TERRA_LIBRARY_PLACES[entry.id]).map(standaloneStory);
  const scenes = [...arcs, ...extras].flatMap(arc => arc.nodes.flatMap(active => {
    const id = active.link?.story;
    return id && TERRA_STORY_SITES[id] ? [{ arc, active, id }] : [];
  }));
  assert.deepEqual(scenes.map(({ id }) => id).sort(), TERRA_SITES.map(site => site.story).sort());
  // Map surface sizes after subtracting the navigation and selected story.
  for (const [width, height] of [[390, 665], [390, 646], [375, 469], [360, 440], [393, 465], [320, 330], [667, 233], [844, 211],
    [390, 589], [1024, 560], [1095, 566], [1095, 706], [1366, 618], [1440, 747]]) {
    const compact = width < 560;
    const scale = storyDetailScale({ width, height });
    const offsets: number[] = [];
    for (const { arc, active, id } of scenes) {
      const place = scenePlace(id, arc.id);
      const layout = storyline(arc, active, compact, nodes, extras.includes(arc) ? [] : edges, { width, height });
      const site = focusLandmark({ width, height }, layout, scale, compact, place);
      const title = active.title + ' at ' + width + '×' + height;
      assert.ok(site, title);
      assert.ok(Math.abs(site.x) + site.radius < width / 2 && Math.abs(site.y) + site.radius < height / 2, title);
      const offset = Math.hypot(site.x / width, site.y / height);
      offsets.push(offset);
      assert.ok(Math.max(Math.abs(site.x) / width, Math.abs(site.y) / height) <= .3, title);
      if (id === 'act29side') {
        assert.ok(offset < .26, title);
        if (compact && height >= 440) assert.ok(site.radius >= width * .2, title);
      }

      const project = (p: Point) => ({ x: (p.x - layout.center.x) * scale, y: (p.y - layout.center.y) * scale });
      const w = layout.width * scale / 2, h = layout.height * scale / 2;
      for (const point of layout.points) {
        const { x, y } = project(point);
        if (point === layout.current || (width >= 1095 && layout.related.includes(point))) {
          assert.ok(Math.abs(x) + w < width / 2 && Math.abs(y) + h < height / 2, title);
        }
        assert.ok(Math.abs(x - site.x) >= w + site.radius + 8 || Math.abs(y - site.y) >= h + site.radius + 8, title);
      }
      for (const [from, to] of layout.segments) {
        const a = project(from), b = project(to);
        const length = distance(a, b);
        for (let k = 0; k < length; k++) {
          const point = { x: a.x + (b.x - a.x) * k / length, y: a.y + (b.y - a.y) * k / length };
          assert.ok(distance(point, site) > site.radius + 8, title);
        }
      }
    }
    // Dense branches can force an offset. A clear route should not push
    // most selections out towards the edges of the map.
    offsets.sort((a, b) => a - b);
    assert.ok(offsets[Math.floor(offsets.length / 2)] < .20, width + '×' + height);
    assert.ok(offsets.at(-1)! < (width >= 1024 ? 1 / 3 : .42), width + '×' + height);
  }
});

test('every projected model remains inside its matching tile and has a direct tap destination', () => {
  const sites = Object.entries(TERRA_LANDMARKS).filter(([id, site]) => id !== 'yan' && !site.localOnly);
  assert.equal(sites.length, 23);
  for (const [id, { x, y, focus, bounds: [l, t, r, b], size }] of sites) {
    assert.ok(Math.max(x - l, r - x, y - t, b - y) < size / 2, id);
    assert.equal(nearestLandmark(focus.x, focus.y, 28), id);
  }
  assert.equal(nearestLandmark(10, 20, 28), undefined);
});

test('inspection fits the whole landmark on a phone, near the tablet breakpoint and in landscape', () => {
  for (const [width, height] of [[320, 392], [390, 686], [559, 652], [560, 652], [568, 178], [1366, 618], [1920, 921]]) {
    const site = inspectLandmark({ width, height });
    assert.ok(Math.abs(site.x) + site.radius < width / 2);
    assert.ok(Math.abs(site.y) + site.radius < height / 2);
    if (height === 652) assert.ok(!site.horizontal && site.radius > 200);
  }
});

test('library-only landmarks frame a single native cover outside the authored graph', () => {
  const library = bundledStoryLibrary();
  for (const [id, place] of Object.entries(TERRA_LIBRARY_PLACES)) {
    const story = library.find(entry => entry.id === id)!;
    const arc = standaloneStory(story);
    const [active] = arc.nodes;
    assert.equal(active.link?.story, id);
    assert.equal(active.link?.url, story.url);
    assert.equal('/' + active.image, story.image);
    assert.ok(!arcs.some(item => item.id === arc.id));
    for (const frame of [{ width: 1080, height: 540 }, { width: 320, height: 320 }, { width: 568, height: 172 }]) {
      const compact = frame.width < 560;
      const layout = storyline(arc, active, compact, nodes, [], frame);
      assert.deepEqual(layout.points.map(p => p.node), [active]);
      assert.equal(layout.segments.length, 0);
      assert.ok(focusLandmark(frame, layout, compact ? frame.width / 412 : .78, compact, place), id + ' at ' + frame.width);
    }
  }
});
