import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import pin from '../../config/story-language-titles.json';
import { storyTitleLookups, type StoryTitleGroups } from '../../lib/story/officialStoryTitles';
import { loadLanguageTitles } from '../../lib/story/storyLanguageTitles';
import { storyLanguageTags, type StoryLanguage } from '../../lib/story/storyLanguages';
import { catalogueReader } from '../../lib/story/storyRelease';
import { shelfPart } from '../../lib/story/storyShelf';
import { battleStages } from '../../lib/story/storyBattle';
import { distinctStoryParts } from '../../lib/story/storyAliases';

const directory = path.join('public/story-reader-supplement', pin.revision, 'titles');
type SectionTitle = StoryTitleGroups[string]['sections'][number];

test('indexed title joins reject reordered sections, new source strings and ambiguous stage links', () => {
  const base = { code:'1-1', original:'One' };
  const section = storyTitleLookups({ version:1, lang:'ja', groups:{
    main_1:{ title:'Chapter', sections:[{ ...base, index:0, title:'A' }, { ...base, index:2, title:'B' }] },
  } }, true).section;
  assert.equal(section('main_1', '1-1', 'One', 0), 'A');
  assert.equal(section('main_1', '1-1', ' One ', 2), 'B');
  assert.equal(section('main_1', '1-1', 'One'), undefined);
  assert.equal(section('main_1', '1-1', 'One', 1), undefined);
  assert.equal(section('main_1', '1-1', 'Two', 2), undefined);
  assert.equal(section('main_1', '1-2', 'One', 2), undefined);
  assert.equal(section('constructor', '1-1', 'One', 2), undefined);
  assert.deepEqual(shelfPart('main_1', [[0,'1-1','One','before'], [2,'1-1','One','after']], '1-1 B', section),
    { index:2, label:'1-1 · B' });
});

test('the selected edition refuses an incorrect stage address even when an episode has the same English title', () => {
  const row = { code:'TR-1', original:'Training' };
  const file = { version:1 as const, lang:'ja', groups:{ main_1:{
    title:'Chapter', sections:[{ ...row, index:0, title:'Episode' }],
    battles:[{ ...row, stageId:'tr_01', title:'Battle' }],
  } } };
  const { section } = storyTitleLookups(file, true);
  assert.equal(section('main_1','TR-1','Training','tr_01'), 'Battle');
  assert.equal(section('main_1','TR-1','Training',0), 'Episode');
  assert.equal(section('main_1','TR-1','Training','lt_tr_01'), undefined);
  assert.equal(section('main_1','TR-2','Training','tr_01'), undefined);
  assert.equal(section('main_1','TR-1','Other','tr_01'), undefined);
  assert.equal(storyTitleLookups(file).section('main_1','TR-1','Training','tr_01'), 'Episode');
});

test('only an explicit regional selection loads a checked same-origin title file', async () => {
  const calls:string[] = [];
  const read:typeof fetch = async url => { calls.push(String(url)); return Response.json({ version:1, groups:{} }); };
  const { signal } = new AbortController();
  for (const lang of ['en','en_US','../tw','constructor'] as StoryLanguage[]) {
    assert.equal(await loadLanguageTitles(lang, signal, read), undefined);
  }
  assert.equal(await loadLanguageTitles('tw', AbortSignal.abort(), read), undefined);
  assert.deepEqual(calls, []);
  if (catalogueReader) {
    assert.equal(await loadLanguageTitles('tw', signal, read), undefined);
    assert.deepEqual(calls, ['/story-reader-supplement/' + pin.revision + '/titles/tw.json']);
  }
});

test('verified editions retain every indexed title, search aliases and explicit gaps',
  { skip:!catalogueReader || !fs.existsSync(directory) }, async () => {
    const { signal } = new AbortController();
    for (const language of ['jp','kr','cn','tw'] as const) {
      const file = await loadLanguageTitles(language, signal, async (url, init) => {
        assert.equal(init?.credentials, 'same-origin');
        assert.equal(init?.redirect, 'error');
        assert.equal(init?.referrerPolicy, 'no-referrer');
        assert.equal(url, '/story-reader-supplement/' + pin.revision + '/titles/' + language + '.json');
        return new Response(fs.readFileSync(path.join(directory, language + '.json'), 'utf8'),
          { headers:{ 'Content-Type':'application/json' } });
      });
      assert.ok(file);
      const names = storyTitleLookups(file, true);
      assert.equal(names.lang, storyLanguageTags[language]);
      assert.equal(Object.keys(file.groups).length, language === 'tw' ? 1010 : 1021);
      let count = 0, stages = 0;
      for (const [id, group] of Object.entries(file.groups)) {
        assert.equal(names.group(id), group.title);
        for (const row of group.sections) {
          assert.equal(names.section(id, row.code, row.original, row.index), row.title);
          count++;
        }
        const battles = battleStages(id);
        assert.equal(group.battles?.length ?? 0, battles.length);
        for (const { id:stageId, anchor, code, title } of battles) {
          const local = names.section(id, code, title, stageId);
          assert.ok(local && local === group.battles?.find(row => row.stageId === stageId)?.title);
          for (const query of [code + ' ' + local, code + ' ' + title]) {
            assert.deepEqual(shelfPart(id, [[anchor,'','Episode','']], query, names.section),
              { battle:stageId, label:code + ' · ' + local });
          }
          stages++;
        }
      }
      assert.equal(count, language === 'tw' ? 2850 : 2880);
      assert.equal(stages, 180);
      const aliases = file.groups.rogue_1.sections.filter(row => row.index! >= 5);
      assert.equal(aliases.length, 5);
      const visible = distinctStoryParts('rogue_1', [[0,'','Prologue',''],
        ...file.groups.rogue_1.sections.map(row => [row.index!,row.code,row.original,''] as [number,string,string,''])]);
      assert.equal(visible.length,5);
      for (const row of aliases) {
        for (const query of [row.original,row.title]) {
          assert.deepEqual(shelfPart('rogue_1', visible, query, names.section),
            { index:row.index! - 5, label:row.title });
        }
      }
      for (const [id, index] of [['sandbox_1',1],['sandbox_2',6],['main_9',0],['main_11',29],['act12side',20]] as const) {
        const row: SectionTitle | undefined = file.groups[id].sections.find(candidate => candidate.index === index);
        assert.ok(row, 'Missing archive title ' + id + '/' + index);
        for (const query of [row.original,row.title]) {
          assert.deepEqual(shelfPart(id, [[index,'',row.original,'']], query, names.section), { index, label:row.title });
        }
      }
      assert.equal(!!names.group('act21mini'), language !== 'tw');
      assert.ok(names.group('act13mini'));
      const local = names.section('main_1','1-1','Isolated Island',0)!;
      assert.equal(local, { jp:'孤島', kr:'절해고도', cn:'孤岛', tw:'孤島' }[language]);
      for (const query of ['1-1','Isolated Island',local]) {
        assert.deepEqual(shelfPart('main_1', [[0,'1-1','Isolated Island','before']], query, names.section),
          { index:0, label:'1-1 · ' + local });
      }
    }
  });
