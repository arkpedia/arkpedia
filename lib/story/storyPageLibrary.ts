import { packOrderedRows, restoreOrderedRows, type OrderedRows } from '@/lib/content/orderedRows';
import type { StoryPageEntry } from './storyLibrary';

type Entry = Omit<StoryPageEntry, 'id' | 'image'> & { id: string | [string]; image?: string | number };
type Title = Pick<StoryPageEntry, 'title' | 'category'>;
const stars = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
const posters = ['Side Story', 'Story Collection', 'Intermezzo', 'Side Story – Celebration', 'Side Story – Crossover',
  'Side Story – Festival', 'Side Story – Carnival', 'Intermezzo – Celebration'];

function storyId(code: Entry['id'], { category, title }: Title) {
  if (Array.isArray(code)) return code[0];
  if (category === 'record') return `story_${code}_set_${title.match(/\[(\d+)\]$/)?.[1]}`;
  if (category === 'module') return `uniequip_00${code[0]}_${code.slice(1)}`;
  return code;
}

function codeFor(entry: StoryPageEntry): Entry['id'] {
  const { id, category } = entry;
  if (category !== 'module' && category !== 'record') return id;
  const code = category === 'module' ? id.replace(/^uniequip_00(\d)_/, '$1') : id.replace(/^story_(.+)_set_\d+$/, '$1');
  return code && storyId(code, entry) === id ? code : [id];
}

function art(id: string, { category, title }: Title, ref: number) {
  if (ref <= 6) {
    const name = category === 'module' ? title.replace(/, [^,]+$/, '') : title.replace(/ \[\d+\]$/, '');
    return `/${stars[ref]}-star-icons/${encodeURIComponent(name + ' - Base')}.webp`;
  }
  if (ref === 7) return `/content-art/${id}.webp`;
  if (ref === 8) return `/content-art/${id.split('_').slice(0, 2).join('_')}.webp`;
  return `/event-poster/${encodeURIComponent('[' + posters[ref - 9] + '] ' + title)}.webp`;
}

function artFor(entry: StoryPageEntry) {
  const { id, image, title } = entry;
  if (!image || !title.isWellFormed()) return image;
  const tier = stars.indexOf(image.match(/^\/(\w+)-star-icons\//)?.[1] ?? '');
  if (tier > 0 && art(id, entry, tier) === image) return tier;
  if (!image.startsWith('/content-art/') && !image.startsWith('/event-poster/')) return image;
  for (let ref = 7; ref < 9 + posters.length; ref++) if (art(id, entry, ref) === image) return ref;
  return image;
}

export function packStoryLibrary(library: StoryPageEntry[]) {
  return packOrderedRows<Entry>(library.map(entry => ({
    ...entry, id: codeFor(entry), ...('image' in entry && { image: artFor(entry) }),
  })));
}

export function restoreStoryLibrary(rows: OrderedRows<Entry>): StoryPageEntry[] {
  return restoreOrderedRows(rows).map(entry => {
    const id = storyId(entry.id, entry);
    const image = typeof entry.image === 'number' ? art(id, entry, entry.image) : entry.image;
    return { ...entry, id, ...('image' in entry && { image }) } as StoryPageEntry;
  });
}
