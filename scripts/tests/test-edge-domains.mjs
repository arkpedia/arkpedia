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

test('shared Preview sends the browser to the isolated native hostname and preserves public links', () => {
  for (const method of ['GET', 'HEAD']) {
    const response = domainResponse(new Request('https://preview.arkpedia.net/music?view=library', { method }));
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('location'), 'https://arkpedia-gins.native-preview.arkpedia.net/music?view=library');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
});

test('a protocol-relative path cannot select a different Preview hostname', () => {
  const response = domainResponse(new Request('https://preview.arkpedia.net//untrusted.example/path'));
  const destination = new URL(response.headers.get('location'));
  assert.equal(destination.origin, 'https://arkpedia-gins.native-preview.arkpedia.net');
  assert.equal(destination.pathname, '//untrusted.example/path');
});

test('Preview account requests, callbacks, writes and Authorization headers do not redirect', () => {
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
