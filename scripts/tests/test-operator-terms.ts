import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENGLISH_CLIENT_LANGUAGES } from '../../lib/i18n/gameTermCheck';

type Definition = { name: string; description: string; aliases?: string[] };
const dictionary = (lang: string) => JSON.parse(fs.readFileSync(`lib/i18n/operator-terms/${lang}.json`, 'utf8')) as Record<string, Definition>;

test('every authored operator dictionary defines the combat keywords and preserves all numeric thresholds', () => {
  const rows = JSON.parse(fs.readFileSync('data/combat-keywords.json', 'utf8')) as { term: string; definition: string }[];
  const definitions = new Map(rows.map(row => [row.term, row.definition]));
  const numbers = (s: string) => (s.match(/\d+/g) ?? []).sort();
  for (const lang of [...ENGLISH_CLIENT_LANGUAGES, 'zh-TW']) {
    const terms = dictionary(lang);
    assert.deepEqual(Object.keys(terms).sort(), [...definitions.keys()].sort(), lang);
    const labels = new Set<string>();
    for (const [id, english] of definitions) {
      const { name, description, aliases } = terms[id];
      const context = lang + ' ' + id;
      assert.ok(description.trim() && description !== english, context);
      assert.deepEqual(numbers(description), numbers(english), context);
      for (const text of [name, ...(aliases ?? [])]) {
        const key = text.trim().toLowerCase();
        assert.ok(key && !labels.has(key), context + ' ' + text);
        labels.add(key);
      }
    }
  }
});

test('Weightless is distinct from Levitate and identifies non-stacking effects', () => {
  const german = dictionary('de');
  assert.deepEqual(german['ba.weightless'].name, 'Schwerelosigkeit');
  assert.match(german['ba.weightless'].description, /Gewicht um 1 Stufe.*nicht stapelbar/);
  assert.equal(german['ba.levitate'].name, 'Levitation');
  assert.equal(dictionary('ru')['ba.weightless'].name, 'Невесомость');
  assert.equal(dictionary('zh-TW')['ba.weightless'].name, '失重');
});
