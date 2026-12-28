import assert from 'node:assert/strict';
import { test } from 'node:test';
import './css-modules';
import { getStaticPaths, getStaticProps } from '../../pages/operators/[name]';
import { getSkillList } from '../../lib/operators/operatorTypes';
import { loadOperatorSearch, loadOperatorSearchIndex } from '../../lib/operators/operatorSearch';
import { operatorPageAcceptsName, operatorPageNames } from '../../lib/operators/operatorPagePaths';
import { portraitPath, skillIconPath } from '../../lib/account/portraits';
import { getSkinArtworkSources } from '../../lib/assets/skinArtwork';
import { contentUrl } from '../../lib/content/urls';
import { temporaryOperatorAppearances } from '../../lib/operators/operatorAppearances';
import { servedAssetExists } from '../../lib/assets/publicAssets';
import { getClassIconPath, getBranchIconPath } from '../../lib/operators/classBranchIcons';
import { getAllOperators, getTemporaryOperators } from '../../lib/operators/operators';
import { searchTemporaryOperators, temporaryHref, temporaryIdentity, temporaryPageName, temporaryRecruits, temporaryRosterRow, temporarySearchEntry, type TemporaryOperator } from '../../lib/operators/temporaryOperators';
import { loadSiteSearch, searchSite, siteSearchJump } from '../../lib/search/siteSearch';
import { buildTechniqueDirectory, buildTechniqueGroups } from '../../lib/techniques/buildTechniqueGroups';
import { packTechniquePage } from '../../lib/techniques/packTechniquePage';

// Older data snapshots still build the ordinary roster. Exercise search even there.
const base: TemporaryOperator = {
  id: 'melee', name: 'Reserve Operator - Melee', profession: 'Vanguard', branch: 'Pioneer', rarity: 3,
  mode: 'Integrated Strategies', group: 'reserve', position: 'Melee', trait: '', vouchers: ['Guard', 'Vanguard'],
  tags: [], phases: [], skills: [], talents: [],
};
const fixture: TemporaryOperator[] = [
  base, { ...base, id: 'logistics', name: 'Reserve Operator - Logistics', profession: 'Medic', vouchers: ['Medic'] },
  { ...base, id: 'caster', name: 'Reserve Operator - Caster', profession: 'Caster', vouchers: ['Caster'] },
  ...['Sharp', 'Touch'].flatMap(name => ['Integrated Strategies', 'Stronghold Protocol'].map((mode, i) =>
    ({ ...base, group: 'elite' as const, name, id: name + i, mode, rarity: 5 + i }))),
];

test('temporary aliases and exact names reach individual mode records in both searches', () => {
  const rows = fixture.map(temporarySearchEntry);
  for (const [query, ids] of Object.entries<string[]>({
    'Reserve Guard': ['melee'], 'Reserve Operator Guard': ['melee'], 'Reserve Medic': ['logistics'],
    'Reserve Operator Medic': ['logistics'], 'Reserve Caster': ['caster'],
    Erato: [], a: [], 'IS Reserve': ['melee', 'logistics', 'caster'], 'IS Reserve Guard': ['melee'],
    Sharp: ['Sharp0', 'Sharp1'], Touch: ['Touch0', 'Touch1'], 'Rhodes Island Elite': ['Sharp0', 'Sharp1', 'Touch0', 'Touch1'],
  })) {
    const hrefs = fixture.filter(op => ids.includes(op.id)).map(temporaryHref).sort();
    assert.deepEqual(searchTemporaryOperators(fixture, query).map(temporaryHref).sort(), hrefs, query);
    assert.deepEqual(searchSite(rows, query).map(row => row.entry.href).sort(), hrefs, query);
  }
  assert.equal(siteSearchJump(searchSite(rows, 'Sharp')), null);
  assert.equal(searchTemporaryOperators(fixture, 'IS Sharp')[0].id, 'Sharp0');
  assert.deepEqual(searchTemporaryOperators([], 'Reserve'), []);
});

test('collectible rewards keep their own result in both searches, including older published indexes', async () => {
  const operators = ['Mechanist', 'Raidian'].map(name => ({ name, rarity: 6 }));
  const forms = operators.map(({ name }) => ({ ...base, name, id: name, mode: 'Stronghold Protocol' }));
  const temporary = [...fixture, ...forms];
  assert.deepEqual(temporaryRecruits(temporary, operators), fixture);
  const entries = [
    ...operators.map(({ name }) => ({ kind: 'operator', title: name, href: '/operators/' + name })),
    ...temporary.map(temporarySearchEntry),
  ];
  const fetcher = async () => ({ ok: true, status: 200, json: async () => ({ entries, operators, temporary }) });
  const site = await loadSiteSearch('/site-search.json', undefined, fetcher);
  const jump = await loadOperatorSearchIndex('/operator-search.json', undefined, fetcher);
  assert.deepEqual(jump.temporary, fixture);
  for (const { name } of operators) {
    assert.deepEqual(searchSite(site, name).map(row => row.entry.href), ['/operators/' + name]);
  }
});

test('collectible matches precede temporary prefixes while exact temporary names still work', () => {
  const rows = [
    ...fixture.map(temporarySearchEntry),
    { kind: 'operator' as const, title: 'Toddifons', href: '/operators/Toddifons' },
    { kind: 'operator' as const, title: 'de Toledo', href: '/operators/de%20Toledo' },
    { kind: 'operator' as const, title: 'Fang the Fire-Sharpened', href: '/operators/Fang' },
    { kind: 'page' as const, title: 'Tools', href: '/tools' },
  ];
  assert.deepEqual(searchSite(rows, 'To').map(row => row.entry.title), ['Tools', 'Toddifons', 'de Toledo', 'Touch', 'Touch']);
  const sharp = searchSite(rows, 'Sharp');
  assert.deepEqual(sharp.map(row => row.entry.title), ['Fang the Fire-Sharpened', 'Sharp', 'Sharp']);
  assert.equal(siteSearchJump(sharp), null);
  assert.equal(siteSearchJump(searchSite(rows, 'IS Sharp'))?.href, '/operators/Sharp');
});

test('temporary records never enter the collectible roster and have distinct links and published art', () => {
  const records = getTemporaryOperators();
  const collectible = new Set(getAllOperators().map(op => op.internalName));
  assert.equal(new Set(records.map(temporaryHref)).size, records.length);
  for (const op of records) {
    assert.ok(!collectible.has(op.id), op.id);
    assert.ok(op.phases.length > 0, op.id);
    const row = temporarySearchEntry(op);
    assert.ok(row.sub?.includes(op.mode));
    assert.equal(row.icon, portraitPath(op.id + '#1'));
    for (const asset of [row.icon, getClassIconPath(op.profession), getBranchIconPath(op.branch), ...op.skills.map(s => skillIconPath(s.id, undefined))]) {
      assert.ok(asset && servedAssetExists(asset), String(asset));
    }
  }
});

test('only directory passives include temporary slots, retaining their links through transport', () => {
  const groups = buildTechniqueDirectory();
  const regular = buildTechniqueGroups().find(g => g.name === 'Passive')!;
  const passive = groups.find(g => g.name === 'Passive')!;
  assert.ok(!regular.temporaryLinks);
  const expected = getTemporaryOperators().flatMap(op => op.skills.flatMap((s, i) =>
    s.activation === 'Passive' ? [temporaryHref(op) + '#' + (i + 1)] : []));
  const actual = passive.entries.slice(regular.entries.length).flatMap(op => op.badges.map(b =>
    passive.temporaryLinks?.[op.operatorName] + '#' + b.skillNumber));
  assert.deepEqual(actual.sort(), expected.sort());
  assert.ok('__techniqueRows' in packTechniquePage({ groups }));
});

test('the jump search receives temporary forms without changing account and planner lookups', async () => {
  const operators = [{ name: 'Provence', rarity: 5 }];
  const temporary = fixture.map(temporaryIdentity);
  const fetcher = async () => ({ ok: true, status: 200, json: async () => ({ operators, temporary }) });
  assert.deepEqual(await loadOperatorSearch('/operator-search.json', undefined, fetcher), operators);
  const jump = await loadOperatorSearchIndex('/operator-search.json', undefined, fetcher);
  assert.deepEqual(searchTemporaryOperators(jump.temporary!, 'Sharp').map(temporaryHref), [
    '/operators/Sharp', '/operators/Sharp%20(Stronghold%20Protocol)',
  ]);
  assert.equal(temporaryHref({ ...base, name: 'Lord/Sharp', mode: 'Stronghold Protocol' }), '/operators/Lord%20-%20Sharp%20(Stronghold%20Protocol)');
});

test('each temporary page is an exported operator route with the correct form, portraits and complete levels', async () => {
  const records = getTemporaryOperators();
  const { paths } = await getStaticPaths({});
  const names = paths.map(path => typeof path === 'string' ? path : String(path.params.name));
  assert.deepEqual(names, [...operatorPageNames(getAllOperators()), ...records.map(temporaryPageName)]);
  assert.equal(new Set(names.map(name => name.toLowerCase())).size, names.length);
  const previous = process.env.ARKPEDIA_EXPORT_CONTENT;
  process.env.ARKPEDIA_EXPORT_CONTENT = '1';
  try {
    for (const row of records) {
      const name = temporaryPageName(row);
      const result = await getStaticProps({ params: { name }, revalidateReason: 'build' });
      assert.ok('props' in result, name);
      const props = await result.props;
      assert.ok(operatorPageAcceptsName({ operator: props.operator }, temporaryHref(row)));
      assert.equal(props.operator.internalName, row.id);
      assert.equal(props.temporary?.mode, row.mode);
      assert.deepEqual(props.appearances.map(a => a.label), ['Base']);
      assert.equal(props.appearances[0].iconPath, portraitPath(row.id + '#1'));
      const full = props.appearances[0].fullPath!;
      assert.ok(servedAssetExists(decodeURIComponent(full)), full);
      assert.ok(full === props.appearances[0].iconPath || full.endsWith(`/Temporary%20${row.id}.webp`), full);
      assert.deepEqual(props.operator.stats?.phases.map(p => p.elite), row.phases.map(p => p.elite));
      assert.ok(props.overviewRanges.length, row.id);
      assert.equal(props.operator.stats?.phases[0].base.hp, row.phases[0].start.hp);
      assert.deepEqual(props.operator.stats?.phases.at(-1)?.max, temporaryRosterRow(row).max);
      assert.ok(!('skills' in temporaryRosterRow(row)));
      assert.deepEqual(getSkillList(props.operator).map(s => s.levels), row.skills.map(s => s.levels));
      assert.deepEqual(props.operator.talents?.map(t => t.rows.length), row.talents.map(t => t.levels.length));
      assert.deepEqual(props.skillRanges, row.skillRanges ?? null);
      for (const other of records.filter(op => op.name === row.name && op !== row)) {
        assert.ok(props.relatedForms?.some(link => link.page === temporaryPageName(other)));
      }
    }
  } finally {
    if (previous === undefined) delete process.env.ARKPEDIA_EXPORT_CONTENT;
    else process.env.ARKPEDIA_EXPORT_CONTENT = previous;
  }
});

test('temporary art uses only the base illustration, with responsive images and a lossless zoom', () => {
  const sharp = { id: 'char_508_aguard', rarity: 5 };
  const skin = 'five-star-skins/Temporary char_508_aguard.webp';
  const portrait = portraitPath(sharp.id + '#1');
  // Profile portrait #2 may exist, but it is not a second piece of artwork.
  assert.deepEqual(temporaryOperatorAppearances(sharp, path => path.includes('profile-portraits')), [
    { label: 'Base', fullPath: portrait, iconPath: portrait },
  ]);
  assert.deepEqual(temporaryOperatorAppearances(sharp, () => false), []);
  const [art] = temporaryOperatorAppearances(sharp, path => path === skin || path === portrait);
  assert.equal(art.iconPath, portrait);
  assert.equal(art.fullPath, '/five-star-skins/Temporary%20char_508_aguard.webp');
  const sources = getSkinArtworkSources(art.fullPath);
  assert.ok(sources);
  assert.equal(sources.original, '/skin-originals/five-star-skins/Temporary%20char_508_aguard.png');
  const assets = [sources.original, sources.fallback, ...Object.values(sources.avif), ...Object.values(sources.webp)];
  assert.equal(new Set(assets).size, 8);
  for (const src of assets) {
    assert.match(contentUrl(src), /arkpedia-skin-assets\/[^/]+\/.*five-star-skins\/Temporary%20char_508_aguard\./);
  }
});

test('the preceding compiler gains temporary and Passive search entries without losing live records', async () => {
  const entries = [{ kind: 'page', title: 'Techniques', href: '/techniques' }];
  const operators = [{ name: 'Published operator', rarity: 5 }];
  const old = { entries, operators, operatorNameAliasesVersion: 2 };
  const temporary = fixture.map(temporaryIdentity);
  const fetcher = async (path: string) => ({ ok: true, status: 200, json: async () =>
    path === '/operator-search.json' ? { operators: [], temporary } : old });
  const site = await loadSiteSearch('https://example.test/site-search.json', undefined, fetcher);
  assert.equal(searchSite(site, 'Passive')[0].entry.href, '/techniques?q=Passive&t=Passive');
  assert.equal(searchSite(site, 'IS Sharp')[0].entry.href, '/operators/Sharp');
  const jump = await loadOperatorSearchIndex('https://example.test/operator-search.json', undefined, fetcher);
  assert.deepEqual(jump.operators, operators);
  assert.deepEqual(jump.temporary, temporary);
});
