import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STARTER_LANGUAGES } from '../../lib/i18n/languages';
import type { SkillRecommendationEntry } from '../../lib/operators/operatorTypes';
import { recommendationsTellApart, hasMasteryGuidance, hasMasteryPriority, masteryOrderLabel, masteryPriorityGroups } from '../../lib/operators/skillRecommendation';

test('mastery ranks use the language of the reader without changing editorial keys', () => {
  const examples = {
    de: ['1.', '2.', '3.'], es: ['1.ª', '2.ª', '3.ª'], fr: ['1re', '2e', '3e'], it: ['1ª', '2ª', '3ª'],
    ja: ['1位', '2位', '3位'], ko: ['1순위', '2순위', '3순위'], ru: ['1-й', '2-й', '3-й'],
    'zh-CN': ['第1', '第2', '第3'], 'zh-TW': ['第1', '第2', '第3'],
    'pt-BR': ['1ª', '2ª', '3ª'], 'pt-PT': ['1.ª', '2.ª', '3.ª'],
    id: ['ke-1', 'ke-2', 'ke-3'], ms: ['ke-1', 'ke-2', 'ke-3'], hi: ['पहली', 'दूसरी', 'तीसरी'],
    th: ['ที่ 1', 'ที่ 2', 'ที่ 3'], vi: ['Thứ 1', 'Thứ 2', 'Thứ 3'],
  };
  assert.deepEqual(Object.keys(examples).sort(), [...STARTER_LANGUAGES].sort());
  const ranks = ['1st', '2nd', '3rd', '4th', '5th', '6th'];
  for (const [locale, expected] of Object.entries(examples)) {
    const translated = ranks.map(order => masteryOrderLabel(order, locale));
    assert.deepEqual(translated.slice(0, 3), expected, locale);
    assert.equal(new Set(translated).size, ranks.length, locale);
    assert.ok(translated.every(label => label && !ranks.includes(label)), locale);
    for (const order of ['—', '', '1st choice', '2th', 'later']) assert.equal(masteryOrderLabel(order, locale), order);
  }
  for (const locale of [undefined, 'en', 'en-GB', 'unknown']) {
    for (const order of ranks) assert.equal(masteryOrderLabel(order, locale), order);
  }
});

test('displaying a translated rank preserves ties, sub-priorities and canonical grouping', () => {
  const groups = masteryPriorityGroups<Partial<SkillRecommendationEntry>>([
    { recommendation: [{ order: '2nd', priority: 'sub' }] },
    { recommendation: [{ order: '1st' }, { order: '2nd', priority: 'main' }] },
    { recommendation: [{ explanation: 'Optional.' }] },
  ], () => null);
  assert.deepEqual(groups.map(group => masteryOrderLabel(group.order, 'ja')), ['—', '1位', '2位']);
  assert.deepEqual(groups.map(group => group.order), ['—', '1st', '2nd']);
  assert.deepEqual(groups[2].entries.map(row => row.skillIndex), [1, 0]);
});

test('a skill recommendation is shown only where it tells the skills apart', () => {
  // Identical, unranked recommendations say nothing about any one skill.
  assert.equal(recommendationsTellApart([1, 2, 3].map(() => ({ recommendation: [{ mastery: 'm3', rating: 0 }] }))), false);
  assert.equal(recommendationsTellApart([{ recommendation: [] }, { recommendation: null }]), false);
  // Ranked, or one skill recommended and not another.
  assert.equal(recommendationsTellApart([{ recommendation: [{ mastery: 'm3', order: '1st' }] }, { recommendation: [{ mastery: 'm3', order: '2nd' }] }]), true);
  assert.equal(recommendationsTellApart([{ recommendation: [] }, { recommendation: [{ mastery: 'm3' }] }]), true);
});


test('mastery-only placeholders stay out of priority badges and the guide', () => {
  for (const entry of [{}, { mastery: 'm3', priority: null, order: null, explanation: '' }, { explanation: '  ' }]) {
    assert.equal(hasMasteryPriority(entry), false);
    assert.equal(hasMasteryGuidance(entry), false);
  }
  for (const entry of [{ priority: 'main' }, { priority: 'sub' }, { order: '2nd' }]) {
    assert.equal(hasMasteryPriority(entry), true);
    assert.equal(hasMasteryGuidance(entry), true);
  }
  const note = { priority: null, explanation: "There's no masteries to consider here... (sad face)" };
  assert.equal(hasMasteryGuidance(note), true);
  assert.equal(hasMasteryPriority(note), false);
});
