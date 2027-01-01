import type { Page } from '@playwright/test';
import { join } from 'node:path';

/** Offline runs exercise the timing of the pinned turns without relying on
 * image delivery. The empty image keeps the stage dimensions measurable. */
export async function storyTimingFixture(page:Page) {
  await page.emulateMedia({ reducedMotion:'no-preference' });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const root = process.env.STORY_READER_FIXTURE_DIR;
    const row = /\/story-reader\/([\w-]+(?:\/\d+)?\.json)$/.exec(url.pathname);
    if (root && row) return route.fulfill({ path:join(root, row[1]), contentType:'application/json',
      headers:{ 'Access-Control-Allow-Origin':'*' } });
    if (route.request().resourceType() === 'media' || /\.(mp3|wav|ogg|mp4)$/i.test(url.pathname)) return route.abort();
    if (root && !['127.0.0.1','localhost'].includes(url.hostname)) {
      if (route.request().resourceType() === 'image') return route.fulfill({ contentType:'image/svg+xml',
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"/>' });
      return route.abort();
    }
    return route.continue();
  });
}
