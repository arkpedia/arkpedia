import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import type { Section, StoryChapters } from './storyChapters';
import type { StoryPageEntry } from './storyLibrary';
import type { StoryMap } from './storyMap';

export interface StoryPageProps {
  map: StoryMap;
  /** Older releases linked straight to the reader and carried no section list. */
  chapters?: StoryChapters;
  library?: StoryPageEntry[];
  chaptersComplete?: boolean;
}

// A lone section without a code or tag needs only its title. A zero stands for the
// matching After half of a Before/After pair, never a section's own index.
type Chapter = string | (Section | 0)[];
interface StoryWire {
  map: StoryMap | PackedPage;
  library: StoryPageEntry[];
  chaptersComplete?: boolean;
  chapters: Chapter[];
  __chapterIds: (number | string)[];
}

function encodeChapter(sections: Section[]): Chapter {
  const first = sections[0];
  if (sections.length === 1 && first.length === 4 && first[0] === 0 && first[1] === '' &&
      typeof first[2] === 'string' && first[3] === '') return first[2];
  return sections.map((section, i) => {
    const before = sections[i - 1];
    return before?.[3] === 'before' && section.length === 4 && section[3] === 'after' &&
      section[0] === before[0] + 1 && section[1] === before[1] && section[2] === before[2] ? 0 : section;
  });
}

function restoreChapter(chapter: Chapter): Section[] {
  if (typeof chapter === 'string') return [[0, '', chapter, '']];
  const sections: Section[] = [];
  for (const section of chapter) {
    if (section !== 0) sections.push(section);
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
  const wire: StoryWire = {
    ...props, library, map: packPageProps(map, ['elements']),
    // Keep chapter iteration order independent of the library and retain orphan IDs.
    __chapterIds: Object.keys(chapters).map(id => ids.get(id) ?? id),
    chapters: Object.values(chapters).map(encodeChapter),
  };
  return packPageProps(wire, ['library']);
}

export function restoreStoryProps(props: StoryPageProps | StoryWire): StoryPageProps {
  if (!('__chapterIds' in props)) return props;
  const { __chapterIds, ...page } = props;
  const chapters = Object.fromEntries(__chapterIds.map((id, i) => [
    typeof id === 'number' ? page.library[id].id : id, restoreChapter(page.chapters[i]),
  ]));
  return { ...page, map: unpackPageProps<StoryMap>(page.map), chapters };
}
