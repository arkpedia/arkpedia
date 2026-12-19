#!/usr/bin/env node
/*
 * Whether a Check needs the desktop and mobile browser regressions (.github/workflows/check.yml,
 * "Which browser regressions this change needs").
 *
 * That step is 14 of a full Check's 23 minutes on the NAS (846s of 23m, 2026-10-13), and a
 * change to an importer, a sync script, a unit test or another workflow cannot change what it
 * tests: the browser specs run against this checkout's build and bundled data/, which no
 * importer touches in a Check. So a change whose every file lies outside what the build and the
 * specs read skips it. Everything else in Check still runs.
 *
 * What they read is derived, not listed by hand (relevantFiles): pages/, components/, lib/,
 * styles/, public/, data/, config/ and tests/ wholesale (fs reads by path are invisible to an
 * import graph, so those folders count whole), every file at the top level (next.config.js,
 * package.json, playwright.config.ts...), the scripts package.json runs for build, start and
 * test:browser, and everything any of those imports, transitively, or names by path in a string.
 *
 * The skip is truthful only on top of a base that passed: the tree checked is the base plus
 * changes nothing in the step reads. The base must have trusted evidence of actual full
 * browser execution; a green draft-only, targeted-only or skipped workflow is insufficient.
 * An exact-tree merged PR proof may supply it with verified repository/branch provenance.
 * 2026-10-13 is why: main had been red behind cancelled Checks for a
 * day, and an importer-only pull request on top of it must still run the browser specs and
 * fail. A manual run (workflow_dispatch) is a full re-check and always runs them. So does any
 * doubt: no base, an unreachable API, an unreadable diff. Prints `run=true|false` for
 * $GITHUB_OUTPUT; the reasons go to stderr.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { baselineForCommit } from './browser-baseline.mjs';
export { baselineForCommit } from './browser-baseline.mjs';

/** Read whole: their files are read by path at build and test time, not only imported. */
export const WHOLE = ['pages/', 'components/', 'lib/', 'styles/', 'public/', 'data/', 'config/', 'tests/',
  'endfield/components/', 'endfield/lib/', 'endfield/pages/', 'endfield/views/', 'workers/', 'scripts/ci/', '.github/actions/'];
/** The npm scripts the Build step and the browser step run (playwright's webServer is `start`). */
export const ENTRY_SCRIPTS = ['prebuild', 'build', 'postbuild', 'start', 'test:browser'];
/** A change to how the decision is made always runs the step it decides about. */
export const SELF = ['.github/workflows/check.yml', '.github/workflows/browser-audit.yml'];
const CODE = /\.(?:[cm]?[jt]sx?|mts|cts)$/;
const EXTENSIONS = ['', '.ts', '.tsx', '.mts', '.mjs', '.js', '.jsx', '.cjs', '.json', '.d.ts', '.d.mts'];

const topLevel = file => !file.includes('/') && !file.endsWith('.md');
const inWhole = file => WHOLE.some(dir => file.startsWith(dir));
// The standalone Endfield workflow owns its export pins and two test entry
// points. A host build or browser reference still places them in relevantFiles.
const standalone = /^endfield\/(?:inputs\.json|(?:browser|music)\.test\.mjs)$/;

/** Module specifiers and path-like strings in one source file. */
export function references(source) {
  const out = new Set();
  const specifier = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|\bimport\s+)(['"`])([^'"`\n]+)\1/g;
  for (const match of source.matchAll(specifier)) out.add(match[2]);
  // A repository path written out: execFileSync('python3', ['scripts/x.py']), readFileSync('config/y.json').
  for (const match of source.matchAll(/['"`]((?:\.\/)?(?:scripts|lib|config|data|public|tests|components|pages|styles|infra|endfield)\/[^'"`\s$*{}]+)['"`]/g)) {
    out.add(match[1].replace(/^\.\//, ''));
  }
  return out;
}

/** The repository files a reference from `from` names: one file, a directory's files, or none. */
export function resolve(reference, from, files) {
  let base;
  if (reference.startsWith('@/')) base = reference.slice(2);
  else if (reference.startsWith('./') || reference.startsWith('../')) base = path.posix.normalize(path.posix.join(path.posix.dirname(from), reference));
  else if (/^(?:scripts|lib|config|data|public|tests|components|pages|styles|infra|endfield)\//.test(reference)) base = reference;
  else return [];
  base = base.replace(/\/$/, '');
  for (const extension of EXTENSIONS) if (files.has(base + extension)) return [base + extension];
  for (const extension of EXTENSIONS.slice(1)) if (files.has(`${base}/index${extension}`)) return [`${base}/index${extension}`];
  // A directory named whole (`node scripts/build/`, a glob root): every file under it counts.
  const prefix = `${base}/`;
  return [...files].filter(file => file.startsWith(prefix));
}

/** The npm scripts `names` run, following `npm run x` chains, and the repository paths they name. */
export function scriptPaths(scripts, names, files) {
  const seen = new Set(), paths = new Set(), queue = [...names];
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name) || typeof scripts[name] !== 'string') continue;
    seen.add(name);
    for (const match of scripts[name].matchAll(/npm run ([\w:.-]+)/g)) queue.push(match[1]);
    for (const match of scripts[name].matchAll(/(?:^|\s)((?:scripts|lib|tests|config|endfield)\/[^\s'"&|;]+)/g)) {
      for (const file of resolve(match[1], 'package.json', files)) paths.add(file);
    }
  }
  return paths;
}

// Only existing contributor guides can accompany a scoped change. Other Markdown
// in runtime folders (including nested READMEs) is still an application input.
const GUIDE = /^(?:components|lib|styles|workers\/edge)\/README\.md$/;
const GUIDE_NAME = /[/\\'"`\s}]README(?:\.md\b|['"`$])|\*\.md\b/i;
const GUIDE_FOLDER = /[/\\'"`](?:components|lib|styles|workers(?:\/edge)?)\/?(?:['"`]|\*|\$\{)/;
const DIRECTORY_SCAN = /\b(?:readdir|opendir|glob)(?:Sync)?\s*\(\s*(?:__dirname|process\.cwd\(|import\.meta\.|['"`][.*/])/;

class BrowserInputs extends Set {
  guideCandidates = new Set();
}

/** Every repository file the Build step and the browser step read. `read(file)` gives a file's text. */
export function relevantFiles(files, read) {
  const relevant = new BrowserInputs(SELF.filter(file => files.has(file)));
  const queue = [];
  const add = file => { if (!relevant.has(file)) { relevant.add(file); queue.push(file); } };
  for (const file of files) {
    if (topLevel(file) || inWhole(file)) add(file);
    if (GUIDE.test(file) && read(file) != null) relevant.guideCandidates.add(file);
  }
  const scripts = JSON.parse(read('package.json') ?? '{}').scripts ?? {};
  for (const file of scriptPaths(scripts, ENTRY_SCRIPTS, files)) add(file);
  while (queue.length) {
    const file = queue.shift();
    // public/ and data/ are read whole already; their JSON and bundles import nothing of ours.
    if (file.startsWith('public/') || file.startsWith('data/')) continue;
    const code = CODE.test(file);
    if (!code && !/\.(?:css|py|sh)$/.test(file) && file !== 'package.json') continue;
    const source = read(file);
    // The runtime import graph misses filesystem paths, build scripts and tests.
    // This module declares the directory prefixes in WHOLE.
    if (source == null || GUIDE_NAME.test(source) || DIRECTORY_SCAN.test(source)
      || (file !== 'scripts/ci/browser-relevant.mjs' && GUIDE_FOLDER.test(source))) {
      relevant.guideCandidates.clear();
    }
    if (!code || source == null) continue;
    for (const reference of references(source)) for (const target of resolve(reference, file, files)) add(target);
  }
  return relevant;
}

/**
 * The decision for `changes` ([{status, path}] from git diff --name-status, a rename giving both
 * paths). A deleted file counts by where it was: one the build or the specs read was imported by
 * a file that must change with it, which is itself read, so only its folder needs looking at.
 */
export function decide(changes, relevant, dependencies) {
  const read = [], unread = [];
  for (const { status = 'M', path: file } of changes) {
    if (status === 'M' && relevant.guideCandidates?.has(file) && dependencies?.consumers instanceof Map
      && dependencies.unreadable?.length === 0 && !dependencies.consumers.has(file)) {
      unread.push(file);
      continue;
    }
    const endfield = file.startsWith('endfield/') && (status !== 'M' || !standalone.test(file));
    const counts = endfield || topLevel(file) || inWhole(file) || SELF.includes(file) || (!status.startsWith('D') && relevant.has(file));
    (counts ? read : unread).push(file);
  }
  return { run: read.length > 0 || unread.length === 0, read, unread };
}

/** git diff --name-status -z. Rename and copy records contain two paths. */
export function parseNameStatus(raw) {
  const fields = raw.split('\0'), changes = [];
  if (fields.pop() !== '') throw new Error('Truncated Git name-status data');
  for (let i = 0; i < fields.length;) {
    const status = fields[i++];
    if (!/^(?:[ADMTUXB]|[RCM]\d{1,3})$/.test(status)) throw new Error('Unknown Git change status');
    const count = /^[RC]/.test(status) ? 2 : 1;
    for (let part = 0; part < count; part++) {
      const path = fields[i++];
      if (!path) throw new Error('Missing Git path');
      changes.push({ status, path });
    }
  }
  return changes;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16_000_000 });

/** The commit this checkout's changes are measured from, or null. */
function baseCommit(event) {
  if (event === 'pull_request') {
    // The merge result (refs/pull/N/merge): its first parent is the base branch as merged
    // against. A shallow commit still names its parents.
    return git('cat-file', '-p', 'HEAD').match(/^parent ([0-9a-f]{40})$/m)?.[1] ?? null;
  }
  if (event === 'push') {
    const before = process.env.BEFORE ?? '';
    return /^[0-9a-f]{40}$/.test(before) && !/^0+$/.test(before) ? before : null;
  }
  return null;
}

export const passed = (...args) => !!baselineForCommit(...args);

function main() {
  const say = message => console.error(message);
  const event = process.env.EVENT ?? '';
  const repository = process.env.GITHUB_REPOSITORY ?? '';
  try {
    if (event === 'workflow_dispatch') { say('A manual Check is a full re-check: running the browser regressions.'); return 'true'; }
    const base = baseCommit(event);
    if (!base) { say(`No base commit for this ${event || 'unknown'} event: running the browser regressions.`); return 'true'; }
    git('fetch', '--no-tags', '--quiet', '--depth=1', 'origin', base);
    const baseRef = event === 'pull_request' ? process.env.GITHUB_BASE_REF : process.env.GITHUB_REF_NAME;
    if (!passed(base, repository, baseRef)) {
      say(`The base ${base.slice(0, 12)} has no green Check, so nothing vouches for the rest of the tree: running the browser regressions.`);
      return 'true';
    }
    const changes = parseNameStatus(git('diff', '--name-status', '-z', '-M', base, 'HEAD'));
    const files = new Set(git('ls-files', '-z').split('\0').filter(Boolean));
    const relevant = relevantFiles(files, file => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } });
    const { run, read, unread } = decide(changes, relevant);
    if (!changes.length) { say('No file changed against the base: running the browser regressions.'); return 'true'; }
    if (run) {
      say(`Running the browser regressions: ${read.length} of ${changes.length} changed file(s) are read by the site build or the browser tests:`);
      for (const file of read) say(`  ${file}`);
      return 'true';
    }
    say(`Browser regressions skipped: ${changes.length} changed file(s) against ${base.slice(0, 12)} (green), none read by the site build or browser tests (${relevant.size} files are):`);
    for (const file of unread) say(`  ${file}`);
    return 'false';
  } catch (error) {
    say(`Could not decide (${String(error.message).split('\n')[0]}): running the browser regressions.`);
    return 'true';
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(`run=${main()}`);
