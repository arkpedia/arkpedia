import test from 'node:test';
import assert from 'node:assert/strict';
import { domainResponse } from '../../workers/edge/domains.mjs';

test('canonical account routes reach the production service; apex preserves the canonical redirect', async () => {
  for (const path of ['/api/auth/sign-in/social', '/api/auth/callback/google', '/api/cloud-account', '/api/account-profile', '/api/%61uth/get-session']) {
    assert.equal(domainResponse(new Request(`https://www.arkpedia.net${path}`)), null);
    const response = await domainResponse(new Request(`https://arkpedia.net${path}`));
    assert.equal(response.status, 308);
    assert.equal(response.headers.get('location'), `https://www.arkpedia.net${path}`);
  }
});

test('apex redirects to canonical www preserving path and query', async () => {
  const response = await domainResponse(new Request('https://arkpedia.net/story?chapter=1'));
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('location'), 'https://www.arkpedia.net/story?chapter=1');
});

test('production and pilot continue through the existing service-bound front cache', async () => {
  for (const host of ['www.arkpedia.net', 'arkpedia-cf.mocchibird.com', 'other.example']) {
    assert.equal(domainResponse(new Request(`https://${host}/`)), null);
  }
});

test('retired preview host is not dispatched by the domain handler', () => {
  assert.equal(domainResponse(new Request('https://preview.arkpedia.net/music')), null);
});
