import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadAudioIndex, parseAudioIndex, storyAudioIndex } from '../../lib/story/storyAudioIndex';
import { storyReleaseUrl } from '../../lib/story/storyRelease';

const key = 'm_avg_decisivebattle_loop';
const entry = { path:'story-audio/bgm/' + key + '.mp3', bytes:302, channels:2, duration:1.25, sha256:'a'.repeat(64) };
const score = { schemaVersion:1, bgm:{ [key]:entry }, sfx:{ [key]:entry } };

test('indexed music and effect lanes share one recording, preserve WAV and estimate 24 kHz float PCM', () => {
  const wav = { ...entry, path:'story-audio/bgm/m_avg_batmeeting_loop.wav' };
  const step = { ...entry, path:"story-audio/sfx/d_avg_walk_kal'tsit_loop.mp3", channels:1 };
  const { bgm, sfx, sizes, effectSeconds } = parseAudioIndex({ ...score,
    bgm:{ ...score.bgm, m_avg_batmeeting_loop:wav }, sfx:{ ...score.sfx, "d_avg_walk_kal'tsit_loop":step },
  });
  const shared = storyReleaseUrl(entry.path);
  assert.equal(bgm.get(key), shared);
  assert.equal(sfx.get(key), shared);
  assert.equal(bgm.get('m_avg_batmeeting_loop'), storyReleaseUrl(wav.path));
  assert.equal(sfx.get('m_avg_batmeeting_loop'), undefined);
  assert.equal(effectSeconds.get("d_avg_walk_kal'tsit_loop"), 1.25);
  assert.equal(effectSeconds.has('m_avg_batmeeting_loop'), false);
  assert.equal(sizes.size, 3);
  assert.deepEqual(sizes.get(shared), { bytes:302, pcm:240000 });
  assert.deepEqual(sizes.get(storyReleaseUrl(step.path)), { bytes:302, pcm:120000 });
});

test('invalid bank names, mixed lanes, foreign paths and conflicting duplicate metadata cannot authorize a recording', () => {
  assert.throws(() => parseAudioIndex({ ...score, schemaVersion:2 }));
  for (const changes of [{ duration:0 }, { channels:3 }, { bytes:-1 }, { bytes:305 }, { sha256:'x' },
    { sha256:'b'.repeat(64) }, { path:'https://example.invalid/x.mp3' }, { path:'story-audio/bgm/../x.mp3' }]) {
    assert.throws(() => parseAudioIndex({ ...score, sfx:{ [key]:{ ...entry, ...changes } } }));
  }
  assert.throws(() => parseAudioIndex({ ...score, sfx:{ other:entry } }));
  assert.throws(() => parseAudioIndex({ ...score, bgm:{ '../foo':entry } }));
});

test('a changed index is rejected, concurrent requests share one read and retry on later opens', async t => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, storyReleaseUrl('story-audio/index.json'));
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    calls++;
    return Response.json(score);
  });
  const first = loadAudioIndex();
  assert.equal(loadAudioIndex(), first);
  await assert.rejects(first, /Unexpected story audio index/);
  assert.equal(storyAudioIndex(), undefined);
  await assert.rejects(loadAudioIndex());
  assert.equal(calls, 2);
});
