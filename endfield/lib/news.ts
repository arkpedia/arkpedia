import { noticeArt } from './noticeArt';
import { foldForSearch } from '@/lib/search/searchNormalize';

export const newsSource = 'https://endfield.gryphline.com/en-us/news';
export const categories = { news: 'News', notices: 'Notices', events: 'Events' };
export interface NewsPost {
  id: string;
  title: string;
  category: keyof typeof categories;
  date: string;
  cover: string;
  coverPath?: string;
  url: string;
  sticky: boolean;
}

// The official feed puts pinned items ahead of newer posts. Preserve its order within a day.
export function newestFirst(posts: NewsPost[]) {
  return [...posts].sort((a, b) => b.date.localeCompare(a.date));
}

/** Posts as a page may use them, newest first: a link only to the official site, a cover only from
 *  the image repository. Anything else is left out, so one bad record cannot take the page with it. */
export function cleanNews(posts: unknown[]): NewsPost[] {
  return newestFirst(posts.flatMap(value => {
    const post = value as NewsPost;
    if (!post || !/^\d+$/.test(post.id) || !post.title || !/^\d{4}-\d{2}-\d{2}$/.test(post.date) || !Object.hasOwn(categories, post.category)
      || !post.url?.startsWith('https://endfield.gryphline.com/')) return [];
    return [{ ...post, cover: noticeArt(post.coverPath ?? post.cover) }];
  }));
}

export function filterNews(posts: NewsPost[], category: string, query: string) {
  const term = foldForSearch(query);
  return posts.filter(post => (category === 'all' || post.category === category) &&
    (!term || foldForSearch(post.title).includes(term)));
}

const dateLabel = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
export function newsDate(date: string) {
  return dateLabel.format(new Date(date + 'T00:00:00Z'));
}
