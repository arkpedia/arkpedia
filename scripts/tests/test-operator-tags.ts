import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { OPERATOR_TEXT } from '../../components/operators/strings';
import { STARTER_LANGUAGES } from '../../lib/i18n/languages';
import { OPERATOR_TAG_TEXT, operatorTagLabels } from '../../lib/operators/operatorTags';

const english = (key: keyof typeof OPERATOR_TAG_TEXT) => OPERATOR_TEXT.messages[key];
const names = Object.values(OPERATOR_TAG_TEXT);
const recruitment = JSON.parse(fs.readFileSync('data/recruitment-tag-labels.json', 'utf8')).tags as
  Record<string, { en: string; jp: string; kr: string; cn: string }>;
// Soar is a roster tag, absent from recruitment. Both Contrail and Tippi carry
// it in character_table.json at the pinned recruitment table revisions.
const official = { ...recruitment, Soar: { en: 'Soar', jp: '高空', kr: '공중', cn: '高空' } };

test('profile tags translate for display while retaining their canonical keys, order and future labels', () => {
  const tags = Object.freeze(['支援', 'Slow', '减速', '', '  ', 'DPS', '高空', 'Future tag']);
  assert.deepEqual(operatorTagLabels(tags, english), [
    ['Support', 'Support'], ['Slow', 'Slow'], ['DPS', 'DPS'], ['Soar', 'Soar'], ['Future tag', 'Future tag'],
  ]);
  assert.deepEqual(operatorTagLabels(undefined, english), []);
  assert.deepEqual(operatorTagLabels([''], english), []);
  assert.deepEqual(operatorTagLabels(names, english), names.map(name => [name, name]));
});

test('all starter catalogues cover both English and raw Chinese profile tags in the same order', () => {
  const client = { ja: 'jp', ko: 'kr', 'zh-CN': 'cn' } as const;
  const rows: typeof recruitment = official;
  const chinese = names.map(name => rows[name].cn);
  for (const lang of STARTER_LANGUAGES) {
    const pack = JSON.parse(fs.readFileSync(`lib/i18n/starter/${lang}.json`, 'utf8')) as Record<string, string>;
    const local = (key: keyof typeof OPERATOR_TAG_TEXT) => pack[`operators:${key}`];
    const labels = operatorTagLabels(names, local);
    assert.deepEqual(operatorTagLabels(chinese, local), labels, lang);
    for (const [name, label] of labels) {
      assert.ok(label?.trim(), `${lang} ${name}`);
      if (lang === 'ja' || lang === 'ko' || lang === 'zh-CN') {
        assert.equal(label, rows[name][client[lang]], `${lang} ${name}`);
      }
    }
  }
});
