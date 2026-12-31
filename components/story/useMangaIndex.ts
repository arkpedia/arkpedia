import { useMemo } from 'react';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import type { StoryManga } from '@/lib/story/storyMap';
import { mangaProgressKey, mangaReaderUrl, useMangaBookmarks } from '@/lib/story/mangaReader';
import { useStoryProgress, type ChapterStatus } from '@/lib/story/storyProgress';

/** An original picture (Rhine Lab) and a shelf entry have different IDs.
 * Resolve both to the same comic without moving the original picture or
 * changing any of the relationships on the board. */
export function useMangaIndex(manga?: StoryManga[]) {
  const progress = useStoryProgress();
  const ids = useMemo(() => (manga ?? []).map(comic => comic.id), [manga]);
  const bookmarks = useMangaBookmarks(ids);
  const record = useRecordEditorialText('record-manga');
  return useMemo(() => {
    const books = (manga ?? []).map(comic => {
      const title = record(comic.id, 'title', comic.title);
      const total = comic.chapters ?? 0;
      const completed = (progress[mangaProgressKey(comic.id)] ?? []).filter(n => n >= 1 && n <= total);
      const done = completed.length;
      const status: ChapterStatus = !done ? { kind: 'unread' } : done === total ? { kind: 'read' }
        : { kind: 'partial', percent: Math.round(done / total * 100) };
      const saved = bookmarks[comic.id];
      const bookmark = saved && saved.chapter <= total ? saved : null;
      const state = bookmark && status.kind !== 'read' ? 'partial' : status.kind;
      // Older progress files carry only completion flags. Resume the first unfinished chapter.
      const gap = completed.findIndex((number, index) => number !== index + 1);
      const next = (gap === -1 ? done : gap) + 1;
      const url = status.kind === 'read' ? mangaReaderUrl(comic.id, 1, 1)
        : !bookmark && done ? mangaReaderUrl(comic.id, next, 1) : mangaReaderUrl(comic.id);
      return { comic, title, done, status, state, bookmark, url };
    });
    const byId = new Map(books.map(book => [book.comic.id, book]));
    for (const book of books) if (book.comic.onBoard) byId.set(book.comic.onBoard, book);
    return { books, byId };
  }, [manga, progress, record, bookmarks]);
}
export type ShelfBook = ReturnType<typeof useMangaIndex>['books'][number];
