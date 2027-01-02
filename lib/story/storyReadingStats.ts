import catalogue from '../../.cache/story-supplement/catalogue-words.json';
import anchor from '../../.cache/story-supplement/anchor-words.json';
import cataloguePin from '../../config/story-catalogue-supplement.json';
import anchorPin from '../../config/story-supplement.json';
import base from './pinnedReadingWords.json';
import { canonicalStoryPart, distinctStoryParts, isStoryPartRead } from './storyAliases';
import type { StoryChapters } from './storyChapters';
import { STORY_CATEGORIES } from './storyLibrary';
import { localReader, STORY_REVISION } from './storyPackage';
import type { StoryProgress } from './storyProgress';
import type { ShelfEntry } from './storyShelf';

// Never apply the published English measurements to a different reader.
// The supplemental projections are generated alongside the episode files.
export const hasStoryWords = !localReader && base.package === STORY_REVISION &&
  catalogue.package === STORY_REVISION && catalogue.revision === cataloguePin.revision &&
  anchor.package === STORY_REVISION && anchor.revision === anchorPin.revision;
const indexes: Record<string, number[]>[] = [base.counts, catalogue.counts, anchor.counts];

/** Flat [part, words, ...] pairs retain gaps and avoid allocating a map
 * before the dialog opens. A chapter can span the package and an extension. */
export function sectionWords(id: string, part: number) {
  if (!hasStoryWords) return;
  const index = canonicalStoryPart(id, part);
  for (const rows of indexes) {
    if (!Object.hasOwn(rows, id)) continue;
    const pairs = rows[id];
    for (let i = 0; i < pairs.length; i += 2) {
      if (pairs[i] === index) return pairs[i + 1];
    }
  }
}

/** Bookmarks, star ratings and launched media are never evidence of
 * reading words. Only completed, visible scripts contribute to Read. */
export function readingWords(entries: ShelfEntry[], sections: StoryChapters, progress: StoryProgress) {
  const total = { words: 0, read: 0 };
  const byCategory = new Map(STORY_CATEGORIES.map(([id]) => [id, { ...total }]));
  const longest: { entry: ShelfEntry; words: number }[] = [];
  for (const entry of entries) {
    const { id, category } = entry;
    if (category === 'manga' || !Object.hasOwn(sections, id)) continue;
    const group = byCategory.get(category)!;
    const completed = Object.hasOwn(progress, id) ? progress[id] : undefined;
    let words = 0;
    for (const [part] of distinctStoryParts(id, sections[id])) {
      const count = sectionWords(id, part);
      if (!count) continue;
      words += count;
      if (isStoryPartRead(id, part, completed)) {
        group.read += count;
        total.read += count;
      }
    }
    total.words += words;
    group.words += words;
    if (words && (category === 'main' || category === 'side' || category === 'mini')) longest.push({ entry, words });
  }
  return {
    groups: [...byCategory].filter(([, group]) => group.words),
    total,
    longest: longest.sort((a, b) => b.words - a.words).slice(0, 5),
  };
}

// Round once after adding whole scripts, never per episode. Empty input
// while editing a pace has no estimate, and completed selections take zero.
export function readingMinutes(words: number, wpm: number) {
  if (Number.isSafeInteger(wpm) && wpm > 0) return Math.ceil(words / wpm);
}

export function validDailyMinutes(daily: number) {
  return Number.isSafeInteger(daily) && daily > 0 && daily <= 1440;
}

export function readingDays(minutes: number | undefined, daily: number) {
  if (minutes !== undefined && validDailyMinutes(daily)) return Math.ceil(minutes / daily);
}
