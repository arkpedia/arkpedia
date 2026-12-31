import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import {
  isComicPage, mangaDirection, mangaFiles, mangaPageImage, mangaRange, mangaReaderUrl, parseMangaBookmark, resolveMangaChapter,
  type MangaChapter, type MangaSource,
} from '../../lib/story/mangaReader';

const id = 'manga-rhodes-island-s-records-of-originium-rhine-lab';
const source = 'https://webusstatic.yo-star.com/ark_us_web/mainsite/upload/comic/2023/03/13/oAB6WNzC.jpeg';

test('publisher spreads pair pages 1 and 2, with the last page alone for odd lengths', () => {
  assert.deepEqual(mangaRange(1, 9, 'spread'), { first:1, last:2 });
  assert.deepEqual(mangaRange(2, 9, 'spread'), { first:1, last:2 });
  assert.deepEqual(mangaRange(9, 9, 'spread'), { first:9, last:9 });
  assert.deepEqual(mangaRange(112, 112, 'spread'), { first:111, last:112 });
  assert.deepEqual(mangaRange(4, 6, 'page'), { first:4, last:4 });
  assert.equal(mangaDirection('right', 'page'), 'rtl');
  assert.equal(mangaDirection('right', 'spread'), 'rtl');
  assert.equal(mangaDirection('left', 'page'), 'ltr');
  assert.equal(mangaDirection('right', 'strip'), 'ltr');
});

test('comic links, bookmark recovery and explicit requests preserve one-based chapter and page numbers', () => {
  const chapters: MangaChapter[] = [1,2,3].map(number => ({ number, title:'Episode ' + number, url:'', pages:9, read:'right' }));
  const place = { chapter:2, page:5 };
  assert.equal(mangaReaderUrl(id, 2, 5), '/story/read?manga=' + id + '&chapter=2&page=5');
  assert.deepEqual(parseMangaBookmark(JSON.stringify(place)), place);
  assert.equal(parseMangaBookmark('not json'), null);
  assert.equal(parseMangaBookmark('{"chapter":1,"page":0}'), null);
  assert.deepEqual(resolveMangaChapter(chapters, undefined, undefined, place), { chapter:chapters[1], page:5 });
  assert.deepEqual(resolveMangaChapter(chapters, '2', undefined, place), { chapter:chapters[1], page:1 });
  assert.deepEqual(resolveMangaChapter(chapters, '3', '9', place), { chapter:chapters[2], page:9 });
  assert.deepEqual(resolveMangaChapter(chapters, undefined, undefined, null, [1,2]), { chapter:chapters[2], page:1 });
  assert.deepEqual(resolveMangaChapter(chapters, undefined, undefined, null, [1,2,3]), { chapter:chapters[0], page:1 });
  for (const query of ['01', '0', '-1', '4', '2.3', ['1']]) assert.equal(resolveMangaChapter(chapters, query, undefined, place), undefined);
  assert.equal(resolveMangaChapter(chapters, '1', '10', place), undefined);
});

test('request bounded publisher renditions, never arbitrary hosts or query strings', () => {
  assert.match(mangaPageImage(source, 320, 2), /w_800\/format,webp$/);
  assert.match(mangaPageImage(source, 390, 3), /w_1200\/format,webp$/);
  assert.match(mangaPageImage(source, 2400, 4), /w_2048\/format,webp$/);
  assert.equal(isComicPage(source + '?different'), false);
  assert.equal(isComicPage(source.replace('yo-star.com/', 'yo-star.com.evil/')), false);
  assert.throws(() => mangaPageImage('https://example.org', 800, 2));
});

test('split chapter files retain all original page URLs and keep the chapter menu light',
  { skip:!existsSync('data/story-manga.json') }, () => {
    const data: MangaSource = JSON.parse(readFileSync('data/story-manga.json', 'utf8'));
    const files = new Map<string, unknown>();
    mangaFiles(data, (key, value) => files.set(key, value));
    for (const [name, comic] of Object.entries(data.series)) {
      const key = 'manga/' + name;
      assert.deepEqual(files.get(key), { ...comic, chapters:comic.chapters.map(({ pages, ...chapter }) => ({ ...chapter, pages:pages.length })) });
      for (const chapter of comic.chapters) assert.deepEqual(files.get(key + '/' + chapter.number), chapter.pages);
    }
    assert.ok(files.has('manga/' + id));
    data.series[id].chapters[0].pages[0] = 'https://example.org/no';
    assert.throws(() => mangaFiles(data, () => {}), /Invalid manga chapter/);
  });
