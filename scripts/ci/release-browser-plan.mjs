// Only verified changes with known readers can narrow the release browser run.
import ts from 'typescript';
import { decide } from './browser-relevant.mjs';
import { starterPackOwners } from './browser-starter-packs.mjs';

// Keep the always-on set about navigating the app. Full import and playback
// journeys belong to their affected feature families or shared-shell changes.
const CORE = ['nav-bar', 'mobile-touch-nav', 'navigation-continuity'];
const OPTIONAL_CORE = ['privacy', 'statistics-prompt'];
const SHARED = ['core', 'account-import', 'music-navigation', 'story-progress', 'base-account', 'reward-import', 'planning-pages', 'media-community-games'];
const OPTIONAL_SHARED = ['navigation-account-redesign', 'credits-games-review', 'music-workspace'];
const LANGUAGES = ['admin-languages', 'guide-translations', 'site-language', 'stronghold-translations', 'translation-review'];
const REQUIRED = new Map([
  ['pages/dps-calculator.tsx', ['dps-png']], ['pages/tools/trends.tsx', ['trends']],
  ['pages/tools/operator-comparison.tsx', ['operator-comparison']], ['pages/schedule.tsx', ['schedule-archive', 'regional-schedules']],
]);
const CENSUS = /^layout-census(?:-after)?\.spec\.ts$/;
const VISUAL = /^(?:motion|tabs|x-buttons|cards-and-headings|row-alignment|on-states|artwork-zoom-contrast|operator-caption-motion)\.spec\.ts$/;
const FAMILIES = [
  [/^(?:dps|dps-calculator)(?:\/|\.)/, /^dps-/, 'dps'],
  [/^(?:music|song)(?:\/|[-.])/, /^(?:music|song)-/, 'music'],
  [/^(?:account|account-import|cloud-account|friends|medals)(?:\/|[-.])/, /^(?:account-|cloud-accounts|base-account|friends|medal-collection|reward-import|music-(?:resume|navigation|data-saver))/, 'accounts'],
  [/^story(?:\/|\.)/, /^story-/, 'story'],
  [/^(?:schedule|events)(?:\/|\.)/, /^(?:schedule-|event-|regional-schedules|banner-forecasts|home-banner-status|calendar-subscription|planning-pages)/, 'schedule'],
  [/^(?:pulls|free-op|skin-planner|planner|planning|recruitment)(?:\/|\.)/, /^(?:pulls|reward-|rewards-projects|skin-planner|planning-pages|planner-|recruitment-)/],
  [/^(?:base|bases)(?:\/|\.)/, /^base-/],
  [/^(?:artists|voice-actors|credits|operators|operator)(?:\/|\.)/, /^(?:credit-|credits-games|operator-|core)/],
  [/^(?:games|minigames|chibi)(?:\/|\.)/, /^(?:credits-games|media-community-games|chibi)/],
  [/^(?:community|home)(?:\/|\.)|^index\./, /^(?:media-community-games|home-|rewards-projects)/],
];

const base = file => file.replaceAll('\\', '/').split('/').at(-1);
const SHELL = /^(?:endfield\/)?pages\/_(?:app|document|error)\./;
const MAX_ROUTED_PAGES = 12;

/** The route a page file serves, by its first segment: '' for the home page, 'api/<name>' for an API route. */
export function pageRoute(file) {
  const parts = file.replace(/^pages\//, '').replace(/\.[cm]?[jt]sx?$/, '').split('/');
  if (parts[0] === 'api') return parts.length > 1 ? `api/${parts[1]}` : null;
  return parts[0] === 'index' ? '' : parts[0];
}

const ROUTE_LITERAL = /['"`]\/((?:api\/)?[a-z0-9][\w-]*)?(?=[/?#'"`])/g;
const literalRoutes = source => new Set([...source.matchAll(ROUTE_LITERAL)].map(match => match[1] ?? ''));
// Helpers that hold every census route: a spec importing these names visits them all.
const EVERY_ROUTE = new Set(['CENSUS_STATES', 'censusRoutes']);

/** The routes in each exported declaration of a helper module, by exported name. */
function exportedRoutes(source) {
  const byName = new Map();
  for (const chunk of source.split(/\n(?=export )/)) {
    const name = chunk.match(/^export (?:async )?(?:function\*?|const|let|class|type|interface) (\w+)/)?.[1];
    if (name) byName.set(name, literalRoutes(chunk));
  }
  return byName;
}

/** Which routes each browser spec visits: the first segment of every site path it spells out,
 *  and those of the helper functions it imports from tests/browser. '*' is every route. */
export function specRoutes(specs, read) {
  const routes = new Map(), helpers = new Map();
  for (const spec of specs) {
    const source = read(spec);
    if (source == null) return null;
    const found = literalRoutes(source);
    for (const match of source.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"]\.\/([\w-]+)['"]/g)) {
      const helper = `tests/browser/${match[2]}.ts`;
      if (!helpers.has(helper)) {
        const text = read(helper);
        if (text == null) return null;
        helpers.set(helper, exportedRoutes(text));
      }
      for (const raw of match[1].split(',')) {
        const name = raw.replace(/^\s*type\s+/, '').split(/\s+as\s+/)[0].trim();
        if (!name) continue;
        if (EVERY_ROUTE.has(name)) found.add('*');
        for (const route of helpers.get(helper).get(name) ?? []) found.add(route);
      }
    }
    routes.set(spec, found);
  }
  return routes;
}

/** Runtime files that spell out a data file's name in a string, as a computed-path reader would. */
export function dataReaders(file, files, read) {
  const name = file.split('/').at(-1);
  const quoted = new RegExp(`['"\`][^'"\`\n]*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"\`]`);
  return [...files].filter(path => /^(?:pages|components|lib)\/.*\.[cm]?[jt]sx?$/.test(path) && quoted.test(read(path) ?? ''));
}

/** The pages that import `file`, transitively, through the dependency index's consumer edges. */
function readersOf(file, consumers) {
  const seen = new Set([file]), queue = [file], pages = new Set();
  while (queue.length) {
    const target = queue.shift();
    if (/^(?:endfield\/)?pages\//.test(target)) pages.add(target);
    for (const consumer of consumers.get(target) ?? []) if (!seen.has(consumer)) { seen.add(consumer); queue.push(consumer); }
  }
  return { pages: [...pages], catalogue: seen.has('lib/i18n/catalogues.ts') };
}

// A changelog timestamp reaches both shells. A literal data edit only affects
// the navigation badge and feeds. Changes to executable code get a full run.
function changelogDataOnly(path, read, readAtBaseline) {
  const name = path.endsWith('/latest.ts') ? 'LATEST_CHANGE' : 'CHANGELOG';
  const literal = node => ts.isStringLiteral(node)
    || ts.isArrayLiteralExpression(node) && node.elements.every(literal)
    || ts.isObjectLiteralExpression(node) && node.properties.every(item => ts.isPropertyAssignment(item)
      && ts.isIdentifier(item.name) && literal(item.initializer));
  function outside(source) {
    if (!source) return null;
    const ast = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
    const values = ast.statements.filter(ts.isVariableStatement).flatMap(node => [...node.declarationList.declarations])
      .filter(node => ts.isIdentifier(node.name) && node.name.text === name);
    const value = values[0]?.initializer;
    if (ast.parseDiagnostics.length || values.length !== 1 || !value || !literal(value)) return null;
    return source.slice(0, value.getStart()) + source.slice(value.end);
  }
  const original = outside(readAtBaseline?.(path));
  return original !== null && original === outside(read?.(path));
}

export function releaseBrowserPlan(plan, inputs) {
  const { changes, specs, baselineVerified, dependencies, routes, relevant, readers, read, readAtBaseline } = inputs;
  if (!baselineVerified || plan.lane === 'none' || !changes.length) return plan;
  const inventory = [...new Set(specs)].sort();
  const full = reason => ({ ...plan, lane: 'full', reason, selected: inventory, omitted: [], domains: [] });
  const selected = new Set(), domains = new Set(), censusRoutes = new Set();
  const addNames = names => names.every(name => {
    const file = inventory.find(file => base(file) === `${name}.spec.ts`);
    if (file) selected.add(file);
    return !!file;
  });
  const optional = names => names.filter(name => inventory.some(file => base(file) === `${name}.spec.ts`));
  const addShared = () => addNames([...SHARED, ...optional(OPTIONAL_SHARED)]);
  if (!addNames([...CORE, ...optional(OPTIONAL_CORE)])) return full('Missing core browser journeys');
  const addFamily = ([, pattern, domain]) => {
    const matching = inventory.filter(file => pattern.test(base(file)));
    matching.forEach(file => selected.add(file));
    if (domain) domains.add(domain);
    return matching.length > 0;
  };
  // Functional and visual suites both participate. The census (and route-named
  // motion tests) can be selected by individual Playwright identity below.
  const addRoutes = pageRoutes => {
    let functional = false;
    for (const route of pageRoutes) {
      if (!route.startsWith('api/')) censusRoutes.add('/' + route);
      for (const file of inventory) {
        const name = base(file);
        if (CENSUS.test(name)) continue;
        const visited = routes.get(file);
        const named = route ? name.startsWith(`${route}-`) || name === `${route}.spec.ts` : name.startsWith('home-');
        if (visited.has('*') || visited.has(route) || named) {
          selected.add(file);
          if (!VISUAL.test(name)) functional = true;
        }
      }
    }
    return functional;
  };
  const paths = changes.map(change => ({ ...change, path: change.path.replaceAll('\\', '/') }));
  const affected = new Set(), packs = [];
  let directMotion = false;
  for (const { path, status = 'M' } of paths) {
    if (/^docs\/|^[^/]+\.md$/.test(path)) continue;
    if (relevant instanceof Set && !decide([{ status, path }], relevant, dependencies).run) continue;
    if (!['A', 'M'].includes(status)) return full(`Removed, renamed or unknown browser input: ${path}`);
    if (path.startsWith('tests/browser/')) {
      if (!inventory.includes(path) || CENSUS.test(base(path))) return full(`Shared or census browser contract: ${path}`);
      selected.add(path);
      if (base(path) === 'motion.spec.ts') directMotion = true;
      for (const route of routes?.get(path) ?? []) if (!route.startsWith('api/')) censusRoutes.add('/' + route);
      continue;
    }
    if (path.startsWith('lib/i18n/starter/')) { packs.push({ path, status }); continue; }
    if (path.startsWith('pages/api/')) return full(`API consumers require full coverage: ${path}`);
    if (path.startsWith('lib/i18n/') || SHELL.test(path)) return full(`Shared language or shell input: ${path}`);
    if (path.endsWith('.css') && !path.endsWith('.module.css')) return full(`Global CSS cascade: ${path}`);
    if (!/^(?:pages|components|lib|styles)\/.*\.(?:[cm]?[jt]sx?|module\.css)$/.test(path)
      && !/^data\/[^/]+\.json$/.test(path)) return full(`Toolchain, policy or unclassified input: ${path}`);
    affected.add(path);
  }
  if (affected.size || packs.length) {
    if (!(dependencies?.consumers instanceof Map) || !Array.isArray(dependencies.unreadable) || dependencies.unreadable.length) {
      return full(`Incomplete runtime graph: ${dependencies?.unreadable?.[0] ?? 'missing inventory'}`);
    }
    if (!(routes instanceof Map) || inventory.some(file => !(routes.get(file) instanceof Set))) return full('Incomplete browser route inventory');
  }
  if (packs.length) {
    try {
      for (const owner of starterPackOwners(packs, inputs)) affected.add(owner);
    } catch (error) { return full(error.message); }
  }
  let language = packs.length > 0;
  for (const path of affected) {
    if (path.startsWith('data/') && (!readers || !readers(path).every(reader => dependencies.consumers.get(path)?.has(reader)))) {
      return full(`Unverified data readers: ${path}`);
    }
    const { pages, catalogue } = readersOf(path, dependencies.runtimeConsumers ?? dependencies.consumers);
    if (!pages.length) return full(`No runtime page reads ${path}`);
    // API callers can use fetch, route globs, or helpers with a computed URL.
    // Imports alone cannot establish the complete set of browser consumers.
    const endpoint = pages.find(page => page.startsWith('pages/api/'));
    if (endpoint) return full(`API consumers require full coverage: ${path} reaches ${endpoint}`);
    if (/^lib\/changelog\/(?:entries|latest)\.ts$/.test(path)) {
      if (!changelogDataOnly(path, read, readAtBaseline)
        || pages.some(page => !SHELL.test(page) && !/^pages\/(?:(?:endfield\/)?whats-new|admin-preview)\.tsx$/.test(page))) {
        return full(`Unproven changelog scope: ${path}`);
      }
      if (!addShared() || !addNames(['changelog'])) return full('Missing changelog or shared browser journeys');
      addRoutes(['whats-new', 'endfield/whats-new']);
      continue;
    }
    if (pages.some(page => SHELL.test(page) || page.startsWith('endfield/') || pageRoute(page) === null)
      || pages.length > MAX_ROUTED_PAGES || dependencies.effects?.has(path)) return full(`Shared or dynamic runtime input: ${path}`);
    for (const page of pages) {
      if (!addNames(REQUIRED.get(page) ?? [])) return full(`Missing required browser journeys for ${page}`);
    }
    language ||= catalogue;
    const relative = path.replace(/^(?:pages|components|lib|styles)\//, '');
    const family = FAMILIES.find(([code]) => code.test(relative));
    if (family && !addFamily(family)) return full(`No registered feature journeys for ${path}`);
    const shared = /^(?:core|layout|ui|nav|time|content|assets|privacy)\//.test(relative);
    if (shared && !addShared()) return full('Missing shared browser journeys');
    if (!addRoutes(pages.map(pageRoute)) && !family && !shared) return full(`No browser journeys for readers of ${path}`);
  }
  // Aggregated catalogues reach the language administration UI. Preserve its
  // shared smoke journeys as well as the feature and translation contracts.
  if (language && (!addNames(LANGUAGES) || !addShared())) return full('Missing starter language or shared browser journeys');
  if (!selected.size || selected.size === inventory.length) return full('No narrower verified browser selection');
  const roots = [...censusRoutes].sort();
  return { ...plan, lane: 'targeted', releaseOnly: true, domains: [...domains].sort(), censusRoutes: roots, directMotion,
    reason: `Navigation, consent and affected journeys${language ? ' including language and translation' : ''} (${roots.join(', ') || 'changed specifications'})`,
    selected: [...selected].sort(), omitted: inventory.filter(file => !selected.has(file)) };
}
