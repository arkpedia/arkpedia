import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyBackup, formatBackup, parseBackup } from '../../lib/account/backup';
import { exportDataArchive, exportDataFiles, EXPORT_NAMES, parseDataArchive } from '../../lib/account/exportFiles';
import { readImportFile } from '../../lib/account/importFile';
import { collectCloudData, restoreCloudData, validateCloudData } from '../../lib/cloud-account/data';
import { syncDecision } from '../../lib/cloud-account/sync-policy';
import { READER_BOOKMARKS_KEY as key, READER_BOOKMARKS_EVENT, parseReaderBookmarks, resumeStory, type ReaderBookmark } from '../../lib/story/readerBookmarks';
import { STORY_PROGRESS_KEY, formatStoryFile, storyFileStores } from '../../lib/story/storyProgress';

const rows: ReaderBookmark[] = [['main_0', 8, 0], ['manga-rhine-lab', 2, 25], ['main_0', 3, 19], ['main_1', 0, 2]];
const snapshot = { [key]: rows, [STORY_PROGRESS_KEY]: { main_0: [1, 2] } };
function storage(values: Record<string, unknown> = {}) {
  const items = new Map(Object.entries(values).map(([k, value]) => [k, JSON.stringify(value)]));
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => items.set(k, v),
    removeItem: (k: string) => items.delete(k),
  } as unknown as Storage;
}

test('bookmarks keep the latest unfinished part, including zero, independently of completion', () => {
  assert.deepEqual(parseReaderBookmarks(JSON.stringify(rows)), rows);
  assert.deepEqual(resumeStory(rows, 'main_0', [0, 3, 8]), rows[0]);
  assert.deepEqual(resumeStory(rows, 'main_0', [0, 3, 8], [8]), rows[2]);
  assert.deepEqual(resumeStory(rows, 'main_0', [0, 3]), rows[2]);
  assert.equal(resumeStory(rows, 'main_0', [0, 3, 8], [3, 8]), undefined);
});

test('account and backup accept bounded numeric positions only, with no attached text, media or extra fields', () => {
  for (const value of [null, {}, [['main_0', 0, 2, 'text']], [['__proto__', 0, 0]], [['x/y', 0, 1]],
    [['main_0', -1, 0]], [['main_0', 0, -1]], [['main_0', 1.5, 2]], [['main_0', 10000, 0]], [['main_0', 1, 100000]],
    [['manga-rhine-lab', 1, 0]], [['manga-rhine-lab', 0, 1]], [['manga-rhine-lab', 1, 1], ['manga-rhine-lab', 2, 1]],
    [['main_0', 1, 0], ['main_0', 1, 1]], [['main_0', 1, { file: 'script' }]], [['main_0', 1, 'image.png']],
    Array.from({ length: 2049 }, (_, i) => ['s', i, 1]), Array.from({ length: 1000 }, (_, i) => ['s'.repeat(88), i, 1])]) {
    assert.equal(parseReaderBookmarks(JSON.stringify(value)), null);
    assert.throws(() => validateCloudData({ [key]: value }, false));
    assert.equal(parseBackup(JSON.stringify({ kind: 'arkpedia-backup', version: 1, stores: { [key]: value } })), 'invalid');
    assert.throws(() => storyFileStores(JSON.stringify({ kind: 'arkpedia-story-progress', version: 1, progress: {}, bookmarks: value })));
  }
});

test('reader data follows personal consent, deletion, restore and owner choices', () => {
  const source = storage({ ...snapshot, 'arkpedia.story-reader-mode.v1': 'script', other: 'private' });
  assert.deepEqual(collectCloudData(source, true, false), {});
  assert.deepEqual(collectCloudData(source, false), snapshot);
  assert.throws(() => validateCloudData(snapshot, true, false), /permission/);
  const remote = { user: { id: 'reader' }, revision: 3, data: snapshot };
  assert.equal(syncDecision(remote, {}, null), 'restore');
  assert.equal(syncDecision(remote, { [key]: rows.slice(1) }, null), 'choice');
  const fresh = storage();
  restoreCloudData(snapshot, false, fresh);
  assert.deepEqual(collectCloudData(fresh, false), snapshot);
  restoreCloudData({}, false, fresh, false);
  assert.deepEqual(collectCloudData(fresh, false), snapshot);
  restoreCloudData({}, false, fresh);
  assert.deepEqual(collectCloudData(fresh, false), {});
});

test('v1 story files and ZIP restore both stores atomically, preserving positions on old imports', () => {
  const source = storage(snapshot);
  const files = exportDataFiles(source);
  assert.deepEqual(JSON.parse(files[EXPORT_NAMES[0]]).stores, {});
  assert.deepEqual(JSON.parse(files[EXPORT_NAMES[2]]).bookmarks, rows);
  const story = readImportFile(files[EXPORT_NAMES[2]], null);
  assert.ok(story.kind === 'backup');
  const full = parseBackup(formatBackup(source));
  assert.ok(full && full !== 'invalid');
  for (const backup of [story.backup, full, parseDataArchive(exportDataArchive(source))]) {
    const fresh = storage();
    const events: string[] = [];
    applyBackup(backup, fresh, { dispatchEvent: event => { events.push(event.type); return true; } });
    assert.ok(events.includes(READER_BOOKMARKS_EVENT));
    assert.deepEqual(JSON.parse(fresh.getItem(key)!), rows);
    assert.deepEqual(JSON.parse(fresh.getItem(STORY_PROGRESS_KEY)!), snapshot[STORY_PROGRESS_KEY]);
    applyBackup({ savedAt: null, stores: storyFileStores(formatStoryFile({})) }, fresh);
    assert.deepEqual(JSON.parse(fresh.getItem(key)!), rows);
  }
});
