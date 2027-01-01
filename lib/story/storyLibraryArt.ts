/** Server-only artwork projection; full asset/account indexes never enter the client. */
import accountMap from '@/data/game-account-map.json';
import covers from '@/data/story-library-art.json';
import dates from '@/.cache/story-supplement/dates.json';
import { getOperatorIconPath, operatorPortraitFile } from '@/lib/operators/operatorIcon';
import { publicFileExists } from '@/lib/assets/publicAssets';
import { getContentPoster } from '@/lib/stages/stageContents';
import type { StoryLibraryEntry } from './storyLibrary';
import type { StoryMap } from './storyMap';

const operators = new Map(Object.entries(accountMap.chars).map(([id, op]) => [id.split('_').slice(2).join('_'), op]));
const art = covers.images as Record<string, string>;
// Project metadata by stable ID onto both the immutable reader and subsequent
// releases. Never replace the pinned package's titles, links or membership.
const releaseDates = new Map(Object.entries(dates.releases as Record<string, string[]>)
  .flatMap(([date, ids]) => ids.map(id => [id, date] as const)));

export function storyLibraryArt(entries: StoryLibraryEntry[], map: StoryMap): StoryLibraryEntry[] {
  const pictures = new Map(map.elements.flatMap(element => element.type === 'picture' && element.link?.story && element.image ? [[element.link.story, `/${element.image}`] as const] : []));
  return entries.map(source => {
    const releaseDate = releaseDates.get(source.id);
    const entry = releaseDate && !source.releaseDate ? { ...source, releaseDate } : source;
    // For chapters without a map picture, prefer the reader's own cover to a
    // wide announcement banner, including banners in older published rows.
    const story = ['main', 'side', 'mini'].includes(entry.category);
    const cover = story && !pictures.has(entry.id) ? art[entry.id] : undefined;
    if (cover && entry.image?.startsWith('/event-poster/')) return { ...entry, image: cover, imageKind: 'art' };
    // Older library releases hotlinked reader art. Reproject it through our asset index.
    if (entry.image && !entry.image.startsWith('https://arknights.timo.beer/')) return entry;
    const code = entry.category === 'record' ? /^story_(.+)_set_\d+$/.exec(entry.id)?.[1]
      : entry.category === 'module' ? /^uniequip_\d+_(.+)$/.exec(entry.id)?.[1] : undefined;
    const op = code ? operators.get(code) : undefined;
    if (op && publicFileExists(operatorPortraitFile(op))) return { ...entry, image: getOperatorIconPath(op), imageKind: 'portrait' };
    const id = ({ main_15: 'act2mainss_zone1', main_16: 'act3mainss_zone1', main_17: 'act4mainss_zone1' } as Record<string, string>)[entry.id]
      ?? (/^(rogue_\d+)_/.exec(entry.id)?.[1] ?? entry.id);
    const image = cover ?? getContentPoster(id, story ? 'story' : entry.category, entry.title)
      ?? pictures.get(entry.id) ?? art[entry.id] ?? art[id];
    return image ? { ...entry, image, imageKind: 'art' } : entry;
  });
}
