import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import pin from '../../config/story-writings.json';
import catalogue from '../../config/story-catalogue-supplement.json';
import { storyLanguages, type StoryLanguage } from '../../lib/story/readerLanguage';
import type { StoryChapters } from '../../lib/story/storyChapters';
import { loadWritings, writingMatches, writingPrerequisite } from '../../lib/story/storyWritings';
import { writingSections } from '../../lib/story/writingGroups.mjs';

const folder = path.join('public/story-reader-supplement', catalogue.revision);
const { chapters }: { chapters: StoryChapters } = JSON.parse(fs.readFileSync('data/story-reader-chapters.json', 'utf8'));
const { sections }: { sections: { index: number; path: string }[] } =
  JSON.parse(fs.readFileSync(path.join(folder, 'act21side.json'), 'utf8'));
const file: typeof fetch = async (url, init) => {
  assert(typeof url === 'string' && url.startsWith('/story-reader-supplement/' + pin.revision + '/writings/'));
  assert.equal(init?.credentials, 'same-origin');
  assert.equal(init?.referrerPolicy, 'no-referrer');
  assert.equal(init?.redirect, 'error');
  const content = fs.readFileSync(path.join('public', url));
  return new Response(new Uint8Array(content), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};

test('each chapter and language loads only its own source, keeping every canonical solo route intact', async () => {
  for (const language of storyLanguages) {
    const chapters = await Promise.all(Object.keys(writingSections).map(id =>
      loadWritings(id, language, new AbortController().signal, file)));
    const rows = chapters.flatMap(groups => Object.values(groups!).flat());
    const links = rows.flatMap(row => row.links ?? []);
    assert.equal(rows.length, 757);
    assert.equal(links.length, 108);
    for (const link of links) assert.equal(sections.find(row => row.index === link.part)?.path, link.path);
    assert.equal(rows.find(row => row.id === 'act17side_log_2')?.after, 'SN-ST-1');
  }
});

test('stage hints respect actual sparse section indices and never guess missing addresses', async () => {
  assert.equal(writingPrerequisite(chapters.act17side, 'SN-ST-1'), 1);
  assert.equal(writingPrerequisite(chapters.act17side, 'SN-1'), 2);
  assert.equal(writingPrerequisite(chapters.act17side, 'SN-S-1-A'), undefined);
  assert.equal(writingPrerequisite(chapters.main_17, '17-4'), 4);
  assert.equal(writingPrerequisite([[1, 'A', 'One', ''], [4, 'A', 'Other', '']], 'A'), undefined);
  const groups = await loadWritings('act17side', 'en', new AbortController().signal, file);
  assert(groups?.logs && groups.encounters);
  assert(writingMatches(groups.logs[1], 'ＳＮ-ＳＴ-１'));
  assert(writingMatches(groups.logs[1], 'Gran Faro'));
  assert(!writingMatches(groups.logs[1], 'no results 994414'));
  const choice = groups.encounters.find(row => row.options?.length)!;
  assert(writingMatches(choice, choice.options![0].text));
});

test('another language, a corrupt body, a cancelled request or an unknown chapter cannot open a record', async () => {
  const active = new AbortController();
  let calls = 0;
  const invalid = async () => { calls++; return Response.json({ id: 'act13d5' }); };
  for (const id of ['main_0', '../act17side', 'toString']) assert.equal(await loadWritings(id, 'en', active.signal, invalid), undefined);
  assert.equal(await loadWritings('act13d5', 'en', AbortSignal.abort(), invalid), undefined);
  assert.equal(await loadWritings('act13d5', 'invalid' as StoryLanguage, active.signal, invalid), undefined);
  assert.equal(calls, 0);
  assert.equal(await loadWritings('act13d5', 'en', active.signal, invalid), undefined);
  assert.equal(calls, 1);
  assert.equal(await loadWritings('act13d5', 'en', active.signal,
    (url, init) => file(String(url).replace('/en/', '/tw/'), init)), undefined);
});
