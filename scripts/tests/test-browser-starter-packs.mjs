import test from 'node:test';
import assert from 'node:assert/strict';
import { dependencyIndex } from '../ci/browser-plan.mjs';
import { releaseBrowserPlan, specRoutes } from '../ci/release-browser-plan.mjs';

const language = ['site-language', 'admin-languages', 'translation-review', 'guide-translations', 'stronghold-translations'];
const shared = ['core', 'account-import', 'music-navigation', 'story-progress', 'base-account', 'reward-import', 'planning-pages', 'media-community-games'];
const names = ['nav-bar', 'mobile-touch-nav', 'navigation-continuity', ...shared, ...language, 'dps-png', 'trends', 'operator-comparison',
  'schedule-archive', 'regional-schedules', 'motion', 'layout-census', 'layout-census-after', 'unrelated'];
const file = name => `tests/browser/${name}.spec.ts`;
const de = 'lib/i18n/starter/de.json', ja = 'lib/i18n/starter/ja.json';
const dps = 'components/dps/strings.ts', model = 'lib/dps/strings.ts';
const source = {
  'lib/i18n/starterPacks.ts': 'const path = `lib/i18n/starter/${code}.json`;',
  'lib/i18n/review/privateReview.ts': "const prefix = '/_starter-packs/';",
  'components/dashboard/siteLanguagesDemo.ts': 'const path = `/_starter-packs/${code}.json`;',
  'lib/i18n/languages.ts': "export const STARTER_LANGUAGES: readonly string[] = ['de', 'ja'];",
  'lib/i18n/catalogues.ts': "import '@/components/dps/strings'; import '@/lib/dps/strings'; import '@/components/trends/strings'; import '@/components/schedule/strings';",
  [dps]: "export const DPS_TEXT = defineText('dps', 'DPS', { row: 'Row', old: 'Old' });",
  [model]: "import { notes } from './moduleText'; export const DPS_MODEL_TEXT = defineText('dps-model', 'Notes', { ...notes });",
  'lib/dps/moduleText.ts': "export const notes = { 'mod.ignore': 'Ignore' } as const;",
  'components/schedule/strings.ts': "export const SCHEDULE_TEXT = defineText('schedule', 'Schedule', { past: 'Past' });",
  'components/trends/strings.ts': "export const TRENDS_TEXT = defineText('trends', 'Trends', { metric: 'Metric' });",
  'pages/dps-calculator.tsx': "import '@/components/dps/strings'; import '@/lib/dps/strings';",
  'pages/tools/trends.tsx': "import '@/components/trends/strings'; import '@/lib/dps/strings';",
  'pages/tools/operator-comparison.tsx': "import '@/components/dps/strings';",
  'pages/schedule.tsx': "import '@/components/schedule/strings';",
  [file('dps-png')]: "page.goto('/dps-calculator');",
  [file('trends')]: "page.goto('/tools/trends');",
  [file('operator-comparison')]: "page.goto('/tools/operator-comparison');",
  [file('motion')]: "const routes = ['/dps-calculator', '/schedule'];",
  [de]: '{"chrome:unchanged":"OK", "dps:row":"Alt", "dps:old":"Alt"}',
  [ja]: '{"schedule:past":"前"}',
};
const patch = { [de]: '{"chrome:unchanged":"OK", "dps:row":"Neu", "dps-model:mod.ignore":"Ignorieren"}' };
function classify({ before = {}, after = {}, changes = [de], status = 'M', missing, noBaseline = false } = {}) {
  const head = { ...source, ...patch, ...after };
  const specs = names.filter(name => name !== missing).map(file);
  const read = path => head[path] ?? '';
  const readAtBaseline = path => Object.hasOwn(before, path) ? before[path] : source[path];
  const dependencies = dependencyIndex(new Set(Object.keys(head)), path => head[path]);
  return releaseBrowserPlan({ lane: 'full', selected: specs }, { changes: changes.map(path => ({ status, path })), specs,
    dependencies, routes: specRoutes(specs, read), baselineVerified: true, read, readAtBaseline: noBaseline ? undefined : readAtBaseline });
}

test('changes, additions and removals use the keys and owners of the appropriate revision', () => {
  const plan = classify({ after: { [dps]: "export const DPS_TEXT = defineText('dps', 'DPS', { row: 'Row' });" } });
  assert.equal(plan.lane, 'targeted', plan.reason);
  for (const name of [...shared, ...language, 'dps-png', 'trends', 'operator-comparison', 'motion']) assert.ok(plan.selected.includes(file(name)), name);
  assert.ok(plan.omitted.includes(file('schedule-archive')));
  assert.deepEqual(plan.censusRoutes, ['/dps-calculator', '/tools']);
  const combined = classify({ changes: [ja, de], after: { [ja]: '{"schedule:past":"過去", "trends:metric":"指標"}' } });
  assert.equal(combined.lane, 'targeted', combined.reason);
  assert.deepEqual(combined.domains, ['dps', 'schedule']);
  assert.ok(combined.selected.includes(file('schedule-archive')));
});

test('unknown before or after keys, duplicate keys, unreadable packs, edits without semantic keys and mixed risks are full', () => {
  for (const options of [
    { before: { [de]: '{"chrome:removed":"gone"}' } }, { before: { [de]: '{"dps:obsolete":"gone"}' } },
    { after: { [de]: '{"dps:unknown":"extra"}' } }, { after: { [de]: '{"dps:row":"x","dps:r\\u006fw":"y"}' } },
    { after: { [de]: '{"dps:row":42}' } }, { after: { [de]: '[]' } }, { after: { [de]: 'malformed' } },
    { before: { [de]: null } }, { noBaseline: true }, { after: { [de]: source[de] } }, { status: 'A' }, { status: 'D' },
    { changes: ['lib/i18n/starter/zz.json'] }, { changes: [de, 'package-lock.json'] }, { changes: [de, 'lib/i18n/languages.ts'] },
    { changes: [de, ja], after: { [ja]: '{"chrome:added":"shared"}' } }, { missing: 'site-language' },
    { missing: 'trends' }, { missing: 'operator-comparison' }, { missing: 'dps-png' },
  ]) {
    const plan = classify(options);
    assert.equal(plan.lane, 'full', JSON.stringify(options));
    assert.deepEqual(plan.omitted, []);
    assert.ok(plan.reason);
  }
});

test('a new direct, computed or static asset reader, changed loader or ambiguous declaration forces full', () => {
  for (const after of [
    { 'pages/other.tsx': "import '@/lib/i18n/starter/de.json';" },
    { 'pages/other.tsx': 'fetch(`/_starter-packs/${code}.json`);' },
    { 'pages/other.tsx': 'fetch(`${cdn}/_starter-packs/${code}.json`);' },
    { 'pages/other.tsx': "load(join('lib','i18n','starter', code));" },
    { 'lib/i18n/starterPacks.ts': "read('lib/i18n/starter/' + code);" },
    { [model]: "export const DPS_MODEL_TEXT = defineText('dps-model', 'Model', { ...dynamic });" },
    { [model]: "export const DPS_MODEL_TEXT = defineText('dps-model', 'Model', { [key]: 'dynamic' });" },
    { 'lib/i18n/catalogues.ts': "import '@/components/dps/strings';" },
    { 'pages/_app.tsx': "import '@/lib/dps/strings';" },
    { 'pages/api/stats.ts': "import '@/lib/dps/strings';" },
  ]) assert.equal(classify({ after }).lane, 'full', JSON.stringify(after));
});
