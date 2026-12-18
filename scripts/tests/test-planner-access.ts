import test from 'node:test';
import assert from 'node:assert/strict';
import type { D1Database } from '@cloudflare/workers-types';
import { plannerAccess } from '../../lib/page-visibility/plannerAccess';
import { sitemapRoutes } from '../../lib/seo/sitemap';

const live = { ARKPEDIA_DEPLOYMENT_ROLE: 'production' };
const tools = ['is', 'endfield-operator-build'] as const;

test('a missing or unavailable production listing never opens either planner', async () => {
  const broken = { prepare: () => { throw Error('offline'); } } as unknown as D1Database;
  for (const id of tools) {
    assert.equal(await plannerAccess(id, live), 'closed');
    assert.equal(await plannerAccess(id, { ...live, ARKPEDIA_ACCOUNTS_DB: broken }), 'closed');
    assert.equal(await plannerAccess(id, { ...live, ARKPEDIA_APP_REVIEW_KEY: 'test' }), 'closed');
    assert.equal(await plannerAccess(id, { ARKPEDIA_DEPLOYMENT_ROLE: 'staging' }), 'closed');
    assert.equal(await plannerAccess(id, { ARKPEDIA_DEPLOYMENT_ROLE: 'staging', ARKPEDIA_APP_REVIEW_KEY: 'test' }), 'review');
  }
});

test('direct planner access and sitemap entries follow independent listings', async () => {
  for (const id of tools) {
    const row = { id, mode: 'listed', showAt: null, hideAt: null, revision: 1 };
    const db = { prepare: () => ({ all: async () => ({ results: [row] }) }) } as unknown as D1Database;
    const env = { ...live, ARKPEDIA_ACCOUNTS_DB: db };
    const sitemap = sitemapRoutes(null, [id]);
    for (const tool of tools) {
      assert.equal(await plannerAccess(tool, env), tool === id ? 'public' : 'closed');
      assert.equal(sitemap.includes(tool === 'is' ? '/game-modes/is' : '/endfield/operator-build'), tool === id);
    }
    row.mode = 'unlisted';
    assert.equal(await plannerAccess(id, env), 'closed');
  }
});
