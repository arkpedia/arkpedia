import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { contentUrl } from '../../lib/content/urls';
import {
  loadRecordText, recordTextFiles, recordTextId, recordTextPath, RECORD_TEXT_LANGUAGES, type OfficialRecordTextSource, type RecordTextFile,
} from '../../lib/i18n/officialRecordText';
import { moduleEffectKind, recordTextLookups } from '../../lib/i18n/useOperatorRecordText';
import type { OperatorModule, Talent } from '../../lib/operators/operatorTypes';

const release = { release: 'a'.repeat(64), baseUrl: 'https://example.test/rev/release', assets: {} };

/* The shape arkpedia-data's official-record-text stage writes
   (importer/scripts/sync/sync-official-record-text.mjs). */
const AAK = {
  id: 'char_225_haak',
  skills: [{ name: '高速射撃', levels: ['攻撃速度+30', '攻撃速度+35'] }, null],
  talents: [{ name: '混合薬物弾', rows: ['自身のHPを13%回復', '自身のHPを14%回復'] }],
  trait: 'HPが徐々に減少',
  potentials: ['配置コスト-1', null],
  baseSkills: { 'control_clue_cost[000]': { name: '神経質', description: '制御中枢配置時、体力消費量+1.5' } },
  summons: { token_001_test: { name: 'トークン', description: '敵を1体までブロック' } },
  modules: {
    uniequip_002_haak: {
      name: 'GEE-X: フルーツ味の救急箱', missions: ['10回使用する', '2-8を★3でクリア'],
      stages: [{ effects: [{ kind: 'newTrait', text: 'SP自然回復速度+0.25sp/秒' }] }, { effects: [{ kind: 'talentImproved', name: '混合薬物弾', text: '自身のHPを18%回復' }] }],
    },
  },
};
const SOURCE = { version: 1, languages: { ja: 'jp', ko: 'kr', 'zh-CN': 'cn' }, text: { ja: { Aak: AAK }, ko: {}, 'zh-CN': { Aak: { id: 'char_225_haak', trait: '生命值持续减少' } } } } as unknown as OfficialRecordTextSource;
const file = (lang: 'ja' | 'ko' | 'zh-CN' = 'ja'): RecordTextFile => recordTextFiles(SOURCE, lang).get('char_225_haak') as RecordTextFile;

test('the data file cuts into one file per operator and language, keyed by game id', () => {
  assert.deepEqual([...recordTextFiles(SOURCE, 'ja').keys()], ['char_225_haak']);
  assert.equal(recordTextFiles(SOURCE, 'ko').size, 0);
  assert.equal(file('zh-CN').trait, '生命值持续减少');
  assert.deepEqual({ version: file().version, lang: file().lang, id: file().id }, { version: 1, lang: 'ja', id: 'char_225_haak' });
  assert.equal(recordTextFiles(null, 'ja').size, 0, 'data from before the stage: no files');
  assert.throws(() => recordTextFiles({ version: 2 } as unknown as OfficialRecordTextSource, 'ja'), /is not/);
  // A game id is a file name: nothing but an ASCII word gets through.
  assert.throws(() => recordTextFiles({ version: 1, text: { ja: { X: { id: '../../etc' } } } } as unknown as OfficialRecordTextSource, 'ja'), /is not an operator's text/);
  assert.throws(() => recordTextFiles({ ...SOURCE, text: { ...SOURCE.text, ja: { Aak: { ...AAK, summons: { token_001_test: { description: 1 } } } } } } as unknown as OfficialRecordTextSource, 'ja'), /is not an operator's text/);
  assert.equal(recordTextId('char_002_amiya'), 'char_002_amiya');
  assert.equal(recordTextId('a/b'), null);
  assert.equal(recordTextId(undefined), null);
});

test('the builder writes the files, and rewrites the folder whole', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'record-text-build-'));
  const script = path.resolve('scripts/build/build-official-record-text.ts');
  const run = () => execFileSync(process.execPath, [path.resolve('node_modules/tsx/dist/cli.mjs'), script], { cwd: root, stdio: 'pipe' }).toString();
  const at = (lang: 'ja' | 'ko' | 'zh-CN', id: string) => path.join(root, 'public', recordTextPath(lang, id));
  try {
    fs.mkdirSync(path.join(root, 'data'));
    fs.mkdirSync(path.join(root, 'public'));
    assert.match(run(), /not in this data yet/);
    assert.equal(fs.existsSync(path.join(root, 'public/record-text')), false);
    fs.writeFileSync(path.join(root, 'data/official-record-text.json'), JSON.stringify(SOURCE));
    run();
    assert.deepEqual(JSON.parse(fs.readFileSync(at('ja', 'char_225_haak'), 'utf8')), file('ja'));
    assert.ok(fs.existsSync(at('zh-CN', 'char_225_haak')));
    assert.ok(!fs.existsSync(at('ko', 'char_225_haak')), 'no text, no file');
    // An operator the text no longer covers leaves no stale file.
    fs.writeFileSync(path.join(root, 'data/official-record-text.json'), JSON.stringify({ ...SOURCE, text: { ja: {}, ko: {}, 'zh-CN': {} } }));
    run();
    assert.ok(!fs.existsSync(at('ja', 'char_225_haak')));
    fs.writeFileSync(path.join(root, 'data/official-record-text.json'), JSON.stringify({ version: 1 }));
    assert.throws(run, 'a file of another shape fails the build');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the release publishes the files, and the page reads only the release\'s', async () => {
  const releaseUrl = `${release.baseUrl}/public/record-text/ja/char_225_haak.json`;
  assert.equal(contentUrl(recordTextPath('ja', 'char_225_haak'), release), releaseUrl);
  assert.equal(contentUrl(recordTextPath('zh-CN', 'char_225_haak'), release), `${release.baseUrl}/public/record-text/zh-CN/char_225_haak.json`);
  assert.ok(fs.readFileSync('scripts/content/export.mjs', 'utf8').includes('scripts/build/build-official-record-text.ts'), 'the export builds them');
  assert.match(fs.readFileSync('scripts/content/export.mjs', 'utf8'), /[|(]record-text[|)][^\n]*\\\/\.\+\\\.json\$/, 'and publishes the folder');
  const own = recordTextPath('ja', 'char_225_haak');
  const loads = async (from: Record<string, unknown>, local = false) => {
    const requests: string[] = [];
    const found = await loadRecordText(releaseUrl, 'ja', 'char_225_haak', { local, fetcher: async url => {
      requests.push(url);
      const body = from[url];
      if (body === undefined) return { ok: false, status: 404, json: async () => ({}) };
      if (body === 'html') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } };
      return { ok: true, status: 200, json: async () => body };
    } });
    return { found, requests };
  };
  assert.deepEqual(await loads({ [releaseUrl]: file() }), { found: file(), requests: [releaseUrl] });
  // No deployment copy: a release without the file prints English, with one request.
  assert.deepEqual(await loads({ [own]: file() }), { found: null, requests: [releaseUrl] });
  // next dev reads its own public/ when the release it reads lacks the file.
  assert.deepEqual(await loads({ [own]: file() }, true), { found: file(), requests: [releaseUrl, own] });
  assert.equal((await loads({ [releaseUrl]: 'html' })).found, null);
  assert.equal((await loads({ [releaseUrl]: file('zh-CN') })).found, null, 'another language\'s file is not this one');
  assert.equal((await loads({ [releaseUrl]: { ...file(), id: 'char_002_amiya' } })).found, null, 'nor another operator\'s');
});

const talents = (): Talent[] => [{ name: 'Drug Cocktail Administration', rows: [{ stage: 'Base', potential: null, description: 'Restores 13%' }, { stage: 'Elite 1', potential: null, description: 'Restores 14%' }] }];
const module = (): OperatorModule => ({
  type: 'Upgrade', moduleId: 'uniequip_002_haak', name: 'GEE-X: Mixed-Fruit Medical Caddy',
  mission: { requirement1: 'Use 10 times', requirement2: 'Clear 2-8' },
  stages: [
    { stage: 'Stage 1', attributesIncreased: 'HP +135', effectLabel: 'New trait', effectText: 'SP +0.25/s' },
    { stage: 'Stage 2', attributesIncreased: 'HP +190', effectLabel: 'Drug Cocktail Administration improved', effectText: 'Restores 18%' },
  ],
} as OperatorModule);

test('every lookup prints the client\'s words where the file has them, and the record\'s English otherwise', () => {
  const text = recordTextLookups(file());
  assert.equal(text.lang, 'ja');
  assert.deepEqual(text.summon('token_001_test'), { name: 'トークン', description: '敵を1体までブロック' });
  assert.equal(text.summon('token_002_test'), null);
  assert.equal(text.summon('constructor'), null);
  assert.equal(recordTextLookups(file('zh-CN')).summon('token_001_test'), null, 'an older record has no summon text');
  assert.equal(recordTextLookups(null).summon('token_001_test'), null);
  assert.equal(text.skillName(0, 'Rapid Fire'), '高速射撃');
  assert.equal(text.skillLevel(0, 1, 'ASPD +35'), '攻撃速度+35');
  assert.equal(text.skillLevel(0, -1, 'ASPD +35'), 'ASPD +35', 'a level the record does not hold');
  assert.equal(text.skillName(1, 'Type-γ Stimpack'), 'Type-γ Stimpack', 'a skill that did not pair');
  assert.deepEqual(text.talents(talents()).map(t => [t.name, t.rows.map(r => r.description)]), [['混合薬物弾', ['自身のHPを13%回復', '自身のHPを14%回復']]]);
  assert.equal(text.talents(talents())[0].rows[1].stage, 'Elite 1', 'the row keeps its place');
  // A record with other rows than the file: the talent stays English rather than shift.
  const longer = talents(); longer[0].rows.push({ stage: 'Elite 2', potential: null, description: 'Restores 15%' });
  assert.equal(text.talents(longer)[0].name, 'Drug Cocktail Administration');
  assert.equal(text.trait('Continually loses HP'), 'HPが徐々に減少');
  assert.deepEqual(text.trait({ Base: 'a', 'Elite 2': 'b' }), { Base: 'a', 'Elite 2': 'b' }, 'a trait of another shape stays English');
  assert.equal(text.traitPhase(null, 'Continually loses HP'), 'HPが徐々に減少');
  assert.equal(text.potential(0, 'DP Cost -1'), '配置コスト-1');
  assert.equal(text.potential(1, 'Redeployment Time -4 sec'), 'Redeployment Time -4 sec');
  assert.deepEqual(text.baseSkill('control_clue_cost[000]', { name: 'Neuroticism', description: 'Morale +1.5' }), { name: '神経質', description: '制御中枢配置時、体力消費量+1.5' });
  assert.deepEqual(text.baseSkill('other', { name: 'Neuroticism', description: 'Morale +1.5' }), { name: 'Neuroticism', description: 'Morale +1.5' });
  assert.deepEqual(text.baseSkill('constructor', { name: 'X', description: 'Y' }), { name: 'X', description: 'Y' }, 'never an inherited key');
  // Nothing loaded: English everywhere.
  const english = recordTextLookups(null);
  assert.equal(english.lang, null);
  assert.equal(english.skillLevel(0, 1, 'ASPD +35'), 'ASPD +35');
  const record = module();
  assert.equal(english.module(record), record, 'the module itself, unchanged');
});

test('a module keeps its English labels as keys and shows the client\'s lines, all stages or none', () => {
  const text = recordTextLookups(file());
  const shown = text.module(module());
  assert.equal(shown.name, 'GEE-X: フルーツ味の救急箱');
  assert.deepEqual(shown.mission, { requirement1: '10回使用する', requirement2: '2-8を★3でクリア' });
  assert.deepEqual(shown.stages.map(s => [s.effectLabel, s.effectText]), [['New trait', 'SP自然回復速度+0.25sp/秒'], ['Drug Cocktail Administration improved', '自身のHPを18%回復']]);
  assert.equal(text.moduleTalentName('Drug Cocktail Administration'), '混合薬物弾');
  assert.equal(text.moduleTalentName('Unpaired'), 'Unpaired');
  assert.deepEqual(text.moduleStage('uniequip_002_haak', 1)?.effects[0], { kind: 'talentImproved', name: '混合薬物弾', text: '自身のHPを18%回復' });
  // One stage unpaired: no stage is swapped, so a stage never merges both languages.
  const half = { ...file(), modules: { uniequip_002_haak: { ...AAK.modules.uniequip_002_haak, stages: [AAK.modules.uniequip_002_haak.stages[0], null] } } } as unknown as RecordTextFile;
  const partly = recordTextLookups(half).module(module());
  assert.equal(partly.name, 'GEE-X: フルーツ味の救急箱');
  assert.deepEqual(partly.stages.map(s => s.effectText), ['SP +0.25/s', 'Restores 18%']);
  const record = module();
  text.module(record);
  assert.deepEqual(record, module(), 'the record itself is never changed');
  assert.deepEqual(moduleEffectKind('New trait'), { kind: 'newTrait' });
  assert.deepEqual(moduleEffectKind('Trait improved'), { kind: 'traitImproved' });
  assert.deepEqual(moduleEffectKind('New talent: Tal'), { kind: 'newTalent', name: 'Tal' });
  assert.deepEqual(moduleEffectKind('Tal improved'), { kind: 'talentImproved', name: 'Tal' });
  assert.equal(moduleEffectKind('Talent upgrade'), null, 'an older record\'s own label prints as recorded');
});

/* The census: every place in the operators area that prints record text goes through the
   lookups, and the logic keeps reading the record's English. */
test('the operator page and the quick preview print record text through the lookups', () => {
  const page = fs.readFileSync('pages/operators/[name].tsx', 'utf8');
  for (const through of ['recordText.trait(operator.trait)', 'recordText.skillName(index, skill.name)', 'recordText.skillLevel(activeSkillIndex', 'recordText.talents(operator.talents)',
    'recordText.potential(i, p.benefit)', 'recordText.baseSkill(bs.buffId', 'sourceModule = activeModuleIndex != null ? modules[activeModuleIndex]', 'recordText.module(sourceModule)',
    'recordText.control(activeSkill?.recoveryType)', 'recordText.control(activeSkill.activationType)', 'moduleEffectLabel(effect.label)']) {
    assert.ok(page.includes(through), `the operator page prints through ${through}`);
  }
  for (const raw of ['traitPhases(operator.trait)', 'talents={operator.talents}', '<CombatText text={activeStep.description} />', '<CombatText text={p.benefit} />', '<b>{effect.label}:</b>']) {
    assert.ok(!page.includes(raw), `the operator page prints ${raw} past the lookups`);
  }
  // Skill timing reads the English level, never the shown text.
  assert.match(page, /getSkillTiming\(activeStep, activeSkill,/);
  const preview = fs.readFileSync('components/operators/OperatorPreview.tsx', 'utf8');
  for (const through of ['recordText.traitPhase(', 'recordText.talentRow(', 'recordText.talentName(', 'recordText.skillLevel(', 'recordText.skillName(', 'recordText.moduleName(', 'recordText.moduleStage(', 'recordText.baseSkill(',
    'recordText.control(skill.recovery)', 'recordText.control(skill.activation)']) {
    assert.ok(preview.includes(through), `the quick preview prints through ${through}`);
  }
  for (const raw of ['<CombatText text={talent.description} />', '<strong>{skill.name}</strong>', '<strong>{baseSkill.name}</strong>', '{moduleStage.label &&']) {
    assert.ok(!preview.includes(raw), `the quick preview prints ${raw} past the lookups`);
  }
  assert.deepEqual([...RECORD_TEXT_LANGUAGES], ['ja', 'ko', 'zh-CN'], 'only the languages a client prints');
});

/* The game's own keyword links in a client's text: kept by place, explained in that language. */
const LINKED = {
  ...AAK,
  talents: [{ name: '混合薬物弾', rows: ['敵を<スタン>させ、侵蝕損傷を与える', '自身のHPを14%回復'] }],
  trait: 'HPが徐々に減少\n攻撃時に敵をスタンさせる',
  links: {
    'talents/0/rows/0': '3:3:ba.stun 10:4:ba.dt.erosion',
    trait: '15:3:ba.stun',
    // Stale or broken links are dropped: past the end, an unknown term, an overlap.
    'skills/0/levels/0': '0:99:ba.stun',
    'skills/0/levels/1': '0:2:ba.none 0:2:ba.stun 1:2:ba.stun',
  },
  terms: {
    'ba.stun': { name: 'スタン', description: '移動、ブロック、攻撃およびスキル発動不可' },
    'ba.dt.erosion': { name: '侵蝕損傷', description: '防御力-100', enemies: '5000の元素ダメージ' },
  },
};

test('a client\'s keyword links reach the text they were made for, and nothing else', () => {
  const linked = recordTextFiles({ ...SOURCE, text: { ...SOURCE.text, ja: { Aak: LINKED } } } as unknown as OfficialRecordTextSource, 'ja').get('char_225_haak')!;
  const lookups = recordTextLookups(linked);
  const row = lookups.talentRow(0, 0, 'English row');
  assert.equal(row, '敵を<スタン>させ、侵蝕損傷を与える');
  assert.deepEqual(lookups.marks(row), { lang: 'ja', marks: [
    { start: 3, length: 3, term: 'ba.stun', name: 'スタン', description: '移動、ブロック、攻撃およびスキル発動不可' },
    { start: 10, length: 4, term: 'ba.dt.erosion', name: '侵蝕損傷', description: '防御力-100', enemies: '5000の元素ダメージ' },
  ] });
  assert.equal(row.slice(10, 14), '侵蝕損傷');
  assert.equal(row.slice(3, 6), 'スタン');
  // A trait printed line by line finds its line's links.
  assert.deepEqual(lookups.marks('攻撃時に敵をスタンさせる')?.marks.map(mark => [mark.start, mark.term]), [[6, 'ba.stun']]);
  assert.equal(lookups.marks(lookups.skillLevel(0, 0, '')), null, 'a link past the end is dropped');
  assert.deepEqual(lookups.marks(lookups.skillLevel(0, 1, ''))?.marks.map(mark => [mark.start, mark.length]), [[0, 2]], 'an unknown term and an overlap are dropped');
  // The record's English, and a file with no links, have no marks: the English keywords explain them.
  assert.equal(lookups.marks('English row'), null);
  assert.equal(recordTextLookups(file()).marks('攻撃速度+30'), null);
  assert.equal(recordTextLookups(null).marks('anything'), null);
});

test('every page that shows record text passes its links to the keywords', () => {
  for (const file of ['pages/operators/[name].tsx', 'components/operators/OperatorPreview.tsx']) {
    const source = fs.readFileSync(file, 'utf8');
    assert.match(source, /<CombatKeywords keywords=\{[^}]+\} marks=\{recordText\.marks\}>/, `${file}: CombatKeywords takes recordText.marks`);
    // A translated base skill keeps its keywords: printed through CombatText, never as bare text.
    assert.doesNotMatch(source, /: (shown|recordText\.baseSkill\([^)]*\))\.description\}/, `${file}: a translated base skill prints through CombatText`);
  }
});

test('SP recovery and activation use separate client terms even before a description loads', () => {
  const fields = ['Auto Recovery', 'Offensive Recovery', 'Defensive Recovery', 'Auto', 'Manual', 'Passive'];
  const cases = {
    ja: ['自然回復', '攻撃回復', '被撃回復', '自動発動', '手動発動', 'パッシブ'],
    ko: ['자연 회복', '공격 회복', '피격 회복', '자동 발동', '수동 발동', '패시브'],
    'zh-CN': ['自动回复', '攻击回复', '受击回复', '自动触发', '手动触发', '被动'],
  };
  for (const lang of RECORD_TEXT_LANGUAGES) {
    const view = recordTextLookups(null, null, lang);
    assert.deepEqual(fields.map(view.control), cases[lang]);
    assert.equal(view.control('55 seconds'), '55 seconds');
    assert.equal(view.control(null), null);
    assert.equal(view.native.skill(0, 0, 'Auto Recovery', 'Manual'), false);
  }
  assert.deepEqual(fields.map(recordTextLookups(null).control), fields);
});

test('only fully paired fields suppress translation credits, including on a preview row', () => {
  const { native } = recordTextLookups(file());
  assert.equal(native.skill(0, 1, 'Auto Recovery', 'Auto'), true);
  assert.equal(native.skill(0, 2, 'Auto Recovery', 'Auto'), false);
  assert.equal(native.skill(1, 0, 'Auto Recovery', 'Auto'), false);
  assert.equal(native.skill(0, 1, 'Passive', '55 seconds'), false);
  assert.equal(native.trait('Gradually loses HP'), true);
  assert.equal(native.trait({ Base: 'Gradually loses HP' }), false);
  assert.equal(native.traitPhase(null), true);
  assert.equal(native.traitPhase('Base'), false);
  assert.equal(native.talentRow([0, 1]), true);
  assert.equal(native.talentRow([0, 2]), false);
  assert.equal(native.talentRow(undefined), false);
  const rows = [{ description: 'First', potential: null, stage: null }, { description: 'Second', potential: null, stage: null }];
  assert.equal(native.talents([{ name: 'Talent', rows }]), true);
  assert.equal(native.talents([{ name: 'Talent', rows: [rows[0]] }]), false);
  assert.equal(native.talents([{ name: 'Talent', rows: [rows[0], { ...rows[1], name: 'Another' }] }]), false);
  assert.equal(native.potentials([{ level: 2, benefit: 'DP -1' }]), true);
  assert.equal(native.potentials([{ level: 2, benefit: 'DP -1' }, { level: 3, benefit: 'ATK +10' }]), false);
  assert.equal(native.baseSkills([{ buffId: 'control_clue_cost[000]', description: 'Cost' }]), true);
  assert.equal(native.baseSkills([{ buffId: 'control_clue_cost[000]', description: 'Cost' }, { description: 'Other' }]), false);
  assert.equal(native.moduleStage('uniequip_002_haak', 1), true);
  assert.equal(native.moduleStage('uniequip_002_haak', 2), false);
  assert.equal(native.module(module()), true);
  assert.equal(native.module({ ...module(), mission: { requirement3: 'Extra' } }), false);
  assert.equal(native.module({ ...module(), stages: [...module().stages, module().stages[1]] }), false);
});

test('escaped client breaks retain UTF-16 term positions and existing real breaks without mutating release data', () => {
  const raw = '🧊冻结\\n冻结\nA\\n冻结';
  const item: RecordTextFile = {
    ...file('zh-CN'), skills: [{ name: '测试', levels: [raw] }],
    links: { 'skills/0/levels/0': '2:2:ba.frozen 6:2:ba.frozen 12:2:ba.frozen' },
    terms: { 'ba.frozen': { name: '冻结', description: '无法行动' } },
  };
  const lookups = recordTextLookups(item);
  const text = lookups.skillLevel(0, 0, 'English');
  assert.equal(text, '🧊冻结\n冻结\nA\n冻结');
  const marks = lookups.marks(text)!.marks;
  assert.deepEqual(marks.map(mark => mark.start), [2, 5, 10]);
  for (const mark of marks) assert.equal(text.slice(mark.start, mark.start + mark.length), '冻结');
  assert.equal(item.skills![0]!.levels[0], raw);
  assert.equal(item.links!['skills/0/levels/0'], '2:2:ba.frozen 6:2:ba.frozen 12:2:ba.frozen');
  assert.equal(lookups.marks('冻结')?.marks[0].start, 0);
});
