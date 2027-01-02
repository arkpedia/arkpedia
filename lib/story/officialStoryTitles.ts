import { fetchAsset } from '../assets/githubRetry.mjs';
import type { OfficialNameLanguage } from '../i18n/officialRecordNames';

interface StorySectionTitle { index?: number; code: string; original: string; title: string }
interface StoryBattleTitle { stageId: string; code: string; original: string; title: string }
interface StoryGroupTitle { title: string; sections: StorySectionTitle[]; battles?: StoryBattleTitle[] }
export type StoryTitleGroups = Record<string, StoryGroupTitle>;
export interface OfficialStoryFile { version: 1; lang: OfficialNameLanguage; groups: StoryTitleGroups }

const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string';

export function validStoryTitleGroups(value: unknown): value is StoryTitleGroups {
  return object(value) && Object.values(value).every(group => object(group) && isText(group.title) && Array.isArray(group.sections)
    && group.sections.every(row => object(row) && isText(row.code) && isText(row.original) && isText(row.title)));
}

export const officialStoryTitlePath = (lang: OfficialNameLanguage) => `/official-story-titles-${lang}.json`;

export function storyTitleLookups(file: { version: 1; lang: string; groups: StoryTitleGroups } | null, reading = false) {
  const group = (id: string) => file && Object.hasOwn(file.groups, id) ? file.groups[id] : undefined;
  const sections = (id: string) => group(id)?.sections ?? [];
  const unambiguous = (rows: StorySectionTitle[]) => {
    const titles = new Set(rows.map(row => row.title).filter(Boolean));
    return titles.size === 1 ? [...titles][0] : undefined;
  };
  return {
    lang: file?.lang, explicitLanguage: reading,
    group: (id: string) => group(id)?.title || undefined,
    // Battle transcripts have a stage ID, even when an episode shares the
    // English name and code. Only the older site titles lack an address.
    section: (id: string, code: string, title: string, index?: number | string) => {
      if (reading && typeof index === 'string') {
        return group(id)?.battles?.find(row => row.stageId === index &&
          row.code === code.trim() && row.original === title.trim())?.title;
      }
      return unambiguous(sections(id).filter(row =>
        (row.index === undefined || typeof index !== 'number' || row.index === index) &&
        row.code === code.trim() && row.original === title.trim()));
    },
  };
}

const loads = new Map<string, Promise<OfficialStoryFile | null>>();
export function loadOfficialStoryTitles(url: string, lang: OfficialNameLanguage): Promise<OfficialStoryFile | null> {
  const cached = loads.get(url);
  if (cached) return cached;
  const promise = (async () => {
    try {
      const response = await fetchAsset(url);
      if (!response.ok) return null;
      const data: unknown = await response.json();
      return object(data) && data.version === 1 && data.lang === lang && validStoryTitleGroups(data.groups)
        ? { version: 1 as const, lang, groups: data.groups } : null;
    } catch { return null; }
  })();
  loads.set(url, promise);
  return promise;
}
