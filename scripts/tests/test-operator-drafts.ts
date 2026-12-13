import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { operatorAddress, operatorSourceLanguage } from '../../lib/i18n/operatorAddress';
import { sourceHash } from '../../lib/i18n/siteText';
import { draftWord, OPERATOR_DRAFT_LANGUAGES, operatorDraftPath, parseOperatorDraft, type OperatorDraft } from '../../lib/i18n/operatorDraft';
import { recordTextLookups } from '../../lib/i18n/useOperatorRecordText';
import { operatorStoryLookups } from '../../lib/i18n/useOperatorStory';
import { operatorLinker, traditionalBaseTerms } from '../i18n/operatorLinks';
import { operatorDraftProblem, operatorSources, reviewedRankVariants } from '../i18n/operatorSources';
import type { OperatorVoiceLine } from '../../lib/operators/operatorVoices';

const id = 'char_291_aglina';
const draft: OperatorDraft = { version: 1, lang: 'de', id, text: {
  'Quick Charge': 'Schnellladung', 'ATK +40% on activation': 'Bei Aktivierung ATK +40%', 'DP Cost -1': 'DP-Kosten -1',
  'Clear 2-7': 'Schließe 2-7 ab', Slow: 'Verlangsamung', 'Works in Siracusa.': 'Arbeitet in Siracusa.',
  'Talk 1': 'Gespräch 1', 'Hello, {@nickname}.': 'Hallo, {@nickname}.', File: 'Akte',
} };

test('rejected drafts cannot return for the same source and language', () => {
  // Fingerprint the source/value pair, never a word in isolation. An improved
  // translation can replace the fallback without changing this fixture.
  const { operators, starter } = JSON.parse(fs.readFileSync('scripts/tests/fixtures/rejected-drafts.json', 'utf8')) as {
    operators: Record<string, string[]>; starter: Record<string, string>;
  };
  for (const [lang, fingerprints] of Object.entries(operators)) {
    const rejected = new Set(fingerprints);
    const text = JSON.parse(fs.readFileSync(`lib/i18n/operator-drafts/${lang}.json`, 'utf8')) as Record<string, string>;
    for (const [source, value] of Object.entries(text)) {
      const pair = sourceHash(source + '\0' + value);
      assert.ok(!rejected.has(pair), `${lang} rejected draft ${pair}`);
    }
  }
  const thai = JSON.parse(fs.readFileSync('lib/i18n/starter/th.json', 'utf8'));
  const { th } = JSON.parse(fs.readFileSync('scripts/build/operator-label-revisions.json', 'utf8'));
  for (const [key, previous] of Object.entries(starter)) {
    assert.notEqual(sourceHash(thai[key]), previous, key);
    assert.ok(th[key]?.includes(previous), `Missing previous AI value guard for ${key}`);
  }
});

test('an original effect keeps its own spans and the local glossary without claiming a translation', () => {
  const source = 'Gain 1 Shield. When the Shield breaks, restore 7 SP.';
  const terms = { 'ba.shield': { name: 'โล่', description: 'ป้องกันความเสียหาย' } };
  const words = { [source]: source };
  const link = operatorLinker('th', [{ term: 'ba.shield', text: 'Shield' }], terms, words);
  const draft: OperatorDraft = { version: 1, lang: 'th', id, text: {}, ...link({}, [source], words) };
  const record = recordTextLookups(null, draft);
  assert.equal(record.translate(source), source);
  const shown = record.marks(source);
  assert.equal(shown?.sourceLang, 'en');
  assert.equal(shown?.lang, 'th');
  assert.deepEqual(shown.marks.map(({ start, length }) => source.slice(start, start + length)), ['Shield', 'Shield']);
  assert.equal(shown.marks[0].description, terms['ba.shield'].description);
  assert.equal(record.marks('An ordinary Shield'), null);
  assert.equal(operatorSourceLanguage('Archive File 1'), 'en');
  assert.equal(operatorSourceLanguage('档案资料一'), 'zh-CN');
});

test('draft files are isolated by version, language and operator, outside the official clients', () => {
  for (const lang of ['en', 'ja', 'ko', 'zh-CN', 'xx']) assert.equal(operatorDraftPath(lang, id), null);
  assert.equal(operatorDraftPath('de', '../potentials'), null);
  assert.equal(operatorDraftPath('de', id), '/_operator-drafts/de/char_291_aglina.json');
  assert.equal(operatorDraftPath('zh-TW', 'synergies'), '/_operator-drafts/zh-TW/synergies.json');
  for (const changes of [{ version: 2 }, { lang: 'th' }, { id: 'char_002_amiya' }, { text: [] }, { text: { key: 3 } }, { text: { key: ' ' } }]) {
    assert.equal(parseOperatorDraft({ ...draft, ...changes }, 'de', id), null);
  }
  assert.equal(parseOperatorDraft(draft, 'de', id), draft);
  assert.equal(draftWord(draft, 'toString'), 'toString');
});

test('game text follows the original sentence while keys, timing and effects remain English', () => {
  const view = recordTextLookups(null, draft);
  assert.equal(view.skillName(0, 'Quick Charge'), 'Schnellladung');
  assert.equal(view.skillLevel(0, 0, 'ATK +40% on activation'), 'Bei Aktivierung ATK +40%');
  assert.equal(view.skillLevel(0, 0, 'ATK +45% on activation'), 'ATK +45% on activation');
  assert.equal(view.potential(0, 'DP Cost -1'), 'DP-Kosten -1');
  assert.deepEqual(view.trait({ 'Elite 1': 'Slow' }), { 'Elite 1': 'Verlangsamung' });
  assert.equal(view.baseSkill('buff', { name: 'Quick Charge', description: 'Slow' }).description, 'Verlangsamung');
  const row = { name: 'Quick Charge', rows: [{ description: 'Slow', stage: 'Elite 1', potential: null }] };
  assert.equal(view.talents([row])[0].rows[0].description, 'Verlangsamung');
  assert.equal(row.rows[0].description, 'Slow');
  const stage = { stage: 'Stage 1', effectText: 'Slow', effectLabel: 'New trait', attributesIncreased: 'ATK +1' };
  const shown = view.module({ name: 'Quick Charge', mission: { requirement1: 'Clear 2-7' }, stages: [stage] });
  assert.equal(shown.mission?.requirement1, 'Schließe 2-7 ab');
  assert.equal(shown.stages[0], stage);
  assert.equal(view.translate(shown.stages[0].effectText), 'Verlangsamung');
  const official = recordTextLookups({ version: 1, lang: 'ja', id, trait: '足止め' }, draft);
  assert.equal(official.trait('Slow'), '足止め');
  assert.equal(official.skillName(0, 'Quick Charge'), 'Quick Charge');
});

test('subtitles, titles and archive entries fall back independently without touching audio identity', () => {
  const story = operatorStoryLookups(null, draft);
  assert.equal(story.profile('Works in Siracusa.').text, 'Arbeitet in Siracusa.');
  const file = story.file({ section: 'File', description: 'Revised story', unlock: '' });
  assert.equal(file.title, 'Akte');
  assert.equal(file.lang, undefined);
  const line: OperatorVoiceLine = { id: 'CN_001', title: 'Talk 1', text: 'Hello, {@nickname}.', order: 1, category: 'profile', status: 'current', unlock: null };
  const [shown] = story.voiceLines('outfit', [line]);
  assert.equal(shown.text, 'Hallo, {@nickname}.');
  assert.equal(shown.lang, 'de');
  assert.equal(shown.id, line.id);
  assert.equal(line.title, 'Talk 1');
  const [stale] = story.voiceLines(null, [{ ...line, text: 'Changed' }]);
  assert.equal(stale.title, 'Gespräch 1');
  assert.equal(stale.lang, undefined);
  assert.equal(operatorStoryLookups({ version: 1, lang: 'ko', id }, draft).profile('Works in Siracusa.').text, 'Works in Siracusa.');
});

test('profile introductions preserve the operator’s role, companions and shared forms', () => {
  const { records } = operatorSources([]);
  const forms = ['char_002_amiya', 'char_1001_amiya2', 'char_1037_amiya3'];
  for (const lang of OPERATOR_DRAFT_LANGUAGES) {
    const text = JSON.parse(fs.readFileSync(`lib/i18n/operator-drafts/${lang}.json`, 'utf8')) as Record<string, string>;
    const intro = (id: string) => {
      const source = records[id].profile[0];
      const result = operatorStoryLookups(null, { version: 1, lang, id, text }).profile(source);
      assert.equal(result.lang, lang, `${id} should have a ${lang} introduction`);
      return result.text;
    };
    assert.equal(new Set(forms.map(intro)).size, 1, lang);
    const mage = intro('char_4141_marcil');
    assert.match(mage, /Laios|萊歐斯/, lang);
    assert.match(mage, /Falin|Фалин|法琳/, lang);
    if (lang === 'de') {
      assert.match(mage, /Magierin/);
      assert.match(intro('char_236_rope'), /Einbrecherin/);
      assert.match(intro('char_4087_ines'), /Söldnerin/);
      assert.match(intro('char_150_snakek'), /sie als Defender/);
    }
  }
});

test('subtitles and files display a single anonymous title and retain explicit forms of address', () => {
  assert.equal(operatorAddress('Hello, Dr. {@nickname}.'), 'Hello, Doctor.');
  assert.equal(operatorAddress('Dr.{@nickname}, guten Tag!', 'de'), 'Doktor, guten Tag!');
  assert.equal(operatorAddress('Doktor {@nickname}, halo!', 'id'), 'Dokter, halo!');
  assert.equal(operatorAddress('Dokter {@nickname}, halo!', 'id'), 'Dokter, halo!');
  assert.equal(operatorAddress('Doktor {@nickname}, hai!', 'ms'), 'Doktor, hai!');
  assert.equal(operatorAddress('{@nickname}博士，您好。', 'zh-TW'), '博士，您好。');
  assert.equal(operatorAddress('{@nickname} 박사님', 'ko'), '박사님');
  assert.equal(operatorAddress('{@nickname}、おはよう。', 'ja'), 'ドクター、おはよう。');
  assert.equal(operatorAddress('Для доктора {@nickname}', 'ru'), 'Для доктора');
  assert.equal(operatorAddress('Professor {@nickname}.'), 'Professor.');
  assert.equal(operatorAddress('你好，{@nickname}老師。', 'zh-TW'), '你好，老師。');
  assert.equal(operatorAddress('在Dr.{@nickname}的提议下'), '在博士的提议下');
  assert.equal(operatorAddress('Dr. Kelsey'), 'Dr. Kelsey');
});

test('the build checks modifiers and placeholders, and keeps guide approvals outside game text', () => {
  assert.equal(operatorDraftProblem('ATK +50%', 'ATK -50%', 'skills', 'fr'), 'game values changed');
  assert.equal(operatorDraftProblem('Hi {@nickname}', 'Hola', 'voices', 'es'), 'placeholder mismatch');
  assert.equal(operatorDraftProblem('Every 2s, +3 SP', '+3 SP alle 2s', 'skills', 'de'), null);
  assert.equal(operatorDraftProblem('Hi {@nickname}', '你好', 'voices', 'zh-TW'), 'placeholder mismatch');
  assert.equal(operatorDraftProblem('Hi {@nickname}', '你好，{@nickname}', 'voices', 'zh-TW'), null);
  const extraction = fs.readFileSync('scripts/i18n/operatorSources.ts', 'utf8');
  assert.doesNotMatch(extraction, /\.recommendation|\.explanation/);
  const scripts = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts;
  assert.match(scripts['generate:public'], /npm run i18n:operators -- --build/);
});

test('translated combat links match the source status only, use UTF-16 offsets, and avoid substrings', () => {
  const terms = {
    'ba.weightless': { name: 'Schwerelosigkeit', description: 'Gewicht -1', aliases: ['schwerelos'] },
    'ba.stun': { name: 'Betäubung', description: 'Kein Angriff' },
    'ba.shield': { name: 'Schild', description: 'Schild' },
    'ba.physhield': { name: 'Physischer Schild', description: 'Gegen physischen Schaden' },
  };
  const link = operatorLinker('de', [
    { text: 'Weightless', term: 'ba.weightless' }, { text: 'Stunned', term: 'ba.stun' },
    { text: 'Shield', term: 'ba.shield' }, { text: 'Physical Shield', term: 'ba.physhield' },
  ], terms, {});
  const text = {
    'Applies Weightless': '🔻 Schwerelosigkeit und Betäubung',
    'Inflict Weightless': 'Der Gegner wird schwerelos.',
    'Applies Physical Shield': 'Physischer Schild',
    'Grants Shield': 'Schildkröte',
    Unrelated: 'Ein Schild',
  };
  const linked = link({}, Object.keys(text), text);
  const view = recordTextLookups(null, { ...draft, text, ...linked });
  assert.deepEqual(view.marks(text['Applies Weightless'])?.marks, [{ start: 3, length: 16, term: 'ba.weightless', name: 'Schwerelosigkeit', description: 'Gewicht -1' }]);
  assert.equal(view.marks(text['Inflict Weightless'])?.marks[0]?.term, 'ba.weightless');
  assert.equal(view.marks(text['Applies Physical Shield'])?.marks[0]?.term, 'ba.physhield');
  assert.equal(view.marks(text['Grants Shield'])?.marks.length, 0);
  assert.equal(view.marks(text.Unrelated)?.marks.length, 0);
  assert.equal(view.marks('English fallback'), null);
  assert.equal(view.marks(text['Applies Physical Shield'] + '\n' + text['Inflict Weightless'])?.marks.length, 2);
});

test('base links use the individual buff, preserve roster names, and keep unrelated glossary entries out', () => {
  const link = operatorLinker('de', [], {}, {});
  const description = 'Works with Laterano';
  const keywords = [{ name: 'Laterano', term: 'cc.g.laterano', text: 'Laterano', definition: 'Includes the following Operators:\nExusiai, Mostima' }];
  const text = { [description]: 'Arbeitet mit Laterano' };
  const linked = link({ baseSkills: [{ buffId: 'buff', name: 'Test', icon: null, facility: null, eliteLevel: null, keywords, description }] }, [], text);
  assert.equal(linked.terms?.['cc.g.laterano'].description, 'Zugehörige Operatoren:\nExusiai, Mostima');
  assert.deepEqual(link({}, [], text), {});
});

test('identical base descriptions use each buff’s own Traditional Chinese definition', () => {
  const description = 'Special bonuses apply';
  const localized = '獲得特殊加成';
  const text = { [description]: localized };
  const baseSkills = ['one', 'two'].map(buffId => ({
    buffId, name: 'Abyssal', description, icon: null, facility: null, eliteLevel: null,
    keywords: [{ term: 'cc.' + buffId, text: 'Special bonuses', name: 'Special bonuses', definition: buffId }],
  }));
  const base = traditionalBaseTerms([{
    id, baseSkills: { one: { name: '技能', description: '获得特殊加成' } },
    links: { 'baseSkills/one/description': '2:4:cc.one' },
    terms: {
      'cc.one': { name: '奖励', description: '制造站+5%' },
      'cc.two': { name: '特殊加成', description: '制造站+10%' },
    },
  }]);
  const linked = operatorLinker('zh-TW', [], {}, text, undefined, base)({ baseSkills }, [], text);
  const view = recordTextLookups(null, { ...draft, lang: 'zh-TW', text, ...linked });
  assert.equal(view.marks(localized, 'one')?.marks[0]?.name, '獎勵');
  assert.equal(view.marks(localized, 'one')?.marks[0]?.description, '製造站+5%');
  assert.equal(view.marks(localized, 'two')?.marks[0]?.description, '製造站+10%');
});

test('Chinese terms need no spaces between words', () => {
  const link = operatorLinker('zh-TW', [{ term: 'ba.weightless', text: 'Weightless' }], {
    'ba.weightless': { name: '失重', description: '重量等級降低1級' },
  }, {});
  const text = { 'Applies Weightless': '使敵人失重一段時間' };
  assert.equal(link({}, Object.keys(text), text).links?.[text['Applies Weightless']], '3:2:ba.weightless');
});

test('Thai and Chinese terms can touch numbers while Latin words retain boundaries', () => {
  for (const [lang, name] of [['zh-TW', '停頓'], ['th', 'สโลว์']]) {
    const link = operatorLinker(lang, [{ term: 'ba.sluggish', text: 'Slow' }], {
      'ba.sluggish': { name, description: name },
    }, {});
    const text = { 'Applies Slow': `目標${name}1秒 2${name} Slowdown 3Slow Slow4 Slow` };
    const marks = link({}, Object.keys(text), text).links?.[text['Applies Slow']];
    assert.deepEqual(marks?.split(' ').map(mark => {
      const [start, length] = mark.split(':').map(Number);
      return text['Applies Slow'].slice(start, start + length);
    }), [name, name, 'Slow']);
  }
});

test('equipment, titles and stat modifiers do not grant similarly named statuses', () => {
  const { combat, records } = operatorSources([]);
  const keywords = JSON.parse(fs.readFileSync('data/combat-keywords.json', 'utf8'));
  const terms = JSON.parse(fs.readFileSync('lib/i18n/operator-terms/de.json', 'utf8'));
  const link = operatorLinker('de', keywords, terms, {});
  const equipment = ['char_1044_hsgma2', 'char_136_hsguma', 'char_1034_jesca2', 'char_4130_luton', 'char_4123_ela'];
  for (const id of equipment) {
    const lines = [...combat[id]].filter(s => /\bshield\b/i.test(s));
    assert.ok(lines.length, id);
    const text = Object.fromEntries(lines.map(line => [line, 'Schild']));
    assert.equal(link({}, lines, text).terms?.['ba.shield'], undefined, id);
  }
  assert.ok(records.char_1034_jesca2.summons.includes('Mobile Riot Shield'));
  assert.equal(combat.char_1034_jesca2.has('Mobile Riot Shield'), false);
  const statuses = [...combat.char_2014_nian].filter(s => /\bshields?\b/i.test(s));
  assert.ok(statuses.length);
  for (const line of statuses) {
    assert.equal(link({}, [line], { [line]: '3 Schilde' }).links?.['3 Schilde'], '2:7:ba.shield');
  }
  const ordinary = {
    'SP recovery is slowed except when blocking enemies': 'Verlangsamung',
    'Slows the movement speed of enemies by 10%': 'Verlangsamung',
    'Causes adjacent tiles to burn for 3s': 'Burn',
    'A Crystal Barrier blocks all damage': 'Barriere',
    'Gains 20% Physical damage reduction': 'Damage Reduction',
  };
  assert.deepEqual(link({}, Object.keys(ordinary), ordinary), {});
});

test('inflected combat verbs link the intended effects, not ordinary movement or barrier recovery', () => {
  const keywords = JSON.parse(fs.readFileSync('data/combat-keywords.json', 'utf8'));
  const terms = JSON.parse(fs.readFileSync('lib/i18n/operator-terms/de.json', 'utf8'));
  const seen: string[] = [];
  const link = operatorLinker('de', keywords, terms, {}, (_, term, state) => {
    assert.equal(state, 'linked');
    seen.push(term);
  });
  const examples = {
    'Lures enemies': 'ba.attract', 'Replenishes 1 bullet': 'ba.addbullet',
    'Moves to the target tile': 'ba.addash', 'Steals 50 ATK': 'ba.steal',
    'Slowing the target': 'ba.sluggish', 'Binding enemies': 'ba.root',
    'Prioritizes Sleeping targets': 'ba.sleep', 'Feared enemy': 'ba.fear',
    'Frightening nearby enemies': 'ba.tremble', 'Removes negative statuses': 'ba.debuff',
  };
  const text = Object.fromEntries(Object.entries(examples).map(([source, term]) => [source, terms[term].name]));
  link({}, [...Object.keys(text), 'If the enemy moves', 'This effect replenishes over time'], text);
  assert.deepEqual(seen, Object.values(examples));
});

test('status audit includes missing and unchanged effects as well as translated lines', () => {
  const seen: Record<string, string> = {};
  const text = { 'Grants Shield': 'Schild', 'Gain Shield': 'Abwehr' };
  const link = operatorLinker('de', [{ text: 'Shield', term: 'ba.shield' }], {
    'ba.shield': { name: 'Schild', description: 'Blockiert Schaden.' },
  }, { ...text, '1 Shield': '1 Shield' }, (source, _, status) => { seen[source] = status; });
  const description = 'Works with Laterano';
  const keywords = [{ name: 'Laterano', term: 'cc.g.laterano', text: 'Laterano', definition: 'Includes the following Operators:' }];
  link({ baseSkills: [{ buffId: 'buff', name: 'Test', icon: null, facility: null, eliteLevel: null, keywords, description }] },
    [...Object.keys(text), '1 Shield', '2 Shields', 'Mobile Riot Shield'], text);
  assert.deepEqual(seen, {
    'Grants Shield': 'linked', 'Gain Shield': 'unmatched', '1 Shield': 'unchanged', '2 Shields': 'missing', [description]: 'missing',
  });
});

test('only explicitly reviewed numeric Skill variants cross a data release in either direction', () => {
  const en = (value: number) => 'Deal ' + value + '% ATK to 2 targets';
  const de = (value: number) => 'Fügt 2 Zielen ' + value + '% ATK zu';
  const repeated = ['20% ATK and 20% DEF', '30% ATK and 30% DEF'];
  const ambiguous = { [repeated[0]]: '20% DEF und 20% ATK', '25% ATK and 20% DEF': '25% DEF und 20% ATK' };
  assert.equal(reviewedRankVariants({ one: { skills: repeated } }, { one: [repeated] })(ambiguous).size, 0);
  const words = Object.fromEntries([300, 335, 355].map(n => [en(n), de(n)]));
  for (const [active, upcoming] of [[335, 355], [355, 335]]) {
    const skills = [en(300), en(active)];
    const other = [en(375)];
    const rankExtras = reviewedRankVariants({ one: { skills }, two: { talents: other } }, { one: [skills] });
    const extras = rankExtras({ ...words, [en(375)]: de(375) });
    assert.deepEqual([...extras.keys()], ['one']);
    assert.deepEqual([...extras.get('one')!.keys()], [en(upcoming)]);
    assert.equal(rankExtras({ ...words, [en(upcoming)]: de(active) }).size, 0, 'wrong modifier');
    assert.equal(rankExtras({ ...words, [en(upcoming)]: de(upcoming).replace('Zielen', 'Verbündeten') }).size, 0, 'different meaning');
    assert.equal(rankExtras({ ...words, [en(upcoming)]: de(upcoming).replace('2 Zielen', '3 Zielen') }).size, 0, 'different target count');
    assert.equal(reviewedRankVariants({ one: { skills } }, { one: [skills, other] })(words).size, 0, 'shared template across Skills');
    assert.equal(reviewedRankVariants({ one: { skills } }, { one: [skills], two: [other] })(words).size, 0, 'shared across operators');
  }
});

test('the English synergy file is limited to quotations, outside official operator drafts', () => {
  assert.equal(operatorDraftPath('en', 'synergies'), '/_operator-drafts/en/synergies.json');
  assert.equal(operatorDraftPath('en', id), null);
  for (const lang of ['ja', 'ko', 'zh-CN']) assert.equal(operatorDraftPath(lang, 'synergies'), null);
});
