import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStoryFavorites, STORY_FAVORITES_KEY } from '../../lib/story/storyFavorites';
import { parseStoryReplies, STORY_REPLIES_KEY } from '../../lib/story/storyReplies';
import { parseReaderSettings, READER_SETTINGS_KEY, readerSettingsSnapshot, legacyReaderKeys } from '../../lib/story/readerSettings';
import { exportStoryFile, storyFileStores } from '../../lib/story/storyProgress';
import { TERRA_BOOKMARKS_KEY } from '../../lib/story/terraBookmarks';
import { READER_BOOKMARKS_KEY } from '../../lib/story/readerBookmarks';

const reply = { id: 'main_0', part: 0, revision: 'e'.repeat(40), answers: { 68: 1 } };
const passage = { ...reply, line: 74 };
const manga = { id:'manga-rhine', part:1, line:15 };
const settings = { fontSize:24, mode:'script', mangaMode:'strip' };

test('explicit favorite coordinates allow several passages per episode but no text, URLs, extra keys or duplicate rows', () => {
  const rows = [passage, { ...passage, line: 75 }, manga, { ...manga, line:16 }];
  assert.deepEqual(parseStoryFavorites(JSON.stringify(rows)), rows);
  for (const value of [[passage, passage], [{ ...passage, text:'private' }], [{ ...manga, line:0 }], [{ ...manga, part:0 }],
    [{ ...passage, line:-1 }], [{ ...passage, id:'__proto__' }], [{ ...passage, revision:'https://example.invalid' }],
    [{ ...passage, answers:{ invalid:2 } }], [{ ...passage, answers:{ 1:'text' } }], [{ ...passage, answers:[] }],
    Array.from({ length:1000 }, (_, line) => ({ ...passage, line }))]) {
    assert.equal(parseStoryFavorites(JSON.stringify(value)), null);
  }
  assert.deepEqual(parseStoryReplies(JSON.stringify([reply])), [reply]);
  assert.equal(parseStoryReplies(JSON.stringify([passage])), null);
  assert.equal(parseStoryReplies(JSON.stringify([reply, reply])), null);
});

test('reader settings adapt legacy keys without writing synthetic defaults or accepting unknown settings', () => {
  const store = new Map(legacyReaderKeys.map((key, i) => [key, ['24', 'script', 'strip'][i]]));
  const storage = { getItem:(key:string) => store.get(key) ?? null };
  assert.deepEqual(parseReaderSettings(readerSettingsSnapshot(storage)), settings);
  store.clear();
  assert.equal(readerSettingsSnapshot(storage), null);
  for (const value of [{ mode:'unknown' }, { fontSize:15 }, { fontSize:26.1 }, { mangaMode:'other' }, { extra:true }]) {
    assert.equal(parseReaderSettings(JSON.stringify({ ...settings, ...value })), null);
  }
});

test('story file keeps auto-resume, favorites, map pins, settings and replies separate and rejects damaged data atomically', () => {
  const snapshot: Record<string,unknown> = {
    [READER_BOOKMARKS_KEY]: [['main_0', 0, 81]], [STORY_FAVORITES_KEY]: [passage, manga],
    [STORY_REPLIES_KEY]: [reply], [READER_SETTINGS_KEY]: settings, [TERRA_BOOKMARKS_KEY]: { stories:['main_0'], places:[] },
  };
  const raw = exportStoryFile({ getItem:key => JSON.stringify(snapshot[key]) ?? null });
  const stores = storyFileStores(raw);
  for (const [key, value] of Object.entries(snapshot)) assert.deepEqual(JSON.parse(stores.find(store => store.key === key)!.raw), value);
  assert.throws(() => storyFileStores(JSON.stringify({ ...JSON.parse(raw), favorites:[{ ...passage, line:-1 }] })));
});
