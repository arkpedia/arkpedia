import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { privateServer } from '../tools/dev-story-media.cjs';

const movie = '/__local-story/videos/';
const art = '/__local-story/illustrations/';
const key = 'act3mainss_01';
const prefix = art + key + '/' + key + '[ui]';
const frames = '0123456789';
const clips = ['01','02','03','main_13_01','SS01','TA02'];

async function fixture(t) {
  const temp = await mkdtemp(join(await realpath(tmpdir()), 'story-media-'));
  t.after(() => rm(temp, { recursive:true, force:true }));
  const roots = { video:join(temp, 'films'), art:join(temp, 'sequences'), reader:join(temp, 'lines') };
  for (const dir of Object.values(roots)) await mkdir(dir);
  const texture = join(roots.art, key, key + '[ui]');
  await mkdir(texture, { recursive:true });
  await writeFile(texture + '.json', '{}');
  await writeFile(join(texture, '0.png'), 'pixels');
  await writeFile(join(roots.reader, 'chapter.json'), '[]');
  for (const clip of [...clips, 'other']) await writeFile(join(roots.video, clip + '.mp4'), frames);
  const server = await privateServer(roots, (req, res) => res.writeHead(204).end());
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const port = server.address().port;
  const origin = 'http://127.0.0.1:' + port;
  function read(path, headers = {}, method = 'GET') {
    return new Promise((resolve, reject) => {
      request({ host:'127.0.0.1', port, path, headers, method }, response => {
        let body = '';
        response.on('data', chunk => body += chunk);
        response.on('end', () => resolve({ status:response.statusCode, headers:response.headers, body }));
      }).on('error', reject).end();
    });
  }
  return { read, origin, temp, roots, texture };
}

test('loopback media permits only exact video, sequence and optional reader paths', async t => {
  const { read, origin } = await fixture(t);
  for (const clip of clips) {
    const { headers, body, status } = await read(movie + clip + '.mp4', { origin, 'sec-fetch-site':'same-origin' });
    assert.equal(status, 200);
    assert.equal(headers['content-type'], 'video/mp4');
    assert.equal(headers['accept-ranges'], 'bytes');
    assert.equal(headers['cache-control'], 'private, no-store');
    assert.equal(headers['cross-origin-resource-policy'], 'same-origin');
    assert.equal(headers['access-control-allow-origin'], undefined);
    assert.equal(body, frames);
  }
  assert.equal((await read(prefix + '.json')).headers['content-type'], 'application/json');
  assert.equal((await read(prefix + '/0.png')).body, 'pixels');
  assert.equal((await read('/story-reader/chapter.json')).body, '[]');
  assert.equal((await read('/story/read')).status, 204);
  for (const path of [movie, movie + 'other.mp4', movie + '01.mp4?x', movie + 'ss01.mp4', movie + '../videos/01.mp4',
    movie + '%2e%2e%2fvideos%2f01.mp4', movie + '01.mp4/..', prefix + '/00.png', prefix + '/../0.png',
    prefix + '/1.png', art + key + '/act3mainss_02[ui].json', art + 'bad/bad[ui].json', '/story-reader/../chapter.json']) {
    assert.equal((await read(path)).status, 404, path);
  }
});

test('rejects hostile host, origin, cross-site, method and symlink requests even for a permitted filename', async t => {
  const { read, temp, roots, texture } = await fixture(t);
  const path = movie + '01.mp4';
  for (const headers of [{ host:'wrong.test' }, { origin:'null' }, { origin:'http://127.0.0.1:3272' },
    { origin:'https://example.com' }, { 'sec-fetch-site':'cross-site' }, { 'sec-fetch-site':'same-site' }]) {
    assert.equal((await read(path, headers)).status, 403);
  }
  for (const method of ['POST','OPTIONS','PUT']) assert.equal((await read(path, {}, method)).status, 405);
  const link = join(temp, 'alias');
  await symlink(roots.video, link);
  await assert.rejects(privateServer({ ...roots, video:link }));
  await assert.rejects(privateServer({ ...roots, video:undefined }));
  await symlink(join(roots.video, '01.mp4'), join(texture, '1.png'));
  assert.equal((await read(prefix + '/1.png')).status, 404);
  await symlink(roots.video, join(roots.art, 'act3mainss_02'));
  await writeFile(join(roots.video, 'act3mainss_02[ui].json'), 'private');
  assert.equal((await read(art + 'act3mainss_02/act3mainss_02[ui].json')).status, 404);
});

test('single video byte ranges support seeking, suffixes, HEAD and unsatisfiable requests', async t => {
  const { read } = await fixture(t);
  const path = movie + 'SS01.mp4';
  const head = await read(path, {}, 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
  assert.equal(head.headers['content-length'], '10');
  for (const [range, slice, body] of [['1-4','1-4','1234'], ['6-','6-9','6789'], ['-2','8-9','89'], ['8-99','8-9','89']]) {
    for (const method of ['GET','HEAD']) {
      const result = await read(path, { range:'bytes=' + range }, method);
      assert.equal(result.status, 206);
      assert.equal(result.body, method === 'HEAD' ? '' : body);
      assert.equal(result.headers['content-range'], 'bytes ' + slice + '/10');
      assert.equal(result.headers['content-length'], String(body.length));
    }
  }
  for (const range of ['bytes=-0','bytes=-','bytes=8-5','bytes=10-','bytes=0-1,4-5','items=2-5']) {
    const result = await read(path, { range });
    assert.equal(result.status, 416);
    assert.equal(result.headers['content-range'], 'bytes */10');
    assert.equal(result.body, '');
  }
});
