import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/*
 * A long list grows as it is read (components/ui/LoadOnScroll.tsx), not behind a "Show
 * more" button. /skins grew that way while /community/videos, /operators, both stage
 * lists, the two music lists, /schedule's All Skins and the planner's outfit shop each
 * still had a button that added a page to a count. These hold every list to the one loader.
 */
function tsx(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? tsx(file) : file.endsWith('.tsx') ? [file] : [];
  });
}
const sources = [...tsx('pages'), ...tsx('components')].map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }));
const thumbnail = path.join('components', 'content', 'ListThumbnail.tsx');

test('no list grows behind a button that adds a page to its count', () => {
  // `onClick={() => setShown((n) => n + PAGE)}`: a click that adds a batch. Adding 1 (a
  // guide's next page, a retry) is a step, not a batch.
  const batch = /onClick=\{\(\)\s*=>\s*set\w+\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*\1\s*\+\s*(?!1\b)(?:[A-Z][A-Z0-9_]*|\d+)\s*\)\s*\}/;
  const hits = sources.filter(({ text }) => batch.test(text)).map(({ file }) => file);
  assert.deepEqual(hits, [], 'grow the list with <LoadOnScroll shown total onMore /> instead');
});

test('no button offers to show more of a list', () => {
  const label = /<button\b[^>]*>(?:(?!<\/button>)[\s\S]){0,200}?\b(?:Show|Load|See|View)\b(?:(?!<\/button>)[^<{]){0,40}(?:\{[^}]*\}\s*)?(?:more|everything|remaining)\b/i;
  const hits = sources.filter(({ text }) => label.test(text)).map(({ file }) => file);
  assert.deepEqual(hits, [], 'grow the list with <LoadOnScroll shown total onMore /> instead');
});

test('thumbnail visibility reveals an existing image once and never requests another page', () => {
  const { text } = sources.find(({ file }) => file === thumbnail)!;
  assert.equal(text.match(/new IntersectionObserver\b/g)?.length, 1);
  assert.match(text, /if \(!isIntersecting\) continue;/);
  assert.match(text, /\.unobserve\(target\)[\s\S]*?waiting\.delete\(target\)/);
  assert.match(text, /whenShown\(element, \(\) => setReady\(true\)\)/);
  assert.doesNotMatch(text, /\b(?:onMore|loadMore|nextPage|setPage|setShown|fetch|LoadOnScroll)\b/);
});

const weather = path.join('components', 'ui', 'TerraWeather.tsx');
test('the weather observer only pauses the offscreen canvas and never requests another page', () => {
  const { text } = sources.find(({ file }) => file === weather)!;
  assert.match(text, /observer\.observe\(canvas\)/);
  assert.match(text, /visible && !document\.hidden/);
  assert.doesNotMatch(text, /\b(?:onMore|loadMore|nextPage|setPage|setShown|fetch|LoadOnScroll)\b/);
});

const terms = path.join('components', 'story', 'StoryTerms.tsx');
test('the glossary marks a visible term as encountered without requesting another page', () => {
  const { text } = sources.find(({ file }) => file === terms)!;
  assert.match(text, /observer\.observe\(node\)/);
  assert.match(text, /entry\.isIntersecting && entry\.intersectionRatio > 0/);
  assert.match(text, /encounter\(topic\.id, row\)/);
  assert.doesNotMatch(text, /\b(?:onMore|loadMore|nextPage|setPage|setShown|fetch|LoadOnScroll)\b/);
});

test('lists watch the reader through the one loader', () => {
  // A list with its own IntersectionObserver is how /skins' copy came to differ from every
  // other list's button. The entries below observe visibility/sticky state rather than
  // paginating lists (SkinShelf/EventBannerChibiLounge pause offscreen motion,
  // EventDormPreview lazy-mounts the 3D dorm, ListThumbnail reveals existing images,
  // events/[slug] tracks the sticky jump-nav, the home carousels hold their turn and timer
  // line offscreen, and the offline map stops its live pins' pulse there).
  const visibilityObservers = new Set([
    path.join('components', 'ui', 'LoadOnScroll.tsx'),
    thumbnail,
    weather,
    terms,
    path.join('components', 'skins', 'SkinShelf.tsx'),
    path.join('components', 'events', 'EventBannerChibiLounge.tsx'),
    path.join('components', 'events', 'EventDormPreview.tsx'),
    path.join('pages', 'events', '[slug].tsx'),
    path.join('components', 'home', 'CommunityFader.tsx'),
    path.join('components', 'schedule', 'EventsPanel.tsx'),
    path.join('components', 'schedule', 'WorldMapEvents.tsx'),
    // These observers pause or discard offscreen map canvases, never paginate.
    path.join('components', 'story', 'TerraConstruction.tsx'),
    path.join('components', 'story', 'TerraEnvironment.tsx'),
    path.join('components', 'story', 'TerraMotion.tsx'),
  ]);
  const own = sources.filter(({ file, text }) => /new IntersectionObserver\b/.test(text) && !visibilityObservers.has(file));
  assert.deepEqual(own.map(({ file }) => file), []);
  const users = sources.filter(({ text }) => /<LoadOnScroll\b/.test(text)).map(({ file }) => file);
  assert.ok(users.length >= 9, `the lists use the loader (${users.join(', ')})`);
});
