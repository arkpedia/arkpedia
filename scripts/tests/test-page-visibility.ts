import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import type { D1Database } from '@cloudflare/workers-types';
import { GROUPS, isNavLinkListed } from '../../lib/nav/navLinks';
import { sitemapRoutes } from '../../lib/seo/sitemap';
import { defaultPageVisibility, isPlannerPage, managedPages, managedPageForHref, pageIsDisclosed, pageIsListed, publicPageVisibility, validPageVisibility, type PageVisibilitySetting } from '../../lib/page-visibility/settings';
import { readPageVisibility, savePageVisibility } from '../../lib/page-visibility/store';
import { defaultNavigation, resolveNavigation, validNavigation } from '../../lib/nav/navigationSettings';
import { readNavigation, saveNavigation } from '../../lib/nav/navigationStore';

const day = Date.UTC(2026, 11, 1);
const unlisted: PageVisibilitySetting = { id: 'ccb', mode: 'unlisted', showAt: null, hideAt: null, revision: 0 };
const unlistedMatrix: PageVisibilitySetting = { ...unlisted, id: 'matrix' };
const unlistedComparison: PageVisibilitySetting = { ...unlisted, id: 'operator-comparison' };
const unlistedTrends: PageVisibilitySetting = { ...unlisted, id: 'operator-trends' };
const unlistedDps: PageVisibilitySetting = { ...unlisted, id: 'dps' };

const unlistedIs = defaultPageVisibility('is');
const unlistedBuild = defaultPageVisibility('endfield-operator-build');

test('Home Screen is unlisted by default, including links to a particular scene', () => {
  const id = 'home-screen';
  const href = '/home-screen?background=bg_p3r_1&theme=tm_rhodes_day';
  assert.equal(managedPageForHref(href), id);
  assert.equal(defaultPageVisibility(id).mode, 'unlisted');
  assert.equal(pageIsDisclosed(href, publicPageVisibility([], day)), false);
  assert.equal(pageIsDisclosed(href, publicPageVisibility([{ ...defaultPageVisibility(id), mode: 'listed' }], day)), true);
});

test('Rhodes Island Lobby is disclosed only during its scheduled occasion', () => {
  const initial = defaultPageVisibility('landship');
  assert.equal(initial.mode, 'unlisted');
  const link = GROUPS.find(group => group.id === 'extras')?.items.find(item => item.href === '/landship');
  assert.ok(link);
  const window: PageVisibilitySetting = { ...initial, mode: 'scheduled', showAt: day, hideAt: day + 1_000 };
  for (const [now, visible] of [[day - 1, false], [day, true], [day + 1_000, false]] as const) {
    const listing = publicPageVisibility([window], now);
    assert.equal(pageIsDisclosed('/landship?scene=lobby', listing), visible);
    assert.equal(isNavLinkListed(link, listing.listed), visible);
    assert.equal(sitemapRoutes(null, listing.listed).includes(link.href), visible);
  }
});

test('the two planners are independently listed and stay out of the sitemap until listed', () => {
  const planners = ['is', 'endfield-operator-build'] as const;
  for (const id of planners) {
    const { href } = managedPages[id];
    assert.equal(managedPageForHref(href + '?operator=Kay#build'), id);
    assert.equal(defaultPageVisibility(id).mode, 'unlisted');
    assert.ok(isPlannerPage(id));
    assert.ok(!pageIsDisclosed(href, publicPageVisibility([], day)));
    assert.ok(!sitemapRoutes([href]).includes(href));
    const listed = publicPageVisibility([{ ...defaultPageVisibility(id), mode: 'listed' }], day);
    const routes = sitemapRoutes(null, listed.listed);
    for (const other of planners) {
      assert.equal(pageIsDisclosed(managedPages[other].href, listed), id === other);
      assert.equal(routes.includes(managedPages[other].href), id === other);
    }
  }
  assert.ok(!isPlannerPage('ccb'));
});

test('managed page lookups include older direct links, queries and fragments', () => {
  assert.equal(managedPageForHref('/ccb#ccb-squad'), 'ccb');
  assert.equal(managedPageForHref('/game-modes/ccb?view=stage'), 'ccb');
  assert.equal(managedPageForHref('/game-modes'), undefined);
  assert.equal(managedPageForHref('/guides/operator-trends?y=atk#chart'), unlistedTrends.id);
  assert.equal(managedPageForHref('/tools/operator-trends?skills=best'), unlistedTrends.id);
  assert.equal(managedPageForHref('/tools/trends?view=enemies'), unlistedTrends.id);
  assert.ok(!pageIsDisclosed('/tools/trends', publicPageVisibility([], day)));
  assert.ok(!pageIsDisclosed('/tools/operator-trends', publicPageVisibility([], day)));
  assert.equal(managedPageForHref('/tools/operator-comparison?baseline=Amiya'), unlistedComparison.id);
  assert.ok(!pageIsDisclosed('/tools/operator-comparison', publicPageVisibility([], day)));
  assert.ok(pageIsDisclosed('/tools/operator-comparison', publicPageVisibility([{ ...unlistedComparison, mode: 'listed' }], day)));
});

test('a schedule lists at the show instant and unlists at the hide instant', () => {
  const scheduled: PageVisibilitySetting = { ...unlisted, mode: 'scheduled', showAt: day, hideAt: day + 1_000 };
  assert.deepEqual(publicPageVisibility([scheduled], day - 1), { listed: [], refreshAfterMs: 1 });
  assert.deepEqual(publicPageVisibility([scheduled], day), { listed: ['ccb'], refreshAfterMs: 1_000 });
  assert.deepEqual(publicPageVisibility([scheduled], day + 1_000), { listed: [], refreshAfterMs: 60_000 });
  assert.ok(pageIsListed({ ...scheduled, showAt: null }, day - 1));
  assert.ok(pageIsListed({ ...scheduled, hideAt: null }, day + 2_000));
  assert.ok(!pageIsListed(unlisted, day));
  assert.ok(pageIsListed({ ...unlisted, mode: 'listed' }, day));
});

test('visibility writes require a valid page and an ordered, non-empty schedule', () => {
  assert.ok(validPageVisibility(unlisted));
  assert.ok(validPageVisibility({ ...unlisted, mode: 'scheduled', hideAt: day }));
  assert.ok(!validPageVisibility({ ...unlisted, mode: 'scheduled' }));
  assert.ok(!validPageVisibility({ ...unlisted, mode: 'scheduled', showAt: day, hideAt: day }));
  assert.ok(!validPageVisibility({ ...unlisted, mode: 'scheduled', showAt: day, hideAt: day - 1 }));
  assert.ok(!validPageVisibility({ ...unlisted, mode: 'listed', showAt: day }));
  assert.ok(!validPageVisibility({ ...unlisted, id: 'unknown' }));
  assert.ok(!validPageVisibility({ ...unlisted, revision: -1 }));
});

test('site navigation edits preserve safe links, and ordinary pages can be unlisted without deleting the route', () => {
  assert.ok(validNavigation({ revision: 0, layout: defaultNavigation }));
  const settings = { revision: 0, layout: { groups: [{ id: 'own', label: 'Planning' }], items: [{ href: '/operators', group: 'guides', label: 'Operator index' }] } };
  assert.ok(validNavigation(settings));
  const resolved = resolveNavigation(settings.layout);
  assert.equal(resolved.groups[0].label, 'Planning');
  assert.equal(resolved.groups.find(menu => menu.id === 'guides')?.items[0].label, 'Operator index');
  assert.equal(resolved.groups.flatMap(menu => menu.items).filter(row => row.href === '/operators').length, 1);
  assert.ok(!validNavigation({ revision: 0, layout: { ...settings.layout, items: [{ href: '/intro', group: 'guides', label: 'Intro' }] } }));
  const ordinary = { ...unlisted, id: '/operators' } as const;
  assert.ok(validPageVisibility(ordinary));
  assert.equal(pageIsDisclosed('/operators?filter=guard', publicPageVisibility([ordinary], day)), false);
  assert.equal(pageIsDisclosed('/operators', publicPageVisibility([], day)), true);
  assert.ok(!validPageVisibility({ ...ordinary, id: '/intro' }));
});

test('managed pages start unlisted and saves reject stale revisions', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(readFileSync('migrations/accounts/0032_page_visibility.sql', 'utf8'));
    const db = { prepare: (sql: string) => ({
      all: async () => ({ results: sqlite.prepare(sql).all() }),
      first: async () => sqlite.prepare(sql).get() ?? null,
      bind: (...values: (string | number | null)[]) => ({ first: async () => sqlite.prepare(sql).get(...values) ?? null }),
    }) } as unknown as D1Database;
    assert.deepEqual((await readPageVisibility(db)).map(row => ({ ...row })), [unlisted, unlistedMatrix, unlistedComparison, unlistedTrends, unlistedDps, unlistedIs, unlistedBuild, defaultPageVisibility('home-screen'), defaultPageVisibility('landship')]);
    const schedule = { ...unlisted, mode: 'scheduled', showAt: day, hideAt: day + 1_000 } as const;
    const saved = await savePageVisibility(db, schedule, 'test@example.org');
    assert.deepEqual({ ...saved }, { ...schedule, revision: 1 });
    assert.equal(await savePageVisibility(db, { ...unlisted, mode: 'listed' }, 'other@example.org'), null);
    assert.deepEqual(publicPageVisibility(await readPageVisibility(db), day).listed, ['ccb']);
    assert.equal(await savePageVisibility(db, { ...unlistedDps, revision: 1 }, 'test@example.org'), null);
    const listedDps = { ...unlistedDps, mode: 'listed' } as const;
    assert.deepEqual({ ...await savePageVisibility(db, listedDps, 'test@example.org') }, { ...listedDps, revision: 1 });
    assert.equal(await savePageVisibility(db, unlistedDps, 'other@example.org'), null);
    assert.deepEqual(publicPageVisibility(await readPageVisibility(db), day).listed, ['ccb', 'dps']);
    for (const setting of [unlistedIs, unlistedBuild, defaultPageVisibility('landship')]) {
      const savedSetting = await savePageVisibility(db, { ...setting, mode: 'listed' }, 'test@example.org');
      assert.ok(savedSetting);
      assert.deepEqual(publicPageVisibility(await readPageVisibility(db), day).listed, ['ccb', 'dps', setting.id]);
      assert.ok(await savePageVisibility(db, { ...savedSetting, mode: 'unlisted' }, 'test@example.org'));
      assert.deepEqual(publicPageVisibility(await readPageVisibility(db), day).listed, ['ccb', 'dps']);
    }
    const operators = { ...unlisted, id: '/operators' } as const;
    assert.ok(await savePageVisibility(db, operators, 'test@example.org'));
    assert.deepEqual(publicPageVisibility(await readPageVisibility(db), day).unlisted, ['/operators']);
    const listedComparison = { ...unlistedComparison, mode: 'listed' } as const;
    assert.deepEqual({ ...await savePageVisibility(db, listedComparison, 'test@example.org') }, { ...listedComparison, revision: 1 });
    assert.ok(publicPageVisibility(await readPageVisibility(db), day).listed.includes('operator-comparison'));
    sqlite.exec(readFileSync('migrations/accounts/0037_navigation_settings.sql', 'utf8'));
    assert.deepEqual((await readNavigation(db)).layout, defaultNavigation);
    const layout = { ...defaultNavigation, groups: [{ id: 'own', label: 'Planning' }] };
    assert.equal((await saveNavigation(db, { layout, revision: 0 }, 'test@example.org'))?.revision, 1);
    assert.equal(await saveNavigation(db, { layout, revision: 0 }, 'another@example.org'), null);
    assert.equal((await readNavigation(db)).layout.groups[0].label, 'Planning');
  } finally {
    sqlite.close();
  }
});
