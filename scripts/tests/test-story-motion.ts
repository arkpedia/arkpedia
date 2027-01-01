import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import pin from '../../config/story-motion.json';
import { STORY_REVISION } from '../../lib/story/storyRelease';
import { approvedStoryMotion } from '../../lib/story/storyMotionApproval';
import { storyFilms, storyIllustrations, storyMotion, storyMotionPackage, type StoryMotionInventory } from '../../lib/story/storyMotion';
import manifest from '../../lib/story/storyMotionManifest.json';

const payload = 'test media';
const envelope = JSON.stringify([btoa(payload)]);
const entry = { bytes:payload.length, sha256:createHash('sha256').update(payload).digest('hex') };
const film = { ...entry, codec:'h264' as const };
const scene = { document:entry, textures:[entry, entry] };
const revision = 'a'.repeat(40);
const staged = {
  version:1 as const, storyRevision:STORY_REVISION,
  films:{ ss01:film }, illustrations:{ act3mainss_01:scene },
};
const inventory:StoryMotionInventory = { ...staged, repository:'arkpedia-image-assets', assetRevision:revision };
const signal = new AbortController().signal;

test('the app package covers six films and all six complete illustration sets', () => {
  const active = storyMotion;
  assert(active);
  assert.deepEqual(Object.keys(pin).sort(), ['repository','revision']);
  assert.equal(pin.repository, 'arkpedia-image-assets');
  assert.match(pin.revision ?? '', /^[a-f0-9]{40}$/);
  assert.equal(approvedStoryMotion?.repository, pin.repository);
  assert.equal(approvedStoryMotion?.assetRevision, pin.revision);
  assert.deepEqual(Object.keys(manifest).sort(), ['films','illustrations','storyRevision','version']);
  assert.equal(manifest.storyRevision, STORY_REVISION);
  assert.deepEqual(Object.keys(manifest.films).sort(), Object.keys(storyFilms).sort());
  assert.deepEqual(Object.keys(manifest.illustrations).sort(), [...storyIllustrations].sort());
  for (const id of Object.keys(storyFilms) as (keyof typeof storyFilms)[]) {
    assert.equal(active.film(id)?.codec,'h264');
  }
  assert.deepEqual(storyIllustrations.map(id => active.illustration(id)?.count), [21,43,25,21,41,5]);
});

test('unapproved review candidates, revisions, keys or paths cannot select media', () => {
  assert.equal(storyMotionPackage(null), undefined);
  assert.equal(storyMotionPackage(staged as StoryMotionInventory), undefined);
  for (const patch of [{ repository:'arkpedia-image-assets' }, { assetRevision:revision },
    { repository:undefined, assetRevision:undefined }, { repository:'arkpedia-image-assets', assetRevision:null },
    { films:{ ss01:{ ...film, sha256:'../' + entry.sha256 } } }, { root:'/other' }]) {
    assert.equal(storyMotionPackage({ ...staged, ...patch } as unknown as StoryMotionInventory), undefined);
  }
  for (const patch of [
    { version:2 }, { storyRevision:'b'.repeat(40) }, { repository:'arkpedia-skin-assets' },
    { assetRevision:null }, { assetRevision:'main' }, { assetRevision:revision + '/file' },
    { url:'https://invalid.test' }, { films:{ '01.mp4':film } }, { films:{ constructor:film } },
    { films:{ ss01:{ ...film, path:'other' } } }, { films:{ ss01:{ ...film, codec:'other' } } },
    { films:{ ss01:{ ...film, sha256:'f'.repeat(63) } } },
    ...[0, -1, 1.5, 32_000_001].map(bytes => ({ films:{ ss01:{ ...film, bytes } } })),
    { illustrations:{ act3mainss_01:{ ...scene, document:{ ...entry, bytes:4_000_001 } } } },
    { illustrations:{ act3mainss_01:{ ...scene, textures:[] } } },
    { illustrations:{ act3mainss_01:{ ...scene, textures:Array(101).fill(entry) } } },
    { illustrations:{ act3mainss_01:{ ...scene, textures:[{ ...entry, bytes:16_000_001 }] } } },
    { illustrations:{ act3mainss_01:{ ...scene, textures:Array(2).fill({ ...entry, bytes:15_000_000 }) } } },
    { illustrations:{ act3mainss_01:{ ...scene, textures:[{ ...entry, url:'data:other' }] } } },
    { illustrations:{ '../other':scene } },
  ]) assert.equal(storyMotionPackage({ ...inventory, ...patch } as StoryMotionInventory), undefined);
});

test('partial inventory leaves missing and unknown films and illustrations unavailable', () => {
  const available = storyMotionPackage(inventory)!;
  assert.equal(available.film('ss01')?.codec, 'h264');
  assert.equal(available.film('02'), undefined);
  assert.equal(available.film('constructor' as '02'), undefined);
  assert.equal(available.illustration('act4mainss_01'), undefined);
  assert.equal(available.illustration('act3mainss_01')?.count, 2);
  for (const index of [-1, 0.1, 2]) assert.throws(() => available.illustration('act3mainss_01')!.texture(index, signal));
});

test('the external release path uses only fixed, revision-pinned filenames and never carries credentials', async t => {
  const available = storyMotionPackage({
    ...inventory, films:Object.fromEntries(Object.keys(storyFilms).map(key => [key, film])),
    illustrations:Object.fromEntries(storyIllustrations.map(key => [key, scene])),
  })!;
  const calls:string[] = [];
  t.mock.method(globalThis, 'fetch', async (url:string, init:RequestInit) => {
    calls.push(url);
    assert.equal(init.redirect, 'error');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.cache, 'default');
    assert.equal(init.mode, 'cors');
    const mime = url.endsWith('.json') ? 'application/json; charset=utf-8' : 'image/png';
    return new Response(url.endsWith('.mp4.json') ? envelope : payload, { headers:{ 'Content-Type':mime } });
  });
  const root = 'https://assets.arkpedia.net/arkpedia/arkpedia-image-assets/' + revision + '/story-motion/';
  assert.deepEqual(calls, []);
  for (const key of Object.keys(storyFilms) as (keyof typeof storyFilms)[]) {
    const file = await available.film(key)!.load(signal);
    assert.equal(file.type, 'video/mp4');
    assert.equal(file.name, storyFilms[key]);
    assert.equal(await file.text(), payload);
    assert.equal(calls.at(-1), root + 'videos/' + storyFilms[key] + '.json');
  }
  for (const key of storyIllustrations) {
    const files = available.illustration(key)!;
    const prefix = root + 'illustrations/' + key + '/' + key + '%5Bui%5D';
    assert.equal((await files.document(signal)).name, key + '[ui].json');
    assert.equal(calls.at(-1), prefix + '.json');
    assert.equal((await files.texture(1, signal)).name, '1.png');
    assert.equal(calls.at(-1), prefix + '/1.png');
  }
  assert.equal(calls.length, 18);
});

test('a film streams in 48 KiB blocks independently of network chunk boundaries', async t => {
  const size = 48 * 1024;
  const queue:Response[] = [];
  t.mock.method(globalThis, 'fetch', async () => queue.shift());
  for (const length of [1, size-1, size, size+1, 2*size+2]) {
    const raw = Buffer.alloc(length);
    for (let i=0; i<length; i++) raw[i] = i % 251;
    const bytes = { ...film, bytes:length, sha256:createHash('sha256').update(raw).digest('hex') };
    const movie = storyMotionPackage({ ...inventory, films:{ ss01:bytes } })!.film('ss01')!;
    const blocks:string[] = [];
    for (let i=0; i<length; i+=size) blocks.push(raw.subarray(i, i+size).toString('base64'));
    const encoded = Buffer.from(JSON.stringify(blocks));
    for (const split of [false,true]) {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          if (split) {
            let i = 0;
            for (const step of [1,1,1,65534,1,1,1,1,1,4,12,32765]) {
              controller.enqueue(encoded.subarray(i,i+step));
              i += step;
              if (i >= encoded.length) break;
            }
            if (i < encoded.length) controller.enqueue(encoded.subarray(i));
          } else controller.enqueue(encoded);
          controller.close();
        },
      });
      queue.push(new Response(body, { headers:{ 'Content-Type':'application/json' } }));
      const decoded = await movie.load(signal);
      assert.deepEqual(Buffer.from(await decoded.arrayBuffer()),raw);
    }
  }
});

test('short, excessive, redirected, corrupt, partial or mislabeled responses never reach a decoder', async t => {
  const movie = storyMotionPackage(inventory)!.film('ss01')!;
  const headers = { 'content-type':'application/json' };
  const redirected = new Response(envelope, { headers });
  Object.defineProperty(redirected, 'redirected', { value:true });
  const responses = [
    ...['', envelope + '\n', envelope.slice(0,-1), envelope.slice(1), envelope.replace('[','{'),
      envelope.replace('Q==','R=='), envelope.replace('Q==','Q= '), envelope.replace('Q==','QAA'),
      JSON.stringify([btoa(payload.toUpperCase())]), JSON.stringify([btoa(payload.slice(0,-1))]),
      JSON.stringify([btoa(payload.slice(0,3)),btoa(payload.slice(3))])].map(body => new Response(body, { headers })),
    redirected, new Response(envelope, { status:206, headers }), new Response(envelope, { status:404, headers }),
    new Response(envelope, { headers:{ 'content-type':'video/mp4' } }),
  ];
  let pending:Response;
  const attempts:(RequestCache | undefined)[] = [];
  t.mock.method(globalThis, 'fetch', async (_url:string, init:RequestInit) => {
    attempts.push(init.cache);
    return pending.redirected ? pending : pending.clone();
  });
  for (const response of responses) {
    pending = response;
    await assert.rejects(movie.load(signal));
    assert.deepEqual(attempts.splice(0), response.status === 200 && !response.redirected ? ['default','reload'] : ['default']);
  }
  await assert.rejects(movie.load(AbortSignal.abort()));
  assert.deepEqual(attempts, []);
});

test('a corrupt cached film or texture gets one fresh integrity check at the same URL', async t => {
  const available = storyMotionPackage(inventory)!;
  const requests:string[] = [];
  t.mock.method(globalThis, 'fetch', async (url:string, init:RequestInit) => {
    requests.push(url);
    assert.equal(init.cache, requests.length % 2 ? 'default' : 'reload');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    const text = init.cache === 'reload' ? payload : payload.toUpperCase();
    const png = url.endsWith('.png');
    return new Response(png ? text : JSON.stringify([btoa(text)]), {
      headers:{ 'Content-Type':png ? 'image/png' : 'application/json' },
    });
  });
  const progress:number[] = [];
  assert.equal(await (await available.film('ss01')!.load(signal, value => progress.push(value))).text(), payload);
  assert.deepEqual(progress, [0,99,0,99,100]);
  assert.equal(await (await available.illustration('act3mainss_01')!.texture(1,signal)).text(), payload);
  assert.equal(requests.length,4);
  assert.equal(requests[0],requests[1]);
  assert.equal(requests[2],requests[3]);
});

test('progress can exceed 90 seconds, but a stalled film aborts without another transfer', async t => {
  t.mock.timers.enable({ apis:['setTimeout'] });
  const block = Buffer.alloc(48 * 1024,23);
  const bytes = Buffer.concat([block,block,block]);
  const movie = storyMotionPackage({ ...inventory, films:{ ss01:{ ...film, bytes:bytes.length,
    sha256:createHash('sha256').update(bytes).digest('hex') } } })!.film('ss01')!;
  const encoded = JSON.stringify(Array(3).fill(block.toString('base64')));
  const flush = () => new Promise(resolve => setImmediate(resolve));
  let writer:ReadableStreamDefaultController<Uint8Array>;
  const fetch = t.mock.method(globalThis, 'fetch', async (_url:string, init:RequestInit) => new Response(new ReadableStream({
    start(sink) {
      writer = sink;
      init.signal!.addEventListener('abort', () => sink.error(init.signal!.reason), { once:true });
    },
  }), { headers:{ 'content-type':'application/json' } }));
  const progress:number[] = [];
  const loading = movie.load(signal, value => progress.push(value));
  await flush();
  for (let i = 0; i < 3; i++) {
    t.mock.timers.tick(60_000);
    writer!.enqueue(Buffer.from(encoded.slice(i*65539, i === 2 ? undefined : (i+1)*65539)));
    await flush();
  }
  assert.deepEqual(progress, [0,33,66,99]);
  writer!.close();
  assert.equal((await loading).size,bytes.length);
  assert.equal(progress.at(-1),100);
  const stalled = assert.rejects(movie.load(signal), { name:'AbortError' });
  await flush();
  writer!.enqueue(Buffer.from(encoded.slice(0,65539)));
  await flush();
  t.mock.timers.tick(90_000);
  await stalled;
  assert.equal(fetch.mock.callCount(),2);
});

test('a cancelled request cannot expose a partially received movie', async t => {
  const controller = new AbortController();
  const movie = storyMotionPackage(inventory)!.film('ss01')!;
  t.mock.method(globalThis, 'fetch', async (_url:string, init:RequestInit) => {
    assert(init.signal);
    const stream = new ReadableStream<Uint8Array>({
      start(sink) {
        sink.enqueue(Buffer.from(envelope.slice(0,3)));
        init.signal!.addEventListener('abort', () => sink.error(init.signal!.reason), { once:true });
        controller.abort();
      },
    });
    return new Response(stream, { headers:{ 'content-type':'application/json' } });
  });
  await assert.rejects(movie.load(controller.signal), { name:'AbortError' });
});
