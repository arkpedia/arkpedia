import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { languageGlossary, readGameTerms, termPattern, termProblems, termsUsed, undecidedTerms, type GameTerms } from '../../lib/i18n/gameTerms';
import { draftTermNotes } from '../i18n/draftChecks';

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
    'elite-promotion': { en: 'Elite', kind: 'game', source: 'curated', match: '\\belite\\s*[0-2]\\b' },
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

test('a language with no client is held to the word a person decided, and lists what is undecided', () => {
  assert.deepEqual(termProblems('Deals Arts damage', 'Verursacht Kunstschaden', 'de', GLOSSARY, 'game', {}), [], 'nothing decided: nothing to hold it to');
  assert.deepEqual(undecidedTerms('Deals Arts damage', 'de', GLOSSARY, 'game', {}), ['arts-damage']);
  const decided = { 'arts-damage': 'Arts-Schaden' };
  assert.deepEqual(termProblems('Deals Arts damage', 'Verursacht Kunstschaden', 'de', GLOSSARY, 'game', decided), [{ id: 'arts-damage', en: 'Arts damage', expected: ['Arts-Schaden'] }]);
  assert.deepEqual(termProblems('Deals Arts damage', 'Verursacht Arts-Schaden', 'de', GLOSSARY, 'game', decided), []);
  assert.deepEqual(undecidedTerms('Deals Arts damage', 'de', GLOSSARY, 'game', decided), []);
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
  assert.deepEqual(Object.keys(languageGlossary(GLOSSARY, 'fr').terms), [], 'no client and nobody decided: nothing to check');
});

test('a drafted translation gets a note for each game term it names another way, and none outside the client languages', () => {
  assert.deepEqual(draftTermNotes('ko', 'Deals Arts damage', '아츠 대미지를 준다', GLOSSARY), ['"Arts damage" is "마법 대미지" in the game.']);
  assert.deepEqual(draftTermNotes('ko', 'Deals Arts damage', '마법 대미지를 준다', GLOSSARY), []);
  assert.deepEqual(draftTermNotes('fr', 'Deals Arts damage', 'Inflige des dégâts', GLOSSARY), []);
  assert.deepEqual(draftTermNotes('ko', 'Deals Arts damage', '아츠 대미지를 준다', null), [], 'no glossary in the data yet');
});
