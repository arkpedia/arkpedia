import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const configFor = (env: Record<string, string | undefined>) => {
  const keys = ['ARKPEDIA_CONTENT_CHANNEL', 'ARKPEDIA_WORKER', 'ARKPEDIA_DEPLOYMENT_ROLE', 'WORKERS_CI_BRANCH'];
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  try {
    for (const key of keys) { if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key]; }
    delete require.cache[require.resolve('../../next.config.js')];
    return require('../../next.config.js')('phase-test') as { env?: Record<string, string> };
  } finally {
    for (const key of keys) { if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key]; }
    delete require.cache[require.resolve('../../next.config.js')];
  }
};

test('only a Worker build counts analytics; local and other builds never load a beacon', () => {
  for (const env of [{}, { ARKPEDIA_CONTENT_CHANNEL: 'live' }, { ARKPEDIA_DEPLOYMENT_ROLE: 'production', ARKPEDIA_CONTENT_CHANNEL: 'live' }]) {
    assert.equal(configFor(env).env?.ARKPEDIA_WEB_ANALYTICS, '', JSON.stringify(env));
  }
});

test('production Workers retain their beacon independently of branch names; staging never counts', () => {
  const production = { ARKPEDIA_WORKER:'1', ARKPEDIA_DEPLOYMENT_ROLE:'production', ARKPEDIA_CONTENT_CHANNEL:'live', WORKERS_CI_BRANCH:'main' };
  assert.equal(configFor(production).env?.ARKPEDIA_WEB_ANALYTICS,'1');
  assert.equal(configFor({...production,WORKERS_CI_BRANCH:'feature/host-check'}).env?.ARKPEDIA_WEB_ANALYTICS,'1');
  assert.equal(configFor({...production,ARKPEDIA_DEPLOYMENT_ROLE:'staging'}).env?.ARKPEDIA_WEB_ANALYTICS,'');
  assert.equal(configFor({...production,ARKPEDIA_CONTENT_CHANNEL:'dev-live'}).env?.ARKPEDIA_WEB_ANALYTICS,'');
  assert.equal(configFor({WORKERS_CI_BRANCH:'cloudflare'}).env?.ARKPEDIA_WEB_ANALYTICS,'');
});
