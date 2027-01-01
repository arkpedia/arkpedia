import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { contentUrl } from '../../lib/content/urls';
import { ContentArtworkContext, useContentUrl } from '../../lib/content/context';
import files from '../../lib/story/storyMediaFiles.json';
import { storyArtwork, LOCAL_STORY, STORY_REVISION, STORY_ROOT, storyReaderUrl, storyReleaseUrl, supplementedReader } from '../../lib/story/storyRelease';
import { withAnchorContinuation, withAnchorNpc } from '../../lib/story/storySupplement';
import type { StoryLine, StoryStats } from '../../lib/story/nativeStory';
import type { NpcEntry } from '../../lib/story/npcArchive';
import supplement from '../../config/story-supplement.json';
import { packagedStory, storyCatalogueMap } from '../../lib/story/storyCatalogue';
import { decodeTerraGeometry } from '../../lib/story/terraGeometry';

test('the immutable package serves only the missing chapter and seven native parts from the verified supplement', {
  skip: !supplementedReader,
}, () => {
  const load = (file: string) => {
    const url = storyReaderUrl(file);
    assert.equal(url, '/story-reader-supplement/' + supplement.revision + '/' + file + '.json');
    return JSON.parse(readFileSync(join('public', url), 'utf8'));
  };
  const stats: StoryStats = load('sandbox_2');
  assert.equal(stats.title, 'Relaunch Anchor');
  const parts = ['entry', 'ending_1', 'ending_2', 'ending_3', 'ending_4', 'xb2smy', 'xb2amy'];
  assert.deepEqual(stats.sections.map(s => s.path), parts.map(part => 'obt/sandboxperm/sandbox_2/sandbox_2_' + part));
  const rows: StoryLine[] = stats.sections.flatMap(({ index }) => load('sandbox_2/' + index));
  assert.deepEqual([rows.length, rows.filter(row => row.person).length, stats.cast.length], [286, 172, 30]);
  for (const key of ['sandbox_2/7', 'sandbox_2/00', 'sandbox_20', 'sandbox_1', 'main_17', 'people', 'npcs']) {
    assert.equal(storyReaderUrl(key), STORY_ROOT + 'story-reader/' + key + '.json');
  }
  const prior = { ...stats, title: 'Chapter 17' };
  assert.deepEqual(withAnchorContinuation(prior, 'main_17').next, { chapter: 'sandbox_2', part: 0 });
  assert.equal(withAnchorContinuation(prior, 'main_16'), prior);
  const different = { ...prior, revision: '0'.repeat(40) };
  assert.equal(withAnchorContinuation(different, 'main_17'), different);
  const authored = { ...prior, next: { chapter: 'main_18', part: 1 } };
  assert.equal(withAnchorContinuation(authored, 'main_17'), authored);
});

test('the pinned NPC update preserves prior visits and is safe to apply twice', { skip: !supplementedReader }, () => {
  const stormeye: NpcEntry = {
    id: 'npc_Stormeye', name: 'Stormeye', icon: '', art: [], lines: 78,
    peopleId: 'main_15_Stormeye', speakerIds: ['main_15_Stormeye'],
    journeys: ['main_15', 'act17d0', 'story_mantic_set_1'].map(chapter =>
      ({ chapter, title: chapter, category: 'main', lines: 26, firstPart: 0, firstLine: 0 })),
  };
  const updated = withAnchorNpc(stormeye);
  assert.equal(updated.lines, 84);
  assert.deepEqual(updated.journeys.map(entry => entry.chapter), ['main_15', 'act17d0', 'sandbox_2', 'story_mantic_set_1']);
  assert.deepEqual(updated.speakerIds, ['main_15_Stormeye', 'sandbox_2_Stormeye']);
  assert.equal(withAnchorNpc(updated), updated);
  const changed = { ...stormeye, lines: 79 };
  assert.equal(withAnchorNpc(changed), changed);
  assert.equal(stormeye.journeys.length, 3);
});

test('Story package URLs survive shared page pinning and encode filenames once', () => {
  const portrait = '/story-map/portraits/avg_npc_243.webp';
  const sprite = storyReleaseUrl('story-map/sprites/avg_npc_2046_1$1.png');
  assert.match(STORY_ROOT, /^https:\/\/assets\.arkpedia\.net\/arkpedia\/arkpedia-image-assets\/[0-9a-f]{40}\/$/);
  assert.equal(sprite, STORY_ROOT + 'story-map/sprites/avg_npc_2046_1%241.png');
  if (!LOCAL_STORY) assert.equal(storyArtwork(sprite), sprite);
  if (!LOCAL_STORY) {
    assert.equal(storyArtwork(portrait), STORY_ROOT + portrait.slice(1));
    assert.equal(storyReaderUrl('manga/example/8'), STORY_ROOT + 'story-reader/manga/example/8.json');
  }
  assert.throws(() => storyReleaseUrl('story-reader/%2e%2e/wrong'));
  assert.throws(() => storyReleaseUrl('story-reader/example%2Fwrong'));
});

test('only the exact reused Story covers and marks retain their prior storage revisions', () => {
  const names = new Set<string>();
  for (const [revision, folders] of Object.entries(files)) {
    for (const [folder, rows] of Object.entries(folders)) {
      assert.ok(folder === 'story-map' || folder === 'story-marks');
      for (const name of rows) {
        const path: string = folder + '/' + name;
        names.add(path);
        const url: string = STORY_ROOT.replace(STORY_REVISION, revision) + path;
        assert.equal(storyReleaseUrl(path), url);
        if (!LOCAL_STORY) {
          assert.equal(storyArtwork('/' + path), url);
          assert.equal(storyArtwork(url), url);
        }
      }
    }
  }
  assert.equal(names.size, 248);
  for (const path of ['story-map/terra.webp', 'story-map/terra-small.webp', 'story-map/terra-local.webp',
    'story-map/episodes/other.webp', 'story-marks/new.webp']) {
    assert.equal(storyReleaseUrl(path), STORY_ROOT + path);
  }
  if (!LOCAL_STORY) {
    assert.notEqual(contentUrl('/story-map/other.webp'), STORY_ROOT + 'story-map/other.webp');
    assert.notEqual(contentUrl('/faction-icons/Rhodes Island.webp'), STORY_ROOT + 'faction-icons/Rhodes%20Island.webp');
  }
});

test('Story artwork resolution stays inside its page, including marks used in unrelated features', () => {
  const src = '/story-marks/the-ark.webp';
  const portrait = '/story-map/portraits/avg_npc_243.webp';
  function ImageURL({ file }: { file: string }) { return useContentUrl()(file); }
  for (const file of [src, portrait, '/faction-icons/Rhodes Island.webp']) {
    const consumer = createElement(ImageURL, { file });
    const scoped = createElement(ContentArtworkContext.Provider, { value: storyArtwork }, consumer);
    assert.equal(renderToStaticMarkup(consumer), contentUrl(file));
    assert.equal(renderToStaticMarkup(scoped), !LOCAL_STORY && file.startsWith('/story-')
      ? storyReleaseUrl(file.slice(1)) : contentUrl(file));
  }
});

test('the Story catalogue rejects a redirect without following it on Workers', { skip: !packagedStory }, async t => {
  const redirected = new Response('redirect', { status: 302, headers: { Location: 'https://other.invalid/catalogue' } });
  const request = t.mock.method(globalThis, 'fetch', async (_input: RequestInfo | URL, init?: RequestInit) => {
    assert.equal(init?.redirect, 'manual', 'Workers only support follow or manual');
    return redirected;
  });
  await assert.rejects(storyCatalogueMap(), /Story catalogue unavailable: story-catalogue\/story-map\.json/);
  assert.equal(request.mock.callCount(), 1);
  assert.equal(redirected.bodyUsed, true);
});

test('the Story catalogue rejects an unpinned body before parsing it', { skip: !packagedStory }, async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('untrusted'));
  await assert.rejects(storyCatalogueMap(), /Mismatched Story catalogue/);
  assert.equal(request.mock.callCount(), 1);
  assert.equal(request.mock.calls[0].arguments[0], storyReleaseUrl('story-catalogue/story-map.json'));
});

// Fixed gzip encoding of the tiny test payload, independent of production data.
const raw = Buffer.from('TMA1 test fixture');
const wrapper = { encoding: 'gzip+base64', magic: 'TMA1', bytes: raw.byteLength,
  sha256: createHash('sha256').update(raw).digest('hex'), data: 'H4sIAAAAAAAAEwvxdTRUKEktLlFIy6woKS1KBQCPAWL2EQAAAA==' };

test('geometry rejects invalid headers, lengths, checksums and aborted decodes', async () => {
  const request = new AbortController();
  const decode = (changes: Partial<typeof wrapper>) => decodeTerraGeometry('map-motion-v17', { ...wrapper, ...changes }, request.signal);
  assert.deepEqual(Buffer.from(await decode({})), raw);
  await assert.rejects(decode({ magic: 'TSM1' }));
  await assert.rejects(decode({ encoding: 'base64' }));
  await assert.rejects(decode({ bytes: 0 }));
  await assert.rejects(decode({ bytes: raw.length + 1 }));
  await assert.rejects(decode({ sha256: '0'.repeat(64) }));
  await assert.rejects(decodeTerraGeometry('models3d-v16', { ...wrapper, magic: 'TSM1' }, request.signal));
  request.abort();
  await assert.rejects(decode({}), { name: 'AbortError' });
});

test('HTTP LAN readers and older browsers verify identical uncompressed bytes', async () => {
  const keys = ['crypto', 'DecompressionStream'] as const;
  const restore = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key)!);
  try {
    for (const name of keys) Object.defineProperty(globalThis, name, { configurable: true, value: undefined });
    const signal = new AbortController().signal;
    assert.deepEqual(Buffer.from(await decodeTerraGeometry('map-motion-v17', wrapper, signal)), raw);
    await assert.rejects(decodeTerraGeometry('map-motion-v17', { ...wrapper, sha256: '0'.repeat(64) }, signal));
  } finally {
    keys.forEach((key, i) => Object.defineProperty(globalThis, key, restore[i]));
  }
});
