import test from 'node:test';
import assert from 'node:assert/strict';
import { browserPlan, dependencyIndex } from '../ci/browser-plan.mjs';
import { relevantFiles } from '../ci/browser-relevant.mjs';
import { pageRoute, releaseBrowserPlan, specRoutes } from '../ci/release-browser-plan.mjs';
const names = ['nav-bar', 'mobile-touch-nav', 'navigation-continuity', 'privacy', 'statistics-prompt',
  'core', 'navigation-account-redesign', 'credits-games-review', 'music-workspace', 'music-navigation',
  'story-progress', 'base-account', 'reward-import', 'planning-pages', 'media-community-games', 'music-resume', 'music-versions',
  'account-import', 'story-map-stability', 'layout-census', 'layout-census-after', 'motion', 'x-buttons'];
const specs = names.map(name => `tests/browser/${name}.spec.ts`);
const full = { lane: 'full', selected: specs, omitted: [], domains: [], reason: 'shared input' };
const make = (paths, overrides = {}) => releaseBrowserPlan(full, { changes: paths.map(path => ({ path, status: 'M' })), specs, baselineVerified: true, ...overrides });
function assertFull(plan, reason, inventory = specs) {
  assert.equal(plan.lane, 'full');
  assert.deepEqual([...plan.selected].sort(), [...inventory].sort());
  assert.deepEqual(plan.omitted, []);
  assert.match(plan.reason, reason);
}

test('feature CSS Modules select core, owning family and affected visual routes', () => {
  const plan = routed(['components/music/Player.module.css']);
  assert.equal(plan.lane, 'targeted');
  for (const name of ['privacy', 'music-navigation', 'music-resume', 'music-versions']) assert.ok(plan.selected.includes(`tests/browser/${name}.spec.ts`));
  assert.deepEqual(plan.domains, ['music']);
  assert.deepEqual(plan.censusRoutes, ['/music']);
  assert.ok(picked(plan).includes('motion'));
  for (const name of ['x-buttons', 'story-map-stability']) assert.ok(plan.omitted.includes(`tests/browser/${name}.spec.ts`));
  assert.equal(new Set([...plan.selected, ...plan.omitted]).size, routedSpecs.length);
});
test('global styles always include every populated feature and consent', () => {
  const plan = make(['styles/core/shared.css']);
  for (const path of ['styles/music/player.css', 'styles/schedule/events.css', 'styles/story/map.css', 'styles/core/shared.css']) {
    assertFull(make([path]), /Global CSS/);
  }
  for (const name of ['core', 'account-import', 'music-navigation', 'music-workspace', 'base-account', 'reward-import', 'story-progress', 'credits-games-review']) assert.ok(plan.selected.includes(`tests/browser/${name}.spec.ts`));
});
test('an unrelated feature keeps navigation and consent without importing account and music suites', () => {
  const plan = routed(['components/story/Map.tsx']);
  assert.equal(plan.lane, 'targeted');
  for (const name of ['nav-bar', 'mobile-touch-nav', 'navigation-continuity', 'privacy', 'statistics-prompt', 'story-map-stability']) {
    assert.ok(plan.selected.includes(`tests/browser/${name}.spec.ts`), name);
  }
  for (const name of ['account-import', 'music-navigation']) assert.ok(plan.omitted.includes(`tests/browser/${name}.spec.ts`), name);
});
test('direct edits to the formerly unconditional suites still select those suites', () => {
  for (const name of ['account-import', 'music-navigation']) {
    assert.ok(make([`tests/browser/${name}.spec.ts`]).selected.includes(`tests/browser/${name}.spec.ts`));
  }
});
test('account changes retain account import and playback-resume checks', () => {
  const plan = routed(['lib/account/resetData.ts']);
  assert.equal(plan.lane, 'targeted');
  assert.ok(plan.selected.includes('tests/browser/account-import.spec.ts'));
  assert.ok(plan.selected.includes('tests/browser/music-resume.spec.ts'));
  assert.ok(plan.selected.includes('tests/browser/music-navigation.spec.ts'));
});
test('unknown, toolchain, fixture and deleted inputs or missing baseline keep conservative coverage', () => {
  for (const path of ['package-lock.json', 'scripts/ci/browser-lane.mjs', 'lib/unclassified/state.ts', 'tests/browser/youtube-stub.ts']) {
    assertFull(make([path]), /Toolchain|Incomplete|Shared/);
  }
  assert.equal(make(['styles/music/player.css'], { baselineVerified: false }), full);
  const incomplete = specs.filter(file => !file.endsWith('/nav-bar.spec.ts'));
  assertFull(make(['styles/music/player.css'], { specs: incomplete }), /Missing core/, incomplete);
  assertFull(make([], { changes: [{ path: 'tests/browser/music-resume.spec.ts', status: 'D' }] }), /Removed/);
});
test('changed functional and visual specifications remain blocking, census contracts run full', () => {
  const plan = make(['tests/browser/story-map-stability.spec.ts', 'tests/browser/motion.spec.ts']);
  assert.equal(plan.lane, 'targeted');
  assert.ok(plan.selected.includes('tests/browser/story-map-stability.spec.ts'));
  assert.ok(plan.selected.includes('tests/browser/motion.spec.ts'));
  assert.equal(plan.directMotion, true);
  for (const name of ['layout-census', 'layout-census-after']) assertFull(make([`tests/browser/${name}.spec.ts`]), /census/);
});

// The production catalogue predates the preview-only consent and workspace specs.
test('production inventory keeps a real targeted lane without preview-only tests', () => {
  const production = specs.filter(file => !/privacy|statistics-prompt|navigation-account-redesign|credits-games-review|music-workspace/.test(file));
  const plan = routed(['components/ui/LockToggle.tsx'], { specs: production });
  assert.equal(plan.lane, 'targeted');
  assert.ok(plan.selected.includes('tests/browser/account-import.spec.ts'));
  assert.ok(plan.selected.includes('tests/browser/media-community-games.spec.ts'));
});

// Runtime files outside the named families are placed by the pages that import them.
const routedSpecs = [...specs, 'tests/browser/skin-planner-wishlist.spec.ts', 'tests/browser/gacha-help.spec.ts', 'tests/browser/pulls-wallet.spec.ts'];
const graph = edges => ({ consumers: new Map(Object.entries(edges).map(([target, consumers]) => [target, new Set(consumers)])), unreadable: [], effects: new Set() });
const sources = {
  'tests/browser/motion.spec.ts': "const pages = ['/music', '/schedule'];",
  'tests/browser/skin-planner-wishlist.spec.ts': "test('x', async ({ page }) => { await page.goto('/skin-planner'); });",
  'tests/browser/gacha-help.spec.ts': "import { openPullableSimulator } from './census-routes';\ntest('x', async ({ page }) => { await openPullableSimulator(page); });",
  'tests/browser/pulls-wallet.spec.ts': "const PAGE = '/pull-planner?tab=wallet';",
  'tests/browser/layout-census.spec.ts': "import { CENSUS_STATES, censusRoutes } from './census-routes';",
  'tests/browser/census-routes.ts': "export async function openPullableSimulator(page) {\n  await page.goto('/gacha-simulator');\n}\nexport const CENSUS_STATES = [{ route: '/music' }];\n",
};
const routes = specRoutes(routedSpecs, file => sources[file] ?? '');
const edges = {
  'components/story/Map.tsx': ['pages/story.tsx'],
  'components/music/Player.module.css': ['pages/music/index.tsx'],
  'lib/account/resetData.ts': ['pages/account.tsx'],
  'components/skins/Wishlist.tsx': ['pages/skin-planner.tsx'],
  'components/gacha/Help.module.css': ['components/gacha/Help.tsx'],
  'components/gacha/Help.tsx': ['pages/gacha-simulator.tsx'],
  'components/changelog/Badge.tsx': ['pages/_app.tsx'],
  'components/ui/LockToggle.tsx': ['pages/pull-planner.tsx'],
  'data/rerun-clear-operators.json': ['lib/pulls/schedule.ts'],
  'lib/pulls/schedule.ts': ['pages/pull-planner.tsx'],
  'lib/meta/PageMeta.tsx': Array.from({ length: 13 }, (_, index) => `pages/page-${index}.tsx`),
};
const routed = (paths, overrides = {}) => releaseBrowserPlan(full, { changes: paths.map(path => typeof path === 'string' ? { path, status: 'M' } : path),
  specs: routedSpecs, baselineVerified: true, dependencies: graph(edges), routes, readers: () => [], ...overrides });
const picked = plan => plan.selected.map(file => file.replace(/^tests\/browser\/|\.spec\.ts$/g, ''));

test('only modified contributor guides without readers preserve the same scoped journeys in both plans', () => {
  const guides = ['components/README.md', 'lib/README.md', 'styles/README.md', 'workers/edge/README.md'];
  const feature = 'components/story/Map.tsx';
  const plans = (paths, extra = {}) => {
    const files = {
      ...Object.fromEntries(guides.map(path => [path, '# Guide'])), [feature]: 'export default 1;',
      'pages/story.tsx': "import Map from '@/components/story/Map';",
      'package.json': '{"scripts":{"prebuild":"node scripts/build/site.mjs"}}',
      'scripts/build/site.mjs': '', ...extra,
    };
    const tracked = new Set(Object.keys(files)), read = path => files[path];
    const inputs = { changes: paths.map(path => typeof path === 'string' ? { path, status: 'M' } : path),
      specs: routedSpecs, baselineVerified: true, routes, relevant: relevantFiles(tracked, read), dependencies: dependencyIndex(tracked, read) };
    return [browserPlan(inputs), releaseBrowserPlan(full, inputs)];
  };
  const scoped = plans([feature]);
  for (const plan of scoped) assert.equal(plan.lane, 'targeted');
  assert.deepEqual(plans([feature, ...guides]), scoped);
  const requireFull = (path, source) => {
    for (const plan of plans([feature, path], source)) assert.equal(plan.lane, 'full', JSON.stringify({ path, source }));
  };
  for (const status of ['A', 'D', 'R100', 'C100', 'T']) requireFull({ status, path: guides[0] });
  for (const path of ['lib/story/records.md', 'lib/story/README.md', 'public/README.md', 'data/README.md', 'tests/fixtures/README.md']) requireFull(path);
  requireFull(guides[0], { 'pages/api/guide.ts': "import '@/components/README.md';" });
  requireFull(guides[0], { 'pages/api/guide.ts': "import '@/components/READ\\x4dE.md';" });
  requireFull(guides[1], { 'scripts/build/site.mjs': "readFileSync('lib/README.md');" });
  requireFull(guides[2], { 'tests/browser/guide.spec.ts': "readFile(join(root, 'styles', 'README.md'));" });
  requireFull(guides[3], { 'workers/edge/worker.mjs': "import './README.md';" });
  requireFull(guides[0], { 'pages/api/guide.ts': "readdirSync('components');" });
  requireFull(guides[0], { 'components/list.ts': "readdirSync(__dirname);" });
  requireFull(guides[0], { 'scripts/build/site.mjs': "globSync('**/*');" });
  requireFull(guides[0], { 'pages/api/guide.ts': 'import(name);' });
  requireFull(guides[0], { 'scripts/build/site.mjs': null });
  requireFull(guides[0], { [guides[0]]: null });
});

test('a spec visits the routes it spells out and those of the helpers it imports; census lists are every route', () => {
  assert.deepEqual([...routes.get('tests/browser/skin-planner-wishlist.spec.ts')], ['skin-planner']);
  assert.deepEqual([...routes.get('tests/browser/gacha-help.spec.ts')], ['gacha-simulator']);
  assert.deepEqual([...routes.get('tests/browser/pulls-wallet.spec.ts')], ['pull-planner']);
  assert.ok(routes.get('tests/browser/layout-census.spec.ts').has('*'));
  assert.equal(pageRoute('pages/index.tsx'), '');
  assert.equal(pageRoute('pages/operators/[name].tsx'), 'operators');
  assert.equal(pageRoute('pages/api/music-audio.ts'), 'api/music-audio');
});

test('a file outside the families runs core plus the specs of the pages that import it', () => {
  const plan = routed(['components/skins/Wishlist.tsx']);
  assert.equal(plan.lane, 'targeted');
  assert.ok(picked(plan).includes('skin-planner-wishlist'));
  assert.ok(picked(plan).includes('nav-bar'));
  for (const name of ['gacha-help', 'pulls-wallet', 'core', 'layout-census']) assert.ok(!picked(plan).includes(name), name);
  assert.ok(picked(routed(['components/gacha/Help.module.css'])).includes('gacha-help'), 'through a component, to a helper-visited route');
});

test('shared chrome keeps its representative set and adds the specs of the few pages that use it', () => {
  const plan = routed(['components/ui/LockToggle.tsx']);
  for (const name of ['core', 'planning-pages', 'pulls-wallet']) assert.ok(picked(plan).includes(name), name);
  assert.ok(!picked(plan).includes('skin-planner-wishlist'));
});

test('a file the app shell or many pages import retains every browser journey', () => {
  for (const path of ['components/changelog/Badge.tsx', 'lib/meta/PageMeta.tsx']) {
    const plan = routed([path]);
    assertFull(plan, /Shared or dynamic/, routedSpecs);
    assert.ok(picked(plan).includes('core') && picked(plan).includes('planning-pages'), path);
  }
});

test('a data file is placed by its importers only when no runtime file reads it by a computed path', () => {
  assert.ok(picked(routed(['data/rerun-clear-operators.json'])).includes('pulls-wallet'));
  assertFull(routed(['data/rerun-clear-operators.json'], { readers: () => ['lib/content/dataTable.ts'] }), /Unverified data/, routedSpecs);
  assertFull(routed(['data/rerun-clear-operators.json'], { readers: undefined }), /Unverified data/, routedSpecs);
  assertFull(routed(['data/stages/act1.json']), /unclassified input/, routedSpecs);
});

test('no importing page, a deleted file, an unreadable graph or toolchain input keeps the original plan', () => {
  assertFull(routed(['lib/orphan/helper.ts']), /No runtime page reads lib\/orphan/, routedSpecs);
  assertFull(routed([{ path: 'components/skins/Wishlist.tsx', status: 'D' }]), /Removed/, routedSpecs);
  assertFull(routed(['components/skins/Wishlist.tsx'], { dependencies: { ...graph(edges), unreadable: ['lib/x.ts: computed module reference'] } }), /lib\/x.ts/, routedSpecs);
  assertFull(routed(['components/skins/Wishlist.tsx'], { routes: null }), /route inventory/, routedSpecs);
  for (const path of ['package.json', 'next.config.js', 'config/production.json', 'public/robots.txt', 'tests/browser/census-routes.ts']) {
    assertFull(routed(['components/skins/Wishlist.tsx', path]), /Toolchain|Shared/, routedSpecs);
  }
});

test('files outside what the build and the specs read do not widen the plan', () => {
  const relevant = new Set(['components/skins/Wishlist.tsx', 'scripts/ci/browser-lane.mjs']);
  const plan = routed(['components/skins/Wishlist.tsx', 'scripts/tests/test-skins.ts'], { relevant });
  assert.equal(plan.lane, 'targeted');
  assertFull(routed(['components/skins/Wishlist.tsx', 'scripts/ci/browser-lane.mjs'], { relevant }), /browser-lane/, routedSpecs);
});

test('an API or any input used by an API always includes callers outside the import graph', () => {
  for (const path of ['pages/api/community/rankings.ts', 'pages/api/page-visibility.ts', 'pages/api/dashboard/languages.ts']) {
    assertFull(routed([path]), /API consumers/, routedSpecs);
    const dependencies = graph({ ...edges, 'components/story/Map.tsx': ['pages/story.tsx', path] });
    assertFull(routed(['components/story/Map.tsx'], { dependencies }), /API consumers/, routedSpecs);
  }
});

test('new component, model and CSS Module readers keep isolated DPS and Schedule changes focused', () => {
  const features = [...routedSpecs, ...['dps-png', 'schedule-archive', 'regional-schedules', 'trends'].map(name => `tests/browser/${name}.spec.ts`)];
  const sources = { 'tests/browser/motion.spec.ts': "const tools = ['/schedule', '/dps-calculator'];",
    'tests/browser/trends.spec.ts': "page.goto('/tools/trends');" };
  const routeMap = specRoutes(features, file => sources[file] ?? '');
  for (const [name, page, expected] of [['dps', 'pages/dps-calculator.tsx', 'dps-png'], ['schedule', 'pages/schedule.tsx', 'schedule-archive']]) {
    const helper = `lib/${name}/newLogic.ts`, css = `components/${name}/Panel.module.css`, panel = `components/${name}/Panel.tsx`;
    const imports = { [helper]: [panel], [css]: [panel], [panel]: [page] };
    const options = { specs: features, routes: routeMap, dependencies: graph(imports) };
    const plan = routed([{ status: 'A', path: helper }, css, panel], options);
    assert.equal(plan.lane, 'targeted', plan.reason);
    assert.deepEqual(plan.domains, [name]);
    assert.ok(picked(plan).includes(expected) && picked(plan).includes('motion'));
    assert.ok(!picked(plan).includes('trends'));
    const other = graph({ ...imports, [panel]: [page, 'pages/tools/trends.tsx'] });
    assert.ok(picked(routed([helper], { ...options, dependencies: other })).includes('trends'));
    for (const dependencies of [graph({}), graph({ ...imports, [panel]: ['pages/_app.tsx'] }), { ...graph(imports), effects: new Set([helper]) }]) {
      assertFull(routed([helper], { ...options, dependencies }), /No runtime page|Shared or dynamic/, features);
    }
  }
});

test('only data changes to the changelog feed and badges allow targeted release journeys', () => {
  const entries = 'lib/changelog/entries.ts', latest = 'lib/changelog/latest.ts';
  const inventory = [...routedSpecs, 'tests/browser/changelog.spec.ts'];
  const options = {
    specs: inventory, routes: specRoutes(inventory, () => ''),
    dependencies: graph({ [entries]: ['pages/whats-new.tsx'], [latest]: ['pages/_app.tsx', 'endfield/pages/_app.tsx'] }),
    readAtBaseline: path => path === entries ? 'export const CHANGELOG = [];' : "export const LATEST_CHANGE = { arknights: '2026-12-01T00:00:00Z' };",
    read: path => path === entries ? "export const CHANGELOG = [{ added: [{ title: 'Update', href: '/schedule' }] }];"
      : "export const LATEST_CHANGE = { arknights: '2026-12-02T00:00:00Z' };",
  };
  const plan = routed([entries, latest], options);
  assert.equal(plan.lane, 'targeted', plan.reason);
  for (const name of ['changelog', 'core', 'music-navigation', 'account-import']) assert.ok(picked(plan).includes(name));
  assert.deepEqual(plan.censusRoutes, ['/endfield/whats-new', '/whats-new']);
  for (const read of [undefined, () => 'export const CHANGELOG = [{ title: compute() }];', path => options.read(path) + ' execute();']) {
    assertFull(routed([entries], { ...options, read }), /Unproven changelog/, inventory);
  }
});
