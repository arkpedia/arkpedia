import type { Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import catalogue from '../../config/story-catalogue-supplement.json';
import { writingSections } from '../../lib/story/writingGroups.mjs';
import type { StoryChapters } from '../../lib/story/storyChapters';

// Exercise actual same-origin chapter references and route generation. Supply
// blank art and tiny chapter headers without requesting any external media.
export async function mockStoryReferences(page: Page, baseURL: string, isMobile: boolean) {
  await page.addInitScript(theme => {
    localStorage.setItem('theme', theme);
    localStorage.setItem('arkpedia:privacy:v1', JSON.stringify({
      version: 1, analytics: false, externalMedia: false, externalMediaChosen: true, savedAt: Date.now(),
    }));
  }, isMobile ? 'light' : 'dark');
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === 'media' || /story-audio|\.(mp4|mp3|ogg|flac|wav|m4a|webm)$/i.test(url.pathname)) {
      return route.abort();
    }
    if (request.resourceType() === 'image') return route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"/>',
    });
    const id = url.pathname.match(/\/story-reader\/(\w+)\.json$/)?.[1];
    if (id && Object.hasOwn(writingSections, id)) {
      const local = process.env.STORY_READER_FIXTURE_DIR;
      const headers = { 'Access-Control-Allow-Origin': '*' };
      if (local) return route.fulfill({ path: path.join(local, id + '.json'), contentType: 'application/json', headers });
      // The actual extension must match its base identity before the reader
      // accepts the 108 native actions. A fixture omits only unrelated pages.
      // The browser pin predates the paired reader catalogue. Use the same
      // chapter source as build-story-reader.ts on that snapshot.
      const file = fs.existsSync('data/story-reader-chapters.json') ? 'data/story-reader-chapters.json' : 'data/story-chapters.json';
      const { chapters }: { chapters: StoryChapters } = JSON.parse(fs.readFileSync(file, 'utf8'));
      const companion = path.join('public/story-reader-supplement', catalogue.revision, id + '.json');
      const { title, url: source, revision, artRevision } = id === 'act21side' ? JSON.parse(fs.readFileSync(companion, 'utf8'))
        : { title: id, url: '', revision: catalogue.source, artRevision: catalogue.artRevision };
      const sections = chapters[id].filter(([index]) => id !== 'act21side' || index < 25)
        .map(([index, code, title, tag]) => ({ index, code, title, tag, minutes: 1, cast: [], pairs: [], path: 'obt/sample' }));
      return route.fulfill({ headers, json: { title, url: source, revision, artRevision, minutes: 1, cast: [], pairs: [], sections } });
    }
    if (/\/story-reader\/\w+\.json$/.test(url.pathname)) return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' }, json: {
        title: 'Opening', url: '', revision: 'a'.repeat(40), minutes: 1, cast: [], pairs: [],
        sections: [{ index: 0, title: 'Opening', code: '', tag: '', minutes: 1, cast: [], pairs: [], path: 'obt/sample' }],
      },
    });
    return url.origin === new URL(baseURL).origin ? route.continue() : route.abort();
  });
}
