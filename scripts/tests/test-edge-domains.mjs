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

test('shared Preview serves pages and account flows on its own origin through the isolated binding', async () => {
  const requests = [
    new Request('https://preview.arkpedia.net/music?view=library'),
    new Request('https://preview.arkpedia.net/build-info.json?identity=fixture'),
    new Request('https://preview.arkpedia.net/api/auth/sign-in/social', { method: 'POST', body: 'fixture' }),
    new Request('https://preview.arkpedia.net/api/auth/callback/google?code=fixture', { headers: { cookie: 'state=fixture' } }),
  ];
  for (const request of requests) {
    const response = new Response('preview');
    assert.equal(await domainResponse(request, { fetch: async incoming => {
      assert.equal(incoming, request);
      return response;
    } }), response);
  }
  assert.equal(domainResponse(new Request('https://www.arkpedia.net/'), { fetch: () => assert.fail('production reached Preview') }), null);
});

test('Preview fails closed if the isolated binding is unavailable', () => {
  for (const [path, init] of [
    ['/api/auth/callback/google?code=fixture', {}],
    ['/api/%61uth/get-session', {}],
    ['/api/community/friends', {}],
    ['/account', {}],
    ['/account/import', {}],
    ['/music', { method: 'POST', body: 'fixture' }],
    ['/music', { headers: { authorization: 'Bearer fixture' } }],
  ]) {
    const response = domainResponse(new Request(`https://preview.arkpedia.net${path}`, init));
    assert.equal(response.status, 503);
    assert.equal(response.headers.has('location'), false);
    assert.equal(response.headers.has('set-cookie'), false);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
});
