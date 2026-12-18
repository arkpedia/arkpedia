import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { automaticPageMusic, pageMusicTable } from '../../lib/music/pageMusicServer';
import { eventMusic, eventMusicId } from '../../lib/music/pageMusic';
import { pageTables } from '../../lib/content/tables.mjs';
import { readPageMusicSource, withReviewedPageRecordings } from '../../lib/music/pageRecordingsServer';
import { loadMusicCatalogue } from '../../lib/music/musicCatalogue';

test('older snapshots omit automatic music, while malformed present records fail', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arkpedia-page-music-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const file = path.join(dir, 'event-page-music.json');
  assert.deepEqual(automaticPageMusic(file), []);
  const events = [{names:['Yet Another Wave'],tracks:[{id:'306864',role:'lobby'}]}];
  fs.writeFileSync(file, JSON.stringify({version:1,events}));
  assert.deepEqual(automaticPageMusic(file), events);
  fs.writeFileSync(file, '{broken');
  assert.throws(() => automaticPageMusic(file), SyntaxError);
});

test('reviewed video fallbacks survive catalogue publication without invented MSR ids', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arkpedia-page-recording-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'event-page-music.json');
  const recording = { names: ['Design of Strife'], videoId: 'Osqs5Lb9lL8', title: 'Design of Strife — Lobby Theme', source: 'https://www.youtube.com/watch?v=Osqs5Lb9lL8' };
  fs.writeFileSync(file, JSON.stringify({ events: [], recordings: [recording] }));
  const { recordings } = readPageMusicSource(file);
  const songs = withReviewedPageRecordings([], recordings);
  const loaded = await loadMusicCatalogue('/music-catalogue.json', undefined, async () => ({ ok: true, status: 200, json: async () => ({ songs }) }));
  assert.equal(loaded[0].id, recording.videoId);
  assert.equal(loaded[0].cid, undefined);
  assert.equal(eventMusicId('Design of Strife', pageMusicTable([], recordings)), loaded[0].id);
  const official = { videoId: recording.videoId, cid: '123456', title: 'Official title' };
  assert.deepEqual(withReviewedPageRecordings([official], recordings), [official]);
  assert.equal(eventMusicId('Design of Strife', pageMusicTable([{ names: recording.names, characters: [], source: '', tracks: [{ id: '123456', role: 'lobby' }] }], recordings)), '123456');
  for (const change of [{ videoId: 'bad' }, { names: [] }, { source: 'https://example.test/' }, { title: '' }]) {
    fs.writeFileSync(file, JSON.stringify({ events: [], recordings: [{ ...recording, ...change }] }));
    assert.throws(() => readPageMusicSource(file), /Invalid reviewed/);
  }
});

test('content releases carry event lobby associations without turning on any audio', () => {
  assert.ok(pageTables('/events/[slug]').includes('page-music'));
  const table = pageMusicTable([
    { names: ['Yet Another Wave', '昨日海'], characters: [], source: 'https://prts.wiki/w/音乐鉴赏/游戏内音乐一览', tracks: [{id:'306864',role:'lobby'},{id:'461109',role:'boss'}] },
    { names: ['PV only'], characters: [], source: '', tracks: [{id:'123456',role:'battle'}] },
  ]);
  assert.equal(eventMusicId('[Rerun] Yet Another Wave Rerun', table), '306864');
  assert.equal(eventMusicId('[Side Story] 昨日海', table), '306864');
  assert.equal(eventMusicId('PV only', table), null);
  assert.equal(eventMusicId('Unknown event', table), null);
});

test('current and single-CID page tables keep reviewed music-only choices, including reruns', () => {
  const table = pageMusicTable();
  for (const [name, ids] of [
    ['Near Light', ['125091', '697642', '953900', '048729']],
    ['Heart of Surging Flame', ['461192', '953920', '125019']],
    ['People, A People', ['953948', '779452']],
    ['So Long, Adele', ['048708', '306816']],
  ] as const) {
    for (const source of [table, [{ names: [name], cid: ids[0] }]]) {
      const lobby = eventMusic('[Rerun] ' + name + ' Rerun', source);
      assert.equal(lobby?.cid, ids[0]);
      assert.deepEqual(lobby?.choices?.map(choice => choice.cid), ids);
    }
  }
  assert.equal(eventMusic('Children of Ursus', table)?.choices, undefined);
});
