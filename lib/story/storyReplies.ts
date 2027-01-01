import type { StoryLine } from './nativeStory';
import type { StoryAnswers } from './storyChoices';
import { canonicalStoryPart } from './storyAliases';

export const STORY_REPLIES_KEY = 'arkpedia.story-replies.v1';
export const STORY_REPLIES_EVENT = 'arkpediaStoryRepliesChanged';
export interface StoryReplies { id: string; part: number; revision: string; answers: StoryAnswers }
const limit = 64 * 1024;
const legacyKey = (id: string, part: number) => 'arkpedia.story-choices.v1.' + id + '.' + part;

export function validReplies(revision: unknown, answers: unknown) {
  return typeof revision === 'string' && /^[a-f0-9]{40}$/i.test(revision)
    && !!answers && typeof answers === 'object' && !Array.isArray(answers)
    && Object.entries(answers).every(([line, option]) => /^(0|[1-9]\d{0,4})$/.test(line)
      && Number.isSafeInteger(option) && option >= 0 && option < 100);
}

export function validStoryPart(id: string, part: number) {
  return typeof id === 'string' && /^[a-z0-9_-]{1,100}$/i.test(id) && !id.startsWith('manga-')
    && !Object.hasOwn(Object.prototype, id) && id !== 'prototype' && id !== 'people'
    && Number.isSafeInteger(part) && part >= 0 && part < 10000;
}

export function parseStoryReplies(raw: string | null): StoryReplies[] | null {
  if (!raw || raw.length > limit) return null;
  try {
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows) || !rows.every(row => row && Object.keys(row).length === 4 &&
      validStoryPart(row.id, row.part) && validReplies(row.revision, row.answers))) return null;
    return new Set(rows.map(row => row.id + '.' + row.part)).size === rows.length ? rows : null;
  } catch { return null; }
}

const legacyPattern = /^arkpedia\.story-choices\.v1\.([a-z0-9_-]{1,100})\.(0|[1-9]\d{0,3})$/i;
export function legacyReplyKeys(storage: Pick<Storage,'length'|'key'>): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key && legacyPattern.test(key)) keys.push(key);
  }
  return keys;
}
export function migrateLocalReplies() {
  try {
    if (localStorage.getItem(STORY_REPLIES_KEY) !== null) return;
    const rows: StoryReplies[] = [];
    const retire: string[] = [];
    for (const key of legacyReplyKeys(localStorage)) {
      const [,id,part] = legacyPattern.exec(key)!;
      const raw = localStorage.getItem(key);
      if (!raw || raw.length > limit || !validStoryPart(id, Number(part))) continue;
      try {
        const { revision, answers } = JSON.parse(raw);
        if (!validReplies(revision, answers)) continue;
        rows.push({ id, part:Number(part), revision, answers });
        retire.push(key);
      } catch { continue; }
    }
    const raw = JSON.stringify(rows);
    if (!rows.length || !parseStoryReplies(raw)) return;
    localStorage.setItem(STORY_REPLIES_KEY, raw);
    for (const key of retire) localStorage.removeItem(key);
    window.dispatchEvent(new Event(STORY_REPLIES_EVENT));
  } catch { /* Try the original location if storage is full. */ }
}

export function readReplies(id: string, part: number, revision: string, lines: StoryLine[]): StoryAnswers {
  const replies: StoryAnswers = {};
  try {
    const rows = parseStoryReplies(localStorage.getItem(STORY_REPLIES_KEY));
    const saved = rows ? rows.find(row => row.id === id && (row.part === part || canonicalStoryPart(id, row.part) === part))
      : JSON.parse(localStorage.getItem(legacyKey(id, part)) || 'null');
    if (saved?.revision === revision) lines.forEach((line, n) => {
      const option = saved.answers?.[n];
      if (Number.isInteger(option) && line.decision?.[option]) replies[n] = option;
    });
  } catch { /* Browsing without storage still supports choices. */ }
  return replies;
}

export function saveReplies(row: StoryReplies) {
  try {
    const rows = parseStoryReplies(localStorage.getItem(STORY_REPLIES_KEY)) ?? [];
    const rest = rows.filter(other => other.id !== row.id || other.part !== row.part);
    if (Object.keys(row.answers).length) rest.unshift(row);
    let raw = JSON.stringify(rest);
    // Bound automatic history like the corresponding resume positions.
    while (raw.length > limit && rest.length > 1) { rest.pop(); raw = JSON.stringify(rest); }
    if (!parseStoryReplies(raw)) return false;
    localStorage.setItem(STORY_REPLIES_KEY, raw);
    localStorage.removeItem(legacyKey(row.id, row.part));
    window.dispatchEvent(new Event(STORY_REPLIES_EVENT));
    return true;
  } catch { return false; }
}
