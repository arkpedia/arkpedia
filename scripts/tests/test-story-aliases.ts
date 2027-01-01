import assert from 'node:assert/strict';
import { test } from 'node:test';
import release from '../../data/story-chapters.json';
import { canonicalStoryPart, distinctStoryChapters, distinctStoryParts, distinctStorySections, isStoryPartRead,
  listedStoryPart, storyAliases } from '../../lib/story/storyAliases';
import { chapterBattles } from '../../lib/story/storyBattle';
import type { StoryChapters } from '../../lib/story/storyChapters';
import { externalStoryDestination } from '../../lib/story/storyExternal';
import { resumeStory, type ReaderBookmark } from '../../lib/story/readerBookmarks';
import { chapterProgress, chapterRead, formatStoryFile, parseStoryFile, setStoryPart, storyFileStores } from '../../lib/story/storyProgress';
import { catalogueReader } from '../../lib/story/storyRelease';
import { shelfPart } from '../../lib/story/storyShelf';

const chapters = release.chapters as unknown as StoryChapters;
const skip = !catalogueReader;

test('only twelve proven alternate addresses collapse, with both episode titles searchable', { skip }, () => {
  const visible = distinctStoryChapters(chapters);
  const repeated = ['act1lock','act6fun','act5fun','act4fun','act3fun','act17d7','act1vautochess'];
  assert.deepEqual(Object.keys(visible).filter(id => chapters[id] !== visible[id]).sort(), ['rogue_1', ...repeated].sort());
  assert.equal(Object.values(chapters).flat().length - Object.values(visible).flat().length, 12);
  for (const id of ['rogue_1', ...repeated]) {
    const expected = id === 'rogue_1' ? [[5,0],[6,1],[7,2],[8,3],[9,4]] : [[1,0]];
    assert.deepEqual(storyAliases(id).map(([old, current]) => [old,current]), expected);
    for (const [old, current] of expected) {
      const original = chapters[id].find(([i]) => i === old)!;
      const displayed = visible[id].find(([i]) => i === current)!;
      assert.deepEqual(distinctStoryParts(id, [original]), [original]);
      assert.equal(listedStoryPart(id, old, [old]), old);
      assert.equal(listedStoryPart(id, old, [current]), current);
      assert.equal(canonicalStoryPart(id, old), current);
      assert.equal(shelfPart(id, visible[id], original[2])?.index, current);
      assert.equal(shelfPart(id, visible[id], displayed[2])?.index, current);
      assert.equal(isStoryPartRead(id, old, [current]), true);
      assert.equal(isStoryPartRead(id, current, [old]), true);
    }
    assert.deepEqual(distinctStorySections(id, chapters[id].map(([index]) => ({ index }))).map(x => x.index),
      visible[id].map(([index]) => index));
  }
  assert.deepEqual(visible.act17d7.map(row => row[0]), [0,2,3,4]);
  assert.equal(chapterBattles('act17d7', visible.act17d7).get(0)?.[0].code, 'LTTB');
  assert.equal(storyAliases('constructor').length, 0);
  assert.equal(canonicalStoryPart('main_0', 5), 5);
});

test('legacy completion and bookmarks count once and round trip without a silent save migration', { skip }, () => {
  const progress = { rogue_1:[1,5,6,7,9,91], act17d7:[1,2,3,4] };
  const rows:ReaderBookmark[] = [['rogue_1',8,37],['rogue_1',3,9],['act17d7',1,12]];
  const text = formatStoryFile(progress, new Date(0), rows);
  assert.deepEqual(parseStoryFile(text), progress);
  assert.deepEqual(JSON.parse(storyFileStores(text)[1].raw), rows);
  assert.deepEqual(chapterProgress(progress,'rogue_1',chapters.rogue_1), { status:{ kind:'partial', percent:80 }, next:3 });
  assert.ok(chapterRead(progress, 'act17d7', chapters.act17d7));
  assert.deepEqual(resumeStory(rows,'rogue_1',[0,1,2,3,4],progress.rogue_1), ['rogue_1',3,37]);
  const complete = setStoryPart(progress, 'rogue_1', 8, true);
  assert.deepEqual(complete.rogue_1,[1,3,5,6,7,9,91]);
  assert.equal(resumeStory(rows,'rogue_1',[0,1,2,3,4],complete.rogue_1), undefined);
  assert.ok(chapterRead(complete, 'rogue_1', chapters.rogue_1));
  assert.deepEqual(setStoryPart(progress,'rogue_1',1,false).rogue_1, [5,7,9,91]);
  assert.deepEqual(setStoryPart(progress,'rogue_1',7,true), progress);
});

test('twenty teaser menus and nineteen collaboration pages are exact, bounded external destinations', { skip }, () => {
  const targets = Object.entries(chapters).flatMap(([id, parts]) => parts.flatMap(part => {
    const target = externalStoryDestination(id, part);
    return target ? [[id, part[0], target.href, target.teaser] as const] : [];
  }));
  const host = 'https://arknights.timo.beer/';
  assert.equal(targets.length,39);
  assert.equal(new Set(targets.map(row => row[2])).size,39);
  const teasers = targets.filter(([, , , teaser]) => teaser);
  assert.equal(teasers.length,20);
  assert.ok(teasers.every(([id, index, href]) => index === 0 && href.startsWith(host + (id.startsWith('main_') ? 'main/chapter-' : 'side/'))));
  assert.deepEqual(teasers.filter(([id]) => id.startsWith('main_')).map(row => row[2]).sort(),
    [10,11,12].map(n => host + 'main/chapter-' + n));
  const side:Record<string,string> = {
    act15side:'invitation-to-wine', act17side:'stultifera-navis', act20side:'ideal-city-endless-carnival',
    act21side:'il-siracusano', act23side:'where-vernal-winds-will-never-blow', act25side:'lone-trail',
    act27side:'so-long-adele-home-away-from-home', act29side:'zwillingsturme-im-herbst',
    act31side:'here-a-people-sows', act35side:'adventure-that-cannot-wait-for-the-sun',
    act37side:'ending-a-grand-overture', act38side:'i-portatori-dei-velluti',
    act40side:'such-is-the-joy-of-our-reunion', act42side:'the-masses-travels',
    act44side:'ato', act46side:'retracing-our-steps', act49side:'first-of-a-thousand-autumns',
  };
  assert.deepEqual(Object.fromEntries(teasers.filter(([id]) => id.endsWith('side')).map(([id,,url]) =>
    [id, url.slice((host + 'side/').length)])), side);
  const pilgrimage = targets.filter(([id]) => id === 'limbus_pilgrimage');
  assert.deepEqual(pilgrimage.map(row => row[2]), ['1-before','1-after','2-before','3-before','4-before',
    '5-after','6-before','7-before','7-after','8-before','9-before','11-before','11-after','12-before',
    '12-after','13-before','14-before','14-after','14'].map(part => host + 'side/pilgrimage-of-compassion/8-5-' + part));
  assert.equal(externalStoryDestination('main_10',[1,'','Intro','intro']),undefined);
  assert.equal(externalStoryDestination('main_14',[39,'14-22','When Sorrow Blooms','before']),undefined);
  assert.equal(externalStoryDestination('limbus_pilgrimage',[1,'8.5-1','The Unknown Sea','before']),undefined);
  assert.equal(externalStoryDestination('limbus_pilgrimage',[99,'8.5-14','Pilgrimage','']),undefined);
});
