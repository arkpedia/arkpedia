import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import type { Section, StoryChapters } from './storyChapters';
import type { StoryPageEntry } from './storyLibrary';
import type { StoryMap } from './storyMap';
import { packStoryMap, restoreStoryMap } from './storyPageMap';
import { packStoryLibrary, restoreStoryLibrary } from './storyPageLibrary';

export interface StoryPageProps {
  map: StoryMap;
  /** Older releases linked straight to the reader and carried no section list. */
  chapters?: StoryChapters;
  library?: StoryPageEntry[];
  chaptersComplete?: boolean;
}

// A lone section without a code or tag needs only its title. A zero stands for the
// matching After half of a Before/After pair, never a section's own index.
type Chapter = string | (Section | 0 | string)[];
interface StoryWire {
  map: StoryMap | PackedPage;
  library: StoryPageEntry[];
  chaptersComplete?: boolean;
  chapters: Chapter[];
  __chapterIds: (number | string)[];
}

interface CompactStory extends Omit<StoryWire, 'map' | 'library'> {
  __story: 1;
  library: ReturnType<typeof packStoryLibrary>;
  map: ReturnType<typeof packStoryMap>;
}

function paired(before: Section | undefined, after: Section | undefined) {
  return before?.[3] === 'before' && after?.length === 4 && after[3] === 'after' &&
    after[0] === before[0] + 1 && after[1] === before[1] && after[2] === before[2];
}

function encodeChapter(sections: Section[]): Chapter {
  const first = sections[0];
  if (sections.length === 1 && first.length === 4 && first[0] === 0 && first[1] === '' &&
      typeof first[2] === 'string' && first[3] === '') return first[2];
  // Save each index that breaks the sequence. In a continuous chapter a
  // 'p' carries both halves of an exact pair. Other tags use their initial.
  const sequential = sections.every((section, i) => section[0] === i);
  const rows: Exclude<Chapter, string> = [];
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const [, code, name, tag] = section;
    if (paired(sections[i - 1], section)) rows.push(0);
    else if (section[0] === (i ? sections[i - 1][0] + 1 : 0) && section.length === 4 && typeof code === 'string' && !code.includes('|') &&
      typeof name === 'string' && !name.includes('|') && ['', 'before', 'after', 'intro'].includes(tag)) {
      const pair = sequential && paired(section, sections[i + 1]);
      rows.push((pair ? 'p' : tag[0] || '.') + (code ? code + '|' : '') + name);
      if (pair) i++;
    } else rows.push(section);
  }
  return rows;
}

function restoreChapter(chapter: Chapter): Section[] {
  if (typeof chapter === 'string') return [[0, '', chapter, '']];
  const sections: Section[] = [];
  for (const section of chapter) {
    if (typeof section === 'string') {
      const tag = section[0], separator = section.indexOf('|');
      const code = separator < 0 ? '' : section.slice(1, separator);
      const name = section.slice(separator < 0 ? 1 : separator + 1);
      const index = sections.length ? sections[sections.length - 1][0] + 1 : 0;
      sections.push([index, code, name, tag === 'p' || tag === 'b' ? 'before' : tag === 'a' ? 'after' : tag === 'i' ? 'intro' : '']);
      if (tag === 'p') sections.push([index + 1, code, name, 'after']);
    } else if (section !== 0) sections.push(section);
    else {
      const [index, code, name] = sections[sections.length - 1];
      sections.push([index + 1, code, name, 'after']);
    }
  }
  return sections;
}

export function encodeStoryProps(props: StoryPageProps) {
  const { library, chapters, map } = props;
  if (!map || '__rowFields' in map || !Array.isArray(library) || !library.every(entry => typeof entry?.id === 'string') ||
      !chapters || Array.isArray(chapters) || Object.values(chapters).some(sections => !Array.isArray(sections) ||
        !sections.every(row => Array.isArray(row) && typeof row[0] === 'number'))) return packPageProps(props, ['library']);

  const ids = new Map(library.map((entry, i) => [entry.id, i]));
  const wire = {
    ...props, library,
    // Keep chapter iteration order independent of the library and retain orphan IDs.
    __chapterIds: Object.keys(chapters).map(id => ids.get(id) ?? id),
    chapters: Object.values(chapters).map(encodeChapter),
  };
  if (!Array.isArray(map.elements) || map.elements.some(row => !row || (row.type === 'picture' &&
      ((row.image !== null && typeof row.image !== 'string') || typeof row.link?.story === 'number' ||
        (row.link && (typeof row.link.title !== 'string' || (row.link.url !== null && typeof row.link.url !== 'string')))))) ||
      (map.manga != null && (!Array.isArray(map.manga) || map.manga.some(row => typeof row?.title !== 'string' ||
        (row.image !== null && typeof row.image !== 'string') || typeof row.url !== 'string' || typeof row.latestUrl === 'number'))) ||
      library.some(entry => typeof entry.title !== 'string' || (entry.image != null && typeof entry.image !== 'string'))) {
    return packPageProps({ ...wire, map: packPageProps(map, ['elements']) }, ['library']);
  }
  return { ...wire, __story: 1 as const, map: packStoryMap(map, library, ids), library: packStoryLibrary(library) };
}

export function restoreStoryProps(props: StoryPageProps | StoryWire | CompactStory): StoryPageProps {
  if (!('__chapterIds' in props)) return props;
  if ('__story' in props && props.__story !== 1) return props as unknown as StoryPageProps;
  const library = '__story' in props ? restoreStoryLibrary(props.library) : props.library;
  const map = '__story' in props ? restoreStoryMap(props.map, library) : unpackPageProps<StoryMap>(props.map);
  const { __chapterIds, __story: _version, ...page } = props as CompactStory;
  const chapters = Object.fromEntries(__chapterIds.map((id, i) => [
    typeof id === 'number' ? library[id].id : id, restoreChapter(page.chapters[i]),
  ]));
  return { ...page, map, library, chapters };
}
