import { useEffect, useSyncExternalStore } from 'react';
import { canonicalStoryPart, isStoryPartRead, listedStoryPart } from './storyAliases';

export const READER_BOOKMARKS_KEY = 'arkpedia.reader-bookmarks.v1';
export const READER_BOOKMARKS_EVENT = 'arkpediaReaderBookmarksChanged';
/** Newest first. Story parts and lines start at zero. Manga chapters and pages start at one. */
export type ReaderBookmark = [id: string, part: number, line: number];
const EMPTY: ReaderBookmark[] = [];
const MAX_ROWS = 2048;
const MAX_BYTES = 64 * 1024;
export const mangaId = (id: string) => /^manga-[a-z0-9-]{1,85}$/.test(id);
const positive = (n: number) => Number.isSafeInteger(n) && n > 0 && n < 10000;

function valid(row: unknown): row is ReaderBookmark {
  if (!Array.isArray(row) || row.length !== 3) return false;
  const [id, part, line] = row;
  if (typeof id !== 'string') return false;
  if (id.startsWith('manga-')) return mangaId(id) && positive(part) && positive(line);
  return /^[a-z0-9_-]{1,100}$/i.test(id) && id !== 'prototype' && !Object.hasOwn(Object.prototype, id)
    && Number.isSafeInteger(part) && part >= 0 && part < 10000
    && Number.isSafeInteger(line) && line >= 0 && line < 100000;
}

const slot = ([id, part]: ReaderBookmark) => mangaId(id) ? id : id + '.' + part;
export function parseReaderBookmarks(raw: string | null): ReaderBookmark[] | null {
  if (!raw || raw.length > MAX_BYTES) return null;
  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows) || rows.length > MAX_ROWS || !rows.every(valid)) return null;
    return new Set(rows.map(slot)).size === rows.length ? rows : null;
  } catch { return null; }
}

function commit(rows: ReaderBookmark[]) {
  rows.length = Math.min(rows.length, MAX_ROWS);
  let raw = JSON.stringify(rows);
  // All accepted identifiers are ASCII. Discard only the oldest rows if the byte budget fills.
  if (raw.length > MAX_BYTES) {
    let bytes = 1;
    const limit = rows.findIndex(row => (bytes += JSON.stringify(row).length + 1) > MAX_BYTES);
    raw = JSON.stringify(rows.slice(0, limit));
  }
  window.localStorage.setItem(READER_BOOKMARKS_KEY, raw);
  window.dispatchEvent(new Event(READER_BOOKMARKS_EVENT));
}

export function parseMangaBookmark(raw: string | null): { chapter: number; page: number } | null {
  if (!raw || raw.length > 100) return null;
  try {
    const { chapter, page } = JSON.parse(raw);
    return positive(chapter) && positive(page) ? { chapter, page } : null;
  } catch { return null; }
}

/** The original reader used one key per episode or series. Run locally on first
 * reader access, never as part of account collection. Read only matching keys
 * and retire them only after the single replacement has been saved. */
export function migrateLegacyBookmarks() {
  try {
    const storage = window.localStorage;
    if (storage.getItem(READER_BOOKMARKS_KEY) !== null) return;
    const latest = storage.getItem('arkpedia.manga-latest.v1');
    const rows: ReaderBookmark[] = [];
    const retired: string[] = [];
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i) ?? '';
      const story = /^arkpedia\.story-reader-place\.v1\.([a-z0-9_-]{1,100})\.(0|[1-9]\d{0,3})$/i.exec(key);
      const comic = /^arkpedia\.manga-place\.v1\.(manga-[a-z0-9-]{1,85})$/.exec(key);
      let row: ReaderBookmark | undefined;
      if (story && !story[1].startsWith('manga-')) {
        const line = storage.getItem(key);
        if (line && /^\d{1,5}$/.test(line)) row = [story[1], Number(story[2]), Number(line)];
      } else if (comic) {
        const saved = parseMangaBookmark(storage.getItem(key));
        if (saved) row = [comic[1], saved.chapter, saved.page];
      }
      if (!valid(row)) continue;
      if (row[0] === latest) rows.unshift(row);
      else rows.push(row);
      retired.push(key);
    }
    if (!rows.length) return;
    commit(rows);
    for (const key of retired) storage.removeItem(key);
    storage.removeItem('arkpedia.manga-latest.v1');
  } catch { /* The reader still works without storage. */ }
}

let previous: string | null = null;
let cached = EMPTY;
function snapshot() {
  try {
    const raw = window.localStorage.getItem(READER_BOOKMARKS_KEY);
    if (previous !== raw) { previous = raw; cached = parseReaderBookmarks(raw) ?? EMPTY; }
    return cached;
  } catch { return EMPTY; }
}

function subscribe(change: () => void) {
  window.addEventListener('storage', change);
  window.addEventListener(READER_BOOKMARKS_EVENT, change);
  return () => {
    window.removeEventListener('storage', change);
    window.removeEventListener(READER_BOOKMARKS_EVENT, change);
  };
}
export function useReaderBookmarks() {
  useEffect(migrateLegacyBookmarks, []);
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

export function readStoryLine(chapter: string, part: number): number | undefined {
  // Preserve a deep link's own position. The primary menu can resume
  // whichever address of a verified pair the reader used most recently.
  return snapshot().find(([id, index]) => id === chapter && (index === part || canonicalStoryPart(id, index) === part))?.[2];
}

/** A marked or no longer published episode must never displace the next unread one. */
export function resumeStory(rows: ReaderBookmark[], chapter: string, parts: number[], completed: number[] = []) {
  for (const row of rows) {
    const [id, part, line] = row;
    if (id !== chapter || isStoryPartRead(id, part, completed)) continue;
    const visible = listedStoryPart(id, part, parts);
    if (visible !== undefined) return visible === part ? row : [id, visible, line] as ReaderBookmark;
  }
}

function save(row: ReaderBookmark): boolean {
  if (!valid(row)) return false;
  try {
    const rows = snapshot();
    const key = slot(row);
    if (rows.length && slot(rows[0]) === key && rows[0][1] === row[1] && rows[0][2] === row[2]) return true;
    commit([row, ...rows.filter(old => slot(old) !== key)]);
    return true;
  } catch { return false; }
}
export function saveStoryLine(chapter: string, part: number, line: number) {
  return !chapter.startsWith('manga-') && save([chapter, part, line]);
}
export function saveMangaBookmark(id: string, bookmark: { chapter: number; page: number }) {
  return mangaId(id) && save([id, bookmark.chapter, bookmark.page]);
}
