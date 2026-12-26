import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

/* A tab's sessionStorage, fresh per test. */
function tab() {
  const store = new Map<string, string>();
  (globalThis as { window?: unknown }).window = { sessionStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } } };
}

test('Back goes to the page before, not to the section before, and returning drops the page left', async () => {
  tab();
  const { recordPage, previousPage } = await import('../../lib/nav/pageTrail');
  recordPage('/operators');
  assert.equal(previousPage(), null, 'the first page in a tab has none');
  recordPage('/operators/Texas');
  recordPage('/operators/Texas#baseSkills'); // a section jump is the same page
  assert.equal(previousPage(), '/operators');
  recordPage('/operators/Exusiai#baseSkills'); // operator to operator, by the search
  assert.equal(previousPage(), '/operators/Texas');
  recordPage('/operators/Texas'); // Back (or the browser's): the page left is dropped
  assert.equal(previousPage(), '/operators', 'not Exusiai again: Back from Texas still reaches the roster');
  recordPage('/operators');
  assert.equal(previousPage(), null);
});

test('a new query on the same path is the same page, and a reload records nothing new', async () => {
  tab();
  const { recordPage, previousPage } = await import('../../lib/nav/pageTrail');
  recordPage('/schedule');
  recordPage('/stages/browse?s=ta-1');
  recordPage('/stages/browse?s=ta-2');
  recordPage('/stages/browse?s=ta-2');
  assert.equal(previousPage(), '/schedule');
  recordPage('/events/X');
  assert.equal(previousPage(), '/stages/browse?s=ta-2', 'Back reaches the stage that was open');
});

test('a lobby display has its own Back trail and never returns to a nested room', async () => {
  tab();
  const { CLOSE_WALL, backInWall, recordPage, previousPage } = await import('../../lib/nav/pageTrail');
  const lobby = '/landship?scene=lobby&page=%2Fevents%2FX';
  recordPage('/operators');
  recordPage(lobby);
  const outer = window.sessionStorage.getItem('arkpedia:page-trail');
  const display = () => Object.assign(new EventTarget(), { hasAttribute: (name: string) => name === 'data-wall-page' });
  const frame = display();
  let closes = 0;
  frame.addEventListener(CLOSE_WALL, () => closes++);
  Object.assign(window, { frameElement: frame });
  recordPage('/events/X');
  assert.equal(previousPage(), null, 'a direct event has no previous inner page');
  assert.equal(backInWall(previousPage(), assert.fail), true);
  assert.equal(closes, 1);

  Object.assign(window, { frameElement: display() });
  recordPage('/schedule');
  assert.equal(previousPage(), null, 'a reopened display starts fresh');
  recordPage('/schedule?region=jp');
  recordPage('/events/X#operators');
  recordPage(lobby);
  assert.equal(previousPage(), '/schedule?region=jp');
  recordPage('/schedule?region=jp');
  assert.equal(previousPage(), null, 'returning drops the detail');
  Object.assign(window, { frameElement: null });
  assert.equal(backInWall(previousPage(), assert.fail), false);
  assert.equal(window.sessionStorage.getItem('arkpedia:page-trail'), outer);
  assert.equal(previousPage(), '/operators');
});

test('a client-side page in the wall keeps its document opt-in for browser history restoration', async () => {
  tab();
  const { recordPage, previousPage } = await import('../../lib/nav/pageTrail');
  const location = new URL('https://example.test/schedule?region=jp#events');
  const state = { key: 'saved' };
  const entries: string[] = [];
  Object.assign(window, {
    frameElement: { hasAttribute: () => true },
    location,
    history: { state, replaceState(saved: unknown, _title: string, url: string) {
      assert.equal(saved, state);
      entries.push(url);
      location.href = new URL(url, location).href;
    } },
  });
  recordPage('/schedule?region=jp');
  recordPage('/schedule?region=jp');
  location.href = 'https://example.test/events/X?wall=landship';
  recordPage('/events/X?wall=landship');
  assert.deepEqual(entries, ['/schedule?region=jp&wall=landship#events']);
  assert.equal(previousPage(), '/schedule?region=jp&wall=landship');
});

test('wall Back traverses only a previous matching frame entry and replaces when none is available', async () => {
  tab();
  const { backInWall } = await import('../../lib/nav/pageTrail');
  const origin = 'https://example.test';
  const entries = ['/schedule?region=jp#event', '/schedule', '/events/X', '/events/X#skins', '/schedule?region=jp']
    .map((path, index) => ({ key: String(index), url: origin + path }));
  const actions: string[] = [];
  const replace = (url: string) => { actions.push('replace ' + url); };
  Object.assign(window, {
    frameElement: { hasAttribute: () => true },
    location: { origin },
    navigation: {
      entries: () => entries,
      currentEntry: { index: 3 },
      traverseTo: (key: string) => actions.push('traverse ' + key),
    },
  });
  backInWall('/schedule?region=jp', replace);
  backInWall('/schedule?region=kr', replace);
  Object.assign(window, { navigation: undefined });
  backInWall('/schedule', replace);
  assert.deepEqual(actions, ['traverse 0', 'replace /schedule?region=kr', 'replace /schedule']);
});

/* A page's Back is placed by the header it sits in -- .page-header > .back-btn gives it the
   room under it and its own width in the operator page's grid -- so BackLink reaches a page
   only through PageHeader's `back`, which always draws that class. The optimizers each drew
   a bare <header> around their own BackLink, and the rule had to match every <header> on
   the site (a dialog's title bar among them) to place theirs. */
test('BackLink is imported by PageHeader alone, so every page Back sits in a .page-header', () => {
  const root = join(__dirname, '..', '..');
  const importers: string[] = [];
  for (const dir of ['pages', 'components', 'lib']) {
    for (const rel of readdirSync(join(root, dir), { recursive: true }) as string[]) {
      if (!/\.(?:tsx?|jsx?|mjs)$/.test(rel)) continue;
      const path = join(root, dir, rel);
      // An import or a dynamic import of the module, by any path; a comment naming it is not one.
      if (/\bfrom\s+['"][^'"]*\/BackLink['"]|\bimport\(\s*['"][^'"]*\/BackLink['"]/.test(readFileSync(path, 'utf8'))) {
        importers.push(relative(root, path).replaceAll('\\', '/'));
      }
    }
  }
  assert.deepEqual(importers, ['components/ui/PageHeader.tsx'], 'give the page its Back with <PageHeader back={{ href, label }} />');
});
