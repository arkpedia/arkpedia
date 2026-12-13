import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { languageGlossary, readGameTerms, termPattern, termProblems, termsUsed, undecidedTerms, type GameTerms } from '../../lib/i18n/gameTerms';
import { draftKeptTermProblem, draftTermNotes } from '../i18n/draftChecks';

/* Rows as arkpedia-data's game-terms stage writes them (importer/scripts/sync/sync-game-terms.mjs,
   checked against the clients 2026-12-08). */
const GLOSSARY: GameTerms = {
  version: 1,
  terms: {
    'arts-damage': { en: 'Arts damage', kind: 'damage', source: 'curated', ja: '術ダメージ', ko: '마법 대미지', 'zh-CN': '法术伤害' },
    arts: { en: 'Arts', kind: 'setting', source: 'curated', note: 'Originium Arts, the setting\'s magic.' },
    operator: { en: 'Operator', kind: 'game', source: 'curated', ja: 'オペレーター', also: { ja: ['味方'] }, ko: '오퍼레이터', 'zh-CN': '干员' },
    dp: { en: 'DP', kind: 'stat', source: 'curated', ja: 'コスト', ko: '배치 코스트', 'zh-CN': '部署费用' },
    'ba.slow': { en: 'Slow', kind: 'status', source: 'term-table', ja: '足止め', ko: '정지', 'zh-CN': '停顿' },
    'tag.1': { en: 'Guard', kind: 'recruitment-tag', source: 'recruitment-tags', ja: '前衛タイプ' },
    'elite-promotion': { en: 'Elite', kind: 'game', source: 'curated', match: '\\belite\\s*[0-2]\\b|\\bE[0-2]\\b' },
  },
};

test('a term found inside a longer one is not used, and placeholders are not words', () => {
  assert.deepEqual(termsUsed('Deals Arts damage to Operators', GLOSSARY, 'site'), ['arts-damage', 'operator']);
  assert.deepEqual(termsUsed('Arts are the setting\'s magic', GLOSSARY, 'site'), ['arts']);
  assert.deepEqual(termsUsed('View {operator} details', GLOSSARY, 'site'), []);
  assert.deepEqual(termsUsed('Unlocks at Elite 2', GLOSSARY, 'site'), ['elite-promotion']);
});

test('an abbreviation matches in capitals only and takes no plural', () => {
  assert.ok(termPattern(GLOSSARY.terms.dp).test('Gain 3 DP'));
  assert.deepEqual(termsUsed('DPS Calculator', GLOSSARY, 'site'), []);
});

test('site text is held to the curated terms; game text to status terms too; tags to neither', () => {
  assert.deepEqual(termsUsed('Slow down, Guard', GLOSSARY, 'site'), []);
  assert.deepEqual(termsUsed('Slow down, Guard', GLOSSARY, 'game'), ['ba.slow']);
});

test('a client language is held to its client\'s word or an accepted alternative', () => {
  // DeepL's German for the owner's example is no client's word; Korean is 마법, never 아츠.
  assert.deepEqual(termProblems('Deals Arts damage', '아츠 대미지를 준다', 'ko', GLOSSARY, 'game', {}), [{ id: 'arts-damage', en: 'Arts damage', expected: ['마법 대미지'] }]);
  assert.deepEqual(termProblems('Deals Arts damage', '마법 대미지를 준다', 'ko', GLOSSARY, 'game', {}), []);
  assert.deepEqual(termProblems('allied Operators', '味方', 'ja', GLOSSARY, 'site', {}), []);
});

test('a language added in Admin with no client is held to the word a person decided, and lists what is undecided', () => {
  assert.deepEqual(termProblems('Deals Arts damage', 'Zadaje obrażenia magiczne', 'pl', GLOSSARY, 'game', {}), [], 'nothing decided: nothing to hold it to');
  assert.deepEqual(undecidedTerms('Deals Arts damage', 'pl', GLOSSARY, 'game', {}), ['arts-damage']);
  const decided = { 'arts-damage': 'obrażenia Arts' };
  assert.deepEqual(termProblems('Deals Arts damage', 'Zadaje obrażenia magiczne', 'pl', GLOSSARY, 'game', decided), [{ id: 'arts-damage', en: 'Arts damage', expected: ['obrażenia Arts'] }]);
  assert.deepEqual(termProblems('Deals Arts damage', 'Zadaje obrażenia Arts', 'pl', GLOSSARY, 'game', decided), []);
  assert.deepEqual(undecidedTerms('Deals Arts damage', 'pl', GLOSSARY, 'game', decided), []);
});

test('a language read with the English client keeps the game\'s English words', () => {
  assert.deepEqual(termProblems('Deals Arts damage', 'Verursacht Kunstschaden', 'de', GLOSSARY, 'game', {}), [{ id: 'arts-damage', en: 'Arts damage', expected: ['Arts'] }]);
  assert.deepEqual(termProblems('Deals Arts damage', 'Verursacht Arts-Schaden', 'de', GLOSSARY, 'game', {}), [], 'Arts kept, damage in German');
  assert.deepEqual(termProblems('Unlocks at Elite 2', 'Débloqué à E2', 'fr', GLOSSARY, 'site', {}), [], 'E2 is Elite 2');
  assert.deepEqual(termProblems('Unlocks at Elite 2', 'Débloqué à Élite 2', 'fr', GLOSSARY, 'site', {}), [{ id: 'elite-promotion', en: 'Elite', expected: ['Elite'] }]);
  assert.deepEqual(termProblems('Allied Operators', 'Opérateurs alliés', 'fr', GLOSSARY, 'site', {}), [], 'Operator is translated');
  assert.deepEqual(undecidedTerms('Deals Arts damage', 'de', GLOSSARY, 'game', {}), [], 'nothing left for a person to decide');
  // The class and base room names, matched only as the game capitalises them.
  assert.deepEqual(termProblems('Two Guards and a Factory', 'Deux gardes et une usine', 'fr', GLOSSARY, 'site', {}).map(term => term.id), ['class.guard', 'room.factory']);
  assert.deepEqual(termProblems('Two Guards and 4 Factories', 'Deux Guards et 4 Factories', 'fr', GLOSSARY, 'site', {}), []);
  assert.deepEqual(termProblems('Stay on guard', 'Reste sur tes gardes', 'fr', GLOSSARY, 'site', {}), []);
  assert.deepEqual(termProblems('Recruitment Office', 'Oficina de reclutamiento', 'es', GLOSSARY, 'site', {}), [], 'the Recruitment Office is no base Office');
  assert.deepEqual(termProblems('Thanks, Cookie Supporter', 'Merci, soutien Cookie', 'fr', GLOSSARY, 'site', {}), [], 'a Patreon tier is no Supporter');
  // A person's decided word still wins over the English.
  assert.deepEqual(termProblems('Deals Arts damage', 'Verursacht Arts-Schaden', 'de', GLOSSARY, 'game', { 'arts-damage': 'Arts-Schaden' }), []);
  // Traditional Chinese writes the Chinese client's words, so it is not one.
  assert.deepEqual(termProblems('Deals Arts damage', '造成法術傷害', 'zh-TW', GLOSSARY, 'game', {}), []);
});

test('no glossary file is null, and a file of another shape throws', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'game-terms-'));
  try {
    assert.equal(readGameTerms(root), null);
    fs.mkdirSync(path.join(root, 'data'));
    fs.writeFileSync(path.join(root, 'data/game-terms.json'), JSON.stringify(GLOSSARY));
    assert.deepEqual(readGameTerms(root), GLOSSARY);
    fs.writeFileSync(path.join(root, 'data/game-terms.json'), JSON.stringify({ version: 1, terms: { x: { kind: 'stat' } } }));
    assert.throws(() => readGameTerms(root), /x has no English or kind/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('the editor is sent one language\'s site terms, and checks a translation against them as the full glossary would', () => {
  const ko = languageGlossary(GLOSSARY, 'ko');
  assert.ok(Object.values(ko.terms).every(term => !term.ja && !term['zh-CN']), 'only the language\'s own words');
  assert.ok(!Object.keys(ko.terms).includes('ba.slow'), 'status terms are not site text');
  for (const [english, korean] of [['Deals Arts damage to Operators', '아츠 대미지를 준다'], ['Unlocks at Elite 2', '정예화 2에 해금']]) {
    assert.deepEqual(termProblems(english, korean, 'ko', ko, 'site', {}), termProblems(english, korean, 'ko', GLOSSARY, 'site', {}));
  }
  assert.deepEqual(Object.keys(languageGlossary(GLOSSARY, 'pl').terms), [], 'no client and nobody decided: nothing to check');
  const fr = languageGlossary(GLOSSARY, 'fr');
  assert.ok(['arts-damage', 'dp', 'elite-promotion', 'class.guard', 'room.factory', 'mastery'].every(id => id in fr.terms), 'the glossary includes both English client labels and French gaming terms');
  assert.ok('operator' in fr.terms && fr.terms['class.guard'].caseSensitive);
  for (const [english, french] of [['Two Guards', 'Deux gardes'], ['Unlocks at Elite 2', 'Débloqué à E2']]) {
    assert.deepEqual(termProblems(english, french, 'fr', fr, 'site', {}), termProblems(english, french, 'fr', GLOSSARY, 'site', {}));
  }
});

test('a drafted translation gets a note for each game term it names another way, and none outside the client languages', () => {
  assert.deepEqual(draftTermNotes('ko', 'Deals Arts damage', '아츠 대미지를 준다', GLOSSARY), ['"Arts damage" is "마법 대미지" in the game.']);
  assert.deepEqual(draftTermNotes('ko', 'Deals Arts damage', '마법 대미지를 준다', GLOSSARY), []);
  assert.deepEqual(draftTermNotes('fr', 'Deals Arts damage', 'Inflige des dégâts', GLOSSARY), []);
  assert.deepEqual(draftTermNotes('ko', 'Deals Arts damage', '아츠 대미지를 준다', null), [], 'no glossary in the data yet');
});

test('a draft for an English-client language that translates a game word is a problem', () => {
  assert.equal(draftKeptTermProblem('de', 'operators:x', 'Deals Arts damage', 'Verursacht Kunstschaden', GLOSSARY), 'Keep the game\'s English: "Arts damage".');
  assert.equal(draftKeptTermProblem('de', 'operators:x', 'Deals Arts damage', 'Verursacht Arts-Schaden', GLOSSARY), null);
  assert.equal(draftKeptTermProblem('de', 'enemies:statusName.Stun', 'Stun', 'Betäubung', GLOSSARY), 'Keep the game\'s word: "Stun".');
  assert.equal(draftKeptTermProblem('de', 'enemies:statusName.Stun', 'Stun', 'Stun', GLOSSARY), null);
  assert.equal(draftKeptTermProblem('ko', 'operators:x', 'Deals Arts damage', '아츠 대미지를 준다', GLOSSARY), null, 'a client language gets notes instead');
  assert.equal(draftKeptTermProblem('de', 'record-techniques:x', 'Slow down', 'Verlangsamen', GLOSSARY), null, 'status words are kept as labels only');
});

test('Block, Potential and Supporter, which the English also uses in their everyday sense, are a note, not a problem', () => {
  const glossary: GameTerms = { version: 1, terms: { ...GLOSSARY.terms, block: { en: 'Block', kind: 'stat', source: 'curated' } } };
  assert.equal(draftKeptTermProblem('de', 'privacy:x', 'Refusing does not block the pages', 'Ablehnen sperrt die Seiten nicht', glossary), null);
  assert.deepEqual(draftTermNotes('de', 'Refusing does not block the pages', 'Ablehnen sperrt die Seiten nicht', glossary), ['"Block" stays in English where it means the game\'s Block; translate it where it does not.']);
  assert.deepEqual(draftTermNotes('de', 'Block 3', 'Block 3', glossary), []);
});

test('Skill and Module follow local player vocabulary without changing the official clients', () => {
  const terms = readGameTerms();
  if (!terms) return;
  for (const lang of ['de','es','fr','hi','id','it','ms','pt-BR','pt-PT','ru','th','vi','zh-TW','ja','ko','zh-CN']) {
    const pack = JSON.parse(fs.readFileSync(`lib/i18n/starter/${lang}.json`, 'utf8'));
    assert.deepEqual(termProblems('Skill', pack['operators:section.skills'], lang, terms, 'site', {}), [], lang);
    assert.deepEqual(termProblems('Module', pack['operators:section.modules'], lang, terms, 'site', {}), [], lang);
  }
  assert.deepEqual(termProblems('Skill and Module', 'Fähigkeit und Modi', 'de', terms, 'game', {}).map(x => x.id), ['module','skill']);
  assert.deepEqual(termProblems('Skill and Module', 'Навык с модулем', 'ru', terms, 'game', {}), []);
  assert.deepEqual(termProblems('Skill and Module', 'Habilidad con módulo', 'es', terms, 'game', {}), []);
  assert.deepEqual(termProblems('Skill and Module', 'スキルとモジュール', 'ja', terms, 'game', {}), []);
});

test('operator vocabulary uses local gaming terms, including inflections and compounds', async () => {
  const { OPERATOR_TERMS, termForms } = await import('../../lib/i18n/gameTermCheck');
  const terms = readGameTerms()!;
  const source = 'Operator, Skill, Module, Talent, Trust, Potential, Mastery, Base Skills';
  for (const [lang, words] of Object.entries(OPERATOR_TERMS)) {
    const glossary = languageGlossary(terms, lang);
    assert.deepEqual(termsUsed(source, glossary, 'site'), Object.keys(words).sort(), lang);
    assert.deepEqual(termsUsed('Base Skill', glossary, 'site'), ['baseSkill'], lang);
    for (const [id, forms] of Object.entries(words)) assert.deepEqual(termForms(glossary.terms[id], lang, {}, id), forms);
    for (const example of [0, -1]) {
      const translated = Object.values(words).map(forms => forms.at(example)).join(', ');
      assert.deepEqual(termProblems(source, translated, lang, terms, 'site', {}), [], lang);
    }
  }
  assert.deepEqual(termProblems('Trust, Mastery and Potential', 'Confiance, maîtrise et potentiel', 'fr', terms, 'site', {}), []);
  assert.deepEqual(termProblems('Potential injury', 'Mögliche Verletzung', 'de', terms, 'site', {}), []);
  assert.deepEqual(termProblems('Trust this browser', 'Ce navigateur est fiable', 'fr', terms, 'site', {}), []);
  assert.deepEqual(termProblems('Potential 4', 'Domínio 4', 'pt-BR', terms, 'site', {}).map(t => t.id), ['potential']);
  assert.deepEqual(termProblems('Operator', 'Cán sự', 'vi', terms, 'site', {}).map(t => t.id), ['operator']);
  assert.deepEqual(termProblems('Base Skills', '後勤技能', 'zh-TW', terms, 'site', {}), []);
  assert.deepEqual(termProblems('Talent', '才能', 'ja', terms, 'site', {})[0].expected, ['素質']);
});
