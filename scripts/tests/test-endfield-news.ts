import assert from 'node:assert/strict';
import { test } from 'node:test';
import { categories, filterNews, newestFirst, newsDate, newsSource, type NewsPost } from '../../endfield/lib/news';
import { readRecord, snapshotRecords } from '../../endfield/lib/files';

test('The home feed prefers newly dated bulletins and retains the order of same-day updates', () => {
  const sample = (id: string, date: string, category: NewsPost['category']): NewsPost => ({
    id, date, title: 'Update ' + id, category, sticky: id === '001', cover: '', url: newsSource + '/' + id,
  });
  const input = [sample('001', '2026-01-05', 'news'), sample('002', '2026-02-01', 'notices'), sample('003', '2026-02-01', 'news')];
  const sorted = newestFirst(input);
  assert.deepEqual(sorted.map(p => p.id), ['002', '003', '001']);
  assert.equal(newsDate(sorted[0].date), 'Feb 1, 2026');
  assert.deepEqual(filterNews(sorted, 'all', 'UPDATE 002'), [input[1]]);
  assert.deepEqual(filterNews(sorted, 'news', '002'), []);
  assert.deepEqual(filterNews(sorted, 'events', ''), []);
});

const posts = readRecord<{ posts: NewsPost[] }>('endfield-news.json')?.posts ?? [];
test('The export refuses a record its pages would leave out', async () => {
  assert.deepEqual(await snapshotRecords.read('endfield-news.json'), readRecord('endfield-news.json'));
});
test('News preserves canonical article IDs, official destinations and cover providers',
  { skip: !posts.length && 'Earlier content snapshot' }, () => {
    const ids = new Set();
    for (const [i, post] of posts.entries()) {
      assert.ok(!ids.has(post.id) && post.title && Object.hasOwn(categories, post.category));
      ids.add(post.id);
      assert.equal(post.url, newsSource + '/' + post.id);
      assert.ok(!post.cover || new URL(post.cover).origin === 'https://web-static.hg-cdn.com');
      assert.match(post.date, /^\d{4}-\d{2}-\d{2}$/);
      if (i) assert.ok(post.date <= posts[i - 1].date);
    }
  });
