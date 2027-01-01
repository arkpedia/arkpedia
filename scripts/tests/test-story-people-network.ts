import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { projectPeople } from '../../components/story/peopleProjection';
import type { StoryPeople } from '../../lib/story/nativeStory';
import { buildPeopleNetwork, peopleHome, PEOPLE_MAX_ZOOM, type PeopleNetwork } from '../../lib/story/peopleNetwork';
import { connections } from '../../lib/story/storyConnections';

const cast = ['a', 'b', 'c', 'd', 'solo'].map(id => ({
  id, name: id === 'b' || id === 'c' ? 'Guard' : id, lines: 100, firstLine: 0,
}));
const pairs = [
  { a: 'a', b: 'b', count: 100 }, { a: 'a', b: 'c', count: 50 },
  { a: 'b', b: 'c', count: 1 }, { a: 'c', b: 'd', count: 8 },
];

test('same names, missing portraits and speakers without a pair keep separate, stable positions', () => {
  const network = buildPeopleNetwork({ cast, pairs });
  const reversed = buildPeopleNetwork({ cast: [...cast].reverse(), pairs: [...pairs].reverse() });
  assert.deepEqual(network, reversed);
  assert.deepEqual([...network.byId.keys()].sort(), cast.map(n => n.id));
  assert.equal(network.byId.get('a')?.rank, 0);
  assert.deepEqual(network.edges.map(({ a, b, count }) => ({ a, b, count })), [pairs[0], pairs[1], pairs[3], pairs[2]]);
  const weak = network.edges.at(-1)!;
  assert.ok(weak.minZoom > Math.max(network.byId.get('b')!.minZoom, network.byId.get('c')!.minZoom));
  assert.equal(network.edges[0].minZoom, network.byId.get('b')!.minZoom);
});

test('empty or incomplete indexes never manufacture a contact', () => {
  const missing = buildPeopleNetwork({ cast: [], pairs });
  assert.deepEqual(missing.nodes, []);
  assert.deepEqual(missing.edges, []);
  const solo = buildPeopleNetwork({ cast: [cast[0]], pairs: [...pairs, { a: 'a', b: 'a', count: 1 }] });
  assert.deepEqual(solo.edges, []);
  assert.equal(solo.nodes.length, 1);
  assert.equal(solo.nodes[0].x, solo.width / 2);
  assert.equal(solo.nodes[0].y, solo.height / 2);
  assert.equal(peopleHome(solo, 'a', undefined, { width: 375, height: 570 }).x, solo.width / 2);
});

function checkGeometry({ nodes, edges, byId, width, height }: PeopleNetwork) {
  assert.equal(nodes.length, byId.size);
  for (const [i, node] of nodes.entries()) {
    assert.equal(node.rank, i);
    assert.equal(byId.get(node.id), node);
    assert.ok(node.x > 0 && node.x < width && node.y > 0 && node.y < height);
    assert.ok(node.minZoom <= 24 && node.minZoom >= (nodes[i - 1]?.minZoom ?? 0));
  }
  // Independent sweep by X. The second endpoint to appear determines
  // the closest the two screen positions can be at their common zoom.
  const sorted = [...nodes].sort((a, b) => a.x - b.x);
  for (const [i, a] of sorted.entries()) {
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if ((b.x - a.x) * a.minZoom >= 120) break;
      const zoom = Math.max(a.minZoom, b.minZoom);
      const gap = Math.hypot(a.x - b.x, a.y - b.y) * zoom;
      assert.ok(gap >= 119.999, a.id + ' / ' + b.id);
    }
  }
  for (const { a, b, minZoom } of edges) {
    assert.ok(minZoom >= byId.get(a)!.minZoom && minZoom >= byId.get(b)!.minZoom);
    assert.ok(minZoom <= 24);
  }
}

test('a crowded hub can expand without displacing speakers or losing its weakest ties', () => {
  const leaves = Array.from({ length: 600 }, (_, i) => ({ ...cast[1], id: 'guard-' + i }));
  const network = buildPeopleNetwork({ cast: [cast[0], ...leaves],
    pairs: leaves.map(({ id }, i) => ({ a: 'a', b: id, count: i + 1 })) });
  assert.equal(network.nodes.length, leaves.length + 1);
  assert.equal(network.edges.length, leaves.length);
  checkGeometry(network);
});

const file = 'public/story-reader/people.json';
const index: StoryPeople | undefined = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined;
test('all indexed speakers and measured exchanges are reachable on a single map', { skip: !index }, () => {
  assert.ok(index);
  const network = buildPeopleNetwork(index);
  checkGeometry(network);
  assert.deepEqual([...network.byId.keys()].sort(), index.cast.map(n => n.id).sort());
  const key = ({ a, b, count }: typeof pairs[number]) => JSON.stringify([a, b, count]);
  assert.deepEqual(network.edges.map(key).sort(), index.pairs.map(key).sort());
  let people = 0, exchanges = 0;
  for (const zoom of [1, 1.5, 3, 6, 8, 12, 24]) {
    const revealed = network.nodes.filter(n => n.minZoom <= zoom).length;
    const unlocked = network.edges.filter(e => e.minZoom <= zoom).length;
    // The smaller named cast can be fully visible before weak ties unlock.
    assert.ok(people === index.cast.length ? revealed === people : revealed > people);
    assert.ok(unlocked > exchanges);
    people = revealed;
    exchanges = unlocked;
  }
  assert.equal(people, index.cast.length);
  assert.equal(exchanges, index.pairs.length);
});

test('a fixed Folinic phone layout keeps the lead tie and reveals a new exchange on the first zoom', () => {
  // Pre-merge 375 × 570 projection, selected speaker first, then direct ties
  // in descending count. Positions are relative to the camera centre.
  const positions = [
    [0, 0, 63, 1.92, 0],
    [-45.28841715207898, 44.92193382561527, 88, 2.2641554716935848, 194],
    [63.91135595037099, 81.76294912994672, 89, 2.276839915321233, 162],
    [-2.7013644127524685, -61.793690665529084, 131, 2.7573900703382535, 132],
    [-94.95136395717225, -42.51714705456732, 273, 3.9727068857392434, 88],
    [275.06220310601543, -421.53239533282726, 150, 2.9491693745866816, 72],
    [325.3848958910578, -102.48958658470258, 138, 2.8295582694123826, 42],
    [-18.115418282537007, -49.24824400870625, 792, 6.758461363357787, 42],
    [12.353976117354364, 5.612022590612241, 1384, 8.93174115164563, 19],
    [-150.92878067210614, 86.58371620301284, 157, 3.016753221594368, 18],
    [19.777198270661756, -7.446298897234897, 570, 5.73494550976729, 17],
    [9.176276952819649, 66.76980347111157, 1, 0.35294117647058826, 16],
    [21.31264880612241, -96.18494266758671, 692, 6.317974358922328, 9],
    [-53.01349421800876, -19.144228954330856, 895, 7.183982182605967, 9],
  ];
  const nodes = positions.map(([x, y, rank, minZoom], i) => ({ id: String(i), x, y, rank, minZoom }));
  const links = nodes.slice(1).map(({ id }, i) => ({
    speaker: { id, name: id, lines: 200, firstLine: 0 }, count: positions[i + 1][4],
  }));
  const network: PeopleNetwork = { width: 1000, height: 1000, edges: [], nodes: nodes.sort((a,b) => a.rank - b.rank),
    byId: new Map(nodes.map(n => [n.id, n])) };
  const views = [1, 1.45, 1.45 ** 2].map(factor => projectPeople(network, links, '0',
    { x: 0, y: 0, zoom: 2.65 * factor }, { width: 375, height: 570 }));
  assert.deepEqual(views.map(v => [v.nodes.length, v.threads.length]), [[6, 5], [7, 6], [8, 7]]);
  assert.ok(views.every(v => v.threads.some(t => t.direct && t.b.id === '1' && t.count === 194)));
  assert.ok(views[1].threads.some(t => !views[0].threads.some(h => t.b.id === h.b.id)));
});

test('zoom reveals real people and counts inside the phone and desktop viewport', { skip: !index }, () => {
  assert.ok(index);
  const network = buildPeopleNetwork(index);
  const speakers = new Map(index.cast.map(s => [s.id, s]));
  const key = (a: string, b: string) => JSON.stringify([a, b].sort());
  const counts = new Map(index.pairs.map(e => [key(e.a, e.b), e.count]));
  for (const id of ['char_311_mudrok', 'char_345_folnic']) {
    const point = network.byId.get(id)!;
    const links = connections(index, speakers, id);
    for (const frame of [{ width: 375, height: 570 }, { width: 412, height: 601 }, { width: 1000, height: 600 }]) {
      const lens = peopleHome(network, id, links[0]?.speaker.id, frame);
      assert.deepEqual([lens.x, lens.y], [point.x, point.y]);
      const views = [lens.zoom, lens.zoom * 1.45, lens.zoom * 1.45 ** 2, lens.zoom * 1.45 ** 3, 8, 12, 24, PEOPLE_MAX_ZOOM].map(zoom =>
        projectPeople(network, links, id, { ...lens, zoom }, frame));
      const [home, closer] = views;
      for (const view of [home, closer]) {
        assert.ok(view.threads.some(t => t.direct && t.b.id === links[0].speaker.id && t.count === links[0].count));
      }
      // Re-ranking moves peripheral ties out of the viewport. Check new
      // identities and unlocked exchanges on the first step, then visible
      // gains within three steps of the actual zoom control.
      const where = id + ' ' + frame.width;
      assert.ok(closer.revealed > home.revealed && closer.unlocked > home.unlocked, where);
      assert.ok(closer.nodes.some(n => !home.nodes.some(h => n.id === h.id)), where);
      assert.ok(views.slice(1, 4).some(v => v.nodes.length > home.nodes.length && v.threads.length > home.threads.length
        && v.threads.some(t => !home.threads.some(h => key(t.a.id, t.b.id) === key(h.a.id, h.b.id)))), where);
      for (const { nodes, threads } of views) {
        assert.equal(nodes.filter(n => n.active && n.id === id).length, 1);
        assert.equal(new Set(nodes.map(n => n.id)).size, nodes.length);
        for (const [i, n] of nodes.entries()) {
          assert.ok(n.x > 0 && n.x < frame.width && n.y > 0 && n.y < frame.height);
          for (const other of nodes.slice(i + 1)) {
            assert.ok(Math.hypot(n.x - other.x, n.y - other.y) >= (n.size + other.size) / 2);
          }
        }
        for (const [i, t] of threads.entries()) {
          assert.equal(t.count, counts.get(key(t.a.id, t.b.id)));
          assert.ok(nodes.includes(t.a) && nodes.includes(t.b));
          assert.ok(nodes.every(n => Math.hypot(t.x - n.x, t.y - n.y) >= n.size / 2 + 12));
          assert.ok(threads.slice(i + 1).every(other => Math.hypot(t.x - other.x, t.y - other.y) >= 24));
        }
      }
    }
  }
});

test('opening a speaker keeps a real contact readable, including on short landscape screens', { skip: !index }, () => {
  assert.ok(index);
  const network = buildPeopleNetwork(index);
  const speakers = new Map(index.cast.map(s => [s.id, s]));
  const frames = [{ width: 375, height: 570 }, { width: 1000, height: 600 }, { width: 740, height: 225 },
    { width: 390, height: 197 }, { width: 320, height: 164 }, { width: 390, height: 260 }];
  // Sample across ranks in the normal suite. Exercise every opening camera
  // locally with ARKPEDIA_PEOPLE_FULL_ROSTER=1.
  const sample = process.env.ARKPEDIA_PEOPLE_FULL_ROSTER === '1' ? 1 : 128;
  for (const { id, rank } of network.nodes) {
    if (rank % sample && rank !== network.nodes.length - 1) continue;
    const links = connections(index, speakers, id);
    for (const frame of frames) {
      const lens = peopleHome(network, id, links[0]?.speaker.id, frame);
      const { nodes, threads } = projectPeople(network, links, id, lens, frame);
      const where = id + ' at ' + frame.width + '×' + frame.height;
      assert.ok(nodes.some(n => n.active && n.id === id), where);
      assert.equal(threads.some(t => t.direct), links.length > 0, where);
      for (const t of threads.filter(t => t.direct)) {
        assert.equal(t.a.id, id, where);
        assert.equal(links.find(link => link.speaker.id === t.b.id)?.count, t.count, where);
      }
    }
  }
});
