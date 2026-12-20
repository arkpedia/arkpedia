import { COMMIT, MAX_BYTES, REPOSITORIES, descriptor, indexKey, objectKey, publicFile, readyKey, sha256, shardFor } from './contract.mjs';

const TYPES = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', json: 'application/json; charset=utf-8', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', atlas: 'text/plain; charset=utf-8', skel: 'application/octet-stream' };
const fail = (status, text) => new Response(text, { status, headers: { 'cache-control': 'no-store', 'access-control-allow-origin': '*' } });

async function fillCache(cache, key, response) {
  const copy = response.clone();
  try { await cache.put(key, copy); }
  catch {
    // A rejected write can leave its fork unread and hold the caller's stream open.
    if (!copy.bodyUsed) void copy.body?.cancel().catch(() => {});
  }
}

export function byteRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || !match[1] && !match[2]) throw new Error('Invalid range');
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) throw new Error('Unsatisfiable range');
  return { offset: start, length: end - start + 1 };
}

export function createAssetDelivery() {
  // Share only the parsed immutable metadata. Each response owns its cache or
  // bucket stream, even when several requests arrive in a cold isolate.
  const metadata = new Map();
  const pending = new Map();
  let metadataBytes = 0;
  async function load(bucket, key, limit, expected, validate) {
    const object = await bucket.get(key);
    if (!object) return null;
    if (!Number.isSafeInteger(object.size) || object.size <= 0 || object.size > limit) throw new Error('Invalid asset index size');
    const bytes = await object.arrayBuffer();
    if (bytes.byteLength !== object.size || expected && await sha256(bytes) !== expected) throw new Error('Invalid asset index');
    const value = JSON.parse(new TextDecoder().decode(bytes));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid asset metadata');
    validate?.(value);
    // Above the in-flight limit, concurrent loads may still finish together.
    if (metadata.has(key)) return metadata.get(key).value;
    metadata.set(key, { value, bytes: bytes.byteLength });
    metadataBytes += bytes.byteLength;
    while (metadata.size > 32 || metadataBytes > 8_000_000) {
      const oldest = metadata.keys().next().value;
      metadataBytes -= metadata.get(oldest).bytes;
      metadata.delete(oldest);
    }
    return value;
  }
  async function json(bucket, key, limit, waitUntil, expected, validate) {
    if (metadata.has(key)) return metadata.get(key).value;
    const previous = pending.get(key);
    if (previous) {
      // The owner may have disconnected or exhausted its execution budget.
      // Bound the wait in this request's own context, then read independently.
      let timer;
      try {
        const expiry = new Promise(resolve => { timer = setTimeout(resolve, 2_000); });
        const value = await Promise.race([previous, expiry]);
        if (value !== undefined) return value;
      } catch (error) {
        if (error?.name !== 'AbortError') throw error;
      } finally { clearTimeout(timer); }
      if (pending.get(key) === previous) pending.delete(key);
      return load(bucket, key, limit, expected, validate);
    }
    const result = load(bucket, key, limit, expected, validate);
    if (pending.size >= 32) return result;
    pending.set(key, result);
    const release = () => { if (pending.get(key) === result) pending.delete(key); };
    // Keep the owner's metadata read alive if it loses its HTTP connection.
    const settled = result.then(release, release);
    try { waitUntil(settled); } catch { /* Followers also have a deadline. */ }
    return result;
  }
  return async (request, { bucket, cache, waitUntil = () => {} }) => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, HEAD, OPTIONS', 'access-control-allow-headers': 'Range, If-None-Match, If-Range', 'access-control-max-age': '86400' } });
    if (!['GET', 'HEAD'].includes(request.method)) return fail(405, 'Read-only assets');
    const url = new URL(request.url);
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return fail(400, 'Invalid asset path'); }
    const match = /^\/arkpedia\/([^/]+)\/([a-f0-9]{40})\/(.+)$/.exec(path);
    const ready = /^\/__ready\/([^/]+)\/([a-f0-9]{40})$/.exec(path);
    const repository = (match || ready)?.[1], revision = (match || ready)?.[2];
    if (!REPOSITORIES.has(repository) || !COMMIT.test(revision || '') || match && !publicFile(repository, match[3])) return fail(404, 'Unknown asset');
    try {
      const receipt = await json(bucket, readyKey(repository, revision), 1_000_000, waitUntil, undefined, value => {
        if (value.version !== 1 || value.repository !== repository || value.revision !== revision
          || !value.shards || typeof value.shards !== 'object' || Array.isArray(value.shards)) throw new Error('Invalid readiness receipt');
      });
      if (!receipt) return fail(503, 'This GitHub revision has not finished mirroring');
      if (ready) return new Response(request.method === 'HEAD' ? null : JSON.stringify(receipt), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=31536000, immutable', 'access-control-allow-origin': '*' } });
      const file = match[3];
      const shard = await shardFor(file);
      if (!Object.hasOwn(receipt.shards, shard)) return fail(404, 'Unknown asset');
      if (!/^[a-f0-9]{64}$/.test(receipt.shards[shard])) throw new Error('Invalid asset index digest');
      const index = await json(bucket, indexKey(repository, revision, shard), 5_000_000, waitUntil, receipt.shards[shard]);
      if (!index) throw new Error('Missing advertised asset index');
      const item = index[file];
      if (!item) return fail(404, 'Unknown asset');
      if (!descriptor(item)) throw new Error('Invalid asset descriptor');
      const headers = new Headers({
        'content-type': TYPES[file.split('.').pop()] || 'application/octet-stream',
        'content-length': String(item.bytes), 'etag': `"${item.sha}"`, 'accept-ranges': 'bytes',
        'cache-control': 'public, max-age=31536000, immutable', 'access-control-allow-origin': '*',
        'access-control-expose-headers': 'Content-Length, Content-Range, ETag, X-Arkpedia-Assets',
        'timing-allow-origin': '*', 'x-content-type-options': 'nosniff', 'x-arkpedia-assets': 'R2',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      });
      if (request.headers.get('if-none-match')?.split(',').map(tag => tag.trim()).includes(headers.get('etag'))) return new Response(null, { status: 304, headers });
      let range;
      try { range = byteRange(request.headers.get('if-range') && request.headers.get('if-range') !== headers.get('etag') ? null : request.headers.get('range'), item.bytes); }
      catch { return new Response(null, { status: 416, headers: { 'content-range': `bytes */${item.bytes}`, 'cache-control': 'no-store', 'access-control-allow-origin': '*' } }); }
      if (range) {
        headers.set('content-length', String(range.length));
        headers.set('content-range', `bytes ${range.offset}-${range.offset + range.length - 1}/${item.bytes}`);
      }
      if (request.method === 'HEAD') return new Response(null, { status: range ? 206 : 200, headers });
      url.search = ''; // Source cache-busters do not change a commit-pinned file.
      const key = new Request(url.toString());
      if (!range && cache) {
        try {
          const cached = await cache.match(key);
          if (cached?.status === 200 && cached.body && cached.headers.get('etag') === headers.get('etag')
            && cached.headers.get('content-length') === headers.get('content-length')) {
            const hit = new Response(cached.body, { headers });
            hit.headers.set('x-arkpedia-assets', 'R2-HIT');
            return hit;
          }
          if (cached?.body) void cached.body.cancel().catch(() => {});
        } catch { /* Cache API unavailable. Fetch the indexed blob directly. */ }
      }
      const object = await bucket.get(objectKey(item.sha), range ? { range } : undefined);
      if (!object || object.size !== item.bytes || object.size > MAX_BYTES) throw new Error('Missing or invalid mirrored bytes');
      const response = new Response(object.body, { status: range ? 206 : 200, headers });
      if (!range && cache) {
        try { waitUntil(fillCache(cache, key, response).catch(() => {})); }
        catch { /* A cache write cannot invalidate a verified storage response. */ }
      }
      return response;
    } catch { return fail(502, 'Mirrored asset unavailable'); }
  };
}
