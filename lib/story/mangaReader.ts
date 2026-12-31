import { useMemo } from 'react';
import type { StoryProgress } from './storyProgress';
import { useSnapshot } from './nativeStoryHooks';
import { mangaId, useReaderBookmarks, type ReaderBookmark } from './readerBookmarks';
export { mangaId, parseMangaBookmark, saveMangaBookmark } from './readerBookmarks';

export interface MangaChapter {
  number: number;
  title: string;
  url: string;
  pages: number;
  read: 'left' | 'right';
  thumbnail?: string;
}
export interface MangaSeries {
  id: string;
  title: string;
  url: string;
  chapters: MangaChapter[];
}
export interface MangaBookmark { chapter: number; page: number }

export function mangaReaderUrl(id: string, chapter?: number, page?: number) {
  return '/story/read?manga=' + encodeURIComponent(id)
    + (chapter == null ? '' : '&chapter=' + chapter) + (page == null ? '' : '&page=' + page);
}

// Keep the shared read/unread state distinct from an unfinished page bookmark.
export const mangaProgressKey = (id: string) => id;
export function mangaChapterRead(progress: StoryProgress, id: string, chapter: number) {
  return !!progress[mangaProgressKey(id)]?.includes(chapter);
}

export function useLatestMangaId() {
  return useReaderBookmarks().find(([id]) => mangaId(id))?.[0] ?? null;
}
function place(rows: ReaderBookmark[], id: string): MangaBookmark | null {
  const row = mangaId(id) && rows.find(([series]) => id === series);
  return row ? { chapter: row[1], page: row[2] } : null;
}
export function useMangaBookmark(id: string) {
  return place(useReaderBookmarks(), id);
}
export function useMangaSeries(id?: string, attempt = 0) {
  const series = useSnapshot<MangaSeries>(id && mangaId(id) ? 'manga/' + id : undefined, attempt);
  return series && (series.id !== id || !Array.isArray(series.chapters) || !series.chapters.length) ? null : series;
}
export function useMangaPages(id: string, chapter: MangaChapter, attempt = 0) {
  const pages = useSnapshot<string[]>('manga/' + id + '/' + chapter.number, attempt);
  return pages && (!Array.isArray(pages) || pages.length !== chapter.pages || !pages.every(isComicPage)) ? null : pages;
}
export function useMangaBookmarks(ids: string[]): Record<string, MangaBookmark | null> {
  const rows = useReaderBookmarks();
  return useMemo(() => Object.fromEntries(ids.map(id => [id, place(rows, id)])), [ids, rows]);
}

export function isComicPage(url: unknown): url is string {
  return typeof url === 'string' && /^https:\/\/webusstatic\.yo-star\.com\/(?:ark_us_web\/mainsite\/upload\/comic|web-cms-(?:prod|test)\/upload\/content)\/\d{4}\/\d{2}\/\d{2}\/[\w-]+\.(?:jpe?g|png)$/i.test(url);
}

export type MangaSource = {
  version: 1;
  series: Record<string, Omit<MangaSeries,'chapters'> & { chapters: (Omit<MangaChapter,'pages'> & { pages: string[] })[] }>;
};
/** Emit links only. A shelf or metadata request never downloads a chapter's page list. */
export function mangaFiles(source: MangaSource, write: (file:string, value:unknown) => void) {
  if (source.version !== 1) throw Error('Unknown manga catalogue version');
  for (const [id, series] of Object.entries(source.series)) {
    if (!mangaId(id) || id !== series.id || !series.chapters.length || !/^https:\/\/www\.arknights\.global\/comic\?/.test(series.url)) throw Error('Invalid manga ' + id);
    const numbers = new Set();
    const chapters = series.chapters.map(({ number, title, url, read, pages, thumbnail }) => {
      if (!Number.isSafeInteger(number) || number < 1 || number >= 10000 || numbers.has(number)
        || !/^https:\/\/www\.arknights\.global\/comic-detail\?/.test(url) || !['right','left'].includes(read)
        || !Array.isArray(pages) || !pages.length || !pages.every(isComicPage)) throw Error('Invalid manga chapter ' + id + ' ' + number);
      numbers.add(number);
      write('manga/' + id + '/' + number, pages);
      return { number, title, url, read, pages:pages.length, thumbnail };
    });
    write('manga/' + id, { id, title:series.title, url:series.url, chapters });
  }
}

export type MangaMode = 'page' | 'spread' | 'strip';
export function mangaRange(page: number, count: number, mode: MangaMode) {
  const first = mode === 'spread' ? page - (page - 1) % 2 : page;
  const last = mode === 'spread' ? Math.min(first + 1, count) : first;
  return { first, last };
}
export function mangaDirection(read: MangaChapter['read'], mode: MangaMode) {
  return mode !== 'strip' && read === 'right' ? 'rtl' : 'ltr';
}
export function resolveMangaChapter(
  chapters: MangaChapter[], chapter: string | string[] | undefined, page: string | string[] | undefined, saved: MangaBookmark | null, completed: number[] = [],
) {
  const resume = chapter === undefined && page === undefined ? saved : null;
  const current = chapter === undefined
    ? chapters.find(row => row.number === resume?.chapter) ?? chapters.find(row => !completed.includes(row.number)) ?? chapters[0]
    : chapters.find(row => String(row.number) === chapter);
  if (!current) return;
  const start = resume?.chapter === current.number && resume.page <= current.pages ? resume.page : 1;
  const number = page === undefined ? start : Number(page);
  if (number < 1 || number > current.pages || !Number.isInteger(number) || page !== undefined && String(number) !== page) return;
  return { chapter:current, page:number };
}

/** Use the publisher's image service. The source link remains an explicit original-size option. */
export function mangaPageImage(original: string, width: number, density: number) {
  if (!isComicPage(original)) throw Error('Invalid manga image');
  const target = width * Math.min(3, Math.max(1, density));
  const pixels = [800, 1200, 1600].find(n => n >= target) ?? 2048;
  return original + '?x-oss-process=image/resize,w_' + pixels + '/format,webp';
}
