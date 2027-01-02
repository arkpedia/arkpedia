import { fetchAsset } from '@/lib/assets/assetRetry';
import type { StoryPageProps } from './storyPageData';
import type { Section, StoryChapters } from './storyChapters';
import type { StoryLibraryEntry } from './storyLibrary';
import type { StoryMap } from './storyMap';
import { bundledStoryMap, shippedStoryMap, shippedReaderCatalogue, storyMapAndLibrary } from './storyMapData';
import { catalogueReader, LOCAL_STORY, storyReleaseUrl } from './storyRelease';
import extra from '@/.cache/story-supplement/catalogue.json';
import { storySha256 } from './storyDigest';
import { storyModuleTitle } from './storyModuleTitle';

// Exports build fresh data from the owner tables. Runtime, SSG and ISR
// must instead agree with the reader's immutable package, even when a
// published page still carries a previous catalogue.
export const packagedStory = !LOCAL_STORY && process.env.ARKPEDIA_EXPORT_CONTENT !== '1';

// Uncompressed JSON digests from story-reader-manifest.json.
export const storyCatalogueDigests = {
  'story-catalogue/story-map.json': '4f40f18b9328014745c7e657cb6bb1f9bb85d452dffde78ec00f2195e008a104',
  'story-catalogue/story-chapters.json': '2cd4f79c5222bea1b441869726e3462c0ffe25beeec93e858c7a475e67bb35f5',
  'story-catalogue/story-library.json': '527a4697a757c4a4aa2d6722b48eb0597b5657eba895f8df74506cebffba7eb5',
  'story-reader/native-sections.json': 'd212a9fe7b7310d4866917f1b6914026abcdc170ad4375763c0bd15b9b353b11',
};
async function read<T>(file: keyof typeof storyCatalogueDigests): Promise<T> {
  // Workers support manual and follow. Treat redirects as failures at the pinned URL.
  const response = await fetchAsset(storyReleaseUrl(file), { signal: AbortSignal.timeout(15000), redirect: 'manual' });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Story catalogue unavailable: ' + file);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (await storySha256(bytes) !== storyCatalogueDigests[file]) throw new Error('Mismatched Story catalogue: ' + file);
  return JSON.parse(new TextDecoder().decode(bytes));
}

export async function storyCatalogueMap(): Promise<StoryMap> {
  if (!packagedStory) return shippedStoryMap();
  return bundledStoryMap(await read<StoryMap>('story-catalogue/story-map.json'));
}

/** Preserve sparse indices and correct only verified module owners. */
export function withStoryCatalogueSupplement(entries: StoryLibraryEntry[], chapters: StoryChapters) {
  const library = entries.map(entry => {
    const title = storyModuleTitle(entry.id, entry.title);
    return title === entry.title ? entry : { ...entry, title };
  });
  const parts = { ...chapters };
  const labels: Record<string, Record<string, string>> = extra.labels;
  for (const [id, names] of Object.entries(labels)) {
    if (!Object.hasOwn(parts, id)) continue;
    parts[id] = parts[id].map(([index, code, title, tag]) => [index, code, title || names[index] || '', tag]);
  }
  for (const { sections, ...entry } of extra.added as unknown as (StoryLibraryEntry & { sections: Section[] })[]) {
    if (Object.hasOwn(parts, entry.id) || library.some(row => row.id === entry.id)) continue;
    library.push(entry);
    parts[entry.id] = sections;
  }
  return { entries: library, chapters: parts };
}

export async function storyCatalogue(): Promise<StoryPageProps> {
  const [map, catalogue] = await Promise.all([
    storyCatalogueMap(),
    packagedStory ? Promise.all([
      read<{ chapters: StoryChapters; completeLibrary: boolean }>('story-catalogue/story-chapters.json'),
      read<StoryChapters>('story-reader/native-sections.json'),
      read<{ entries: StoryLibraryEntry[] }>('story-catalogue/story-library.json'),
    ]).then(([data, native, library]) => ({ ...data, ...library, chapters: { ...native, ...data.chapters } })) : shippedReaderCatalogue(),
  ]);
  const { entries, chapters } = packagedStory && catalogueReader
    ? withStoryCatalogueSupplement(catalogue.entries, catalogue.chapters) : catalogue;
  return { ...storyMapAndLibrary(map, entries), chapters, chaptersComplete: catalogue.completeLibrary === true };
}
