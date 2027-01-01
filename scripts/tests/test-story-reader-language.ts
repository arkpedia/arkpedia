import assert from 'node:assert/strict';
import test from 'node:test';
import { parseNativeStory, type StoryLine } from '../../lib/story/nativeStory';
import { isStoryLanguage, regionalLines, regionalScriptUrl } from '../../lib/story/readerLanguage';
import { storyChoicePath } from '../../lib/story/storyChoices';
import { parseRegionalStory } from '../../lib/story/storyDoctor';
import { storyTextFrame } from '../../lib/story/storyText';
import { unlinkedEnglishSpeakers } from '../../lib/story/regionalSpeakers';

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

test('the CN opening pairs follow the matching scene clock on each side of the narration', () => {
  const section = 'activities/act45side/level_act45side_st01';
  const source:StoryLine[] = Array(221).fill(line);
  for (const i of [39,40,43,44]) {
    const speaker = i === 44 ? 'Sakiko Togawa' : 'Uika Misumi';
    source[i] = { kind:'dialogue', speaker, text:'EN ' + i, person:speaker, frame:{ m:'portrait-' + i },
      cues:[{ kind:'sound', key:'cue-' + i }], textAt:i / 10 };
  }
  const regional = source.map((row, i) => ({ ...row, text:'CN ' + i,
    speaker:row.speaker && (i === 40 ? '丰川祥子' : '三角初华') }));
  const projected = regionalLines(source, regional, 'cn', section)!;
  for (const [i, local] of [[39,43],[40,44],[41,41],[42,42],[43,39],[44,40]]) {
    assert.equal(projected.lines[i].text, regional[local].text);
    assert.equal(projected.lines[i].speaker, regional[local].speaker);
    for (const key of ['frame','cues','person','textAt'] as const) assert.equal(projected.lines[i][key], source[i][key]);
  }
  assert.equal(regional[40].text, 'CN 40');
  regional[40].speaker = 'Other';
  assert.equal(regionalLines(source, regional, 'cn', section), undefined);
});

test('the continuing Korean speech uses Perfumer’s own local label without dropping either part', () => {
  const section = 'obt/memory/story_flower_2_1';
  const source:StoryLine[] = Array(195).fill(line);
  source[49] = { kind:'dialogue', text:'A', speaker:'Pallas', person:'char_485_pallas' };
  source[50] = { kind:'dialogue', text:'B', speaker:'Perfumer', person:'char_181_flower',
    stageText:[{ kind:'speech', multi:true }] };
  source[51] = { ...source[50], text:'C', stageText:[{ kind:'speech', multi:true, end:true }] };
  const regional = source.slice();
  for (const i of [49,50,51]) regional[i] = { ...source[i], speaker:i === 51 ? '퍼퓨머' : '팔라스', text:'KR ' + i };
  const result = regionalLines(source, regional, 'kr', section)!;
  assert.deepEqual(result.lines.slice(49, 52).map(row => row.speaker), ['팔라스','퍼퓨머','퍼퓨머']);
  assert.deepEqual(storyTextFrame(result.lines, 51).speech.map(({ index }) => result.lines[index].text), ['KR 50','KR 51']);
  assert.equal(result.lines[50].person, 'char_181_flower');
  assert.equal(regional[50].speaker, '팔라스');
  regional[50] = { ...regional[50], speaker:'Alias' };
  assert.equal(regionalLines(source, regional, 'kr', section)!.lines[50].speaker, 'Alias');
});

test('an inconsistent regional and EN speaker cannot link to an unrelated canonical profile', () => {
  const section = 'activities/act5d0/level_act5d0_04_end';
  const source:StoryLine[] = Array(74).fill(line);
  source[14] = { kind:'dialogue', text:'A', speaker:'Croissant', person:'char_201_moeshd' };
  source[16] = { kind:'dialogue', text:'B', speaker:'Bison', person:'char_325_bison' };
  const regional = source.map(row => row.speaker ? { ...row, speaker:'バイソン' } : row);
  const result = regionalLines(source, regional, 'jp', section)!;
  assert.deepEqual([...(unlinkedEnglishSpeakers(source, section) ?? [])], [14]);
  assert.equal(unlinkedEnglishSpeakers(source, path), undefined);
  assert.deepEqual([...result.unlinked], [14]);
  assert.equal(result.lines[14].speaker, 'バイソン');
  assert.equal(result.lines[14].person, source[14].person);
  assert.equal(regionalLines(source, regional, 'jp', path)!.unlinked.size, 0);
});

test('Korean actor changes use same-section witnesses, including two independent corrections in the Iana record', () => {
  const cases = [
    ['obt/memory/story_iana_1_1', 305, [
      [224,225,228,'Young Durin','Iana','어린 두린족','Iana','char_4124_iana'],
      [300,301,302,'Iana','Blitz','Iana','Blitz','char_457_blitz'],
    ]],
    ['activities/act5d0/level_act5d0_09_beg', 135, [
      [133,134,132,'Mafioso','Rat King','마피아','래트킹','npc_Rat_King'],
    ]],
    ['obt/main/level_st_13-02', 369, [
      [241,244,240,'Mon3tr','Mon3tr?','Mon3tr','Mon3tr?',undefined],
    ]],
  ] as const;
  for (const [section, count, corrections] of cases) {
    const source:StoryLine[] = Array(count).fill(line);
    const regional = source.slice();
    for (const [previous, i, witness, other, speaker, wrong, correct, person] of corrections) {
      source[previous] = { kind:'dialogue', speaker:other, text:'A' };
      source[i] = source[witness] = { kind:'dialogue', speaker, text:'B', person };
      regional[previous] = regional[i] = { kind:'dialogue', speaker:wrong, text:'C' };
      regional[witness] = { kind:'dialogue', speaker:correct, text:'D' };
    }
    const projected = regionalLines(source, regional, 'kr', section)!;
    for (const [previous, i, , , , wrong, correct, person] of corrections) {
      assert.equal(projected.lines[i].speaker, correct);
      assert.equal(projected.lines[i].person, person);
      assert.equal(projected.lines[i].text, 'C');
      assert.equal(projected.lines[previous].speaker, wrong);
      assert.equal(regional[i].speaker, wrong);
      assert.equal(regionalLines(source, regional, 'jp', section)!.lines[i].speaker, wrong);
    }
  }
});

test('unknown names do not reveal a profile or portrait before the scripted introduction', () => {
  const source = ['？？？','… …',' ? ? ? ','...','Mon3tr?','Alias'].map(speaker =>
    ({ kind:'dialogue', speaker, person:'same-id', text:'A' } as StoryLine));
  assert.deepEqual([...(unlinkedEnglishSpeakers(source, path) ?? [])], [0,1,2,3]);
  const projected = regionalLines(source, source, 'jp', path)!;
  assert.deepEqual([...projected.unlinked], [0,1,2,3]);
  assert.deepEqual(projected.lines.map(row => row.speaker), source.map(row => row.speaker));
});

test('the continuing vendor uses the next Korean label only for the verified Mifune collision', () => {
  const section = 'activities/act44side/level_act44side_st01';
  const source:StoryLine[] = Array(215).fill(line);
  source[184] = source[185] = { kind:'dialogue', speaker:'Yatai Vendor', person:'act44side_Yatai Vendor', text:'A' };
  const regional = source.slice();
  regional[184] = { ...source[184], speaker:'미후네', text:'B' };
  regional[185] = { ...source[185], speaker:'포장마차 사장님', text:'C' };
  const result = regionalLines(source, regional, 'kr', section)!;
  assert.equal(result.lines[184].speaker, regional[185].speaker);
  assert.equal(result.lines[184].text, 'B');
  assert.equal(result.lines[184].person, source[184].person);
  regional[184] = { ...regional[184], speaker:'Alias' };
  assert.equal(regionalLines(source, regional, 'kr', section)!.lines[184].speaker, 'Alias');
});
