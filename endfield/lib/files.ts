import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanNews, type NewsPost } from './news';
import type { PageRecords } from './pageData';

/*
 * The records of the snapshot in data/, for the static export (endfield/pages), its staging script
 * and the repository's tests. The same pages in the main app read the published release instead
 * (lib/edition/endfieldPages.ts).
 */

// The Next CLI runs in endfield/, while repository tests run at the app root.
const root = existsSync('endfield/next.config.js') ? '.' : '..';

/** Null where this snapshot is older than the record. */
export function readRecord<T>(file: string): T | null {
  const path = resolve(root, 'data', file);
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
}

export const snapshotRecords: PageRecords = {
  async read<T>(file: string) {
    const value = readRecord<T>(file);
    if (file === 'endfield-news.json') {
      // The build is the place to hear about a bad record: a reader's page only leaves it out.
      const posts = (value as { posts: NewsPost[] } | null)?.posts ?? [];
      const clean = cleanNews(posts);
      const bad = posts.find(post => !clean.some(({ id }) => id === post.id));
      if (bad) throw new Error(`Invalid official news record ${bad.id}`);
    }
    return value;
  },
  // Only what endfield/stage-assets.mjs staged for this export.
  art: async () => path => existsSync(resolve(root, 'endfield/public', path.slice(1))),
};
