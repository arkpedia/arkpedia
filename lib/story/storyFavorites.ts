import { useSyncExternalStore } from 'react';
import { mangaId } from './readerBookmarks';
import { validReplies, validStoryPart, type StoryReplies } from './storyReplies';

/** Explicit favorites are independent of the auto-resume and completion
 * stores. Keep coordinates and choices only, never dialogue or artwork. */
export const STORY_FAVORITES_KEY = 'arkpedia.story-favorites.v1';
export const STORY_FAVORITES_EVENT = 'arkpediaStoryFavoritesChanged';
export interface StoryFavorite extends Partial<Pick<StoryReplies, 'revision' | 'answers'>> {
  id: string; part: number; line: number;
}
const empty: StoryFavorite[] = [];
const limit = 64 * 1024;
export const favoriteKey = ({ id, part, line }: StoryFavorite) => id + '.' + part + '.' + line;

function valid(row: StoryFavorite) {
  if (!row || typeof row.id !== 'string' || !Number.isSafeInteger(row.line)) return false;
  const keys = Object.keys(row).length;
  if (mangaId(row.id)) return keys === 3 && Number.isSafeInteger(row.part) && row.part > 0 && row.part < 10000 && row.line > 0 && row.line < 10000;
  return validStoryPart(row.id, row.part) && row.line >= 0 && row.line < 100000
    && (keys === 3 || keys === 5 && validReplies(row.revision, row.answers));
}

export function parseStoryFavorites(raw: string | null): StoryFavorite[] | null {
  if (!raw || raw.length > limit) return null;
  try {
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows) || !rows.every(valid)) return null;
    return new Set(rows.map(favoriteKey)).size === rows.length ? rows : null;
  } catch { return null; }
}

let previous: string | null = null;
let cached = empty;
function snapshot() {
  try {
    const raw = window.localStorage.getItem(STORY_FAVORITES_KEY);
    if (raw !== previous) { previous = raw; cached = parseStoryFavorites(raw) ?? empty; }
    return cached;
  } catch { return empty; }
}
function subscribe(change: () => void) {
  window.addEventListener('storage', change);
  window.addEventListener(STORY_FAVORITES_EVENT, change);
  return () => {
    window.removeEventListener('storage', change);
    window.removeEventListener(STORY_FAVORITES_EVENT, change);
  };
}
export function useStoryFavorites() { return useSyncExternalStore(subscribe, snapshot, () => empty); }
export function readFavorite(target: StoryFavorite) {
  return snapshot().find(row => favoriteKey(row) === favoriteKey(target));
}

/** Never evict a deliberate bookmark to make room for another one. */
export function setStoryFavorite(row: StoryFavorite, save: boolean): 'full' | 'failed' | undefined {
  try {
    const rows = snapshot().filter(other => favoriteKey(other) !== favoriteKey(row));
    if (save) rows.unshift(row);
    const raw = JSON.stringify(rows);
    if (raw.length > limit) return 'full';
    if (!parseStoryFavorites(raw)) return 'failed';
    localStorage.setItem(STORY_FAVORITES_KEY, raw);
    window.dispatchEvent(new Event(STORY_FAVORITES_EVENT));
  } catch { return 'failed'; }
}
