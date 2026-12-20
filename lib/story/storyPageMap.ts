import { packPageProps, unpackPageProps, type PackedPage } from '@/lib/content/pageRows';
import { readerUrl, type StoryPageEntry } from './storyLibrary';
import type { StoryLink, StoryMap, StoryManga } from './storyMap';

const cover = (id: string) => `story-map/${id}.webp`;
const comic = (title: string, chapter: number) =>
  `https://www.arknights.global/comic?name=${encodeURIComponent(title).replaceAll("'", '%27')}&chapter=${chapter}`;

function packManga(row: StoryManga) {
  if (!row.title.isWellFormed()) return row;
  return {
    ...row, image: row.image === cover(row.id) ? 0 as const : row.image,
    url: row.url === comic(row.title, 1) ? 0 as const : row.url,
    ...(row.chapters && row.latestUrl === comic(row.title, row.chapters) && { latestUrl: 0 as const }),
  };
}

// Link titles and URLs on the canvas can differ from the library. Compare
// them separately so a custom caption or a jump to another section survives.
function packLink(link: StoryLink, library: StoryPageEntry[], ids: Map<string, number>) {
  const index = link.story && ids.get(link.story);
  if (typeof index !== 'number') return link;
  const entry = library[index];
  return {
    ...link, story: index, title: link.title === entry.title ? 0 as const : link.title,
    url: link.url === readerUrl(entry) ? 0 as const : link.url,
  };
}

function encodeMap(map: StoryMap, library: StoryPageEntry[], ids: Map<string, number>) {
  return {
    ...map,
    elements: map.elements.map(row => row.type !== 'picture' ? row : {
      ...row, image: row.image === cover(row.id) ? 0 as const : row.image,
      ...(row.link && { link: packLink(row.link, library, ids) }),
    }),
    ...(map.manga && { manga: map.manga.map(packManga) }),
  };
}

type MapRows = ReturnType<typeof encodeMap>;

export function packStoryMap(map: StoryMap, library: StoryPageEntry[], ids: Map<string, number>) {
  return packPageProps(encodeMap(map, library, ids), ['elements', 'manga']);
}

export function restoreStoryMap(wire: MapRows | PackedPage, library: StoryPageEntry[]): StoryMap {
  const map = unpackPageProps<MapRows>(wire);
  const elements = map.elements.map(row => {
    if (row.type !== 'picture') return row;
    const { link } = row;
    const image = row.image === 0 ? cover(row.id) : row.image;
    if (!link || typeof link.story !== 'number') return { ...row, image };
    const entry = library[link.story];
    return { ...row, image, link: {
      ...link, story: entry.id, title: link.title === 0 ? entry.title : link.title,
      url: link.url === 0 ? readerUrl(entry) : link.url,
    } };
  });
  const manga = map.manga?.map(row => ({
    ...row, image: row.image === 0 ? cover(row.id) : row.image,
    url: row.url === 0 ? comic(row.title, 1) : row.url,
    ...(row.latestUrl === 0 && { latestUrl: comic(row.title, row.chapters!) }),
  }));
  return { ...map, elements, ...(manga && { manga }) } as StoryMap;
}
