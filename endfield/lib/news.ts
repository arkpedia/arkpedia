import { foldForSearch } from '@/lib/search/searchNormalize';

export const newsSource = 'https://endfield.gryphline.com/en-us/news';
export const categories = { news: 'News', notices: 'Notices', events: 'Events' };
export interface NewsPost {
  id: string;
  title: string;
  category: keyof typeof categories;
  date: string;
  cover: string;
  url: string;
  sticky: boolean;
}

// The official feed puts pinned items ahead of newer posts. Preserve its order within a day.
export function newestFirst(posts: NewsPost[]) {
  return [...posts].sort((a, b) => b.date.localeCompare(a.date));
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
