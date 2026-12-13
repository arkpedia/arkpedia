import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENGLISH_CLIENT_LANGUAGES } from '../../lib/i18n/gameTermCheck';
import { recordEditorialKey } from '../../lib/i18n/recordEditorialText';
import { operatorLinker } from '../i18n/operatorLinks';
import { getAllOperators } from '../../lib/operators/operators';
import { getSkillList } from '../../lib/operators/operatorTypes';
import { combatVariants, matches } from '../../lib/operators/combatMatches';
import { operatorSources } from '../i18n/operatorSources';

type Definition = { name: string; description: string; aliases?: string[] };
const dictionary = (lang: string) => JSON.parse(fs.readFileSync(`lib/i18n/operator-terms/${lang}.json`, 'utf8')) as Record<string, Definition>;

test('every authored operator dictionary defines the combat keywords and preserves all numeric thresholds', () => {
  const rows = JSON.parse(fs.readFileSync('data/combat-keywords.json', 'utf8')) as { term: string; definition: string }[];
  rows.push(...JSON.parse(fs.readFileSync('data/combat-keyword-supplement.json', 'utf8')).terms);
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

test('enemy statuses and technique names use the same vocabulary as operator tooltips', () => {
  const shared = { Stun: 'ba.stun', Sleep: 'ba.sleep', Levitate: 'ba.levitate', Fear: 'ba.fear', Lure: 'ba.attract' };
  for (const lang of [...ENGLISH_CLIENT_LANGUAGES, 'zh-TW']) {
    const terms = dictionary(lang);
    const starter = JSON.parse(fs.readFileSync(`lib/i18n/starter/${lang}.json`, 'utf8'));
    const records = JSON.parse(fs.readFileSync(`lib/i18n/record-drafts/${lang}.json`, 'utf8'));
    for (const [name, id] of Object.entries({ ...shared, Frozen: 'ba.frozen', Paralysis: 'ba.palsy' })) {
      assert.equal(starter['enemies:statusName.' + name], terms[id].name, lang + ' ' + id);
    }
    const techniques = { ...shared, Weightless: 'ba.weightless', Frighten: 'ba.tremble', 'Status Resistance': 'ba.buffres' };
    for (const [name, id] of Object.entries(techniques)) {
      assert.equal(records[recordEditorialKey('record-techniques', name, 'name', name)], terms[id].name, lang + ' ' + id);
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
    id: /tidak (?:(?:dapat|bisa) )?(?:bertumpuk|ditumpuk)/i,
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

test('client-specific terms apply only to eligible owners and their exact descriptions', () => {
  const operators = new Map(getAllOperators().map(op => [op.internalName, op]));
  const ids = (id: string, line: string) => matches(operators.get(id)!.combatKeywords!, 'en')(line).map(mark => mark.term);
  const examples: [string, number, string[]][] = [
    ['char_1015_aglna2', 2, ['ba.liftoff', 'ba.levitate', 'ba.groundbind']],
    ['char_1015_aglna2', 3, ['ba.liftoff', 'ba.airprotect', 'ba.addash']],
    ['char_1052_kalts2', 1, ['ba.liftoff']],
    ['char_4219_yukari', 2, ['ba.triggereffect', 'ba.magicarcane']],
    ['char_164_nightm', 2, []],
  ];
  for (const [id, skill, expected] of examples) {
    const levels = getSkillList(operators.get(id)!)[skill - 1].levels;
    assert.ok(levels.length);
    for (const level of levels) assert.deepEqual(ids(id, level.description!), expected, id);
  }
  assert.deepEqual(ids('char_4217_makoto', 'S.E.E.S. Leader'), []);
  assert.deepEqual(ids('char_1015_aglna2', 'Solidly grounded when they move to the tile'), []);
  assert.deepEqual(ids('char_4152_morphs', 'Applies the Nightmare effect to other targets'), []);
  assert.deepEqual(ids('char_206_gnosis', 'Resist the cold'), []);
  assert.deepEqual(ids('char_1052_kalts2', 'Flying enemies'), []);
});

test('the English reader filters ordinary words and keeps genuine inflections and nested statuses', () => {
  const find = matches(combatVariants(JSON.parse(fs.readFileSync('data/combat-keywords.json', 'utf8'))), 'en');
  for (const line of [
    'Mobile Riot Shield', 'Deployable Shield', 'launches her shield', 'A Crystal Barrier shatters',
    'tiles burn for 2s', 'the distance they move', '15% damage reduction',
    'Attacks slow enemies hit by -50% for 2 seconds', 'SP recovery is slowed',
  ]) assert.deepEqual(find(line), [], line);
  assert.deepEqual(find('Replenish the Barrier').map(x => x.term), ['ba.barrier']);
  assert.deepEqual(find('Binds one enemy, Stunning another').map(x => x.term), ['ba.root', 'ba.stun']);
  assert.deepEqual(find('Camouflage, Inspiration and Barrier').map(x => x.term), ['ba.camou', 'ba.inspire', 'ba.barrier']);
  for (const name of ['Ave Mujica', 'Ave\u00a0Mujica']) assert.deepEqual(find(name), [{ start: 0, length: name.length, term: 'ba.mujica' }]);
});

test('localized flight and relocation name the action, even after a speed modifier or flying enemy', () => {
  const keywords = JSON.parse(fs.readFileSync('data/combat-keywords.json', 'utf8'));
  const cases: [string, string, string[]][] = [
    ['de', 'Trifft einen fliegenden Gegner. Nach Abheben bewegt sie sich.', ['Abheben', 'bewegt sie sich']],
    ['es', 'Velocidad de movimiento -50%. Se desplaza y activa Despegue.', ['Se desplaza', 'Despegue']],
    ['fr', 'Vitesse de déplacement -50%. Décollage. Elle se déplace.', ['Décollage', 'se déplace']],
    ['it', 'I nemici in volo si avvicinano. Decollo. Si sposta.', ['Decollo', 'Si sposta']],
    ['zh-TW', '移動速度降低，起飛並移動至目標位置', ['起飛', '移動']],
  ];
  const source = 'Takes Off. Moves to the target.';
  for (const [lang, value, labels] of cases) {
    const text = { [source]: value };
    const { links } = operatorLinker(lang, keywords, dictionary(lang), text)({}, [source], text);
    assert.deepEqual(links?.[value]?.split(' ').map(spec => {
      const [start, length] = spec.split(':').map(Number);
      return value.slice(start, start + length);
    }), labels, lang);
  }
});
