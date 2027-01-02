import { useSyncExternalStore } from 'react';
import type { Section } from './storyChapters';
import { canonicalStoryPart, distinctStoryParts, isStoryPartRead } from './storyAliases';
import { parseReaderBookmarks, READER_BOOKMARKS_EVENT, READER_BOOKMARKS_KEY, type ReaderBookmark } from './readerBookmarks';
import { parseStoryFavorites, STORY_FAVORITES_EVENT, STORY_FAVORITES_KEY } from './storyFavorites';
import { parseStoryReplies, STORY_REPLIES_EVENT, STORY_REPLIES_KEY } from './storyReplies';
import { parseReaderSettings, readerSettingsSnapshot, READER_SETTINGS_EVENT, READER_SETTINGS_KEY } from './readerSettings';
import { parseTerraBookmarks, TERRA_BOOKMARKS_EVENT, TERRA_BOOKMARKS_KEY } from './terraBookmarks';
import { SaidError } from '@/lib/i18n/said';

export const STORY_PROGRESS_KEY = 'arkpedia.story-progress.v1';
export const STORY_PROGRESS_EVENT = 'arkpediaStoryProgressChanged';
export const STORY_FILE_KIND = 'arkpedia-story-progress';
export const MAX_STORY_BYTES = 2 * 1024 * 1024;
/** Story IDs use section indices. Canonical manga-* IDs use one-based chapter numbers. */
export type StoryProgress = Record<string, number[]>;
const EMPTY: StoryProgress = {};
/** What a story progress file can be refused for; the story catalogue words each (STORY_TEXT error.*). */
export type StoryFileProblem = 'invalid' | 'tooMany' | 'tooLarge' | 'notStoryFile';
const refuse = (kind: StoryFileProblem, english: string) => new SaidError(kind, english);

export function validateStoryProgress(value: unknown): StoryProgress {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 2000) throw refuse('invalid', 'Invalid story progress.');
  const progress: StoryProgress = {};
  let total = 0;
  for (const [chapter, parts] of Object.entries(value)) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(chapter) || ['__proto__', 'constructor', 'prototype'].includes(chapter)
      || !Array.isArray(parts) || parts.length > 10000 || !parts.every(n => Number.isInteger(n) && n >= 0 && n < 10000)) throw refuse('invalid', 'Invalid story progress.');
    total += parts.length;
    if (total > 100000) throw refuse('tooMany', 'This story file contains too many parts.');
    if (parts.length) progress[chapter] = [...new Set(parts)].sort((a, b) => a - b);
  }
  return progress;
}
export function parseStoryProgress(raw: string | null): StoryProgress | null {
  if (!raw || raw.length > MAX_STORY_BYTES) return null;
  try { return validateStoryProgress(JSON.parse(raw)); } catch { return null; }
}
// Keep v1 exports backward compatible. An omitted field must never clear
// another store when a reader imports a file made by an older release.
export const storyFileSections = [
  { field:'bookmarks', key:READER_BOOKMARKS_KEY, label:'reader positions', event:READER_BOOKMARKS_EVENT, parse:parseReaderBookmarks },
  { field:'favorites', key:STORY_FAVORITES_KEY, label:'reader bookmarks', event:STORY_FAVORITES_EVENT, parse:parseStoryFavorites },
  { field:'replies', key:STORY_REPLIES_KEY, label:'story replies', event:STORY_REPLIES_EVENT, parse:parseStoryReplies },
  { field:'readerSettings', key:READER_SETTINGS_KEY, label:'reader settings', event:READER_SETTINGS_EVENT, parse:parseReaderSettings },
  { field:'terraBookmarks', key:TERRA_BOOKMARKS_KEY, label:'map bookmarks', event:TERRA_BOOKMARKS_EVENT, parse:parseTerraBookmarks },
];

function parseStoryData(text: string) {
  if (text.length > MAX_STORY_BYTES) throw refuse('tooLarge', 'Choose a story progress file smaller than 2 MB.');
  let file;
  try { file = JSON.parse(text); } catch { throw refuse('notStoryFile', 'Choose an Arkpedia story progress JSON file.'); }
  if (!file || file.kind !== STORY_FILE_KIND || file.version !== 1) throw refuse('notStoryFile', 'Choose an Arkpedia story progress JSON file.');
  const stores = storyFileSections.flatMap(({ field, key, label, event, parse }) => {
    if (file[field] === undefined) return [];
    const value = parse(JSON.stringify(file[field]));
    if (value === null) throw refuse('invalid', 'Invalid story progress.');
    return [{ key, label, event, raw: JSON.stringify(value) }];
  });
  return { progress: validateStoryProgress(file.progress), stores };
}
export function parseStoryFile(text: string): StoryProgress {
  return parseStoryData(text).progress;
}
export function storyFileStores(text: string) {
  const { progress, stores } = parseStoryData(text);
  return [
    { key: STORY_PROGRESS_KEY, label: 'story progress', raw: JSON.stringify(progress), event: STORY_PROGRESS_EVENT },
    ...stores,
  ];
}
export function formatStoryFile(progress: StoryProgress, now = new Date(), bookmarks?: ReaderBookmark[], storage?: Pick<Storage,'getItem'>): string {
  const fields = storage ? Object.fromEntries(storyFileSections.flatMap(({ field, key, parse }) => {
    const value = parse(key === READER_SETTINGS_KEY ? readerSettingsSnapshot(storage) : storage.getItem(key));
    return value === null ? [] : [[field, value]];
  })) : { bookmarks };
  return JSON.stringify({ kind: STORY_FILE_KIND, version: 1, savedAt: now.toISOString(), progress: validateStoryProgress(progress), ...fields }, null, 2);
}
export function exportStoryFile(storage: Pick<Storage, 'getItem'>, now = new Date()): string {
  return formatStoryFile(readStoryProgress(storage), now, undefined, storage);
}
export function storyFilename(now = new Date()): string { return `arkpedia-story-progress-${now.toISOString().slice(0, 10)}.json`; }
export function chapterRead(progress: StoryProgress, chapter: string, sections: Section[]): boolean {
  const visible = distinctStoryParts(chapter, sections);
  return visible.length > 0 && visible.every(([index]) => isStoryPartRead(chapter, index, progress[chapter]));
}
/** How far a chapter is read: none of it, all of it, or a share (worded by the story catalogue's progress.*). */
export type ChapterStatus = { kind: 'unread' } | { kind: 'read' } | { kind: 'partial'; percent: number };
/** Only parts in the current chapter count; old/imported indices cannot inflate progress. */
export function chapterProgress(progress: StoryProgress, chapter: string, sections: Section[]): { status: ChapterStatus; next: number } {
  const unique = distinctStoryParts(chapter, sections);
  const read = new Set(progress[chapter]?.map(index => canonicalStoryPart(chapter, index)) ?? []);
  const done = unique.filter(([index]) => read.has(canonicalStoryPart(chapter, index))).length;
  return {
    status: done === 0 ? { kind: 'unread' } : done === unique.length ? { kind: 'read' } : { kind: 'partial', percent: Math.round(done / unique.length * 100) },
    next: unique.find(([index]) => !read.has(canonicalStoryPart(chapter, index)))?.[0] ?? unique[0]?.[0] ?? 0,
  };
}
/** Read afresh on every mutation, so another tab's progress is preserved. */
export function setStoryPart(progress: StoryProgress, chapter: string, index: number, read: boolean): StoryProgress {
  const parts = new Set(progress[chapter] ?? []);
  const canonical = canonicalStoryPart(chapter, index);
  if (read) {
    if (!isStoryPartRead(chapter, index, progress[chapter])) parts.add(canonical);
  } else {
    for (const part of parts) if (canonicalStoryPart(chapter, part) === canonical) parts.delete(part);
  }
  const next = { ...progress };
  if (parts.size) next[chapter] = [...parts].sort((a, b) => a - b); else delete next[chapter];
  return validateStoryProgress(next);
}
export function readStoryProgress(storage: Pick<Storage, 'getItem'>): StoryProgress {
  return parseStoryProgress(storage.getItem(STORY_PROGRESS_KEY)) ?? EMPTY;
}
export function writeStoryProgress(progress: StoryProgress): void {
  window.localStorage.setItem(STORY_PROGRESS_KEY, JSON.stringify(validateStoryProgress(progress)));
  window.dispatchEvent(new Event(STORY_PROGRESS_EVENT));
}
let raw: string | null | undefined;
let cached = EMPTY;
function snapshot() {
  let next: string | null = null;
  try { next = window.localStorage.getItem(STORY_PROGRESS_KEY); } catch { /* Storage is unavailable. */ }
  if (next !== raw) { raw = next; cached = parseStoryProgress(next) ?? EMPTY; }
  return cached;
}
function subscribe(change: () => void) {
  window.addEventListener('storage', change);
  window.addEventListener(STORY_PROGRESS_EVENT, change);
  return () => { window.removeEventListener('storage', change); window.removeEventListener(STORY_PROGRESS_EVENT, change); };
}
export function useStoryProgress(): StoryProgress { return useSyncExternalStore(subscribe, snapshot, () => EMPTY); }
