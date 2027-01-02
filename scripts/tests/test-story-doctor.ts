import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { collectCloudData } from '../../lib/cloud-account/data';
import { nativeReaderUrl, parseNativeStory } from '../../lib/story/nativeStory';
import { dialogueLog } from '../../lib/story/readerNavigation';
import { storyChoicePath } from '../../lib/story/storyChoices';
import {
  doctorLines, doctorName, doctorScriptKey, parseRegionalStory, type DoctorMarkers,
} from '../../lib/story/storyDoctor';
import { DOCTOR_NAME_KEY, readDoctorName, saveDoctorName, subscribeDoctorName } from '../../lib/story/storyDoctorStorage';
import { applyStoryEffects } from '../../lib/story/storyEffects';
import { exportStoryFile } from '../../lib/story/storyProgress';
import { storyTextFrame } from '../../lib/story/storyText';

const bytes = readFileSync('lib/story/storyDoctorData.json');
const data:DoctorMarkers = JSON.parse(bytes.toString('utf8'));

test('English projection matches the immutable importer artifact including the added sections', () => {
  assert.equal(createHash('sha256').update(bytes).digest('hex'), 'bfb47e56fc0d4814d6f4444eb7cc037ce5dd7db1021fd80a8746be49f9d3d260');
  assert.equal(Object.keys(data.episodes).length, 200);
  const rows = Object.values(data.episodes).flatMap(record => Object.values(record.rows));
  assert.equal(rows.length, 598);
  assert.equal(rows.flatMap(row => row.text).length, 606);
  assert.equal(rows.flatMap(row => Object.values(row.choices ?? {}).flat()).length, 15);
});

function fixture() {
  const source = parseNativeStory([
    '[name="Doctor"]Doctor. <i>Doctor</i>, <b>Doctor</b>.',
    '[Decision(options="Doctor.;Call me Doctor.",values="1;2")]',
    '[Predicate(references="1")]',
    '[Sticker(id="a",text="<color=#abcdef>Doctor</color>!")]',
    '[Subtitle(text="Hello, <b>Doctor</b>.")]',
  ].join('\n'));
  source[0].rowId = 6;
  source[0].person = 'doctor';
  const markers:DoctorMarkers = { ...data, episodes:{ 'test/0':{
    key:doctorScriptKey(source), rows:{
      6:{ text:[[8,1]] },
      1:{ text:[[3,0]], choices:{ 0:[[0,0]] } },
      2:{ text:[[8,0]] },
      3:{ text:[[0,1]] },
      4:{ text:[[7,0]] },
    },
  } } };
  return { source, markers };
}

test('only marked names change in dialogue, choices, branch echoes, script, history, and lettered cards', () => {
  const { source, markers } = fixture();
  const original = structuredClone(source);
  const lines = doctorLines(source, 'test', 0, 'Dr. Zoë', markers);
  assert.equal(lines[0].text, 'Doctor. Dr. Zoë, Doctor.');
  assert.equal(lines[0].person, 'doctor');
  assert.equal(lines[0].speaker, 'Doctor');
  assert.equal(lines[0].rowId, 6);
  assert.equal(lines[1].text, '1. Zoë.\n2. Call me Doctor.');
  assert.deepEqual(lines[1].decision, [{ label:'Zoë.', value:'1' }, { label:'Call me Doctor.', value:'2' }]);
  assert.equal(lines[2].text, 'Choice: Zoë.');
  assert.equal(lines[3].text, 'Dr. Zoë!');
  assert.equal(lines[4].text, 'Hello, Zoë.');
  const path = storyChoicePath(lines, { 1:0 });
  assert.deepEqual(path.indices, [0,1,3,4]);
  const log = dialogueLog(path.lines, path.indices, { 1:0 }, 3, 'zoë');
  assert.deepEqual(log.map(row => row.rowId), [6,1,3,4]);
  assert.equal(log[1].text, 'Zoë.');
  const letters = storyTextFrame(path.lines, 0).speech[0].ink!;
  assert.deepEqual(letters.map(r => lines[0].text.slice(r.start, r.end)), ['Dr. Zoë', 'Doctor']);
  const cards = storyTextFrame(path.lines, 3).cards;
  assert.deepEqual(cards.map(card => {
    const { index, ink } = card.parts[0];
    return path.lines[index].text.slice(ink![0].start, ink![0].end);
  }), ['Dr. Zoë', 'Zoë']);
  assert.deepEqual(source, original);
  assert.equal(doctorLines(source, 'test', 0, '', markers), source);
  assert.equal(doctorLines(source, 'test', 0, 'Doctor', markers), source);
});

test('missing, mismatched or partially invalid overlays retain the entire canonical transcript', () => {
  const { source, markers } = fixture();
  const run = (d?:DoctorMarkers) => assert.equal(doctorLines(source, 'test', 0, 'Jo', d), source);
  run();
  run({ ...markers, version:2 });
  run({ ...markers, revision:'other' });
  run({ ...markers, package:'other' });
  run({ ...markers, episodes:{} });
  const bad = structuredClone(markers);
  bad.episodes['test/0'].rows[6].text[0][0]++;
  run(bad);
  const invalidChoice = structuredClone(markers);
  invalidChoice.episodes['test/0'].rows[1].choices = { 8:[[0,1]] };
  run(invalidChoice);
  source[1].decision![0].value = '2';
  run(markers);
  source[1].decision![0].value = '1';
  source[0].rowId = 7;
  run(markers);
});

test('regional source parsing preserves localized titles, suffixes and answers without parsing a user value as a directive', () => {
  for (const [language, original, canonical, named] of [
    ['jp', 'Dr.{@nickname}。', 'ドクター。', 'Dr.Ali。'],
    ['kr', '{@nickname} 박사님…', '박사님…', 'Ali 박사님…'],
    ['kr', '{@Nickname}박사에게', '박사에게', 'Ali박사에게'],
    ['cn', '您就是{@nickname}博士吧？', '您就是博士吧？', '您就是Ali博士吧？'],
    ['tw', 'Dr.{@Nickname}，您好。', '博士，您好。', 'Dr.Ali，您好。'],
    ['tw', '{@nickname}，您好。', '博士，您好。', 'Ali，您好。'],
  ] as const) {
    const script = '[name="A"]<i>' + original + '</i>';
    assert.equal(parseRegionalStory(script, language)[0].text, canonical);
    const [line] = parseRegionalStory(script, language, 'Dr. Ali');
    assert.equal(line.text, named);
    assert.equal(storyTextFrame([line], 0).speech[0].ink![0].end, named.length);
    assert.equal(parseRegionalStory(script, language, '<i>wrong</i>')[0].text, canonical);
  }
  const choices = parseRegionalStory('[Decision(options="{@nickname};博士",values="A;B")]\n[Predicate(references="A")]', 'cn', 'A;B');
  assert.deepEqual(choices[0].decision, [{ label:'A;B', value:'A' }, { label:'博士', value:'B' }]);
  assert.equal(choices[1].text, 'Choice: A;B');
  assert.throws(() => parseRegionalStory('\uE000bare\uE001', 'tw', 'Ali'));
});

test('name validation supports Unicode and rejects controls, markup and overlong values', () => {
  assert.equal(doctorName('   Dr. Dr. Lea\u0301   Yang  '), 'Leá Yang');
  assert.equal(doctorName('Doctor Hyun-Min'), 'Hyun-Min');
  assert.equal(doctorName('李 박'), '李 박');
  assert.equal(doctorName('Doctorate'), 'Doctorate');
  for (const invalid of [null, false, '\u202EWrong', 'A\nB', 'A\0B', '<i>Jo</i>', 'X'.repeat(25), '...']) {
    assert.equal(doctorName(invalid), null);
  }
});

test('reader name is on device only and survives a denied storage write for this tab', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const values = new Map<string,string>();
  let denied = false;
  const localStorage = {
    getItem:(key:string) => values.get(key) ?? null,
    setItem(key:string, value:string) { if (denied) throw Error('blocked'); values.set(key, value); },
    removeItem(key:string) { values.delete(key); },
  };
  const target = Object.assign(new EventTarget(), { localStorage });
  Object.defineProperty(globalThis, 'window', { configurable:true, value:target });
  const names:string[] = [];
  const close = subscribeDoctorName(() => names.push(readDoctorName()));
  try {
    saveDoctorName('Dr. Private');
    assert.deepEqual([...values], [[DOCTOR_NAME_KEY, 'Private']]);
    assert.ok(!exportStoryFile(localStorage).includes('Private'));
    assert.ok(!JSON.stringify(collectCloudData(localStorage, true, true)).includes('Private'));
    assert.equal(nativeReaderUrl('main_0', 0) + '#line-65', '/story/read?chapter=main_0&part=0#line-65');
    saveDoctorName('x\nx');
    assert.deepEqual(names, ['Private']);
    denied = true;
    saveDoctorName('Session');
    assert.equal(readDoctorName(), 'Session');
    denied = false;
    values.set(DOCTOR_NAME_KEY, 'Other');
    target.dispatchEvent(Object.assign(new Event('storage'), { key:DOCTOR_NAME_KEY }));
    saveDoctorName('');
    assert.deepEqual(names, ['Private', 'Session', 'Other', '']);
    assert.equal(values.size, 0);
  } finally {
    close();
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('every local English fixture containing a marker accepts its complete overlay', {
  skip:!process.env.STORY_READER_FIXTURE_DIR,
}, () => {
  let checked = 0;
  for (const [key, episode] of Object.entries(data.episodes)) {
    const file = join(process.env.STORY_READER_FIXTURE_DIR!, key + '.json');
    if (!existsSync(file) && /^(act1lock|act6fun)\//.test(key)) continue;
    const [chapter, part] = key.split('/');
    const source = applyStoryEffects(chapter, Number(part), JSON.parse(readFileSync(file, 'utf8')));
    const lines = doctorLines(source, chapter, Number(part), 'Alia', data);
    assert.notEqual(lines, source, key);
    for (const id of Object.keys(episode.rows)) {
      assert.ok(lines.find((line, i) => (line.rowId ?? i) === Number(id))?.text.includes('Alia'), key);
    }
    checked++;
  }
  assert.ok(checked >= 195);
});
