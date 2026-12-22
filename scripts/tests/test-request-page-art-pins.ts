import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

/* A page rendered per request does not go through contentPage() (lib/content/server.ts), which hands
   every other page the release its records came from. Without __contentRelease the page resolves art
   at the pins of the app build, so art published after that build is a broken image: IS7's stage
   maps on /game-modes/is, 2026-12-22. */

/** Pages that need no release, each with its reason. */
const EXEMPT: Record<string, string> = {
  'pages/dashboard/translations.tsx': 'admin text editor, draws no game art',
  'pages/endfield/operator-build.tsx': 'endfieldProps adds the release (lib/edition/endfieldPages.ts)',
  'pages/events/index.tsx': 'a redirect',
  'pages/game-modes/ccb.tsx': 'its catalogue ships with the build, as its art pins do',
  'pages/game-modes/hcm.tsx': 'its catalogue ships with the build, as its art pins do',
  'pages/sitemap.xml.tsx': 'XML, no page',
};

const pages = (fs.readdirSync('pages', { recursive: true }) as string[])
  .filter(file => file.endsWith('.tsx')).map(file => path.posix.join('pages', file.split(path.sep).join('/')));

test('every page rendered per request passes on the content release its art belongs to', () => {
  const perRequest = pages.filter(file => /export (?:const|async function) getServerSideProps/.test(fs.readFileSync(file, 'utf8')));
  assert.ok(perRequest.includes('pages/game-modes/is.tsx'));
  const missing = perRequest.filter(file => !(file in EXEMPT) && !/__contentRelease|pageReleaseContext/.test(fs.readFileSync(file, 'utf8')));
  assert.deepEqual(missing, [], 'pass __contentRelease: (await loadRelease())?.pageContext in props');
  assert.deepEqual(Object.keys(EXEMPT).filter(file => !perRequest.includes(file)), [], 'stale exemptions');
});
