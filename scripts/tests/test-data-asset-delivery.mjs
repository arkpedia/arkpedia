import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { indexKey, objectKey, readyKey, shardFor } from '../../workers/assets/contract.mjs';
import { createDataDelivery } from '../../workers/assets/data-worker.mjs';

const repository = 'arkpedia-data', revision = 'a'.repeat(40);
const file = 'release/public/stage-detail/1-7.json';
const url = `https://assets.arkpedia.net/arkpedia/${repository}/${revision}/${file}`;
const body = Buffer.from('{"stage":"1-7"}');
const sha = createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex');
const etag = `"${sha}"`;
const request = (headers = {}, method = 'GET') => new Request(url, { headers, method });

async function fixture(indexBytes = 468_504) {
  const shard = await shardFor(file);
  const index = Buffer.from(JSON.stringify({ [file]: { sha, bytes: body.length } }).padEnd(indexBytes));
  const ready = Buffer.from(JSON.stringify({ version: 1, repository, revision, files: 1, bytes: body.length,
    shards: { [shard]: createHash('sha256').update(index).digest('hex') } }));
  const keys = { ready: readyKey(repository, revision), index: indexKey(repository, revision, shard), blob: objectKey(sha) };
  const objects = new Map([[keys.ready, ready], [keys.index, index], [keys.blob, body]]);
  const reads = [], pending = [];
  const bucket = { async get(key, options) {
    reads.push(key);
    await new Promise(resolve => setImmediate(resolve));
    const bytes = objects.get(key);
    if (!bytes) return null;
    const range = options?.range;
    return { size: bytes.length, arrayBuffer: async () => bytes,
      body: new Response(range ? bytes.subarray(range.offset, range.offset + range.length) : bytes).body };
  } };
  const cache = { match: () => new Response(body, { headers: { 'content-length': String(body.length), etag } }) };
  return { bucket, cache, keys, objects, reads, pending, waitUntil: promise => pending.push(promise) };
}

for (const count of [20, 40]) test(`${count} simultaneous hits share only verified metadata and keep the 468,504-byte index warm`, async () => {
  const f = await fixture(), serve = createDataDelivery();
  const burst = await Promise.all(Array.from({ length: count }, () => serve(request(), f)));
  assert.equal(new Set(burst.map(response => response.body)).size, count);
  await burst[0].body.cancel();
  for (const response of burst.slice(1)) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-arkpedia-assets'), 'R2-HIT');
    assert.equal(await response.text(), body.toString());
  }
  assert.deepEqual(f.reads, [f.keys.ready, f.keys.index]);
  f.reads.length = 0;
  for (let i = 0; i < 3; i++) assert.equal(await (await serve(request(), f)).text(), body.toString());
  assert.deepEqual(f.reads, []);
});

test('the index byte bound and entry bound still evict old metadata', async () => {
  for (const [size, count] of [[4_000_000, 2], [512, 17]]) {
    const f = await fixture(size), serve = createDataDelivery();
    for (let i = 0; i < count; i++) {
      const pin = i.toString(16).padStart(40, '0');
      f.objects.set(readyKey(repository, pin), Buffer.from(f.objects.get(f.keys.ready).toString().replace(revision, pin)));
      f.objects.set(f.keys.index.replace(revision, pin), f.objects.get(f.keys.index));
      assert.equal((await serve(new Request(url.replace(revision, pin), { method: 'HEAD' }), f)).status, 200);
    }
    f.reads.length = 0;
    const first = '0'.repeat(40);
    assert.equal((await serve(new Request(url.replace(revision, first), { method: 'HEAD' }), f)).status, 200);
    assert.deepEqual(f.reads, [f.keys.ready.replace(revision, first), f.keys.index.replace(revision, first)]);
  }
});

test('cache faults and unusable cache entries fall through to separate verified storage streams', async () => {
  const fail = () => { throw Error('Cache unavailable'); };
  for (const cache of [
    { match: fail, put: fail },
    { match: async () => fail(), put: async () => fail() },
    { match: () => new Response('error', { status: 502 }), put: (_, copy) => copy.arrayBuffer() },
    { match: () => new Response('wrong', { headers: { etag: '"stale"' } }), put: (_, copy) => copy.arrayBuffer() },
  ]) {
    const f = await fixture(), serve = createDataDelivery();
    const responses = await Promise.all(Array.from({ length: 4 }, () => serve(request(), { ...f, cache })));
    await responses[0].body.cancel();
    for (const response of responses.slice(1)) {
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-arkpedia-assets'), 'R2');
      assert.equal(response.headers.get('etag'), etag);
      assert.equal(await response.text(), body.toString());
    }
    await Promise.all(f.pending);
    assert.deepEqual(f.reads, [f.keys.ready, f.keys.index, ...Array(4).fill(f.keys.blob)]);
  }
});

test('missing receipts and poisoned indexes cannot use a cache hit, and next requests can recover', async () => {
  for (const [part, invalid, status] of [['ready', null, 503], ['ready', Buffer.from('{}'), 502], ['index', null, 502], ['index', Buffer.from('{}'), 502]]) {
    const f = await fixture(), serve = createDataDelivery();
    const key = f.keys[part], valid = f.objects.get(key);
    f.objects.set(key, invalid);
    let matches = 0;
    const cache = { match: () => { matches++; return f.cache.match(); } };
    const results = await Promise.all(Array.from({ length: 20 }, () => serve(request(), { ...f, cache })));
    for (const result of results) {
      assert.equal(result.status, status);
      assert.equal(result.headers.get('cache-control'), 'no-store');
    }
    assert.equal(matches, 0);
    // Shard digests finish asynchronously. A late arrival must recheck a
    // missing index immediately, even while earlier callers handle the error.
    assert.equal(f.reads.filter(read => read === f.keys.ready).length, 1);
    assert.ok(f.reads.includes(key));
    assert.ok(!f.reads.includes(f.keys.blob));
    f.objects.set(key, valid);
    assert.equal((await serve(request(), { ...f, cache })).status, 200);
    assert.equal(matches, 1);
  }
});

test('invalid readiness is never served immutable or retained after a correction in the same isolate', async () => {
  const readiness = `https://assets.arkpedia.net/__ready/${repository}/${revision}`;
  const shard = await shardFor(file);
  const image = { repository: 'arkpedia-image-assets', revision: 'b'.repeat(40) };
  const f = await fixture(512), valid = f.objects.get(f.keys.ready), ready = JSON.parse(valid);
  for (const invalid of [
    { shards: { [shard]: 'bad' } }, { shards: {} }, { shards: { bad: ready.shards[shard] } },
    { files: 2, shards: { ...ready.shards, ['1'.repeat(64)]: 'bad' } },
    { files: 0 }, { bytes: undefined }, { bytes: 0 }, { references: [image, image] },
    { references: [image], media: { [image.repository]: { [image.revision]: { version: 1, overrides: {} } } } },
  ]) {
    const serve = createDataDelivery();
    f.reads.length = 0;
    f.objects.set(f.keys.ready, Buffer.from(JSON.stringify({ ...ready, ...invalid })));
    for (const input of [request(), new Request(readiness), new Request(readiness, { method: 'HEAD' })]) {
      const response = await serve(input, f);
      assert.equal(response.status, 502);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    assert.deepEqual(f.reads, [f.keys.ready, f.keys.ready, f.keys.ready]);
    f.objects.set(f.keys.ready, valid);
    assert.equal(await (await serve(request(), f)).text(), body.toString());
    const recovered = await serve(new Request(readiness), f);
    assert.equal(recovered.status, 200);
    assert.match(recovered.headers.get('cache-control'), /immutable/);
    assert.deepEqual(await recovered.json(), ready);
    assert.deepEqual(f.reads.slice(3), [f.keys.ready, f.keys.index]);
  }
});

test('an aborted or stalled metadata owner cannot hold later requests open', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const stall of [false, true]) {
    const f = await fixture(), serve = createDataDelivery();
    const started = Promise.withResolvers(), interrupted = Promise.withResolvers();
    const controller = new AbortController();
    const owner = serve(new Request(url, { signal: controller.signal }), {
      ...f,
      bucket: { get: async key => {
        const entry = await f.bucket.get(key);
        return { ...entry, arrayBuffer: () => {
          started.resolve();
          return interrupted.promise;
        } };
      } },
    });
    await started.promise;
    assert.equal(f.pending.length, 1, 'owner registered its metadata work with waitUntil');
    const follower = serve(request(), f);
    controller.abort();
    if (stall) t.mock.timers.tick(2_001);
    else interrupted.reject(controller.signal.reason);
    assert.equal(await (await follower).text(), body.toString());
    assert.deepEqual(f.reads, [f.keys.ready, f.keys.ready, f.keys.index]);
    if (stall) interrupted.reject(controller.signal.reason);
    assert.equal((await owner).status, 502);
    await Promise.all(f.pending);
    f.reads.length = 0;
    assert.equal(await (await serve(request(), f)).text(), body.toString());
    assert.deepEqual(f.reads, []);
  }
});

test('an invalid cache hit releases its unused body', async () => {
  const f = await fixture();
  let cancelled = false;
  f.cache = { match: () => new Response(new ReadableStream({ cancel() { cancelled = true; } })), put: (_, response) => response.arrayBuffer() };
  assert.equal(await (await createDataDelivery()(request(), f)).text(), body.toString());
  await Promise.all(f.pending);
  assert.equal(cancelled, true);
});

test('HEAD, 304, range and storage failure remain independent of cache availability', async () => {
  const f = await fixture(), serve = createDataDelivery();
  f.cache = { match: async () => { throw Error('Cache unavailable'); } };
  assert.equal((await serve(request({}, 'HEAD'), f)).status, 200);
  assert.equal((await serve(request({ 'if-none-match': etag }), f)).status, 304);
  const range = await serve(request({ range: 'bytes=2-6' }), f);
  assert.equal(range.status, 206);
  assert.equal(await range.text(), body.subarray(2, 7).toString());
  f.objects.delete(f.keys.blob);
  const missing = await serve(request(), f);
  assert.equal(missing.status, 502);
  assert.equal(missing.headers.get('cache-control'), 'no-store');
});
