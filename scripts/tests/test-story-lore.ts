import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import pin from '../../config/story-lore.json';
import tutorials from '../../config/story-tutorials.json';
import { storyLanguages, storyLanguageTags } from '../../lib/story/readerLanguage';
import { shelfPart } from '../../lib/story/storyShelf';
import { lorePlanner, loreRoutes, loreTheme, tutorialTheme } from '../../lib/story/storyLore';
import { chooseLoreReply, lorePath } from '../../lib/story/storyLorePath';
import { validLore, validLoreRoutes, validTutorials, type LoreLine } from '../../lib/story/storyLoreRows.mjs';
import { loadLore, loreFile, loreIndex, loreResults } from '../../lib/story/storyLoreText';
import { catalogueReader } from '../../lib/story/storyRelease';
import { readStoryTextShard } from '../../lib/story/storyTextShard';

const root = path.join('public/story-reader-supplement', pin.revision, 'lore');
const skip = !catalogueReader || !fs.existsSync(root);
const file:typeof fetch = async (url, init) => {
  assert.equal(init?.credentials, 'same-origin');
  assert.equal(init?.redirect, 'error');
  assert.equal(init?.referrerPolicy, 'no-referrer');
  assert.ok(typeof url === 'string' && url.startsWith('/story-reader-supplement/' + pin.revision + '/lore/'));
  return new Response(new Uint8Array(fs.readFileSync(path.join('public', url))),
    { headers:{ 'content-type':'application/json; charset=utf-8' } });
};

const tutorialRoot = path.join('public/story-reader-supplement', tutorials.revision, 'tutorials');
const skipTutorials = !catalogueReader || !fs.existsSync(tutorialRoot);
const getTutorial:typeof fetch = async (url, init) => {
  assert.equal(init?.credentials, 'same-origin');
  assert.equal(init?.redirect, 'error');
  assert.ok(typeof url === 'string' && url.startsWith('/story-reader-supplement/' + tutorials.revision + '/tutorials/'));
  return new Response(new Uint8Array(fs.readFileSync(path.join('public', url))),
    { headers:{ 'content-type':'application/json' } });
};

test('only BF and UO have tutorial files, with no story routes or unrelated themes', { skip:!catalogueReader }, () => {
  for (const id of ['act3fun','act4fun']) {
    assert.equal(tutorialTheme(id), id);
    assert.equal(loreTheme(id), undefined);
    assert.equal(loreFile(id, 'en', 'none'), undefined);
    assert.deepEqual(loreRoutes(id), []);
  }
  for (const id of ['act2fun','act5fun','sandbox_1','../act4fun','act3fun/1','constructor']) {
    assert.equal(tutorialTheme(id), undefined);
  }
});

test('activity dialogue remains local to its selected chapter and edition, with separate instruction labels',
  { skip:skipTutorials }, async () => {
    const { signal } = new AbortController();
    for (const language of storyLanguages) {
      for (const id of ['act3fun','act4fun']) {
        const loaded = await loadLore(id, language, signal, getTutorial);
        assert.ok(loaded);
        assert.equal(loaded.language, language);
        assert.equal(loaded.selected, undefined);
        assert.deepEqual(Object.keys(loaded.groups), ['guide']);
        const { rows } = loreIndex(loaded.groups);
        assert.equal(rows.length, id === 'act3fun' ? 3 : 5);
        const lines = rows.flatMap(row => row.entry.lines!);
        assert.equal(lines.length, id === 'act3fun' ? 28 : 25);
        assert.equal(lines.filter(line => 'text' in line && line.instruction).length, id === 'act3fun' ? 5 : 16);
        if (language === 'en' && id === 'act3fun') {
          assert.equal(loreResults(rows, '', 'Big, Ugly Thing')[0].entry.id, 'act3fun_guide_03');
          assert.deepEqual(rows.map(row => row.variant), ['1/2','2/2',undefined]);
        }
      }
    }
  });

test('the tutorial reader rejects wrong or executable records and falls back to one verified English file',
  { skip:skipTutorials }, async () => {
    const data = JSON.parse(fs.readFileSync(path.join(tutorialRoot, 'en.json'), 'utf8'));
    assert.ok(validTutorials(data, tutorials.source, 'en'));
    assert.equal(validTutorials(data, tutorials.source, 'kr'), false);
    assert.equal(validTutorials(data, 'x'.repeat(40), 'en'), false);
    const bad = structuredClone(data);
    Object.assign(bad.chapters.act3fun.guide![0].lines![0], { action:'go' });
    assert.equal(validTutorials(bad, tutorials.source, 'en'), false);
    data.chapters.act4fun.guide!.pop();
    assert.equal(validTutorials(data, tutorials.source, 'en'), false);
    const { signal } = new AbortController();
    const loaded = await loadLore('act4fun', 'jp', signal, (url, init) => String(url).endsWith('/jp.json')
      ? Promise.resolve(Response.json(data)) : getTutorial(url, init));
    assert.equal(loaded?.language, 'en');
    assert.equal(loaded?.groups.guide?.length, 5);
  });

test('only the ten approved themes and their monthly chapters can open an archive', { skip:!catalogueReader }, () => {
  for (const id of Object.keys(pin.languages.en.hashes)) assert.equal(loreTheme(id), id);
  assert.equal(loreTheme('rogue_1_month_team_8'), 'rogue_1');
  assert.equal(loreTheme('rogue_6_month_team_1'), 'rogue_6');
  for (const id of ['rogue_0_month_team_1','rogue_6_month_team_2','rogue_7','rogue_1_month_team_0','main_0',
    'sandbox_0','sandbox_3','../rogue_2','rogue_1?x','__proto__','constructor']) {
    assert.equal(loreTheme(id), undefined);
    assert.equal(loreFile(id, 'en'), undefined);
  }
  assert.equal(lorePlanner('rogue_0'), '/game-modes/is?season=1');
  assert.equal(lorePlanner('rogue_6'), '/game-modes/is?season=7');
  assert.equal(lorePlanner('act1sandbox'), undefined);
  assert.equal(lorePlanner('sandbox_1'), undefined);
  assert.equal(loreFile('rogue_1_month_team_2', 'jp'), undefined);
  for (const language of storyLanguages) {
    assert.equal(loreFile('rogue_0', language)?.source, pin.archived.rogue_0[language]);
    assert.equal(loreFile('act1sandbox', language)?.source, pin.archived.act1sandbox[language]);
  }
  assert.equal(pin.archived.rogue_0.cn, pin.source);
  assert.notEqual(pin.archived.rogue_0.tw, pin.archived.rogue_0.cn);
  assert.notEqual(pin.archived.act1sandbox.tw, pin.archived.act1sandbox.cn);
});

test('each verified regional archive resolves every linked record within its own theme and language', { skip }, async () => {
  const expected = { en:[11235,2909,672,126], jp:[11233,2909,672,126], kr:[11234,2909,672,126],
    cn:[11301,2928,672,126], tw:[10209,2603,672,126] };
  const { signal } = new AbortController();
  const urls = new Set<string>();
  for (const language of storyLanguages) {
    let total = 0, next = 0, choices = 0, entrances = 0;
    for (const id of Object.keys(pin.languages[language].hashes)) {
      const route = loreFile(id, language);
      assert.ok(route);
      urls.add(route.url);
      const loaded = await loadLore(id, language, signal, file);
      assert.equal(loaded?.language, language);
      assert.ok(loaded);
      const index = loreIndex(loaded.groups);
      total += index.rows.length;
      for (const { entry } of index.rows) {
        if (entry.entrance) entrances++;
        if (entry.next) {
          assert.ok(id.startsWith('rogue_'));
          assert.ok(index.targets.has('scene/' + entry.next));
          next++;
        }
        for (const key of entry.choices ?? []) {
          assert.ok(index.targets.has('choice/' + key));
          choices++;
        }
      }
      if (id === 'sandbox_2') {
        assert.equal(index.kinds[0], 'item');
        assert.equal(loaded.groups.item?.length, 381);
        assert.equal(loaded.groups.scene?.length, 36);
        assert.equal(loaded.groups.choice?.length, 108);
        assert.equal(loaded.groups.other?.[0].id, 'dialog_sandbox2_11_a');
      }
    }
    assert.deepEqual([total, next, choices, entrances], expected[language]);
  }
  assert.equal(urls.size, 49);
});

test('a title or excerpt can find the right variant without opening other events or implying a route', { skip }, async () => {
  const { signal } = new AbortController();
  const is = await loadLore('rogue_1', 'en', signal, file);
  assert.ok(is);
  const { rows, targets } = loreIndex(is.groups);
  const matches = loreResults(rows, 'scene', 'ＰＯＴＥＮＴ   Potables');
  assert.ok(matches.length > 1 && matches.every(row => row.variant));
  const [start] = loreResults(matches, '', 'wine cellar');
  assert.equal(start.entry.id, 'scene_ent3_enter');
  assert.deepEqual(start.entry.choices, ['choice_ent3_1','choice_ent3_2','choice_ent3_3']);
  assert.equal(targets.get('choice/choice_ent3_1')?.entry.next, 'scene_ent3_1');
  assert.equal(loreResults(rows, 'boss', 'wine cellar').length, 0);
  const ra = await loadLore('sandbox_1', 'en', signal, file);
  assert.ok(ra);
  const reference = loreIndex(ra.groups);
  assert.equal(reference.rows[0].entry.id, 'scene_gate1_enter');
  assert.ok(reference.rows[0].entry.entrance);
  assert.equal(reference.targets.get('choice/choice_gate1_1')?.entry.next, undefined);
});

test('a missing or corrupt regional file can only fall back to one complete English archive', { skip }, async () => {
  const { signal } = new AbortController();
  const calls:string[] = [];
  assert.equal(loreFile('rogue_6', 'tw'), undefined);
  const loaded = await loadLore('rogue_6', 'tw', signal, (url, init) => {
    calls.push(String(url));
    return file(url, init);
  });
  assert.equal(loaded?.language, 'en');
  assert.deepEqual(calls, [loreFile('rogue_6', 'en')?.url]);
  const mixed = await loadLore('act1sandbox', 'tw', signal, (url, init) => String(url).includes('/tw/')
    ? file(loreFile('act1sandbox', 'cn')!.url, init) : file(url, init), 'main-1-click');
  assert.equal(mixed?.language, 'en');
  assert.equal(mixed?.selected?.parts.length, 27);
  const fallback = await loadLore('rogue_2', 'jp', signal, (url, init) => String(url).includes('/jp/')
    ? file(loreFile('rogue_3', 'jp')!.url, init) : file(url, init));
  assert.equal(fallback?.language, 'en');
  assert.equal(await loadLore('rogue_1', 'kr', signal, async () => Response.json({ groups:{} })), undefined);
  const cancelled = new AbortController();
  cancelled.abort();
  const unexpected = () => assert.fail('Unexpected network request');
  assert.equal(await loadLore('rogue_1', 'en', cancelled.signal, unexpected), undefined);
  assert.equal(await readStoryTextShard({ url:'//outside.invalid/a', hash:'fake' }, 120, signal, unexpected), undefined);
});

test('reference validation rejects inferred routes, foreign actions and dangling IDs', () => {
  const scene = { id:'test_scene', title:'Scene', choices:['test_choice'] };
  const choice = { id:'test_choice', title:'Reply' };
  const valid = { scene:[scene], choice:[choice] };
  assert.ok(validLore('sandbox_1', valid));
  assert.ok(validLore('sandbox_2', valid));
  assert.equal(validLore('sandbox_1', { scene:[scene] }), false);
  assert.equal(validLore('sandbox_1', { ...valid, choice:[{ ...choice, next:scene.id }] }), false);
  assert.equal(validLore('rogue_1', { ...valid, choice:[{ ...choice, next:'missing' }] }), false);
  assert.equal(validLore('rogue_1', { ...valid, choice:[{ ...choice, href:'/test' }] }), false);
  assert.equal(validLore('rogue_1', { ...valid, scene:[{ ...scene, choices:['test_choice','test_choice'] }] }), false);
  assert.equal(validLore('rogue_1', { ...valid, scene:[scene, scene] }), false);
});

test('field dialogue is searchable through nested choices and retains conditional text', { skip }, async () => {
  const signal = new AbortController().signal;
  const book = await loadLore('sandbox_1', 'en', signal, file);
  assert.ok(book);
  const index = loreIndex(book.groups);
  const [market] = loreResults(index.rows, 'dialogue', 'Woodchip Fungi');
  assert.equal(market.entry.id, 'dialog_sandbox_1_market_zumama');
  assert.match(market.search, /we.re here to thank you/);
  const decision = market.entry.lines?.find(line => 'choices' in line);
  assert.ok(decision && 'choices' in decision);
  assert.deepEqual(decision.choices.map(arm => !!arm.conditional), [false,true,true,false]);
  const challenges = await loadLore('rogue_3', 'en', signal, file);
  assert.equal(challenges?.groups.challenge?.length, 13);
  assert.match(challenges?.groups.challenge?.[0]?.detail ?? '', /Scientific Investigation Section/);
  const opera = await loadLore('rogue_1','en',signal,file);
  assert.ok(opera);
  const [stage] = loreResults(loreIndex(opera.groups).rows,'boss','final survivor, Mouthpiece');
  assert.equal(stage.entry.id, 'ro1_b_8');
  assert.deepEqual(stage.entry.lines?.map(line => 'text' in line && line.speaker),
    ['Phantom',"'Troupe Mouthpiece'",'Phantom','Phantom','Phantom']);
});

test('direct field routes use one complete edition and retain original episode indices', { skip }, async () => {
  const signal = new AbortController().signal;
  for (const [chapter, after] of [['act1sandbox',[0,4,4]], ['sandbox_1',[1,3,5,7,7,7,7]]] as const) {
    assert.deepEqual(loreRoutes(chapter).map(link => link.after), after);
    for (const link of loreRoutes(chapter)) for (const language of storyLanguages) {
      const loaded = await loadLore(chapter, language, signal, file, link.id);
      assert.equal(loaded?.language, language);
      assert.ok(loaded?.selected?.parts.length);
      assert.equal(loaded.selected.id, link.id);
      const lang = storyLanguageTags[language];
      const menu = loreRoutes(chapter, lang).find(row => row.id === link.id);
      assert.ok(menu);
      assert.equal(menu.after, loaded.selected.after);
      assert.equal(menu.title, link.title);
      assert.equal(menu.local ?? menu.title, loaded.selected.title);
      assert.equal(!!menu.local, language !== 'en' && link.id !== 'main-1-click');
      for (const query of [link.id, link.title, loaded.selected.title]) {
        assert.deepEqual(shelfPart(chapter, [[link.after,'','Episode','']], query, undefined, lang),
          { route:link.id, label:loaded.selected.title });
      }
      assert.ok(loaded.selected.parts.every(id => loaded.groups.dialogue?.some(row => row.id === id)));
    }
  }
  assert.deepEqual(loreRoutes('sandbox_2'), []);
  assert.deepEqual(loreRoutes('../act1sandbox'), []);
  assert.equal(loreRoutes('act1sandbox', 'constructor')[1].local, undefined);
  assert.equal(shelfPart('act1sandbox', [[0,'','Episode','']], '曼提柯殺手', undefined, 'zh-Hant'), undefined);
  assert.equal(await loadLore('sandbox_1','en',signal,() => assert.fail('Unexpected request'),'../main1-1-op'), undefined);
});

test('unknown actions, synthetic outcomes and cross-theme field references fail closed', () => {
  const row = { id:'meeting', title:'Meeting', lines:[{ speaker:'A', text:'Hello' }] };
  assert.ok(validLore('sandbox_1', { dialogue:[row] }));
  assert.equal(validLore('rogue_3', { dialogue:[row] }), false);
  assert.equal(validLore('sandbox_1', { dialogue:[{ ...row, aliases:[row.id] }] }), false);
  assert.equal(validLore('sandbox_1', { dialogue:[{ ...row, lines:[{ text:'Wait', href:'/action' }] }] }), false);
  assert.equal(validLore('sandbox_1', { dialogue:[{ ...row, lines:[{ choices:[{ label:'Go', lines:[], next:'exit' }] }] }] }), false);
  assert.equal(validLore('sandbox_1', { guide:[{ ...row, lines:[{ choices:[{ label:'Go', lines:[] }] }] }] }), false);
  let lines:LoreLine[] = [{ text:'End' }];
  for (let i = 0; i < 26; i++) lines = [{ choices:[{ label:'More', lines }] }];
  assert.equal(validLore('sandbox_1', { dialogue:[{ ...row, lines }] }), false);
  assert.equal(validLoreRoutes('sandbox_2', { dialogue:[row] }, []), false);
  const routes = [0,4,4].map((after,n) => ({ id:'route' + n, title:'Meeting', after, parts:['meeting'] }));
  assert.equal(validLoreRoutes('act1sandbox', { dialogue:[row] }, routes), false);
});

test('a reply reveals only its branch, supports explicit jumps and clears stale decisions after a revision', () => {
  const entries = [
    { id:'start', title:'Start', lines:[{ text:'Intro' }, { choices:[
      { label:'A', lines:[{ text:'A1' }, { choices:[{ label:'A2', lines:[{ text:'A3' }] }] }] },
      { label:'B', lines:[{ text:'B1' }, { choices:[{ label:'B2', lines:[{ text:'B3' }] }] }] },
    ] }] },
    { id:'end', title:'End', lines:[{ text:'Next' }] },
  ];
  const visible = (answers:number[][], from = 0) => lorePath(entries, answers, from)
    .flatMap(lines => lines?.map(line => 'text' in line ? line.text : line.answer ?? 'pause') ?? []);
  assert.deepEqual(visible([]), ['Intro','pause']);
  assert.deepEqual(visible([[50]]), ['Intro','pause']);
  const first = chooseLoreReply([],0,0,0);
  assert.deepEqual(visible(first), ['Intro',0,'A1','pause']);
  const second = chooseLoreReply(first,0,1,0);
  assert.deepEqual(visible(second), ['Intro',0,'A1',0,'A3','Next']);
  assert.deepEqual(visible(chooseLoreReply(second,0,0,1)), ['Intro',1,'B1','pause']);
  assert.deepEqual(visible([],1), ['Next']);
});
