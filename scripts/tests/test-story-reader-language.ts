import assert from 'node:assert/strict';
import test from 'node:test';
import { parseNativeStory, type StoryLine } from '../../lib/story/nativeStory';
import { isStoryLanguage, regionalLines, regionalScriptUrl } from '../../lib/story/readerLanguage';
import { storyChoicePath } from '../../lib/story/storyChoices';
import { parseRegionalStory } from '../../lib/story/storyDoctor';

const revision = '40b8daff438a09f3b560b807a8b1c69f16545fda';
const path = 'obt/guide/beg/0_welcome_to_guide';
const line:StoryLine = { kind:'narration', text:'Example.' };

test('only audited language names, text paths and the fixed revision can generate regional requests', () => {
  assert.equal(regionalScriptUrl(revision, path, 'jp'),
    'https://raw.githubusercontent.com/ArknightsAssets/ArknightsGamedata/' + revision + '/jp/gamedata/story/' + path + '.txt');
  assert.equal(regionalScriptUrl(revision, path, 'en'), undefined);
  assert.equal(regionalScriptUrl('1'.repeat(40), path, 'cn'), undefined);
  assert.equal(regionalScriptUrl(revision, 'activities/act21mini/level_act21mini_st04', 'tw'), undefined);
  assert.equal(regionalScriptUrl(revision, 'obt/rogue/rogue_6/endbook/endbook_rogue_6_1_1', 'tw'), undefined);
  assert.equal(regionalScriptUrl(revision, 'obt/memory/story_tanya_1_1', 'tw'), undefined);
  for (const value of ['ja', 'tw/../en', '', 'JP', undefined, {}]) assert.equal(isStoryLanguage(value), false);
  for (const value of ['uniequip_001_test', 'obt//x', 'obt/x/../y', 'obt/x.txt', 'obt/a%2fb', 'https://example.org']) {
    assert.equal(regionalScriptUrl(revision, value, 'kr'), undefined);
  }
});

test('regional text, names and emphasis change without moving choices, cast, effects or public addresses', () => {
  const branches = '[Decision(options="East;West", values="1;2")]\n[Predicate(references="1")]\nEast\n[Predicate(references="2")]\nWest\n[Predicate]\nExit';
  const source = parseNativeStory('[name="Guide"]Hi.\n' + branches);
  Object.assign(source[0], { rowId:9, person:'speaker', frame:{ l:'portrait' }, textAt:1.5, cues:[{ kind:'fade', duration:2 }] });
  const raw = '[name="案内人"]<i>朝</i>です、{@nickname}。\n' + branches.replaceAll('East','東').replaceAll('West','西');
  const translated = parseRegionalStory(raw, 'jp', 'Ren');
  Object.assign(translated[0], { rowId:17, person:'other', cues:[], frame:{ m:'other' } });
  const result = regionalLines(source, translated, 'jp', path)!;
  assert.equal(result.lines[0].speaker, '案内人');
  assert.equal(result.lines[0].text, '朝です、Ren。');
  assert.equal(result.lines[0].person, 'speaker');
  assert.equal(result.lines[0].rowId, 9);
  assert.equal(result.lines[0].textAt, 1.5);
  assert.equal(result.lines[0].frame, source[0].frame);
  assert.equal(result.lines[0].cues, source[0].cues);
  assert.deepEqual(result.lines[0].stageText, [{ kind:'speech', ink:[{ start:0, end:1, italic:true }] }]);
  assert.deepEqual(result.lines[1].decision, [{ label:'東', value:'1' }, { label:'西', value:'2' }]);
  assert.equal(source[0].text, 'Hi.');
  assert.equal(source[1].decision?.[1].label, 'West');
  assert.deepEqual(storyChoicePath(result.lines, { 1:1 }).indices, storyChoicePath(source, { 1:1 }).indices);
  assert.equal(regionalLines(source, translated.slice(1), 'jp', path), undefined);
  for (const [index, change] of [[1, { decision:[{ label:'東', value:'9' }] }], [2, { branch:{ decision:9, values:['1'] } }],
    [6, { join:4 }], [0, { speaker:undefined }], [3, { stageText:[{ kind:'sticker' }] }]] as const) {
    const corrupted = translated.slice();
    corrupted[index] = Object.assign({}, corrupted[index], change);
    assert.equal(regionalLines(source, corrupted, 'jp', path), undefined);
  }
});

test('CN progress animation collapses only verified square runs and remaps predicates and joins', () => {
  const section = 'obt/main/level_main_15-08_end';
  const source:StoryLine[] = Array(292).fill(line);
  source[6] = { ...line, text:'Progress: ■ ■ ■' };
  source[8] = { kind:'choice', text:'1. East', decision:[{ label:'East', value:'1' }] };
  source[9] = { kind:'choice', text:'East', branch:{ decision:8, values:['1'] } };
  source[11] = { ...line, join:8 };
  const regional = source.slice();
  regional[6] = { ...line, text:'预计进度：' };
  regional.splice(7, 0, ...Array(6).fill({ ...line, card:'sticker', text:'■' }));
  regional[15] = { ...source[9], branch:{ decision:14, values:['1'] } };
  regional[17] = { ...line, join:14 };
  const mapped = regionalLines(source, regional, 'cn', section)!;
  assert.equal(mapped.lines[6].text, '预计进度： ■ ■ ■');
  assert.equal(mapped.lines[9].branch?.decision, 8);
  assert.equal(mapped.lines[11].join, 8);
  assert.equal(regionalLines(source, regional, 'tw', section), undefined);
  regional[8] = { ...line, card:'sticker', text:'Other' };
  assert.equal(regionalLines(source, regional, 'cn', section), undefined);
});

test('CN missing lines stay marked English and a verified same-speaker pair shares one position', () => {
  const section = 'activities/act45side/level_act45side_08_beg';
  const source:StoryLine[] = Array(232).fill(line);
  source[77] = { ...line, kind:'dialogue', speaker:'Sakiko Togawa' };
  source[85] = { ...line, kind:'dialogue', speaker:'Iris' };
  source[217] = { ...line, kind:'dialogue', speaker:'Uika Misumi' };
  const regional = source.filter((_, i) => i !== 77 && i !== 85);
  regional.splice(215, 1, ...['一','二'].map(text => ({ ...source[217], speaker:'三角初华', text })));
  const mapped = regionalLines(source, regional, 'cn', section)!;
  assert.deepEqual([...mapped.english], [77,85]);
  assert.equal(mapped.lines[77], source[77]);
  assert.equal(mapped.lines[217].text, '一\n二');
  regional[216].speaker = 'Other';
  assert.equal(regionalLines(source, regional, 'cn', section), undefined);
});
