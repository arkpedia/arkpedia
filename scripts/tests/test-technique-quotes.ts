import assert from 'node:assert/strict';
import test from 'node:test';
import { getAllOperators } from '../../lib/operators/operators';
import { buildTechniqueGroups } from '../../lib/techniques/buildTechniqueGroups';
import { buildSynergyGroups } from '../../lib/techniques/buildSynergyGroups';
import { synergyNote, techniqueNote } from '../../lib/techniques/techniqueNotes';
import { draftKey, gameDocument, nativeKey, termKey } from '../../lib/i18n/review/game';
import { TranslationIndex } from '../../lib/i18n/review/index';
import { quoteKey, quotePath, type QuotedBadge } from '../../lib/i18n/quotedEffects';
import { quoteLookup } from '../../lib/i18n/useQuotedEffects';
import type { RecordTextFile } from '../../lib/i18n/officialRecordText';
import type { OperatorDraft } from '../../lib/i18n/operatorDraft';
import { quoteBook, quoteDonor, readerSources } from '../i18n/quoteSources';

const roster = new Map(getAllOperators().map(op => [op.name, op]));
const original = { lines: [], glossary: [] };
const name = 'Angelina';
const op = roster.get(name)!;
const id = op.internalName!;
const source = buildTechniqueGroups().find(g => g.name === 'Weightless')!.entries.find(e => e.operatorName === name)!.badges[0];

test('technique and synergy sources have the exact heading, contributor, rank and stage', () => {
  const kinds = new Set<string>();
  for (const [synergy, groups] of [[true, buildSynergyGroups()], [false, buildTechniqueGroups()]] as const) {
    for (const group of groups) for (const entry of group.entries) for (const badge of entry.badges) {
      if (!badge.sourceText) continue;
      const owner = roster.get(entry.operatorName)!;
      const donor = quoteDonor(owner, badge, synergy);
      assert.ok(donor, [entry.operatorName, group.name, badge.label].join(' / '));
      if (donor.lines) {
        assert.equal(donor.lines.map(line => line.source).join(donor.separator ?? '\n'), badge.sourceText);
        kinds.add(donor.lines[0].path.split('/')[0]);
      } else assert.ok(donor.editorial && !synergy);
      assert.equal(quoteDonor(owner, { ...badge, sourceText: badge.sourceText + '!' }, synergy), null);
      if (badge.label.startsWith('Module ')) {
        assert.equal(quoteDonor(owner, { ...badge, label: badge.label.replace('Module ', 'Module other-') }, synergy), null);
      }
    }
  }
  for (const kind of ['skills', 'talents', 'modules', 'trait']) assert.ok(kinds.has(kind));
  assert.equal(quoteDonor(op, { ...source, skillNumber: 1 }, false), null);
  assert.equal(quoteDonor(op, { ...source, label: 'Other' }, false), null);
  assert.notEqual(quoteKey(source), quoteKey({ ...source, skillNumber: 2 }));
  assert.notEqual(quotePath('de', 'Weightless'), quotePath('de', null));
});

test('a native quotation keeps its donor review address, character offsets and linked terms on edits', () => {
  const donor = quoteDonor(op, source, false)!;
  const [slot] = donor.lines!;
  const value = '周囲を無重力にする。';
  const description = '重量が1ランク低下';
  const client: RecordTextFile = { lang: 'ja', version: 1, id,
    skills: [null, null, { name: 'テスト', levels: Array(10).fill(value) }],
    links: { [slot.path]: '3:3:ba.weightless' }, terms: { 'ba.weightless': { name: '無重力', description } },
  };
  const book = quoteBook('ja', 'Weightless', [{ name, id, badge: source, donor }],
    { english: new Map(), official: new Map([[id, client]]) });
  const index = new TranslationIndex('ja');
  const edit = { key: nativeKey(slot.path), source: value, value: '周囲の敵を無重力にする。' };
  const glossary = [{ key: termKey('ba.weightless', 'description', description), source: description, value: description + '。' }];
  const read = quoteLookup(book, name, { lines: [edit], glossary }, index)!;
  const quote = read(source)!;
  assert.equal(quote.lang, 'ja');
  assert.equal(quote.label, 'テスト');
  assert.equal(quote.text, edit.value);
  const [mark] = quote.linked.marks;
  assert.equal(quote.text.slice(mark.start, mark.start + mark.length), '無重力');
  assert.equal(mark.description, glossary[0].value);
  assert.equal(index.find(edit.value)[0].document, gameDocument(id));
  assert.equal(index.find(edit.value)[0].key, nativeKey(slot.path));
  assert.equal(index.find(quote.label)[0].key, nativeKey(donor.title!.path));
  assert.equal(index.find(glossary[0].value)[0].document, 'glossary');
  assert.equal(read({ ...source, sourceText: 'Other' }), undefined);
  assert.equal(quoteLookup(book, 'Other', original), undefined);
  assert.equal(quoteLookup(book, name, original)!(source)?.text, value);
  for (const stale of [{ ...edit, value: '周囲の敵が変化する。' }, { ...edit, source: '別の効果' }]) {
    assert.equal(quoteLookup(book, name, { lines: [stale], glossary: [] })!(source)?.text, value);
  }
});

test('a quoted draft uses the source key. A missing client effect keeps the full English stage and glossary', () => {
  const donor = quoteDonor(op, source, false)!;
  const draft: OperatorDraft = { version: 1, lang: 'de', id, text: { [source.sourceText!]: 'Verursacht Schwerelosigkeit.' } };
  const book = quoteBook('de', 'Weightless', [{ name, id, badge: source, donor }],
    { english: new Map(), drafts: new Map([[id, draft]]) });
  const index = new TranslationIndex('de');
  const quote = quoteLookup(book, name, original, index)!(source)!;
  assert.equal(quote.labelLang, 'en');
  assert.equal(quote.lang, 'de');
  assert.equal(index.find(quote.text)[0].key, draftKey(source.sourceText!));
  const badge: QuotedBadge = { label: 'Module α (Stage 2)', talentLabel: 'α', sourceText: 'First\nGain Shield' };
  const path = 'modules/example/stages/1/effects/';
  const lines = [{ source: 'First', path: path + '0/text' }, { source: 'Gain Shield', path: path + '1/text' }];
  const incomplete: RecordTextFile = { version: 1, lang: 'ja', id, modules: {
    example: { stages: [null, { effects: [{ kind: 'newTalent', text: '一行目' }] }] },
  } };
  const english = { links: { 'Gain Shield': '5:6:ba.shield' }, terms: { 'ba.shield': { name: 'Shield', description: 'Negates damage.' } } };
  const file = quoteBook('ja', null, [{ name, id, badge, donor: { lines } }],
    { english: new Map([[id, english]]), official: new Map([[id, incomplete]]) });
  const fallback = quoteLookup(file, name, original)!(badge)!;
  assert.equal(fallback.text, badge.sourceText);
  assert.equal(fallback.lang, 'en');
  assert.equal(fallback.linked.lang, 'en');
  assert.deepEqual(fallback.parts.map(({ start, end, lang }) => [fallback.text.slice(start, end), lang]),
    [['First', 'en'], ['Gain Shield', 'en']]);
  assert.equal(fallback.linked.marks[0].start, 'First\nGain '.length);
});

test('shared editorial messages remove only their exact review duplicates, retaining the source inventory', () => {
  const text = 'Heals allies no matter where they are';
  assert.equal(techniqueNote('Global Range', text), 'note.globalHealing');
  assert.equal(techniqueNote('Other', text), undefined);
  assert.equal(techniqueNote('Global Range', text + '.'), undefined);
  const tip = 'Lowers their redeployment time';
  const silver = roster.get('SilverAsh')!;
  const before = { synergies: [tip, 'unrelated'], talents: [tip] };
  assert.equal(synergyNote(silver.internalName, 'branch', tip), 'note.executors');
  assert.equal(synergyNote(silver.internalName, 'faction', tip), undefined);
  assert.equal(synergyNote(id, 'branch', tip), undefined);
  assert.deepEqual(readerSources(silver, before), { synergies: ['unrelated'], talents: [tip] });
  assert.deepEqual(before.synergies, [tip, 'unrelated']);
});

test('only the SP control is localized when a Skill lacks its own client record', () => {
  const badge = { ...source, sourceText: 'Offensive Recovery' };
  const donor = { title: { source: source.label, path: 'skills/2/name' }, control: true,
    lines: [{ source: badge.sourceText, path: '' }] };
  for (const [lang, recovery] of [['ja', '攻撃回復'], ['ko', '공격 회복']]) {
    const book = quoteBook(lang, 'Offensive Recovery', [{ name, id, badge, donor }],
      { english: new Map(), official: new Map() });
    const quote = quoteLookup(book, name, original)!(badge)!;
    assert.equal(quote.label, source.label);
    assert.equal(quote.labelLang, 'en');
    assert.equal(quote.text, recovery);
    assert.equal(quote.lang, lang);
    assert.equal(quote.bind, undefined);
  }
});

test('identical quoted controls resolve to the mounted operator even past the lookup limit', () => {
  const badge = { ...source, sourceText: 'Offensive Recovery' };
  const donor = { control: true, lines: [{ path: '', source: badge.sourceText }] };
  const index = new TranslationIndex('de');
  const value = 'Offensive Regeneration';
  const shown = { textContent: value } as HTMLElement;
  for (let i = 0; i < 61; i++) {
    const id = 'char_' + i + '_example';
    const draft: OperatorDraft = { version: 1, lang: 'de', id, text: { [badge.sourceText]: value } };
    const book = quoteBook('de', 'Offensive Recovery', [{ name, id, badge, donor }],
      { english: new Map(), drafts: new Map([[id, draft]]) });
    const quote = quoteLookup(book, name, original, index)!(badge)!;
    assert.ok(quote.bind);
    quote.bind(shown);
    const owner = index.ownerFor(shown)!;
    assert.equal(owner.document, gameDocument(id));
    assert.equal(owner.key, draftKey(badge.sourceText));
    assert.equal(index.excerpt(owner), value);
    shown.textContent = 'Other wording';
    assert.equal(index.ownerFor(shown), undefined);
    shown.textContent = value;
    quote.bind(null);
    assert.equal(index.ownerFor(shown), undefined);
  }
  assert.equal(index.find(value).length, 50);
  assert.equal(index.find('Other wording').length, 0);
  assert.equal(index.passageRef(gameDocument(id), 'missing', badge.sourceText, ''), undefined);
});
