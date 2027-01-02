import pin from '../../config/story-writings.json';
import { normalizeForSearch } from '@/lib/search/searchNormalize';
import { isStoryLanguage, type StoryLanguage } from './readerLanguage';
import type { Section } from './storyChapters';
import { readStoryTextShard } from './storyTextShard';
import { validWritingGroups, type Writing } from './writingGroups.mjs';

/** One region and chapter per request. Keep the current chapter, search
 * text, saved choices and story progress out of external requests. */
export async function loadWritings(id: string, language: StoryLanguage, signal: AbortSignal, fetchImpl = fetch) {
  if (!isStoryLanguage(language)) return;
  const hashes: Record<string, string> = pin.languages[language].hashes;
  if (!Object.hasOwn(hashes, id)) return;
  const url = '/story-reader-supplement/' + pin.revision + '/writings/' + language + '/' + id + '.json';
  const data = await readStoryTextShard({ url, hash: hashes[id] }, 512 * 1024, signal, fetchImpl) as
    { version?: number; source?: string; language?: string; id?: string; groups?: unknown } | undefined;
  if (!signal.aborted && data?.version === 1 && data.source === pin.source && data.id === id &&
      data.language === language && validWritingGroups(id, data.groups)) return data.groups;
}

// Reading a prerequisite starts at its opening part. A stage-only code or
// repeated standalone code cannot be resolved safely to a reader link.
export function writingPrerequisite(sections: Section[], code: string) {
  if (!code) return;
  const matches = sections.filter(section => section[1] === code);
  if (matches.length === 1) return matches[0][0];
  if (matches.length === 2 && matches[0][3] === 'before' && matches[1][3] === 'after') return matches[0][0];
}

const normalized = (value: string) => normalizeForSearch(value.normalize('NFKC')).replace(/\s+/g, ' ').trim();

export function writingMatches(row: Writing, query: string) {
  if (!query.trim()) return true;
  const needle = normalized(query);
  if (!needle) return false;
  const text = [row.title, row.subtitle, row.text, row.after, row.condition, row.prestige, row.success, row.failure,
    row.outcome, ...row.options?.flatMap(option => [option.title, option.text, option.success, option.failure]) ?? [],
    ...row.links?.map(link => link.caption) ?? []];
  return normalized(text.filter(Boolean).join('\n')).includes(needle);
}
