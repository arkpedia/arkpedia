import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { contentUrl } from '../../lib/content/urls';
import { pageReleaseContext } from '../../lib/assets/pageReleaseContext';
import { pinAssetUrl } from '../../lib/assets/revisions';
import { loadRelease, readPublishedPublicJson } from '../../lib/content/release';
import { releaseOf } from '../../workers/edge/edge.mjs';
import { resolveChibiModel } from '../../lib/operators/chibi';
import type { ContentRelease } from '../../lib/content/types';
import { createRequire } from 'node:module';
const { mediaRedirects } = createRequire(import.meta.url)('../build/media-redirects.cjs');

const a = 'a'.repeat(40), b = 'b'.repeat(40), c = 'c'.repeat(40);
const image = 'arkpedia-image-assets', voice = 'arkpedia-voice-japanese', chibi = 'arkpedia-sd-assets';
const maps = {
  [image]: { [b]: { version: 1 as const, baseRevision: a, overrides: { 'new art': b } } },
  [voice]: { [b]: { version: 1 as const, baseRevision: a, overrides: { 'current/new_actor': b } } },
  [chibi]: { [b]: { version: 1 as const, baseRevision: c, overrides: {} } },
};
test('page data omits exact bundled maps and keeps the release marker, pins and original API context', () => {
  const info = { release: 'e'.repeat(64), baseUrl: 'https://example.org/release', assets: { [image]: b, [voice]: b } };
  const full = { ...info, media: structuredClone(maps) };
  const page = pageReleaseContext(full, maps);
  assert.deepEqual(page, info);
  assert.equal(releaseOf(JSON.stringify({ pageProps: { __contentRelease: page } })), info.release);
  assert.deepEqual(full, { ...info, media: maps });
  assert.deepEqual(pageReleaseContext(full, {}), full, 'older build without matching asset revisions');
  assert.equal(pageReleaseContext(info, maps), info, 'release without media maps');
});

test('same revision with different folder or single-file coverage keeps the entire published map', () => {
  const models = 'arkpedia-l2d-assets';
  const art = { version: 2 as const, baseRevision: a, overrides: {}, files: { [c]: { 'material-icons': ['A #1.webp'] } } };
  const model = { version: 1 as const, baseRevision: a, overrides: { 'dorm-scenes': c, 'event-transitions': b } };
  const full = {
    release: 'e'.repeat(64), baseUrl: 'https://example.org/release', assets: { [image]: b },
    media: { ...maps, [image]: { [b]: art }, [models]: { [b]: model, [c]: model }, [chibi]: { ...maps[chibi], [c]: model } },
  };
  const bundled = {
    ...maps, [image]: { [b]: { ...art, files: {} } },
    [models]: { [b]: { ...model, overrides: { 'dorm-scenes': c } }, [c]: model },
  };
  const page = pageReleaseContext(full, bundled);
  assert.deepEqual(page.media, { [image]: { [b]: art }, [models]: { [b]: model }, [chibi]: { [c]: model } });
  assert.equal(contentUrl('/material-icons/A #1.webp', page), `https://assets.arkpedia.net/arkpedia/${image}/${c}/material-icons/A%20%231.webp`);
  const path = `https://raw.githubusercontent.com/arkpedia/${models}/${b}/event-transitions/scene.json`;
  assert.equal(contentUrl(path, page), `https://assets.arkpedia.net/arkpedia/${models}/${b}/event-transitions/scene.json`);
});

test('page images, voice templates and complete chibi URLs resolve without changing path encoding or source pins', () => {
  const release: ContentRelease = { release: 'e'.repeat(64), baseUrl: 'https://example.org/release', assets: { [image]: b, [voice]: b }, media: maps };
  assert.equal(contentUrl('/material-icons/Name #1.webp', release), `https://assets.arkpedia.net/arkpedia/${image}/${a}/material-icons/Name%20%231.webp`);
  assert.equal(contentUrl(`https://raw.githubusercontent.com/arkpedia/${voice}/main/current/char_002_amiya/{voiceIdLower}.mp3`, release), `https://assets.arkpedia.net/arkpedia/${voice}/${a}/current/char_002_amiya/{voiceIdLower}.mp3`);
  assert.equal(contentUrl(`https://raw.githubusercontent.com/arkpedia/${voice}/main/current/new_actor/talk.mp3`, release), `https://assets.arkpedia.net/arkpedia/${voice}/${b}/current/new_actor/talk.mp3`);
  for (const name of ['model.atlas', 'model.skel', 'model.png']) assert.equal(contentUrl(`https://raw.githubusercontent.com/arkpedia/${chibi}/${b}/models/operator/name/${a}/${name}`, release), `https://assets.arkpedia.net/arkpedia/${chibi}/${c}/models/operator/name/${a}/${name}`);
  assert.equal(pinAssetUrl(`https://raw.githubusercontent.com/arkpedia/${chibi}/${a}/model.skel`, maps), `https://assets.arkpedia.net/arkpedia/${chibi}/${a}/model.skel`, 'independent unmapped pins are preserved');
  const root = `https://raw.githubusercontent.com/arkpedia/${chibi}/${b}/models/operator/name/${a}`;
  const pet = resolveChibiModel({ skeleton: `${root}/model.skel`, atlas: `${root}/model.atlas`, textures: { 'model.png': `${root}/model.png` }, premultipliedAlpha: true }, url => contentUrl(url, release));
  const later: ContentRelease = { ...release, media: {} };
  assert.deepEqual(resolveChibiModel(pet, url => contentUrl(url, later)), pet, 'roaming pet keeps physical resources when navigation changes release context');
});
test('static redirects override exactly one directory, preserving independent descendant identities', () => {
  const rules = mediaRedirects(maps, { [image]: b }, { [image]: ['new art'], 'arkpedia-skin-assets': [] }, 'https://assets.arkpedia.net/arkpedia/{repository}/{revision}/{path}');
  assert.deepEqual(rules, [{ source: '/new art/:file', destination: `https://assets.arkpedia.net/arkpedia/${image}/${b}/new%20art/:file`, permanent: false }]);
  const skins = 'arkpedia-skin-assets';
  const skinRules = mediaRedirects({ [skins]: { [b]: { version: 1, baseRevision: a, overrides: { 'originals/six-star-skins': b, 'variants/avif/w1280/six-star-skins': b } } } }, { [skins]: b }, { [image]: [], [skins]: ['six-star-skins'] }, 'https://assets.arkpedia.net/arkpedia/{repository}/{revision}/{path}');
  assert.deepEqual(skinRules.map((rule: { source: string }) => rule.source), ['/skin-originals/six-star-skins/:file', '/skin-variants/avif/w1280/six-star-skins/:file']);
});
test('a picture kept at another revision than its folder is found there, in page addresses and in redirects', () => {
  const skins = 'arkpedia-skin-assets', folder = 'originals/six-star-skins';
  const names = ["Ray - Summer Flowers' #1 (EN), 100%.png", 'Młynar – α.png', ...Array.from({ length: 60 }, (_, i) => `An outfit, number ${i} (a long name).png`)];
  const map = { [skins]: { [b]: { version: 2 as const, baseRevision: a, overrides: { [folder]: c }, files: { [b]: { [folder]: names } } } } };
  const release: ContentRelease = { release: 'e'.repeat(64), baseUrl: 'https://example.org/release', assets: { [skins]: b }, media: map };
  const rules = mediaRedirects(map, { [skins]: b }, { [image]: [], [skins]: ['six-star-skins'] }, 'https://assets.arkpedia.net/arkpedia/{repository}/{revision}/{path}') as { source: string; destination: string }[];
  assert.ok(rules.every(rule => rule.source.length < 4096), 'Next refuses a longer source');
  const { getPathMatch } = createRequire(import.meta.url)('next/dist/shared/lib/router/utils/path-match');
  const follow = (path: string) => {
    for (const rule of rules) {
      const params = getPathMatch(rule.source, { removeUnnamedParams: true, strict: true })(path);
      if (params) return rule.destination.replace(':file', params.file);
    }
    return null;
  };
  for (const name of [...names, 'Another.png', `${names[0]}.png`, 'x An outfit, number 1 (a long name).png']) {
    const revision = names.includes(name) ? b : c, file = encodeURIComponent(name);
    assert.equal(contentUrl(`/skin-originals/six-star-skins/${file}`, release), `https://assets.arkpedia.net/arkpedia/${skins}/${revision}/${folder}/${file}`);
    // A browser escapes a typed address less than encodeURIComponent does.
    for (const sent of [file, encodeURI(name).replace(/#/g, '%23')]) assert.equal(follow(`/skin-originals/six-star-skins/${sent}`), `https://assets.arkpedia.net/arkpedia/${skins}/${revision}/${folder}/${sent}`, sent);
  }
});
test('release adoption loads bounded delivery metadata and retains the previous release on invalid maps', async t => {
  const previousFetch = globalThis.fetch;
  const keys = ['ARKPEDIA_CONTENT_TEST', 'ARKPEDIA_CONTENT_DISABLED', 'ARKPEDIA_EXPORT_CONTENT', 'ARKPEDIA_CONTENT_CHANNEL', 'ARKPEDIA_CONTENT_URL', 'ARKPEDIA_CONTENT_PILOT_ORIGIN'] as const;
  const previous = keys.map(key => process.env[key]);
  Object.assign(process.env, { ARKPEDIA_CONTENT_TEST: '1', ARKPEDIA_CONTENT_DISABLED: '0', ARKPEDIA_EXPORT_CONTENT: '0', ARKPEDIA_CONTENT_CHANNEL: 'live' });
  delete process.env.ARKPEDIA_CONTENT_URL; delete process.env.ARKPEDIA_CONTENT_PILOT_ORIGIN;
  t.after(() => {
    globalThis.fetch = previousFetch;
    keys.forEach((key, index) => { if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index]; });
  });
  let id = 'e'.repeat(64), invalid = false;
  const publicFile = 'editorial-record-text.json';
  const original = JSON.stringify([{ english: 'Published editorial copy' }]);
  let editorial = original;
  const files = { [publicFile]: { path: `public/${publicFile}`, bytes: Buffer.byteLength(original), sha256: createHash('sha256').update(original).digest('hex') } };
  globalThis.fetch = async input => {
    const url = String(input);
    const manifest = JSON.stringify({ schema: 2, release: id, assets: { [image]: b, 'arkpedia-skin-assets': a }, pages: {}, files });
    if (url.endsWith('/live/current.json')) return new Response(JSON.stringify({ schema: 2, release: id, revision: b, manifestSha256: createHash('sha256').update(manifest).digest('hex') }));
    if (url.endsWith('/release/manifest.json')) return new Response(manifest);
    if (url.endsWith(`/release/public/${publicFile}`)) return new Response(editorial);
    if (url.endsWith(`/__ready/arkpedia-data/${b}`)) return new Response(JSON.stringify({ version: 1, repository: 'arkpedia-data', revision: b, media: invalid ? { private: {} } : maps }));
    throw Error(`Unexpected fixture request: ${url}`);
  };
  const loaded = await loadRelease();
  assert.deepEqual(loaded?.context.media, maps);
  assert.ok(loaded);
  assert.deepEqual(loaded.pageContext, loaded.context);
  assert.equal((await loadRelease())?.pageContext, loaded.pageContext, 'cached until the release changes');
  assert.deepEqual(await readPublishedPublicJson(loaded, publicFile, 1024), JSON.parse(original));
  assert.equal(await readPublishedPublicJson(loaded, 'missing.json', 1024), null);
  assert.equal(await readPublishedPublicJson(loaded, publicFile, 1), null);
  editorial = original.replace('Published', 'Untrusted');
  await assert.rejects(() => readPublishedPublicJson(loaded, publicFile, 1024), /checksum mismatch/);
  id = 'f'.repeat(64); invalid = true;
  const retained = await loadRelease();
  assert.equal(retained?.context.release, 'e'.repeat(64));
  assert.equal(retained?.pageContext, loaded.pageContext, 'invalid maps preserve the prior page context');
});
