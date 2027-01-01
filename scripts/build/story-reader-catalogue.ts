import type { StoryChapters } from '../../lib/story/storyChapters';
import type { StoryLibraryEntry } from '../../lib/story/storyLibrary';

type Catalogue = { entries: StoryLibraryEntry[]; chapters: StoryChapters };

// Only indexed English groups own native bookmark slots. The external
// catalogue can gain or remove other entries after the native import.
export function mergeReaderCatalogue(external: Catalogue, reader: Catalogue, ids: string[]): Catalogue {
  const native = new Set(ids);
  const entries = [...external.entries];
  const chapters = { ...external.chapters };
  for (const [i, entry] of reader.entries.entries()) {
    const { id } = entry;
    if (!native.delete(id)) continue;
    const rows = reader.chapters[id];
    if (!rows?.length || new Set(rows.map(([index]) => index)).size !== rows.length) {
      throw Error('Missing or duplicate native bookmark slots for ' + id);
    }
    chapters[id] = rows;
    const position = entries.findIndex(item => item.id === id);
    if (position >= 0) entries[position] = entry;
    else {
      // Insert native-only stories before their next surviving neighbour,
      // leaving all newer external additions in their existing order.
      const following = new Set(reader.entries.slice(i + 1).map(item => item.id));
      const next = entries.findIndex(item => following.has(item.id));
      entries.splice(next < 0 ? entries.length : next, 0, entry);
    }
  }
  if (native.size) throw Error('Native stories missing from the reader catalogue: ' + [...native].join(', '));
  return { entries, chapters };
}
