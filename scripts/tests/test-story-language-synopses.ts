import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import pin from '../../config/story-language-synopses.json';
import catalogue from '../../config/story-catalogue-supplement.json';
import { canonicalStoryPart } from '../../lib/story/storyAliases';
import { storyLanguages, type StoryLanguage } from '../../lib/story/storyLanguages';
import { catalogueReader } from '../../lib/story/storyRelease';
import { hasStorySynopsis, loadStorySynopsis, type SynopsisAddress } from '../../lib/story/storySynopses';

const root = '/story-reader-supplement/' + pin.revision + '/synopses/';
const fixture = process.env.STORY_READER_FIXTURE_DIR;
const source = path.join('.cache/story-supplement',pin.revision,'importer/story-language-synopses.json');
const signal = new AbortController().signal;
const address = { id:'main_0', index:0, revision:pin.source, path:'obt/guide/beg/0_welcome_to_guide', summary:'English' };
const archive = { id:'rogue_1', index:1, revision:pin.source, path:pin.extras['rogue_1/1'].path };

test('a synopsis needs the right source or existing English text, and a known gap skips translation requests', async () => {
  const calls:string[] = [];
  const fetcher:typeof fetch = async url => { calls.push(String(url)); return Response.json({}); };
  assert.equal(hasStorySynopsis(address),true);
  assert.equal(hasStorySynopsis(archive),catalogueReader);
  assert.equal(hasStorySynopsis({ ...archive, path:'obt/wrong' }),false);
  assert.equal(hasStorySynopsis({ ...archive, revision:'stale' }),false);
  assert.equal(hasStorySynopsis({ ...archive, index:0 }),false);
  for (const language of ['../tw','constructor','zh']) {
    assert.equal(await loadStorySynopsis(address,language as StoryLanguage,signal,fetcher),undefined);
  }
  assert.equal(await loadStorySynopsis(address,'jp',AbortSignal.abort(),fetcher),undefined);
  assert.equal((await loadStorySynopsis(address,'en',signal,fetcher))?.text,address.summary);
  for (const entry of [{...address,id:'act21mini'}, {...address,revision:'changed'}]) {
    assert.deepEqual(await loadStorySynopsis(entry,'tw',signal,fetcher),
      { text:address.summary, language:'en', notice:'missing' });
  }
  assert.deepEqual(calls,[]);
});

test('a corrupt, missing, oversized or late file never supplies a synopsis', { skip:!catalogueReader }, async () => {
  for (const response of [
    new Response('{}'), new Response(null,{status:404}), Response.json({ version:1, language:'kr' }),
    Response.json({}, { headers:{ 'Content-Length':String(96 * 1024 + 1) } }),
  ]) {
    const result = await loadStorySynopsis(address,'kr',signal,async () => response);
    assert.deepEqual(result,{ text:address.summary, language:'en', notice:'failed' });
  }
  const calls:string[] = [];
  const failed = await loadStorySynopsis(archive,'jp',signal,async url => {
    calls.push(String(url));
    throw Error('Unavailable');
  });
  assert.deepEqual(failed,{ language:'en', notice:'failed' });
  assert.deepEqual(calls.map(url => url.slice(root.length).split('/')[0]),['jp','en']);
  const controller = new AbortController();
  const late = await loadStorySynopsis(archive,'tw',controller.signal,async () => {
    controller.abort();
    return Response.json({});
  });
  assert.equal(late,undefined);
});

test('the pinned loader joins every source synopsis, English digest, alias and regional gap',
  { skip:!catalogueReader || !fixture || !fs.existsSync(source) }, async () => {
    const bytes = fs.readFileSync(source);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.sha256);
    type Source = { path:string; translations:Partial<Record<StoryLanguage,string>> };
    const rows:Record<string,Source> = JSON.parse(bytes.toString('utf8')).rows;
    const files = new Map<string,string>();
    const fetcher:typeof fetch = async (url, options) => {
      const name = String(url);
      assert.equal(options?.credentials,'same-origin');
      assert.equal(options?.redirect,'error');
      assert.equal(options?.referrerPolicy,'no-referrer');
      assert.ok(name.startsWith(root) && /^(en|jp|kr|cn|tw)\/\d+\.json$/.test(name.slice(root.length)));
      if (!files.has(name)) files.set(name,fs.readFileSync('public' + name,'utf8'));
      return new Response(files.get(name),{ headers:{ 'Content-Type':'application/json' } });
    };
    const found = new Set<string>();
    let aliases = 0, fallback = 0;
    const totals = { en:0, jp:0, kr:0, cn:0, tw:0 };
    for (const id of new Set(Object.keys(rows).map(key => key.split('/')[0]))) {
      const base = path.join(fixture!,id + '.json');
      const filename = fs.existsSync(base) ? base : path.join('public/story-reader-supplement',catalogue.revision,id + '.json');
      const chapter:{revision:string; sections:Pick<SynopsisAddress,'index'|'path'|'summary'>[]} =
        JSON.parse(fs.readFileSync(filename,'utf8'));
      for (const { index,path:script,summary } of chapter.sections) {
        const canonical = canonicalStoryPart(id,index);
        const key = id + '/' + canonical;
        const row = rows[key];
        const entry = { id, index, path:script, summary, revision:chapter.revision };
        assert.equal(hasStorySynopsis(entry),!!row,key);
        if (!row) continue;
        found.add(key);
        if (index !== canonical) aliases++;
        assert.equal(row.path,script,key);
        for (const language of storyLanguages) {
          const result = await loadStorySynopsis(entry,language,signal,fetcher);
          const missing = language === 'tw' && pin.missingTW.includes(key);
          const expected = missing ? 'en' : language;
          assert.equal(result?.language,expected,key);
          assert.equal(result?.notice,missing ? 'missing' : undefined,key);
          assert.equal(result?.text,row.translations[expected] || summary,key);
          if (missing) fallback++;
          else totals[language]++;
        }
      }
    }
    assert.equal(found.size,Object.keys(rows).length);
    assert.deepEqual([found.size,aliases,fallback,files.size],[1976,4,14,65]);
    assert.deepEqual(totals,{ en:1980, jp:1980, kr:1980, cn:1980, tw:1966 });
    const wrongText = await loadStorySynopsis(address,'jp',signal,fetcher);
    assert.deepEqual(wrongText,{ text:address.summary, language:'en', notice:'failed' });
    assert.equal(await loadStorySynopsis({ ...archive, path:'obt/wrong' },'jp',signal,fetcher),undefined);
  });
