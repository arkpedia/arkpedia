import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packPageProps, restorePageProps, unpackPageProps } from '../../lib/content/pageRows';
import { quoteKey } from '../../lib/i18n/quotedEffects';
import { buildTechniqueGroups, type TechniqueGroup } from '../../lib/techniques/buildTechniqueGroups';
import { packQuotePhrases } from '../../lib/techniques/packQuotePhrases';
import { packTechniquePage } from '../../lib/techniques/packTechniquePage';
import { quoteReader } from '../../lib/techniques/quotePhrases';
import { restoreTechniquePage, techniqueSources, type TechniqueHeaders } from '../../lib/techniques/techniquePage';

const page = { restorePageProps: restoreTechniquePage };
// Keep representation and size assertions independent of the next data release.
// Each operator recurs in several groups, with separate skill and non-skill rows.
const groups: TechniqueGroup[] = Array.from({ length: 16 }, (_, group) => ({
  name: 'Technique ' + group,
  definition: group % 2 ? 'Reduces enemy DEF' : null,
  entries: Array.from({ length: 8 }, (_, i) => ({
    operatorName: 'Example ' + i,
    operatorIconPath: '/six-star-icons/Example%20' + i + '%20-%20Base.webp',
    branchIconPath: '/branch-icons/Executor.webp',
    branchName: 'Executor',
    viaBranch: i === 7,
    rarity: 6,
    badges: [{
      label: 'Skill ' + i,
      skillNumber: 2,
      skillIconPath: '/skill-icons/Example%20' + i + '%20-%20Skill%20' + i + '.webp',
      talentLabel: null,
      sourceText: 'Attack the target and reduce its DEF by ' + (10 + group) + '% for 5 seconds.',
      matchedKeyword: 'DEF',
      matchedKeywordEnd: '%',
      highlightSeparately: group % 2 === 0,
    }, {
      label: 'Passive ' + i,
      skillIconPath: null,
      talentLabel: ['T1', 'Trait', 'Y'][i % 3],
      sourceText: 'Reduces the DEF of nearby enemies for ' + (i + 1) + ' seconds.',
      matchedKeyword: 'DEF',
      matchedKeywordEnd: null,
      highlightSeparately: false,
    }],
    hasM3MainPriority: i === 0,
  })),
  umbrellaNames: ['Debuff'],
}));
const original = {
  groups,
  branchClasses: { Executor: 'Specialist' },
  __contentRelease: { release: 'example' },
  __contentTables: { 'sponsor-campaigns': { active: [] } },
};
const previous = packPageProps(original, ['groups'], {
  indexText: ['sourceText', 'operatorIconPath', 'skillIconPath', 'operatorName', 'label'],
});
const json = (value: unknown) => JSON.parse(JSON.stringify(value));

test('Techniques keeps exact rows and quote keys, and the source filter leaves quotes and icons alone', () => {
  const before = JSON.stringify(original);
  const wire = packTechniquePage(original);
  assert.ok('__techniqueRows' in wire);
  assert.equal(JSON.stringify(original), before);
  assert.ok('__rowFields' in wire);
  assert.deepEqual(wire.__rowFields, ['groups']);
  assert.ok(Buffer.byteLength(JSON.stringify(wire)) < Buffer.byteLength(JSON.stringify(previous)));
  const headers = unpackPageProps<TechniqueHeaders>(json(wire));
  const rows = headers.__techniqueRows;
  let reads = 0;
  rows.quotes.quotes = new Proxy(rows.quotes.quotes, {
    get(target, key, receiver) {
      reads++;
      return Reflect.get(target, key, receiver);
    },
  });
  rows.icons = new Proxy(rows.icons, {
    getOwnPropertyDescriptor(target, key) {
      reads++;
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const restored = restoreTechniquePage(headers);
  const filters = restored.groups.map(group => group.entries.map(entry =>
    techniqueSources(entry).map(badge => badge.talentLabel)));
  assert.deepEqual(filters, original.groups.map(group => group.entries.map(entry =>
    entry.badges.map(badge => badge.talentLabel))));
  assert.equal(reads, 0);

  const first = restored.groups.flatMap(group => group.entries).find(entry => techniqueSources(entry).length)!;
  const badges = first.badges;
  const initial = reads;
  assert.ok(initial > 0 && initial <= 2 * badges.length);
  assert.equal(first.badges, badges);
  assert.equal(reads, initial);
  assert.equal(JSON.stringify(restored), before);
  for (const [i, group] of restored.groups.entries()) {
    assert.deepEqual(group.entries.map(e => e.badges.map(quoteKey)),
      original.groups[i].entries.map(e => e.badges.map(quoteKey)));
  }
  assert.deepEqual(restorePageProps(page, json(wire)), original);
});

test('Techniques preserves overrides and scalar columns on refresh and falls back for new fields', () => {
  const current = structuredClone(original);
  const entries = current.groups.flatMap(group => group.entries);
  const badges = entries.flatMap(entry => entry.badges);
  const skill = badges.find(badge => badge.skillNumber)!;
  for (const badge of badges) badge.highlightSeparately = false;
  skill.skillIconPath = '/custom/skill.webp';
  skill.sourceText = 'New text “今日” 🌐 <example> & \\ \u2028\u2029';
  const wire = packTechniquePage(current);
  assert.ok('__techniqueRows' in wire);
  assert.equal(JSON.stringify(restorePageProps(page, json(wire))), JSON.stringify(current));

  // Same quote corpus, new schema. The server must validate the real reader
  // even if it can reuse the phrase dictionary from the preceding regeneration.
  const future = structuredClone(current);
  Object.assign(future.groups.flatMap(g => g.entries).flatMap(e => e.badges)[0], { a11yLabel: 'Skill' });
  const fallback = packTechniquePage(future);
  assert.ok(!('__techniqueRows' in fallback));
  assert.equal(JSON.stringify(restorePageProps(page, json(fallback))), JSON.stringify(future));
  assert.deepEqual(packTechniquePage(current), wire);
  skill.sourceText = null;
  const nullable = packTechniquePage(current);
  assert.ok(!('__techniqueRows' in nullable));
  assert.deepEqual(restorePageProps(page, json(nullable)), current);
});

test('the current Techniques catalogue round-trips with either transport', () => {
  const catalogue = { groups: buildTechniqueGroups() };
  const before = JSON.stringify(catalogue);
  const restored = restorePageProps(page, json(packTechniquePage(catalogue)));
  for (const [i, group] of restored.groups.entries()) {
    for (const [j, entry] of group.entries.entries()) {
      const badges = catalogue.groups[i].entries[j].badges;
      assert.deepEqual(techniqueSources(entry).map(b => b.talentLabel), badges.map(b => b.talentLabel));
      assert.deepEqual(entry.badges.map(quoteKey), badges.map(quoteKey));
    }
  }
  assert.equal(JSON.stringify(restored), before);
  assert.equal(JSON.stringify(catalogue), before);
});

test('ordinary and older column payloads keep working without any phrase table', () => {
  assert.equal(restoreTechniquePage(original), original);
  const restored = restorePageProps(page, json(previous));
  assert.deepEqual(restored, original);
  const entry = restored.groups[0].entries[0];
  assert.equal(techniqueSources(entry), entry.badges);
});

test('phrase references preserve UTF-16 boundaries, line breaks and repeated punctuation', () => {
  const lines = ['😀✨'.repeat(5), '"x" & script </script>\n', 'AA'.repeat(32), '한글', '任意のテキスト'];
  const encoded = packQuotePhrases(lines);
  assert.ok(encoded);
  const read = quoteReader(json(encoded));
  for (const i of [4, 0, 3, 2, 1, 3]) assert.equal(read(i), lines[i]);
  assert.equal(packQuotePhrases(['a\0b', 'c']), undefined);
  assert.equal(packQuotePhrases(['a'.repeat(32_769)]), undefined); // 32,768 adjacent pairs overflow a signed 16-bit count.
  assert.equal(packQuotePhrases(['a'.repeat(512 * 1024 + 1)]), undefined);
});
