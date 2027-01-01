import { normalizeForSearch } from '../search/searchNormalize';
import type { StoryLine } from './nativeStory';
import type { Section, StoryChapters } from './storyChapters';
import { storyChoicePath, type StoryAnswers } from './storyChoices';
import { distinctStoryParts, isStoryPartRead } from './storyAliases';
import type { StoryProgress } from './storyProgress';
import { validStoryPart } from './storyReplies';
import type { ShelfEntry } from './storyShelf';

export const SEARCH_BATCH = 12;
export type DialogueSection = Pick<ShelfEntry, 'id' | 'name' | 'category' | 'lang'> & {
  key: string; part: number; section: Section;
};
export type DialogueSource = { revision: string; path: string; lines: StoryLine[]; answers: StoryAnswers };
export type DialogueRow = Pick<StoryLine, 'text' | 'speaker' | 'caption'> & { index: number; line: number };
export type DialogueResult = { status: 'failed' | 'unavailable' } |
  { status: 'searched'; revision: string; answers: StoryAnswers; matches: DialogueRow[] };

/** Only current, explicitly completed section IDs can cause a request. A
 * saved position or a chapter's rounded completion percentage is insufficient. */
export function finishedSections(entries: ShelfEntry[], sections: StoryChapters, progress: StoryProgress) {
  const targets: DialogueSection[] = [];
  for (const { id, name, category, lang } of entries) {
    if (category === 'manga' || !Object.hasOwn(progress, id) || !Object.hasOwn(sections, id)) continue;
    for (const section of distinctStoryParts(id, sections[id])) {
      const part = section[0];
      if (isStoryPartRead(id, part, progress[id]) && validStoryPart(id, part)) {
        targets.push({ key: id + '/' + part, id, name, category, lang, part, section });
      }
    }
  }
  return targets;
}

/** Keep the reader's treatment of joined captions and public row IDs.
 * An unanswered prompt must not reveal any unselected alternative. */
export function dialogueRows(source: StoryLine[], answers: StoryAnswers) {
  const path = storyChoicePath(source, answers);
  const rows: DialogueRow[] = [];
  path.lines.forEach((row, i) => {
    const index = path.indices[i];
    const text = row.decision?.length ? row.decision[answers[index]]?.label : row.text;
    if (text !== undefined) rows.push({ index, line: row.rowId ?? index, text, speaker: row.speaker, caption: row.caption });
  });
  return rows;
}

const normalize = (text: string) => normalizeForSearch(text.normalize('NFKC')).replace(/\s+/g, ' ');

/** An explicit search or continuation checks at most one batch. The loader
 * receives only a catalogue target. The search string stays in this caller. */
export async function searchDialogueBatch(targets: DialogueSection[], query: string, signal: AbortSignal,
  load: (section: DialogueSection) => Promise<DialogueSource | null>,
  report: (key: string, result: DialogueResult) => void) {
  const raw = query.trim();
  if (!raw) return;
  const needle = normalize(raw);
  let next = 0;
  async function worker() {
    while (!signal.aborted && next < targets.length && next < SEARCH_BATCH) {
      const target = targets[next++];
      let result: DialogueResult;
      try {
        const source = await load(target);
        if (signal.aborted) return;
        if (!source) result = { status: 'unavailable' };
        else {
          const { lines, revision, answers } = source;
          const matches = dialogueRows(lines, answers).filter(row => {
            const value = [row.speaker, row.caption, row.text].filter(Boolean).join(' ');
            return needle ? normalize(value).includes(needle) : value.includes(raw);
          });
          result = { status: 'searched', revision, answers, matches };
        }
      } catch { result = { status: 'failed' }; }
      if (!signal.aborted) report(target.key, result);
    }
  }
  await Promise.all([worker(), worker()]);
}
