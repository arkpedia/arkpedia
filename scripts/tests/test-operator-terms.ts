import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENGLISH_CLIENT_LANGUAGES } from '../../lib/i18n/gameTermCheck';
import { operatorLinker } from '../i18n/operatorLinks';
import { operatorSources } from '../i18n/operatorSources';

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

test('Shield and Frighten link the local label or alias even when the English verb is inflected', () => {
  const { records } = operatorSources([]);
  const examples = [
    ['char_2014_nian', '3 Shields', 'ba.shield'],
    ['char_264_f12yin', 'Frightens the target', 'ba.tremble'],
  ];
  const keywords = JSON.parse(fs.readFileSync('data/combat-keywords.json', 'utf8'));
  for (const lang of [...ENGLISH_CLIENT_LANGUAGES, 'zh-TW']) {
    const terms = dictionary(lang);
    const text = JSON.parse(fs.readFileSync(`lib/i18n/operator-drafts/${lang}.json`, 'utf8')) as Record<string, string>;
    const link = operatorLinker(lang, keywords, terms, text);
    for (const [id, cue, term] of examples) {
      const { talents = [], modules = [] } = records[id];
      const lines = [...talents, ...modules].filter(line => line.includes(cue));
      assert.ok(lines.length, id);
      const { name, aliases } = terms[term];
      const labels = [name, ...(aliases ?? [])].map(label => label.toLowerCase());
      const { links } = link({}, lines, text);
      for (const source of lines) {
        const value = text[source];
        const labelsInText = links?.[value]?.split(' ').flatMap(mark => {
          const [start, length, key] = mark.split(':');
          return key === term ? [value.slice(Number(start), Number(start) + Number(length)).toLowerCase()] : [];
        });
        assert.ok(labelsInText?.length && labelsInText.every(label => labels.includes(label)), `${lang} ${id} ${source}`);
      }
    }
  }
});

test('non-stacking effects keep their restriction in tooltips and active gameplay text', () => {
  const wording: Record<string, RegExp> = {
    de: /nicht stapelbar|nicht (?:miteinander )?stapeln|stapel[nt] sich nicht/i,
    es: /no se acumulan?\b|no (?:es|son) acumulables?\b/i,
    fr: /ne se cumule(?:nt)? pas|non cumulable/i,
    hi: /स्टैक नहीं|जुड़ते नहीं/,
    id: /tidak (?:dapat )?(?:bertumpuk|ditumpuk)/i,
    it: /non si (?:somma|accumula)|non cumulabile/i,
    ms: /tidak (?:boleh )?(?:bertindih|bertindan|dikumpulkan)/i,
    'pt-BR': /não (?:se acumula|é acumulável|são acumuláveis)/i,
    'pt-PT': /não (?:se acumula|é acumulável|são acumuláveis)/i,
    ru: /не (?:суммиру|складыва)/i,
    th: /ไม่(?:สามารถ)?(?:ทับ)?ซ้อน|ซ้อนกันไม่ได้/,
    vi: /không (?:thể )?cộng dồn/i,
    'zh-TW': /(?:不|無法|未能)[^。；\n]{0,100}(?:疊加|累加|重[複覆]|共存)/,
  };
  const { combat, records } = operatorSources();
  const active = [
    ...Object.values(combat).flatMap(effects => [...effects]),
    ...Object.values(records).flatMap(row => [...(row.baseSkills ?? []), ...(row.baseDefinitions ?? [])]),
  ];
  const noStack = /\b(?:(?:not|cannot|(?:doesn|don|won|can)['’]t) (?:be )?(?:stack(?:ed|able)?|cumulative)|non[-‐‑‒–—\s]?(?:stacking|stackable|cumulative))\b/i;
  for (const form of ['effects from Devices do not stack', "effects don't stack", 'non-stacking Triggered Effect',
    'non‐stacking effect', 'cannot be stacked', 'not cumulative']) assert.match(form, noStack);
  assert.doesNotMatch('chance to not consume a Paralysis stack', noStack);
  const restricted = new Set(active.filter(line => noStack.test(line)));
  assert.ok(restricted.size > 0);
  for (const lang of [...ENGLISH_CLIENT_LANGUAGES, 'zh-TW']) {
    const drafts = JSON.parse(fs.readFileSync(`lib/i18n/operator-drafts/${lang}.json`, 'utf8')) as Record<string, string>;
    assert.match(dictionary(lang)['ba.weightless'].description, wording[lang], lang);
    // Newly released lines can still be awaiting a draft. Check every translated rank.
    const translated = [...restricted].filter(source => Object.hasOwn(drafts, source));
    assert.ok(translated.length > 0, lang);
    for (const source of translated) assert.match(drafts[source], wording[lang], `${lang}: ${source}`);
  }
});
