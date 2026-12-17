import test from 'node:test';
import assert from 'node:assert/strict';
import { needsUpdate, overlayPosition, overlayUrl, type Snapshot } from '../../lib/music/musicOverlay';

const song = { id: 'msr:123456', playing: true, position: 30, duration: 210 };
const start = { state: song, sentAt: 1000 };
const current: Snapshot = { state: { ...song, position: 32 }, sentAt: 3000 };
const idle = { state: null, sentAt: 3000 };

test('sharing posts track changes, pauses, seeks and a heartbeat without streaming clock ticks', () => {
  assert.equal(needsUpdate(undefined, start), true);
  assert.equal(needsUpdate(start, current), false);
  assert.equal(needsUpdate(start, idle), true);
  assert.equal(needsUpdate(idle, idle), false);
  assert.equal(needsUpdate(idle, current), true);
  assert.equal(needsUpdate(start, { state: { ...song, position: 120 }, sentAt: 3000 }), true);
  assert.equal(needsUpdate(start, { state: { ...song, id: 'd3jylNWjb3k' }, sentAt: 1100 }), true);
  assert.equal(needsUpdate(start, { state: { ...song, position: 45 }, sentAt: 16000 }), true);
  assert.equal(overlayPosition(song, 3500), 33.5);
  assert.equal(overlayPosition(song, 200000), song.duration);
  assert.equal(overlayPosition({ ...song, duration: 0 }, 3500), 33.5);
});

test('the read key only appears in the fragment, distinct layouts share a single feed', () => {
  const origin = 'https://www.arkpedia.net';
  const key = 'a'.repeat(64);
  const url = new URL(overlayUrl(origin, 'slim', key));
  assert.equal(url.hash, '#' + key);
  assert.equal(url.pathname + url.search, '/music-overlay?layout=slim');
  assert.equal(new URL(overlayUrl(origin, 'cover', key)).hash, url.hash);
});
