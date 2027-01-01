import assert from 'node:assert/strict';
import test from 'node:test';
import { storyListSections, withManga, type StoryElement } from '../../lib/story/storyMap';
import { bundledStoryLibrary, bundledStoryMap, storyMapAndLibrary } from '../../lib/story/storyMapData';
import { storyPageEntries } from '../../lib/story/storyLibrary';
import { encodeStoryProps, restoreStoryProps } from '../../lib/story/storyPageData';
import { TERRA_STORY_SITES } from '../../lib/story/terraAtlas';
import { buildTerraGraph } from '../../lib/story/terraGraph';

const map = bundledStoryMap();
const library = bundledStoryLibrary();
const graph = buildTerraGraph(map);
const { nodes, arcs, edges } = graph;
const pictures = map.elements.filter(element => element.type === 'picture');
const story = (title: string) => {
  const node = nodes.find(item => item.title === title);
  assert.ok(node, title);
  return node;
};
const id = (item: { id: string }) => item.id;

test('Terra preserves every board picture and added manga once, with the same sections, art and destinations', () => {
  const covers = withManga(map).elements.filter(element => element.type === 'picture');
  assert.deepEqual(nodes.map(id).sort(), covers.map(id).sort());
  assert.equal(new Set(nodes.map(id)).size, nodes.length);
  assert.equal(new Set(arcs.map(id)).size, arcs.length);
  assert.deepEqual(arcs.flatMap(arc => arc.nodes).map(id).sort(), nodes.map(id).sort());
  for (const cover of covers) {
    const node = nodes.find(item => item.id === cover.id)!;
    assert.equal(node.image, cover.image);
    assert.deepEqual(node.link, cover.link);
  }
  for (const section of storyListSections(map)) {
    const arc = arcs.find(item => item.name === section.name)!;
    assert.deepEqual(arc.nodes.map(id).sort(), section.stories.map(id).sort());
    assert.ok(arc.nodes.every(node => node.arcId === arc.id));
  }
  assert.ok(arcs.find(arc => arc.id === 'unplaced')!.nodes.every(node => node.manga));
});

test('Relaunch Anchor keeps the original board point and reading order while opening its own catalogue group', () => {
  const anchor = story('Relaunch Anchor');
  const entry = library.find(row => row.id === 'sandbox_2')!;
  assert.equal(entry.category, 'sandbox');
  assert.equal(anchor.id, 'MAHdC2AP9x8');
  assert.deepEqual(anchor.link, { story: entry.id, title: entry.title, url: entry.url });
  assert.notEqual(TERRA_STORY_SITES[entry.id], TERRA_STORY_SITES.main_16);
  assert.equal(story('Abnormal Spectrum').link?.story, 'main_16');
  assert.equal(TERRA_STORY_SITES.main_16, 'ursus');
  assert.ok(edges.some(edge => edge.from === story('Critical Phase Transition').id && edge.to === anchor.id));
  const page = { map, library: storyPageEntries(library), chapters: {} };
  const restored = restoreStoryProps(JSON.parse(JSON.stringify(encodeStoryProps(page))));
  assert.deepEqual(buildTerraGraph(restored.map).nodes.find(row => row.id === anchor.id)?.link, anchor.link);
});

test('the cover follows the supplied reader URL, preserves authored destinations and never borrows a missing chapter', () => {
  const anchor = story('Relaunch Anchor');
  const entry = library.find(row => row.id === 'sandbox_2')!;
  const override = { ...entry, title: 'Reader title', url: 'https://example.org/reader' };
  const unlinked = { ...map, elements: map.elements.map(row => row.type === 'picture' && row.id === anchor.id ? { ...row, link: undefined } : row) };
  assert.deepEqual(nodes.map(id), buildTerraGraph(unlinked).nodes.map(id));
  const link = (source: typeof map) => buildTerraGraph(source).nodes.find(row => row.id === anchor.id)?.link;
  assert.equal(link(bundledStoryMap(unlinked)), undefined, 'an isolated board must not borrow the bundled library URL');
  assert.deepEqual(link(storyMapAndLibrary(unlinked, [override]).map), { story: entry.id, title: override.title, url: override.url });
  assert.deepEqual(link(storyMapAndLibrary(map, [override]).map), anchor.link);
  assert.deepEqual(link(storyMapAndLibrary(unlinked, []).map), { title: 'Relaunch Anchor', url: null });
  assert.equal(link(unlinked), undefined);
});

test('each arrow on the board maps to exactly its covers, direction and dash style, and points forward in reading order', () => {
  // Independently bracket each endpoint. Only two key samples and a divider
  // are wholly outside the covers. No endpoints should be ambiguous.
  const at = (x: number, y: number) => pictures.filter(p => x >= p.x - 30 && x <= p.x + p.width + 30
    && y >= p.y - 30 && y <= p.y + p.height + 30);
  let examples = 0, divider = 0;
  const expected = [];
  for (const line of map.elements) {
    if (line.type !== 'line') continue;
    const a = at(line.x1, line.y1), b = at(line.x2, line.y2);
    if (!a.length && !b.length) {
      if (line.end || line.start) examples++;
      else divider++;
      continue;
    }
    assert.equal(a.length, 1);
    assert.equal(b.length, 1);
    assert.equal(line.end, 'triangle');
    assert.ok(!line.start);
    expected.push({ from: a[0].id, to: b[0].id, directed: true, dashed: !!line.dash });
  }
  assert.equal(examples, 2);
  assert.equal(divider, 1);
  assert.deepEqual(edges, expected);
  for (const { from, to } of edges) assert.ok(nodes.map(id).indexOf(from) < nodes.map(id).indexOf(to));
});

test('Chernobog keeps its optional branches, joins and all routes out of Roaring Flare', () => {
  const arc = arcs.find(item => item.id === 'chernobog')!;
  assert.deepEqual(arc.nodes.map(node => node.link?.story), [
    'main_0', 'main_1', 'main_2', 'main_3', 'main_4', 'main_5', 'act4d0', 'main_6', 'act7d5', 'act9d0', 'main_7', 'main_8',
  ]);
  const pathsFrom = (title: string) => edges.filter(edge => edge.from === story(title).id)
    .map(edge => [nodes.find(node => node.id === edge.to)!.title, edge.dashed]).sort();
  assert.deepEqual(pathsFrom('Necessary Solutions'), [['Operational Intelligence', true], ['Partial Necrosis', false]]);
  assert.deepEqual(pathsFrom('Operational Intelligence'), [['The Birth of Tragedy', true]]);
  assert.deepEqual(pathsFrom('Darknights Memoir'), [['The Birth of Tragedy', false]]);
  assert.deepEqual(pathsFrom('Roaring Flare'), [['A Walk in the Dust', false], ['Dossoles Holiday', true], ['Vigilo', false]]);
  const from = story('Lone Trail').id, to = story('Retracing Our Steps').id;
  assert.ok(edges.some(edge => edge.from === from && edge.to === to && !edge.dashed));
  assert.ok(!edges.some(edge => nodes.some(node => (node.manga || node.arcId === 'standalone')
    && (node.id === edge.from || node.id === edge.to))));
});

test('the reading key, arc themes, badges and handwritten notes survive without turning prose into arrows', () => {
  const labels = new Set([...graph.guide, ...arcs.flatMap(arc => [arc.name, ...arc.notes]), ...nodes.flatMap(node => node.notes)]);
  for (const element of map.elements) {
    if (element.type === 'text') assert.ok(labels.has(element.text), element.text);
  }
  assert.ok(story('Operational Intelligence').notes.includes('OPTIONAL'));
  assert.ok(story('Operation Originium Dust').notes.includes('COLLAB'));
  assert.ok(story('Guide Ahead').notes.includes('kukkikaze’s Recommended'));
  assert.ok(story('Babel').notes.includes('Community Favourite'));
  assert.match(story('To Be Continued').notes.join(' '), /Read after[\s\S]*Invitation to Wine/);
  assert.ok(arcs.find(arc => arc.id === 'aegir')!.notes.includes('Lovecraftian'));
});

test('a refresh can add an unknown story, remove an endpoint or reverse a head without losing detached covers', () => {
  const first = pictures.find(picture => picture.link?.story === 'main_0')!;
  const second = pictures.find(picture => picture.link?.story === 'main_1')!;
  const extra = { ...first, x: first.x - 1500, id: 'extra', link: undefined };
  const line: StoryElement = {
    type: 'line', x1: first.x, y1: first.y, x2: extra.x + extra.width, y2: extra.y,
    width: 10, color: '#000', dash: null, start: 'triangle',
  };
  const elements = map.elements.filter(element => element !== second);
  const refreshed = buildTerraGraph({ ...map, elements: [...elements, extra, line] });
  assert.equal(refreshed.nodes.length, nodes.length);
  assert.equal(refreshed.nodes[0].id, extra.id);
  assert.ok(!refreshed.edges.some(edge => edge.from === second.id || edge.to === second.id));
  assert.deepEqual(refreshed.edges.at(-1), { from: extra.id, to: first.id, directed: true, dashed: false });
  assert.ok(refreshed.nodes.some(node => node.title === 'Stories of Afternoon' && node.notes.includes('OPTIONAL')));
  const cyclic = buildTerraGraph({ ...map, elements: [...elements, extra, { ...line, end: 'triangle' }] });
  assert.deepEqual(cyclic.nodes.map(id).sort(), refreshed.nodes.map(id).sort());
  assert.equal(cyclic.edges.length, refreshed.edges.length + 1);
});
