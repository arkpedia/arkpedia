import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import pin from '../../config/story-related.json';
import { eventExtras, type TableRewardGroup } from '../../lib/events/tableRewards';
import { getEventCalendar } from '../../lib/home/frontPageContent';
import { operatorHref } from '../../lib/operators/operatorHref';
import { getOperatorByName } from '../../lib/operators/operators';
import { indexFurniture, loadFurniture, searchFurniture } from '../../lib/story/furniture';
import { storyLanguages, type StoryLanguage } from '../../lib/story/readerLanguage';
import { furnitureEventHref, furnitureEvents, relatedEventName, relatedOperatorName } from '../../lib/story/relatedLinks';

const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8'));
const links = read('.cache/story-supplement/related-links.json');
const source = read(path.join('.cache/story-supplement', pin.revision, 'importer/story-related.json'));
const file: typeof fetch = async (url, opts) => {
  assert.equal(opts?.redirect, 'error');
  assert.equal(opts?.referrerPolicy, 'no-referrer');
  assert.equal(opts?.credentials, 'same-origin');
  assert(typeof url === 'string' && url.startsWith('/story-reader-supplement/' + pin.revision + '/furniture/'));
  const bytes = fs.readFileSync(path.join('public', url));
  return new Response(new Uint8Array(bytes), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};

test('all linked operators resolve in the actual profile directory, including class forms, alters and collaborations', () => {
  const stories = Object.keys(links.operators);
  assert.equal(stories.filter(id => id.startsWith('story_')).length, 379);
  assert.equal(stories.filter(id => id.startsWith('uniequip_')).length, 490);
  for (const story of stories) {
    const name = relatedOperatorName(story)!;
    const route = new URL(operatorHref(name, 'files'), 'http://localhost');
    const op = getOperatorByName(decodeURIComponent(route.pathname.split('/').at(-1)!));
    assert.equal(route.hash, '#files');
    assert.equal(op?.name, name);
    assert.equal(op?.internalName, source.operators[story], story);
    assert.ok(op?.files?.length, story);
  }
  assert.equal(relatedOperatorName('story_jnight_set_1'), 'Justice Knight');
  assert.equal(relatedOperatorName('story_ash_set_1'), 'Ash');
  assert.equal(relatedOperatorName('uniequip_002_amiya2'), 'Amiya (Guard)');
  assert.equal(relatedOperatorName('uniequip_002_amiya3'), 'Amiya (Medic)');
  assert.equal(relatedOperatorName('uniequip_003_texas2'), 'Texas the Omertosa');
  assert.equal(relatedOperatorName('toString'), undefined);
});

test('every event link resolves to an actual calendar page with exactly the same set', () => {
  const schedule = new Set(getEventCalendar().map(event => event.name));
  const rewards = read('data/event-rewards.json').events as Record<string, { groups: TableRewardGroup[] }>;
  const linked = new Set<string>();
  for (const [theme] of source.themes) {
    const items = source.pieces.filter(([, id]: string[]) => theme === id).map(([id]: string[]) => id);
    for (const name of furnitureEvents(theme)) {
      assert(schedule.has(name), name);
      const set = eventExtras(rewards[name].groups, () => null).furniture.find(group => group.themeId === theme);
      assert.deepEqual(set?.pieces.map(piece => piece.id).sort(), items.sort(), name);
      linked.add(name);
    }
  }
  assert(linked.size >= 112);
  for (const id of Object.keys(links.events)) assert(linked.has(relatedEventName(id)!), id);
  assert(Object.keys(links.events).length >= 61);
  assert.equal(relatedEventName('act16d5'), '[Side Story – Festival] Who is Real');
  assert.equal(relatedEventName('main_0'), undefined);
  assert.equal(relatedEventName('constructor'), undefined);
  assert.equal(furnitureEventHref("Alice's Café"), "/events/Alice's%20Caf%C3%A9#furniture");
});

test('five verified locale files keep every set, standalone item and explicit source fallback', async () => {
  const gaps = { en: 0, jp: 0, kr: 0, cn: 2, tw: 27 };
  for (const language of storyLanguages) {
    const groups = await loadFurniture(language, new AbortController().signal, file);
    assert(groups);
    assert.equal(groups.length, 134);
    assert.equal(groups.find(group => !group.id)?.items.length, 359);
    const items = groups.flatMap(group => group.items);
    assert.equal(items.length, 2730);
    assert.equal([...items, ...groups.map(group => group.title)].filter(row => row?.[2]).length, gaps[language]);
    if (language !== 'en') continue;
    const index = indexFurniture(groups, 'Individual pieces');
    assert.equal(searchFurniture(index, '').flatMap(row => row.items).length, 2730);
    assert.equal(searchFurniture(index, 'hold a lot of goods')[0].items[0][0], 'Large Shelf');
    assert.equal(searchFurniture(index, 'Ｔｗｉｌｉｇｈｔ of Wolumonde')[0].title?.[0], 'Leithanian Nights');
    assert.equal(searchFurniture(index, 'Dawns Light projector')[0].id, '');
  }
});

test('invalid language, aborted read, truncated file or different language cannot substitute a response', async () => {
  const request = new AbortController();
  let calls = 0;
  const rejected = async () => { calls++; return new Response('{}', { headers: { 'content-type': 'application/json' } }); };
  assert.equal(await loadFurniture('../../bad' as StoryLanguage, request.signal, rejected), undefined);
  assert.equal(await loadFurniture('jp', AbortSignal.abort(), rejected), undefined);
  assert.equal(calls, 0);
  assert.equal(await loadFurniture('jp', request.signal, rejected), undefined);
  assert.equal(calls, 1);
  assert.equal(await loadFurniture('jp', request.signal, (url, init) => file(String(url).replace('jp.json', 'kr.json'), init)), undefined);
});
