import { fetchAsset } from '@/lib/assets/assetRetry';
import type { StoryPageProps } from './storyPageData';
import { storyLibraryArt } from './storyLibraryArt';
import type { StoryChapters } from './storyChapters';
import type { StoryLibraryEntry } from './storyLibrary';
import { assertStoryMap, type StoryMap } from './storyMap';
import { shippedStoryMap, shippedStoryLibrary, shippedStoryChapters } from './storyMapData';
import { LOCAL_STORY, storyReleaseUrl } from './storyRelease';
import { storySha256 } from './storyDigest';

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
  const map = await read<StoryMap>('story-catalogue/story-map.json');
  assertStoryMap(map);
  return map;
}

export async function storyCatalogue(): Promise<StoryPageProps> {
  const [map, catalogue, library] = await Promise.all([
    storyCatalogueMap(),
    packagedStory ? Promise.all([
      read<{ chapters: StoryChapters; completeLibrary: boolean }>('story-catalogue/story-chapters.json'),
      read<StoryChapters>('story-reader/native-sections.json'),
    ]).then(([data, native]) => ({ ...data, chapters: { ...native, ...data.chapters } })) : shippedStoryChapters(),
    packagedStory ? read<{ entries: StoryLibraryEntry[] }>('story-catalogue/story-library.json').then(data => data.entries)
      : shippedStoryLibrary(),
  ]);
  return { map, chapters: catalogue.chapters, chaptersComplete: catalogue.completeLibrary === true, library: storyLibraryArt(library, map) };
}
