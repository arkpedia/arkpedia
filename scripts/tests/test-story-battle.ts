import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import pin from '../../config/story-battle.json';
import { battleStages, chapterBattles } from '../../lib/story/storyBattle';
import { battleLine, battleTextFile, loadBattleText } from '../../lib/story/storyBattleText';
import { storyLanguages } from '../../lib/story/readerLanguage';
import { shelfPart } from '../../lib/story/storyShelf';
import { storyStageLinks, storyStageModeUrl } from '../../lib/story/storyStageLinks';
import { catalogueReader } from '../../lib/story/storyRelease';
import type { Section } from '../../lib/story/storyChapters';

const testRoot = path.join('public/story-reader-supplement', pin.revision, 'battle');
const skip = !catalogueReader || !fs.existsSync(testRoot);
const file:typeof fetch = async (url, init) => {
  assert.equal(init?.credentials, 'same-origin');
  assert.equal(init?.redirect, 'error');
  assert.ok(typeof url === 'string' && url.startsWith('/story-reader-supplement/' + pin.revision + '/battle/'));
  const bytes = fs.readFileSync(path.join('public', url));
  return new Response(new Uint8Array(bytes), { headers:{ 'content-type':'application/json; charset=utf-8' } });
};

test('all 19 named side and vignette battle links resolve within their chapter in menu order', { skip:!catalogueReader }, () => {
  // Direct English chapter menus on 2027-01-01. The game also supplies
  // dialogue on operations without a separate Timo menu link.
  const observed:Record<string,string[]> = {
    act33side:['BB-9','BB-10'], act51side:['PA-6'], act46side:['OS-5','OS-10'],
    act38side:['PV-10','PV-SP-1'], act49side:['TA-5','TA-10','TA-11'], act34side:['BP-6'],
    act11d0:['TW-4'], act41side:['EA-4'], act35side:['AS-5','AS-S-1'],
    act17d0:['OD-1','OD-3','OD-8'], act13mini:['BW-S-1'],
  };
  assert.equal(Object.values(observed).flat().length, 19);
  for (const [chapter, expected] of Object.entries(observed)) {
    const menu = battleStages(chapter).map(stage => stage.code);
    assert.deepEqual(menu.filter(code => expected.includes(code)), expected, chapter);
  }
});

test('stage-only matches are discoverable without supplying numeric episode addresses', { skip:!catalogueReader }, () => {
  const parts:Section[] = [[17,'7-18','Death of a Patriot','before'],[18,'7-18','Death of a Patriot','after'],
    [20,'7-20','A Memory','']];
  for (const query of ['S7‑1','Ambush-1','S7-1 Ambush']) {
    assert.deepEqual(shelfPart('main_7', parts, query), { battle:'sub_07-1-1', label:'S7-1 · Ambush-1' });
  }
  assert.equal(shelfPart('main_7', parts, '7-18')?.index, 17);
  assert.equal(shelfPart('main_7', parts.slice(0,2), 'S7-1'), undefined);
  assert.equal(shelfPart('main_7', parts, 'S7-10'), undefined);
  if (storyStageLinks('main_17').length) {
    assert.deepEqual(shelfPart('main_17', [], 'H17-1'), { stage:'h17-1', label:'H17-1' });
    assert.deepEqual(shelfPart('main_17', [[3,'H17-1','Stage','before']], 'H17-1'), { index:3, label:'H17-1 · Stage' });
    assert.equal(shelfPart('main_17', [], 'H17-10'), undefined);
  }
  if (storyStageLinks('act34side').length) {
    assert.deepEqual(shelfPart('act34side', [], 'BP‑EX‑8'), { stage:'bp-ex-8', label:'BP-EX-8' });
    assert.equal(shelfPart('act34side', [], 'BP-EX-88'), undefined);
  }
  assert.deepEqual(storyStageLinks('constructor'), []);
  for (const id of ['rogue_0','rogue_6','rogue_2_month_team_1','act1sandbox','main_0','constructor','../legion']) {
    assert.equal(storyStageModeUrl(id), undefined);
  }
  if (storyStageModeUrl('rogue_1')) {
    for (const id of ['rogue_1','rogue_2','rogue_3','rogue_4','rogue_5','sandbox_1','sandbox_2','legion']) {
      assert.equal(storyStageModeUrl(id), '/stages/content/' + id);
      assert.deepEqual(storyStageLinks(id), []);
    }
  }
  assert.deepEqual(battleStages('constructor'), []);
  const grouped = chapterBattles('main_0', [[10,'0-7','Infection','before'],[11,'0-7','Infection','after']]);
  assert.deepEqual(grouped.get(10)?.map(stage => stage.code), ['0-7']);
  assert.deepEqual(grouped.get(11)?.map(stage => stage.code), ['TR-6']);
});

test('all 899 verified stage translations resolve and the remaining TW stage requests only English', { skip }, async () => {
  const stages = Object.keys(pin.index).flatMap(id => battleStages(id));
  assert.equal(Object.keys(pin.index).length, 71);
  assert.equal(stages.length, 180);
  // The Timo battle list omits these training stages. Each has its own
  // game level, named scripts and a verified English chapter owner.
  const training = new Map([
    ['tr_26',['main_15','TR-26',5,20]],
    ['tr_27',['main_16','TR-27',1,13]],
    ['tr_28',['main_17','TR-28',2,21]],
  ]);
  assert.equal(stages.filter(stage => training.has(stage.id)).length, training.size);
  assert.equal(stages.some(stage => stage.code === 'JT8-1'), false);
  const urls = new Set<string>();
  const { signal } = new AbortController();
  for (const language of storyLanguages) {
    let count = 0, answers = 0, prompts = 0, named = 0;
    for (const stage of stages) {
      const route = battleTextFile(stage, language);
      if (stage.id === 'act13mini_s01' && language === 'tw') {
        assert.equal(route, undefined);
        const fallback = await loadBattleText(stage, language, signal, (url, init) => {
          assert.ok(String(url).includes('/battle/en/'));
          return file(url, init);
        });
        assert.equal(fallback?.language, 'en');
        assert.equal(fallback.rows.length, 5);
        continue;
      }
      assert.ok(route);
      urls.add(route.url);
      const rows = await loadBattleText(stage, language, signal, file);
      assert.ok(rows);
      assert.equal(rows.language, language);
      if (stage.id === 'act13mini_s01') {
        assert.deepEqual([stage.chapter, stage.code, stage.anchor, rows.rows.length], ['act13mini', 'BW-S-1', 5, 5]);
        if (language === 'en') {
          assert.deepEqual(rows.rows.map(row => row.speaker), ['Luo Xiaohei','Ink Spirit','Dusk','Luo Xiaohei','Dusk']);
          assert.deepEqual(rows.rows.map(row => row.text?.length), [43,4,92,32,29]);
        }
      }
      if (training.has(stage.id)) {
        assert.deepEqual([stage.chapter, stage.code, stage.anchor, rows.rows.length], training.get(stage.id));
      }
      if (stage.id === 'tr_01') {
        // The public snapshot ends after training_1_a. Wave 2 explicitly
        // calls training_1_b, the three-line Medic deployment sequence.
        assert.deepEqual([stage.chapter, stage.code, stage.anchor, rows.rows.length], ['main_0', 'TR-1', 2, 14]);
        const ending = rows.rows.slice(11);
        assert.ok(ending.every(row => row.speaker && row.speaker === ending[0].speaker));
        if (language === 'en') assert.match(ending[2].text ?? '', /Hibiscus/);
      }
      if (stage.id === 'main_14-10') {
        assert.deepEqual([stage.chapter, stage.code, stage.anchor], ['main_14', '14-11', 20]);
        assert.equal(rows.rows.length, 4);
        const speakers = rows.rows.map(row => row.speaker);
        assert.equal(new Set(speakers).size, 2);
        assert.equal(new Set(speakers.slice(1)).size, 1);
      }
      if (stage.id === 'act33side_09') {
        assert.deepEqual([stage.chapter, stage.code, stage.anchor, rows.rows.length], ['act33side', 'BB-9', 18, 17]);
        assert.ok(rows.rows.slice(13, 16).every(row => row.speaker === rows.rows[16].speaker));
      }
      if (stage.id === 'act49side_11') {
        assert.deepEqual([stage.chapter, stage.code, stage.anchor, rows.rows.length], ['act49side', 'TA-11', 22, 25]);
        assert.ok(rows.rows.every(row => row.speaker));
      }
      for (const row of rows.rows) {
        count++;
        if (row.speaker) named++;
        if (row.choices) { prompts++; answers += row.choices.length; }
        else assert.ok(row.text !== '\\' && !row.text.includes('[battle.') && !row.text.includes('<@'));
      }
    }
    assert.deepEqual([count,named,prompts,answers], language === 'tw' ? [1893,1668,13,18] : [1898,1673,13,18]);
  }
  assert.equal(urls.size, 80);
});

test('refuse mixed chapter IDs, corrupt payloads and late replies after abort', { skip }, async () => {
  const stage = battleStages('main_17').find(s => s.code === '17-18')!;
  assert.equal(battleTextFile({ ...stage, chapter:'main_0' }, 'jp'), undefined);
  const abort = new AbortController();
  const fallback = await loadBattleText(stage, 'kr', abort.signal, async (url, init) =>
    String(url).includes('/kr/') ? Response.json({ version:1, stages:{} }) : file(url,init));
  assert.equal(fallback?.language, 'en');
  assert.equal(fallback?.rows.filter(r => r.choices).length, 13);
  assert.equal(await loadBattleText(stage, 'en', abort.signal, async () => Response.json({})), undefined);
  assert.equal(await loadBattleText(stage, 'jp', abort.signal, async (url, init) => {
    abort.abort();
    return file(url,init);
  }), undefined);
});

test('literal text and local Doctor preferences cannot modify title or choice values', () => {
  assert.equal(battleLine('Dr. {@nickname}', 'en', ''), 'Doctor');
  assert.equal(battleLine('Dr. {@nickname}', 'en', 'Dr. Kite'), 'Dr. Kite');
  assert.equal(battleLine('{@nickname} 박사님', 'kr', ''), '박사님');
  assert.equal(battleLine('{@nickname} 博士', 'tw', '天'), '天 博士');
  assert.equal(battleLine('Doctor', 'en', 'Kite'), 'Doctor');
});
