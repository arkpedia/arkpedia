import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pageFilePath, matchingPagePaths } from '../../lib/content/pagePaths.mjs';
import { PAGE_TABLES, missingPageTables } from '../../lib/content/tables.mjs';
import { contentInput, releaseInput } from './release-input.mjs';
import { manifestSize } from './manifest-text.mjs';
import { cnTablesRecord } from './pin-upstream.mjs';
import { findClockFields, findPublicClockFields } from './clock-fields.mjs';
import { assertEventSkinReleaseInvariants } from './event-skin-invariants.mjs';
import { isNonEventReleaseName } from '../../lib/schedule/skinMatchCore.mjs';
import { assertSdChibiIndex } from '../build/build-chibi-index.mjs';
const root = path.resolve(process.argv[2] || '.');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const check = (value, message) => { if (!value) throw new Error(message); };
const hex = /^[a-f0-9]{64}$/;
const gitSha = /^[a-f0-9]{40}$/;
const safe = name => typeof name === 'string' && !name.includes('\\') && !name.split('/').some(part => !part || part === '.' || part === '..') && !name.startsWith('/');
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    check(!entry.isSymbolicLink(), `Symlink not allowed: ${entry.name}`);
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}
// Every material cost in an operator record is one flat list of { name, quantity }.
// The planner, the catalogue importer and the daily image sync all read that shape;
// a nested list ([[{...}]]) still parses but crashes the image sync. Empty lists are
// valid, since unreleased records often have no costs yet.
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function checkCosts(list, where) {
  check(Array.isArray(list), `${where} must be a list of { name, quantity }`);
  list.forEach((item, i) => check(plain(item) && Object.keys(item).sort().join() === 'name,quantity'
    && typeof item.name === 'string' && item.name.trim() !== '' && Number.isInteger(item.quantity) && item.quantity > 0,
  `${where}[${i}] must be { name, quantity } with a positive whole quantity`));
}
// skillCost (keyed by skill level) and each skill's mastery cost (m1-m3) are null
// when the operator has none. Which keys exist varies by rarity and by skill.
function checkCostTable(table, where) {
  if (table === null) return;
  check(plain(table), `${where} must be null or an object of cost lists`);
  for (const [key, list] of Object.entries(table)) checkCosts(list, `${where}.${key}`);
}
// The site lists an operator with neither a Global release date nor "isFuture": true
// as released today (operatorAvailability.ts), so a CN-only record must carry one.
function hasGlobalRelease(op) {
  if (typeof op.releaseAt === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/i.test(op.releaseAt) && Number.isFinite(Date.parse(op.releaseAt))) return true;
  const match = String(op.characterInfo?.['Release Date'] ?? '').trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  const day = match && new Date(Date.UTC(+match[1], +match[2] - 1, +match[3]));
  return Boolean(day) && day.getUTCFullYear() === +match[1] && day.getUTCMonth() === +match[2] - 1 && day.getUTCDate() === +match[3];
}
function checkOperator(name, op) {
  check(plain(op.potential), `${name}: potential must be { levels, totalCost }`);
  checkCosts(op.potential.totalCost, `${name}: potential.totalCost`);
  check(Array.isArray(op.promotion), `${name}: promotion must be a list`);
  op.promotion.forEach((tier, i) => checkCosts(tier?.cost, `${name}: promotion[${i}].cost`));
  check(plain(op.skills) && Array.isArray(op.skills.skillList), `${name}: skills must be { skillList, skillCost }`);
  checkCostTable(op.skills.skillCost, `${name}: skills.skillCost`);
  op.skills.skillList.forEach((skill, i) => checkCostTable(skill?.cost, `${name}: skills.skillList[${i}].cost`));
  check(Array.isArray(op.modules), `${name}: modules must be a list`);
  op.modules.forEach((module, i) => {
    check(Array.isArray(module?.stages), `${name}: modules[${i}].stages must be a list`);
    module.stages.forEach((stage, j) => checkCosts(stage?.cost, `${name}: modules[${i}].stages[${j}].cost`));
  });
  check(op.isFuture === true || hasGlobalRelease(op), `${name}: needs a Global 'Release Date' (YYYY/MM/DD) or "isFuture": true, or the site lists it as released`);
}
// The two pipeline records published beside the game data. The next run reads both back
// (its stages keep firstSeen from the quarantine; the pin falls back to the lock), so a
// malformed one must stop here rather than break tomorrow's refresh.
const day = /^\d{4}-\d{2}-\d{2}$/;
function checkQuarantine(file) {
  check(file?.version === 1 && Array.isArray(file.entries), 'data/quarantine.json must be {"version":1,"entries":[...]}');
  const seen = new Set();
  file.entries.forEach((entry, i) => {
    const where = `data/quarantine.json entries[${i}]`;
    check(plain(entry) && ['key', 'stage', 'reason'].every(field => typeof entry[field] === 'string' && entry[field].trim() !== ''), `${where} needs a key, stage and reason`);
    check(['omitted-new', 'kept-previous', 'published-partial'].includes(entry.action), `${where} has an unknown action: ${entry.action}`);
    check(day.test(entry.firstSeen), `${where} needs firstSeen as YYYY-MM-DD`);
    // Written until 2026-09 (scripts/lib/quarantine.mjs); a stage that has not run since keeps it.
    check(entry.lastSeen === undefined || (day.test(entry.lastSeen) && entry.firstSeen <= entry.lastSeen), `${where} needs firstSeen <= lastSeen as YYYY-MM-DD`);
    check(entry.sourceRef === undefined || typeof entry.sourceRef === 'string', `${where} sourceRef must be a string`);
    const id = `${entry.stage}\n${entry.key}`;
    check(!seen.has(id), `${where} repeats ${entry.stage} ${entry.key}`);
    seen.add(id);
  });
  const order = file.entries.map(entry => `${entry.stage}\n${entry.key}`);
  check(order.every((id, i) => i === 0 || order[i - 1] < id), 'data/quarantine.json entries must be sorted by stage, then key');
}
function checkUpstreamLock(file) {
  check(file?.version === 1 && plain(file.repositories), 'data/upstream.lock.json must be {"version":1,"repositories":{...}}');
  for (const [repository, entry] of Object.entries(file.repositories)) {
    check(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?::[a-z][a-z0-9_-]+)?$/.test(repository) && plain(entry) && typeof entry.branch === 'string'
      && (!repository.includes(':') || repository.split(':')[1] === entry.branch)
      && (entry.commit === null || gitSha.test(entry.commit)), `data/upstream.lock.json: invalid pin for ${repository}`);
  }
  // Where the run's CN tables came from (scripts/content/cn-tables.mjs), and the last run's.
  for (const key of ['cnTables', 'lastCnTables']) {
    check(file[key] === undefined || cnTablesRecord(file[key]) !== null, `data/upstream.lock.json: ${key} must name a CN table source at a commit`);
  }
}
const manifestBytes = fs.readFileSync(path.join(root, 'release/manifest.json'));
const size = manifestSize(manifestBytes.length);
check(!size.error, size.error);
if (size.warning) console.warn(`${process.env.GITHUB_ACTIONS ? '::warning::' : 'Warning: '}${size.warning}`);
const m = JSON.parse(manifestBytes);
check(m.schema === 2 && hex.test(m.release) && gitSha.test(m.generator), 'Unsupported release metadata');
// The generator's code fingerprint, which the publish step compares with the one production
// serves before the release may go out (scripts/content/deploy-gate.mjs).
check(hex.test(m.codeFingerprint ?? ''), 'The manifest has no code fingerprint (scripts/content/code-fingerprint.mjs), so the release gate cannot tell whether production reads it');
check(m.assets && Object.keys(m.assets).length === 8, 'Expected eight media/palette repositories');
for (const [repo, revision] of Object.entries(m.assets)) check(/^arkpedia-(image-assets|skin-assets|color-palette|voice-(english|japanese|korean|mandarin|regional))$/.test(repo) && gitSha.test(revision), `Invalid asset: ${repo}`);
const expected = new Set(['manifest.json']);
for (const [route, file] of Object.entries(m.pages)) {
  check(file.path === pageFilePath(route), `Invalid page: ${route}`);
}
for (const [name, file] of Object.entries(m.files)) check(safe(name) && file.path === `public/${name}`, `Invalid public file: ${name}`);
// What each output is, for the clock-field check: a page's route, or a public file's name.
const routeOf = new Map(Object.entries(m.pages).map(([route, file]) => [file.path, route]));
const publicNameOf = new Map(Object.entries(m.files).map(([name, file]) => [file.path, name]));
let scheduleEvents = null;
const compiledEventPages = new Map();
const endfieldPools = new Map();
const operatorMethods = new Map();
let endfieldPreviews;
for (const file of [...Object.values(m.pages), ...Object.values(m.files)]) {
  check(safe(file.path) && hex.test(file.sha256) && file.bytes > 0 && file.bytes <= 25_000_000, `Invalid file metadata: ${file.path}`);
  check(!expected.has(file.path), `Duplicate output: ${file.path}`);
  expected.add(file.path);
  const bytes = fs.readFileSync(path.join(root, 'release', file.path));
  check(bytes.length === file.bytes && sha(bytes) === file.sha256, `Checksum mismatch: ${file.path}`);
  const json = JSON.parse(bytes);
  check(!/-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/.test(bytes.toString()), `Credential-like content: ${file.path}`);
  if (file.path.startsWith('pages/')) {
    check(json.props && typeof json.props === 'object' && !Array.isArray(json.props) && !json.props.__contentRelease, `Invalid page props: ${file.path}`);
    check(!/https:\/\/(?:cdn\.jsdelivr\.net|arknights\.wiki\.gg\/images)\//.test(bytes.toString()), `Page bypasses Arkpedia asset delivery: ${file.path}`);
    // A value decided by the export's clock stays in the release, and wrong, until the
    // next one (scripts/content/clock-fields.mjs).
    const frozen = findClockFields(json.props, routeOf.get(file.path));
    check(!frozen.length, `Page carries values decided by the export's clock (${frozen.slice(0, 5).join(', ')}${frozen.length > 5 ? ', ...' : ''}); export raw windows and decide at render from \`now\`: ${file.path}`);
    const route = routeOf.get(file.path);
    if ((route === '/polls/tier-list' || route === '/polls/chart-maker') && json.props.catalogue?.efPreviews) {
      endfieldPools.set(route, json.props.catalogue.efOperators.map(([id]) => 'ef:op:' + id));
    }
    if (route === '/schedule' && Array.isArray(json.props.events)) {
      scheduleEvents = json.props.events.map(event => ({ name: event.name, linkedSkinNames: event.linkedSkinNames ?? [] }));
    } else if (route?.startsWith('/events/') && typeof json.props.name === 'string') {
      compiledEventPages.set(json.props.name, {
        path: file.path,
        skins: Array.isArray(json.props.skins) ? json.props.skins.map(skin => ({ model: skin.model, name: skin.name })) : [],
      });
    }
  } else {
    // The same for the public JSON a build script writes as its own object.
    if (file.path === 'public/endfield-operator-previews.json') endfieldPreviews = json;
    const frozen = findPublicClockFields(json, publicNameOf.get(file.path));
    check(!frozen.length, `Public data carries values decided by the export's clock (${frozen.slice(0, 5).join(', ')}); decide at render from \`now\`: ${file.path}`);
  }
}
const actual = walk(path.join(root, 'release')).map(file => path.relative(path.join(root, 'release'), file));
check(actual.length === expected.size && actual.every(file => expected.has(file)), 'Release contains unindexed files');
const untimestamped = [];
const sources = {};
const endfieldRecords = new Map();
let sourceSkins = null;
const sourceEvents = [];
let sourceEventStores = null;
let sourceEventRewards = null;
let sourceConfirmedWindows = null;
for (const file of walk(path.join(root, 'source')).sort()) {
  const name = path.relative(path.join(root, 'source'), file);
  // Song lyrics are authored by hand in LRC, the format a lyric editor writes and
  // the site's own player reads. They are the one non-JSON record published here;
  // every other source file is still parsed as JSON.
  const lyric = /^data\/lyrics\/[^/]+\.lrc$/.test(name);
  check(safe(name) && (lyric || /^(data\/.*|public\/[^/]+)\.json$/.test(name)), `Invalid source path: ${name}`);
  const bytes = fs.readFileSync(file);
  if (lyric) {
    const text = bytes.toString('utf8');
    check(Buffer.compare(Buffer.from(text, 'utf8'), bytes) === 0, `Lyric file is not UTF-8: ${name}`);
    check(bytes.length > 0 && bytes.length <= 256_000, `Lyric file is empty or oversized: ${name}`);
    // A file with no timestamps parses to zero lines, so its song shows no lyrics.
    // That is a content defect, not an invalid release -- named here rather than
    // blocking every other record in the publication.
    if (!text.split(/\r?\n/).some(line => /^\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(line))) untimestamped.push(name);
    check(!/-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}/.test(text), `Credential-like content: ${name}`);
  } else {
    const record = JSON.parse(bytes);
    if (/^data\/operators-\dstar\/[^/]+\.json$/.test(name)) checkOperator(name, record);
    if (/^data\/operators-[3-6]star\/[^/]+\.json$/.test(name) && plain(record.howToObtain)) {
      operatorMethods.set(record.name, record.howToObtain);
    }
    if (name === 'data/endfield-tier-list.json') {
      for (const op of record.operators ?? []) if (op.details != null) endfieldRecords.set('ef:op:' + op.id, op.details);
    }
    if (name === 'data/quarantine.json') checkQuarantine(record);
    if (name === 'data/upstream.lock.json') checkUpstreamLock(record);
    if (name === 'data/chibi-art.json') assertSdChibiIndex(record);
    if (name === 'data/skins.json' && Array.isArray(record)) {
      for (const skin of record) {
        check(!skin?.release || !isNonEventReleaseName(skin.release),
          `data/skins.json: ${skin?.model ? `${skin.model} / ` : ''}${skin?.name ?? '<unknown>'} has release "${skin?.release}", which names a store or sanctuary instead of the debut event`);
      }
      sourceSkins = record;
    }
    if (/^data\/events\/events_\d+\.json$/.test(name) && Array.isArray(record)) sourceEvents.push(...record);
    if (name === 'data/event-stores.json') sourceEventStores = record;
    if (name === 'data/event-rewards.json') sourceEventRewards = record;
    if (name === 'data/skin-availability-windows.json') sourceConfirmedWindows = record;
    // A run's stage timings differ every day; published, they would make every day a new
    // release. .gitignore keeps the file out of the export.
    check(name !== 'data/stage-report.json', 'data/stage-report.json must not be published');
  }
  sources[name] = sha(bytes);
}
check(JSON.stringify(sources) === JSON.stringify(m.sourceHashes), 'Source records changed without regenerating the release');
check(releaseInput({ generator: m.generator, sourceHashes: sources }) === m.release, 'Release input fingerprint mismatch');
// What the publish step compares (release-input.mjs): the sources without the run's own
// records, and the pages and public files, whose checksums are verified above.
check(m.content === contentInput({ sourceHashes: sources, pages: m.pages, files: m.files }), 'Release content fingerprint mismatch');
for (const route of ['/', '/operators', '/planner', '/pulls', '/gacha', '/schedule', '/skins', '/stages', '/enemies']) check(m.pages[route], `Missing required page: ${route}`);
check(Array.isArray(sourceSkins) && sourceEvents.length > 0 && Array.isArray(scheduleEvents), 'Release is missing skins, events, or /schedule events needed to verify event/skin invariants');
assertEventSkinReleaseInvariants({
  skins: sourceSkins,
  events: sourceEvents,
  eventStores: sourceEventStores,
  eventRewards: sourceEventRewards,
  confirmedWindows: sourceConfirmedWindows,
  scheduleEvents,
  eventPages: compiledEventPages,
});
// The pull planner counts the back catalogue in the browser from these props.
// Without them the page falls back to the deploy's bundled copy, which lags
// every Global event until a redeploy, so they must be this release's own list.
const playableIds = events => JSON.stringify(events.map(event => event.id).sort());
const pullsProps = JSON.parse(fs.readFileSync(path.join(root, 'release', m.pages['/pulls'].path))).props;
// Validate the real exported simulator and planner before data promotion.
const { tsImport } = await import('tsx/esm/api');
const { checkBannerLineups } = await tsImport('./check-banner-lineups.ts', import.meta.url);
const bannerSource = JSON.parse(fs.readFileSync(path.join(root, 'source/data/headhunting_banners.json')));
const simulatorProps = JSON.parse(fs.readFileSync(path.join(root, 'release', m.pages['/gacha'].path))).props;
console.log('Verified banner lineups', checkBannerLineups(bannerSource, simulatorProps, pullsProps, operatorMethods));
const pullSources = JSON.parse(fs.readFileSync(path.join(root, 'source/data/pull-sources.json')));
check(Array.isArray(pullsProps.backlogSources?.playable) && pullsProps.backlogSources.playable.length > 0
  && playableIds(pullsProps.backlogSources.playable) === playableIds(pullSources.events.list.filter(event => event.playable)),
'The /pulls page does not carry this release\'s playable events (backlogSources)');
// An import counts what is left of each chapter and event against its stage ids
// (backlogFromAccount); a release without them leaves the page the deployment's.
// and names the ones left by their codes (stageCodes, one per id).
check([...(pullsProps.backlogSources?.chapters ?? []), ...(pullsProps.backlogSources?.playable ?? [])].every(item => Array.isArray(item.stages) && item.stages.length > 0
  && Array.isArray(item.stageCodes) && item.stageCodes.length === item.stages.length),
'A /pulls chapter or event carries no stage ids, or no code for each (backlogSources stages, stageCodes)');
// A game table a page's browser code reads travels in that page's props
// (lib/content/tables.mjs). Without it the page serves the deployment's copy, which
// lags every release until a redeploy.
for (const route of Object.keys(PAGE_TABLES)) {
  const paths = matchingPagePaths(route, Object.keys(m.pages));
  check(paths.length, `Missing page that carries game tables: ${route}`);
  for (const page of paths) {
    const missing = missingPageTables(route, JSON.parse(fs.readFileSync(path.join(root, 'release', m.pages[page].path))).props);
    check(!missing.length, `The ${page} page does not carry this release's ${missing.join(', ')} (__contentTables)`);
  }
}
check(Object.keys(m.pages).filter(route => route.startsWith('/operators/')).length > 100, 'Operator catalogue is incomplete');
// music-catalogue.json is the music player's queue: without it, songs the release adds
// never reach the player on any page (lib/music/musicCatalogue.ts). site-search.json is the
// nav's search box: without it the box searches the deployment's copy, which lags every
// release until a redeploy (lib/search/siteSearch.ts).
for (const file of ['stages-index.json', 'enemies-index.json', 'operator-deploy.json', 'operator-search.json', 'music-catalogue.json', 'site-search.json']) check(m.files[file], `Missing catalogue: ${file}`);
// Older releases have neither the marker nor the table. Check that each maker
// declaring previews can look up exactly its published operators by stable ID.
for (const [route, ids] of endfieldPools) {
  check(plain(endfieldPreviews), `Missing Endfield previews for ${route}`);
  const expected = ids.filter(id => endfieldRecords.has(id));
  check(Object.keys(endfieldPreviews).length === expected.length, `Wrong Endfield preview count for ${route}`);
  for (const id of expected) {
    check(JSON.stringify(endfieldPreviews[id]) === JSON.stringify(endfieldRecords.get(id)), `Endfield preview mismatch for ${id}`);
  }
}
if (m.pages['/dps-calculator']) {
  for (const file of ['dps-roster.json', 'dps-survival.json']) check(m.files[file], `Missing calculator catalogue: ${file}`);
}
if (untimestamped.length) console.warn(`Warning: ${untimestamped.length} lyric file(s) have no timestamps and render no lyrics: ${untimestamped.join(', ')}`);
console.log(`Validated ${Object.keys(m.pages).length} pages, ${Object.keys(m.files).length} data files and ${Object.keys(sources).length} source records.`);
console.log(`Manifest SHA-256: ${sha(manifestBytes)}`);
