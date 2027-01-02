import { useSyncExternalStore } from 'react';
import { validStoryPart } from './storyReplies';

/** Private chapter choices are separate from passages, progress and the
 * reader stores included in account sync and story transfer files. */
export const STORY_MARKS_KEY = 'arkpedia.story-marks.local.v1';
const changed = 'arkpediaStoryMarksChanged';
export type StoryMark = { later: boolean; stars: number };
type StoryMarks = Record<string, StoryMark>;
const empty: StoryMarks = {};
const limit = 256 * 1024;

function valid(mark: StoryMark) {
  return mark && typeof mark.later === 'boolean' && Number.isInteger(mark.stars)
    && mark.stars >= 0 && mark.stars <= 5 && Object.keys(mark).length === 2;
}

export function parseStoryMarks(raw: string | null): StoryMarks | null {
  if (raw === null) return empty;
  if (raw.length > limit) return null;
  try {
    const marks: StoryMarks = JSON.parse(raw);
    if (!marks || typeof marks !== 'object' || Array.isArray(marks)) return null;
    return Object.entries(marks).every(([id, mark]) => validStoryPart(id, 0) && valid(mark)) ? marks : null;
  } catch { return null; }
}

let previous: string | null = null;
let cached = empty;
function snapshot() {
  try {
    const raw = window.localStorage.getItem(STORY_MARKS_KEY);
    if (raw !== previous) { previous = raw; cached = parseStoryMarks(raw) ?? empty; }
    return cached;
  } catch { return empty; }
}

function subscribe(update: () => void) {
  const storage = (event: StorageEvent) => {
    if (event.key === STORY_MARKS_KEY || event.key === null) update();
  };
  window.addEventListener('storage', storage);
  window.addEventListener(changed, update);
  return () => {
    window.removeEventListener('storage', storage);
    window.removeEventListener(changed, update);
  };
}

export function useStoryMarks() { return useSyncExternalStore(subscribe, snapshot, () => empty); }

/** Merge only the field that changed, preserving the other choice and
 * edits made in another tab. Never replace an unreadable store. */
export function saveStoryMark(id: string, patch: Partial<StoryMark>) {
  try {
    if (!validStoryPart(id, 0)) return false;
    const marks = parseStoryMarks(window.localStorage.getItem(STORY_MARKS_KEY));
    if (!marks) return false;
    const mark = { ...(marks[id] ?? { later: false, stars: 0 }), ...patch };
    if (!valid(mark)) return false;
    const next = { ...marks };
    if (mark.later || mark.stars) next[id] = mark;
    else delete next[id];
    const raw = JSON.stringify(next);
    if (raw.length > limit) return false;
    window.localStorage.setItem(STORY_MARKS_KEY, raw);
    window.dispatchEvent(new Event(changed));
    return true;
  } catch { return false; }
}
