import { expect, type Page } from '@playwright/test';
import { join } from 'node:path';
import { storyFilms, storyIllustrations, storyMotion } from '../../lib/story/storyMotion';
import { approvedStoryMotion } from '../../lib/story/storyMotionApproval';

export const motionFiles = process.env.STORY_MOTION_FIXTURE_DIR;

// An optional local copy exercises the production fetch, hash and decoder.
// Without that copy, always test an actual failed response. No release
// asset or personal file goes in the browser fixture tree.
export async function storyMotionFixture(page:Page, missing = false) {
  const root = missing ? undefined : motionFiles;
  const paths = new Set(Object.values(storyFilms).map(name => 'videos/' + name + '.json'));
  for (const id of storyIllustrations) {
    const dir = 'illustrations/' + id + '/' + id + '[ui]';
    paths.add(dir + '.json');
    const count = storyMotion?.illustration(id)?.count ?? 0;
    for (let i=0; i<count; i++) paths.add(dir + '/' + i + '.png');
  }
  const requests:string[] = [];
  await page.route('**/story-motion/**', async route => {
    const prefix = 'https://assets.arkpedia.net/arkpedia/arkpedia-image-assets/' +
      approvedStoryMotion?.assetRevision + '/story-motion/';
    const request = route.request();
    expect(request.url().startsWith(prefix)).toBe(true);
    expect(await request.headerValue('cookie')).toBeNull();
    expect(request.method()).toBe('GET');
    const path = decodeURIComponent(request.url().slice(prefix.length));
    expect(paths.has(path)).toBe(true);
    requests.push(path);
    const headers = { 'Access-Control-Allow-Origin':'*' };
    if (!root) return route.fulfill({ status:404, headers });
    return route.fulfill({ status:200, headers, path:join(root,path),
      contentType:path.endsWith('.json') ? 'application/json; charset=utf-8' : 'image/png' });
  });
  return requests;
}
