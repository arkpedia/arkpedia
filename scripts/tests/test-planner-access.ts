import test from 'node:test';
import assert from 'node:assert/strict';
import type { D1Database } from '@cloudflare/workers-types';
import { readPageListing } from '../../lib/page-visibility/store';
import { defaultPageVisibility, managedPages, type PageVisibilitySetting } from '../../lib/page-visibility/settings';
import { sitemapRoutes } from '../../lib/seo/sitemap';

const live = { ARKPEDIA_DEPLOYMENT_ROLE: 'production' };
const tools = ['is', 'endfield-operator-build'] as const;

test('a missing or unavailable listing keeps both planners out of the index', async () => {
  const broken = { prepare: () => { throw Error('offline'); } } as unknown as D1Database;
  for (const id of tools) {
    assert.equal(await readPageListing(id, live), false);
    assert.equal(await readPageListing(id, { ...live, ARKPEDIA_ACCOUNTS_DB: broken }), false);
  }
});

test('planner indexing and sitemap entries follow independent listings and schedules', async t => {
  const now = Date.UTC(2026, 11, 1);
  t.mock.timers.enable({ apis: ['Date'], now });
  for (const id of tools) {
    const row: PageVisibilitySetting = { ...defaultPageVisibility(id), mode: 'listed', revision: 1 };
    const db = { prepare: () => ({ all: async () => ({ results: [row] }) }) } as unknown as D1Database;
    const env = { ...live, ARKPEDIA_ACCOUNTS_DB: db };
    const sitemap = sitemapRoutes(null, [id]);
    for (const tool of tools) {
      assert.equal(await readPageListing(tool, env), tool === id);
      assert.equal(sitemap.includes(managedPages[tool].href), tool === id);
    }
    assert.equal(await readPageListing(id, { ...env, ARKPEDIA_DEPLOYMENT_ROLE: 'staging' }), false);
    row.mode = 'unlisted';
    assert.equal(await readPageListing(id, env), false);
    row.mode = 'scheduled';
    row.showAt = now + 1000;
    row.hideAt = now + 2000;
    t.mock.timers.setTime(now);
    assert.equal(await readPageListing(id, env), false);
    t.mock.timers.setTime(row.showAt);
    assert.equal(await readPageListing(id, env), true);
    t.mock.timers.setTime(row.hideAt);
    assert.equal(await readPageListing(id, env), false);
  }
});
