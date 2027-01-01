import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import pin from '../../config/story-guide.json';
import type { StoryLine } from '../../lib/story/nativeStory';
import { storyLanguages } from '../../lib/story/readerLanguage';
import { battleLine } from '../../lib/story/storyBattleText';
import { loadGuide, prologueGuide } from '../../lib/story/storyGuide';
import { validGuide } from '../../lib/story/storyGuideRows.mjs';
import { catalogueReader } from '../../lib/story/storyRelease';

const first = { index:0, path:'obt/guide/beg/0_welcome_to_guide' };
const second = { index:1, path:'obt/guide/beg/2_guide_to_home' };
const line:StoryLine = { kind:'narration', text:'', endCues:[
  { kind:'panel', group:'trigger', id:'1', trigger:'battle', target:'guide_01', at:.6 },
  { kind:'panel', group:'trigger', id:'1', trigger:'tutorial', target:'battle_start', at:.6 },
] };
const base = '/story-reader-supplement/' + pin.revision + '/guide/';
const local:typeof fetch = async (url,init) => {
  assert.equal(init?.credentials,'same-origin');
  assert.equal(init?.redirect,'error');
  assert.equal(init?.referrerPolicy,'no-referrer');
  assert.ok(typeof url === 'string' && url.startsWith(base));
  return new Response(new Uint8Array(readFileSync(join('public',url))),
    { headers:{ 'content-type':'application/json; charset=utf-8' } });
};

test('only the pinned Prologue 1 to 2 handoff offers the transcript', () => {
  assert.equal(prologueGuide(pin.source,first,second,line),catalogueReader);
  assert.equal(prologueGuide('0'.repeat(40),first,second,line),false);
  assert.equal(prologueGuide(pin.source,first,undefined,line),false);
  assert.equal(prologueGuide(pin.source,first,{ ...second,index:2 },line),false);
  assert.equal(prologueGuide(pin.source,{ ...first,path:'obt/guide/beg/1a_guide_1to2' },second,line),false);
  assert.equal(prologueGuide(pin.source,second,first,line),false);
  for (const cue of line.endCues!) {
    assert.equal(prologueGuide(pin.source,first,second,{ ...line,endCues:[cue] }),false);
  }
  assert.equal(prologueGuide(pin.source,first,second,{ ...line,endCues:[
    { kind:'panel', group:'trigger',id:'1', trigger:'battle',target:'guide_02' },line.endCues![1],
  ] }),false);
});

test('all five walkthroughs keep the two alternatives, translated speaker and exactly one nickname', {skip:!catalogueReader}, async () => {
  for (const language of storyLanguages) {
    const loaded = await loadGuide(language,new AbortController().signal,local);
    assert.equal(loaded?.language,language);
    const { first,after,restart,second } = loaded!.groups;
    assert.deepEqual([first,after,restart,second].map(p => p.flatMap(f => f.rows).length),[30,1,3,31]);
    assert.deepEqual([first,second].map(p => p.flatMap(f => f.rows).filter(r => r.instruction).length),[17,9]);
    const rows = [...first,...after,...restart,...second].flatMap(f => f.rows);
    const names = [...new Set(rows.map(r => r.speaker))];
    assert.equal(names.length,3);
    assert.equal(names[0],{ en:'Amiya',jp:'アーミヤ',kr:'아미야',cn:'阿米娅',tw:'阿米婭' }[language]);
    const personalized = rows.map(r => battleLine(r.runs.join(''),language,'Meridian'));
    assert.equal(personalized.filter(s => s.includes('Meridian')).length,1);
    assert.ok(personalized[32].includes('Meridian'));
    assert.ok(!personalized.some(s => /[<>]|\{@nickname\}/.test(s)));
    const normal = battleLine(restart[0].rows[1].runs.join(''),language,'');
    assert.ok(!normal.includes('{@nickname}'));
    if (language === 'kr') assert.doesNotMatch(normal,/박사\s*박사/);
  }
});

test('a missing or modified edition falls back in full, cancellation prevents fallback', {skip:!catalogueReader}, async () => {
  const requests:string[] = [];
  const changed:typeof fetch = async (url,init) => {
    requests.push(String(url));
    if (url === base + 'en.json') return local(url,init);
    return new Response('{}',{ headers:{'content-type':'application/json'} });
  };
  const loaded = await loadGuide('jp',new AbortController().signal,changed);
  assert.equal(loaded?.language,'en');
  assert.deepEqual(requests,[base + 'jp.json',base + 'en.json']);
  const controller = new AbortController();
  assert.equal(await loadGuide('kr',controller.signal,async url => {
    controller.abort();
    requests.push(String(url));
    return new Response('',{status:404});
  }),undefined);
  assert.equal(await loadGuide('en',controller.signal,changed),undefined);
  assert.equal(requests.length,3);
  assert.equal(await loadGuide('en',new AbortController().signal,async () => { throw Error('Offline'); }),undefined);
});

test('the transcript cannot carry a new branch, action or alternate source', {skip:!catalogueReader}, () => {
  const file = JSON.parse(readFileSync(join('public',base,'en.json'),'utf8'));
  assert.ok(validGuide(file,pin.source,'en'));
  assert.equal(validGuide(structuredClone(file),pin.source,'tw'),false);
  const first = file.groups.first[0];
  first.rows[0].runs.push('', '<script>');
  assert.equal(validGuide(structuredClone(file),pin.source,'en'),false);
  first.rows[0].runs.splice(-2);
  assert.ok(validGuide(file,pin.source,'en'));
  Object.assign(first.rows[0], { target:'guide_02' });
  assert.equal(validGuide(structuredClone(file),pin.source,'en'),false);
  Reflect.deleteProperty(first.rows[0],'target');
  first.path = 'obt/tutorial/level/guide_02_a';
  assert.ok(!validGuide(file,pin.source,'en'));
});
