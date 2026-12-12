import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import path from 'node:path';
import { SITE_TEXT, shippedSiteText, siteMessages } from '../../lib/i18n/catalogues';
import { defineText, formatMessage, joinText, messagePlaceholders, parseMessage, sourceHash, translationProblem } from '../../lib/i18n/siteText';
// @ts-expect-error A plain script: its count is the same one `--write` commits.
import { countInlineText, COUNT_FILE, inlineText } from '../audits/count-inline-text.mjs';
import { rewardLabelMessage } from '../../components/events/useRewardLabel';
import { EVENT_TEXT } from '../../components/events/strings';
import { ROWS } from '../../lib/events/rewardSummary';
import { EVENTS_STORE, TABLE_REWARD_LABEL } from '../../lib/events/tableRewards';
import { ALL_TAB, EXTRA_TABS } from '../../lib/events/rewardTabs';
import { COMMUNITY_TEXT, POLLS_TEXT } from '../../components/community/strings';
import { pollNames } from '../../lib/polls/settings';
import { resultChoices } from '../../lib/polls/pull-poll-share';
import { VIDEO_TOPICS } from '../../lib/music/youtubeDiscovery';
import { SKINS_TEXT } from '../../components/skins/strings';
import { WINDOW_LABELS } from '../../lib/skins/skinAvailability';
import { STORY_TEXT } from '../../components/story/strings';
import { STORY_CATEGORIES } from '../../lib/story/storyLibrary';
import { UNPLACED } from '../../lib/story/storyMap';
import { WORLD_TEXT } from '../../components/world/strings';
import { WORLD_CATEGORIES } from '../../lib/community/worldDirectory';
import { INFO_TEXT } from '../../components/info/strings';
import { CREDIT_GROUPS } from '../../lib/credits/sources';
import { COMMON_TEXT } from '../../components/ui/strings';
import { timingQualifier } from '../../lib/time/releaseTiming';

test('a message fills its placeholders and picks a plural by the language\'s own rule', () => {
  assert.equal(formatMessage('Showing {server} times. Click for {next}', { server: 'Global', next: 'JP' }, 'en'), 'Showing Global times. Click for JP');
  const tiles = '{count, plural, one {# tile} other {# tiles}}';
  assert.equal(formatMessage(tiles, { count: 1 }, 'en'), '1 tile');
  assert.equal(formatMessage(tiles, { count: 12 }, 'en'), '12 tiles');
  // Russian has forms English lacks, and Japanese only one.
  const russian = '{count, plural, one {# клетка} few {# клетки} many {# клеток} other {# клетки}}';
  assert.deepEqual([1, 3, 5, 21].map(count => formatMessage(russian, { count }, 'ru')), ['1 клетка', '3 клетки', '5 клеток', '21 клетка']);
  assert.equal(formatMessage('{count, plural, other {#マス}}', { count: 4 }, 'ja'), '4マス');
  // A form the message does not carry falls to "other"; a value nobody passed stays visible.
  assert.equal(formatMessage('{count, plural, other {# tiles}}', { count: 1 }, 'en'), '1 tiles');
  assert.equal(formatMessage('Hello {name}', undefined, 'en'), 'Hello {name}');
  // Text around a plural, and a placeholder inside one.
  assert.equal(formatMessage('{who} has {count, plural, one {# skin} other {# skins}} left', { who: 'Amiya', count: 2 }, 'en'), 'Amiya has 2 skins left');
  // A language code the runtime does not know is counted as English, never thrown on.
  assert.equal(formatMessage(tiles, { count: 1 }, 'not a language'), '1 tile');
});

test('text that is not a message is refused where it is defined', () => {
  for (const broken of ['Unclosed {name', 'Stray } brace', '{count, plural, one {# tile}}', '{count, select, a {x} other {y}}', '{count, plural, lots {x} other {y}}', '{two words}']) {
    assert.throws(() => parseMessage(broken), /Not a message/, broken);
  }
  assert.throws(() => defineText('Bad Feature', 'x', {}), /feature/);
  assert.throws(() => defineText('ok', 'x', { 'a key': 'text' }), /key/);
  assert.throws(() => defineText('ok', 'x', { key: 'Unclosed {' }), /Not a message/);
});

test('a translation must ask for what its English asks for', () => {
  const english = '{server} daily reset at {hour}:00 ({count, plural, one {# day} other {# days}})';
  assert.deepEqual(messagePlaceholders(english), ['count:plural', 'hour', 'server']);
  assert.equal(translationProblem(english, '{hour}:00 に {server} のリセット（{count, plural, other {#日}}）'), null);
  assert.equal(translationProblem(english, '{hour}:00 ({count, plural, other {#}})'), 'Missing {server}.');
  assert.equal(translationProblem(english, '{server} {hour} {count} {extra}'), 'Missing {count}. {count}, {extra} is not in the English.');
  assert.match(translationProblem('Plain', 'Unclosed {') ?? '', /braces/);
  assert.equal(translationProblem('Plain', 'Einfach'), null);
});

test('a source hash follows the English, so a changed sentence is seen as changed', () => {
  assert.equal(sourceHash('Settings'), sourceHash('Settings'));
  assert.notEqual(sourceHash('Settings'), sourceHash('Settings.'));
  assert.match(sourceHash(''), /^[0-9a-z]+$/);
  const hashes = siteMessages().map(row => `${row.english}\n${row.hash}`);
  // No two different sentences of the site share a hash.
  assert.equal(new Set(siteMessages().map(row => row.hash)).size, new Set(siteMessages().map(row => row.english)).size, hashes.join('|'));
});

test('every catalogue has its own feature name, and every message an address of its own', () => {
  assert.equal(new Set(SITE_TEXT.map(catalogue => catalogue.feature)).size, SITE_TEXT.length);
  const messages = siteMessages();
  assert.equal(new Set(messages.map(row => row.key)).size, messages.length);
  assert.ok(messages.length > 80, `only ${messages.length} messages are on the layer`);
  for (const row of messages) assert.ok(row.english.trim(), `${row.key} is empty`);
  // The menus' labels are keyed by what they name, so a renamed label keeps its address.
  assert.ok(messages.some(row => row.key === 'nav:item./operators'));
  assert.ok(messages.some(row => row.key === 'nav:group.database'));
});

test('a folder moved onto the text layer keeps no inline text, and the committed count is real', () => {
  /** Folders whose reader-facing text is all on the layer. One that regains an inline string
   *  would show English inside a translated page. */
  const MOVED = [
    'components/layout', 'components/home', 'components/ccb', 'components/operators', 'components/operator-comparison',
    'components/gamemodes', 'components/events', 'components/schedule', 'components/pulls', 'components/gacha',
    'components/community', 'components/base', 'components/planner', 'components/farming', 'components/recruitment',
    'components/selectors', 'components/matrix', 'components/trends', 'components/dps', 'components/account',
    'components/account-import', 'components/friends', 'components/privacy', 'components/music', 'components/music-guesser',
    'components/minigames', 'components/skins', 'components/stages', 'components/enemies', 'components/techniques',
    'components/story', 'components/site-updates', 'components/ui', 'components/survey'];
  /** Pages are counted together under `pages`, so a moved page is checked on its own. */
  const MOVED_PAGES = [
    'pages/events/[slug].tsx', 'pages/schedule.tsx', 'pages/pull-planner.tsx', 'pages/gacha-simulator.tsx',
    'pages/reward-tracker.tsx', 'pages/base.tsx', 'pages/optimizer.tsx', 'pages/bases/whole-base-optimizer.tsx',
    'pages/operator-planner.tsx', 'pages/farming.tsx', 'pages/recruitment.tsx', 'pages/recruitment/popout.tsx',
    'pages/selector-tickets.tsx', 'pages/skin-planner.tsx', 'pages/tools/trends.tsx', 'pages/dps-calculator.tsx',
    'pages/account.tsx', 'pages/friends.tsx', 'pages/friends/profile.tsx', 'pages/privacy.tsx',
    'pages/cookies.tsx', 'pages/support.tsx', 'pages/skins.tsx', 'pages/whats-new.tsx',
    'pages/about.tsx', 'pages/stages/content/[id].tsx', 'pages/game-modes/stronghold-protocol/stronghold-companion.tsx', 'pages/techniques.tsx',
    'pages/synergies.tsx', 'pages/story.tsx', 'pages/story/read.tsx', 'pages/manga.tsx',
    'pages/world.tsx', 'pages/credits.tsx', 'pages/search.tsx', 'pages/intro.tsx',
    'pages/404.tsx', 'pages/500.tsx', 'pages/obtain-method.tsx',
    ...['statistics', 'support-units', 'projects'].map(page => `pages/community/${page}.tsx`),
    ...['index', 'pull-or-skip', 'endfield-pull-or-skip', 'favourite-skins', 'power-scale', 'tier-list', 'chart-maker'].map(page => `pages/polls/${page}.tsx`),
    ...['index', 'discover', '[albumId]'].map(page => `pages/music/${page}.tsx`),
    ...['index', 'operator-guesser', 'music-guesser', 'stage-guesser', 'recruitment-guesser', 'color-palette'].map(page => `pages/games/${page}.tsx`),
    ...['twitch', 'videos', 'youtube-live'].map(page => `pages/world/${page}.tsx`),
    ...fs.readdirSync('pages/stages').filter(name => name.endsWith('.tsx')).map(name => `pages/stages/${name}`),
    ...fs.readdirSync('pages/enemies').filter(name => name.endsWith('.tsx')).map(name => `pages/enemies/${name}`),
    ...fs.readdirSync('pages/game-modes').filter(name => name.endsWith('.tsx')).map(name => `pages/game-modes/${name}`)];
  const fresh = countInlineText() as { total: number; byFolder: Record<string, number> };
  for (const folder of MOVED) assert.equal(fresh.byFolder[folder] ?? 0, 0, `${folder} has inline text again: node scripts/audits/count-inline-text.mjs --list ${folder}`);
  for (const page of MOVED_PAGES) assert.deepEqual(inlineText(page), [], `${page} has inline text again: node scripts/audits/count-inline-text.mjs --list ${page}`);
  const committed = JSON.parse(fs.readFileSync(COUNT_FILE, 'utf8')) as typeof fresh;
  for (const folder of MOVED) assert.equal(committed.byFolder[folder], undefined);
  // Admin shows this number as what cannot be translated yet. It may lag a feature or two,
  // not be from another era: rewrite it with --write when this fails.
  assert.ok(Math.abs(committed.total - fresh.total) <= fresh.total * 0.05, `${COUNT_FILE} says ${committed.total}, the code holds ${fresh.total}`);
});

test('an icon never takes its picture from translated text', () => {
  // OperatorGameIcon draws `essential` by its English file name ("Elite 2", "Potential 3"): a
  // label through the text layer there would be a missing picture in every other language.
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(at);
      else if (/\.tsx$/.test(entry.name) && /essential=\{\s*(?:text|say)\(/.test(fs.readFileSync(at, 'utf8'))) offenders.push(at);
    }
  };
  for (const root of ['components', 'pages']) walk(root);
  assert.deepEqual(offenders, []);
});

test('every reward row, tab and source the reward code names has a message', () => {
  // The reward code keys rows and tabs by English words (lib/events/rewardSummary.ts ROWS,
  // TABLE_REWARD_LABEL): one without a message would stay English on a translated page.
  const labels = [...ROWS, ...Object.values(TABLE_REWARD_LABEL).filter((label): label is string => !!label), EVENTS_STORE, ALL_TAB, EXTRA_TABS.notices];
  for (const label of labels) {
    const message = rewardLabelMessage(label);
    assert.ok(message, `${label} has no message in components/events/useRewardLabel.ts`);
    assert.ok(Object.hasOwn(EVENT_TEXT.messages, message.key), `${label}: ${message.key} is not in EVENT_TEXT`);
  }
});

test('a page on the text layer words how sure a date is through useTimingQualifier', () => {
  // lib/time/releaseTiming.ts timingQualifier returns English (the file is shared with the
  // data importer, so it stays): a page using it would show "Estimated" inside a translated page.
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const at = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(at);
      else if (/\.tsx?$/.test(entry.name) && /\btimingQualifier\b/.test(fs.readFileSync(at, 'utf8'))) offenders.push(at);
    }
  };
  for (const root of ['components', 'pages']) walk(root);
  assert.deepEqual(offenders, []);
});

test('the site words how sure a date is in the same English as the shared timing code', () => {
  for (const timing of ['confirmed', 'datamined', 'cn-estimate', 'estimated', 'global-fallback'] as const) {
    assert.equal(timing === 'confirmed' ? null : COMMON_TEXT.messages[`timing.${timing}`], timingQualifier(timing), timing);
  }
});

test('the community words a record or answer the code also names in English the same way', () => {
  // Admin and the stored results still use these English names (lib/polls/settings.ts, the
  // result rows, the video topics); the page words them by id, so the two must not drift.
  for (const [id, name] of Object.entries(pollNames)) assert.equal(POLLS_TEXT.messages[`name.${id}` as keyof typeof POLLS_TEXT.messages], name, id);
  for (const { choice, label } of resultChoices({ id: 'banner', answers: 4, pull: 1, maybe: 1, skip: 1, owned: 1 })) {
    assert.equal(POLLS_TEXT.messages[`choice.${choice}`], label, choice);
  }
  for (const { value, label } of VIDEO_TOPICS) assert.equal(COMMUNITY_TEXT.messages[`videos.topic.${value}`], label, value);
});

test('the database and story pages word a name the code also keeps in English the same way', () => {
  // These English constants still feed search, specs and the code's own keys; the pages word
  // them by id, so the two must not drift.
  for (const [id, label] of Object.entries(WINDOW_LABELS)) assert.equal(SKINS_TEXT.messages[`window.${id}` as keyof typeof SKINS_TEXT.messages], label, id);
  for (const [id, label] of STORY_CATEGORIES) assert.equal(STORY_TEXT.messages[`category.${id}` as keyof typeof STORY_TEXT.messages], label, id);
  assert.equal(STORY_TEXT.messages['manga.unplaced'], UNPLACED);
  for (const { value, label } of WORLD_CATEGORIES) assert.equal(WORLD_TEXT.messages[`section.${value}` as keyof typeof WORLD_TEXT.messages], label, value);
  // A credits group without a message would show its English title on a translated page.
  for (const group of CREDIT_GROUPS) assert.equal(INFO_TEXT.messages[`credits.group.${group.id}` as keyof typeof INFO_TEXT.messages], group.title, group.id);
});

/** The files `file` imports for their values (not `import type`), resolved like the app's build.
 *  `dynamic`: also `import()`, which a server bundle includes but a page's shared bundle splits off. */
function valueImports(file: string, dynamic: boolean): string[] {
  const source = fs.readFileSync(file, 'utf8');
  const specifiers = [
    ...[...source.matchAll(/^\s*(?:import|export)\s+(?!type\b)[^;'"]*?\bfrom\s+['"]([^'"]+)['"]/gm)].map(match => match[1]),
    ...[...source.matchAll(/^\s*import\s+['"]([^'"]+)['"]/gm)].map(match => match[1]),
    ...(dynamic ? [...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]\s*\)/g)].map(match => match[1]) : []),
  ];
  return specifiers.flatMap(specifier => {
    const base = specifier.startsWith('@/') ? specifier.slice(2) : specifier.startsWith('.') ? path.join(path.dirname(file), specifier) : null;
    if (base === null) return [];
    const found = ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx'].map(end => base + end)
      .find(candidate => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
    return found && /\.(tsx?|m?js)$/.test(found) ? [path.normalize(found)] : [];
  });
}

/** Every file `from` reaches through value imports, and the path to each. */
function reach(from: string, dynamic: boolean): Map<string, string[]> {
  const seen = new Map<string, string[]>([[path.normalize(from), [path.normalize(from)]]]);
  const queue = [path.normalize(from)];
  while (queue.length) {
    const file = queue.shift()!;
    for (const next of valueImports(file, dynamic)) {
      if (seen.has(next)) continue;
      seen.set(next, [...seen.get(file)!, next]);
      queue.push(next);
    }
  }
  return seen;
}

test('no API route imports the catalogues: they read the English the build shipped', () => {
  // Next compiles API routes apart from pages, so a catalogue an API route reaches is bundled into
  // the Worker a second time (lib/i18n/shippedSiteText.ts): 0.47 MB on 2026-12-09.
  const CATALOGUES = path.normalize('lib/i18n/catalogues.ts');
  // The walk itself finds a known importer, so a clean result below means something.
  assert.ok(reach('components/dashboard/siteLanguagesDemo.ts', true).has(CATALOGUES), 'the import walk no longer finds the catalogues from a known importer');
  const routes: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (/\.(tsx?|m?js)$/.test(entry.name)) routes.push(file);
    }
  };
  walk('pages/api');
  assert.ok(routes.length > 20, `only ${routes.length} API routes found`);
  for (const route of routes) {
    const via = reach(route, true).get(CATALOGUES);
    assert.equal(via, undefined, `${route} reaches the catalogues: ${via?.join(' → ')}. Read readSiteText() (lib/i18n/shippedSiteText.ts) instead.`);
  }
});

test('joinText puts one feature back together, and refuses two features or a key in both parts', () => {
  const joined = joinText(defineText('demo', 'Part', { a: 'A' }), defineText('demo', 'Demo', { b: 'B' }));
  assert.deepEqual(joined, { feature: 'demo', title: 'Demo', messages: { a: 'A', b: 'B' } });
  assert.throws(() => joinText(defineText('demo', 'Demo', { a: 'A' }), defineText('other', 'Other', { b: 'B' })), /one feature's parts/);
  assert.throws(() => joinText(defineText('demo', 'Demo', { a: 'A' }), defineText('demo', 'Demo', { a: 'Again' })), /a key is in one part only: a/);
});

test('the bundle every page loads carries only the text its own components show', () => {
  // A component pages/_app.tsx loads (the nav, the music player, a consent prompt) imports a
  // small part of its feature's catalogue (joinText in lib/i18n/siteText.ts), not the whole
  // catalogue: on 2026-12-09 whole catalogues put 0.1 MB of page text (My Account, the privacy
  // page, the base calculator's notes) into the JavaScript every page downloads before it can
  // respond. The budget is on the catalogue files' source, comments included.
  const BUDGET = 50_000;
  const reached = reach('pages/_app.tsx', false);
  // The walk itself finds a catalogue the shared bundle must carry, so a small total means something.
  assert.ok(reached.has(path.normalize('components/layout/strings.ts')), 'the import walk no longer finds the header text from pages/_app.tsx');
  assert.ok(!reached.has(path.normalize('lib/i18n/catalogues.ts')), `pages/_app.tsx reaches every catalogue: ${reached.get(path.normalize('lib/i18n/catalogues.ts'))?.join(' → ')}`);
  const catalogues = [...reached.keys()].filter(file => file !== path.normalize('lib/i18n/siteText.ts') && /\bdefineText\(/.test(fs.readFileSync(file, 'utf8')))
    .map(file => ({ file, bytes: fs.statSync(file).size, via: reached.get(file)!.join(' → ') }))
    .sort((a, b) => b.bytes - a.bytes);
  const total = catalogues.reduce((sum, { bytes }) => sum + bytes, 0);
  assert.ok(total <= BUDGET, `pages/_app.tsx carries ${total} bytes of catalogues (budget ${BUDGET}). Give the component that every page loads a part of its own (joinText), or move the import behind a dynamic import:\n${catalogues.map(({ bytes, via }) => `  ${bytes}  ${via}`).join('\n')}`);
});

test('the shipped English is the catalogues, and the build writes it', () => {
  const shipped = shippedSiteText();
  assert.deepEqual(shipped.messages, siteMessages());
  assert.deepEqual(shipped.features.map(({ feature }) => feature), SITE_TEXT.map(({ feature }) => feature));
  const scripts = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts as Record<string, string>;
  assert.match(scripts['generate:public'], /npx tsx scripts\/build\/build-site-text\.ts/);
  assert.ok(fs.readFileSync('.gitignore', 'utf8').split('\n').includes('/public/_site-text/'));
});


test('the inline count sees English handed to any prop or kept in a text-named variable', () => {
  // The melee redeployment box reached readers in English for months while the count said 0:
  // its text went through a `note` prop and a `const label`, which the count did not read.
  const fixture = 'scripts/tests/.inline-text-fixture.tsx';
  fs.writeFileSync(fixture, [
    "const label = 'Melee redeployment area';",
    "const kind = 'Melee and Ranged';",
    'export const A = () => <Box note="Filled tile marks the previous deployment position." className="op-range" value="Not owned" />;',
  ].join('\n'));
  try {
    assert.deepEqual(inlineText(fixture).map((row: { text: string }) => row.text), ['Melee redeployment area', 'Filled tile marks the previous deployment position.']);
  } finally { fs.rmSync(fixture, { force: true }); }
});
