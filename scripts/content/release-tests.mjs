#!/usr/bin/env node
/**
 * The content release's unit tests: every file `npm test` runs, in two lanes.
 *
 *   node scripts/content/release-tests.mjs --report <out-dir> [--root <dir>] [--lanes <file>]
 *
 * The release job checks out the commit serving production, which already passed Check on
 * pinned data, so a test can newly fail here only by reading the data this run refreshed.
 * Most such failures are real: a record the serving code cannot show. Some are not: a file
 * the importer shares has moved ahead of the app, a glossary note, the live release lacking
 * a field (which this release would fill). Holding the release for those leaves readers on
 * older data and changes nothing they see.
 *
 * So scripts/content/release-test-lanes.json names the files whose failure only reports.
 * Every other file is a gate: it runs first, exactly as `npm test` would (same command, same
 * flags, same variables unset, read from package.json, and no NODE_ENV, as in Check), and any
 * failure exits 1. Then each
 * report file runs on its own. Their failures are printed, never fail the run, and go to
 * <out-dir>: `state` holds `alert` (with body.md for alert-issue.mjs) or `clear`.
 *
 * A lane entry npm test does not run is an error, so a renamed test cannot leave a stale
 * entry that silently matches nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');

/**
 * The npm test script, taken apart: `env -u A -u B <bin> <flags...> <globs...>`. Anything else
 * is refused, so a change to the script's shape fails Check (test-release-test-lanes.ts)
 * instead of running a different suite in the release.
 */
export function npmTestPlan(script) {
  const words = String(script).trim().split(/\s+/);
  const unset = [];
  let at = 0;
  if (words[at] === 'env') {
    at += 1;
    while (words[at] === '-u') {
      if (!words[at + 1]) throw new Error(`npm test: "-u" without a name in: ${script}`);
      unset.push(words[at + 1]);
      at += 2;
    }
  }
  const bin = words[at++];
  if (!bin || /[|&;<>$`]/.test(script)) throw new Error(`npm test is not a single command: ${script}`);
  const flags = [];
  while (words[at]?.startsWith('-')) flags.push(words[at++]);
  const globs = words.slice(at);
  if (!flags.includes('--test') || globs.length === 0) throw new Error(`npm test does not run node's test runner on files: ${script}`);
  for (const glob of globs) {
    if (!/\.(ts|mjs)$/.test(glob)) throw new Error(`npm test: "${glob}" is not a test file or glob`);
    if (path.dirname(glob).includes('*') || (glob.match(/\*/g) ?? []).length > 1) throw new Error(`npm test: "${glob}" needs a glob this runner does not expand (one * in the file name only)`);
  }
  return { unset, bin, flags, globs };
}

/** The files the globs name, as the shell expands them: sorted per glob, relative to root. */
export function expandGlobs(globs, root) {
  const files = [];
  for (const glob of globs) {
    const dir = path.dirname(glob);
    const name = path.basename(glob);
    if (!name.includes('*')) {
      if (fs.existsSync(path.join(root, glob))) files.push(path.posix.normalize(glob));
      continue;
    }
    const [prefix, suffix] = name.split('*');
    const found = fs.readdirSync(path.join(root, dir))
      .filter(entry => entry.startsWith(prefix) && entry.endsWith(suffix) && entry.length >= prefix.length + suffix.length)
      .sort()
      .map(entry => path.posix.join(dir, entry));
    files.push(...found);
  }
  return [...new Set(files)];
}

/** Gate and report files; refuses a lane entry that npm test does not run. */
export function partition(files, lanes) {
  const report = Object.keys(lanes?.report ?? {});
  const stale = report.filter(file => !files.includes(file));
  if (stale.length) throw new Error(`release-test-lanes.json lists files npm test does not run: ${stale.join(', ')}`);
  for (const file of report) {
    if (String(lanes.report[file] ?? '').trim().length < 40) throw new Error(`release-test-lanes.json: ${file} needs its reason (why readers see nothing broken when it fails)`);
  }
  return { gate: files.filter(file => !report.includes(file)), report: files.filter(file => report.includes(file)) };
}

/** The failing tests in node's TAP output: each `not ok` line's name and its error lines. */
export function failuresIn(output) {
  const lines = String(output).split(/\r?\n/);
  const failures = [];
  for (let i = 0; i < lines.length; i += 1) {
    const match = lines[i].match(/^(\s*)not ok \d+ - (.*)$/);
    if (!match) continue;
    const detail = [];
    for (let j = i + 1; j < lines.length && detail.length < 24; j += 1) {
      const line = lines[j];
      if (/^\s*\.\.\.\s*$/.test(line)) break;
      if (/^\s*(---|duration_ms:|type:|failureType:|code:|stack:)/.test(line)) continue;
      if (/^\s{4,}(async )?\S+ \(.*:\d+:\d+\)$/.test(line) || /^\s+(node:internal|Test\.|TestContext\.|async Test\.)/.test(line)) continue;
      detail.push(line.slice(match[1].length));
    }
    failures.push({ name: match[2], detail: detail.join('\n').trim() });
  }
  // A parent test fails with its failing subtests; keep the innermost ones only when both appear.
  return failures.filter(failure => !/^subtestsFailed|^\d+ subtests? failed/.test(failure.detail.replace(/^error:\s*'?/, '')));
}

/** The issue body for report-lane failures. */
export function reportBody(results, { runUrl = '', lanes = {} } = {}) {
  const failed = results.filter(result => result.status !== 0);
  const fence = '````';
  const parts = [
    'Tests that may not hold the content release back failed in the release run. They did not hold it: readers on the serving code see nothing broken by these.',
    'Each is still worth fixing, usually by the next app PR (a data-pin bump runs the same file in Check, where it holds the merge).',
    runUrl ? `Run: ${runUrl}` : '',
  ].filter(Boolean);
  for (const result of failed) {
    parts.push(`### \`${result.file}\``, `Why it only reports: ${lanes.report?.[result.file] ?? ''}`);
    if (result.failures.length === 0) {
      parts.push('It failed without a test result; the end of its output:', `${fence}\n${result.tail}\n${fence}`);
    }
    for (const failure of result.failures.slice(0, 8)) {
      parts.push(`- ${failure.name}`, failure.detail ? `${fence}\n${failure.detail}\n${fence}` : '');
    }
    if (result.failures.length > 8) parts.push(`…and ${result.failures.length - 8} more in the run log.`);
  }
  const digest = failed.map(result => `${result.file}:${result.failures.map(failure => failure.name).sort().join('|')}`).sort().join(',');
  return `<!-- arkpedia-alert-digest:${createHash('sha256').update(digest).digest('hex').slice(0, 16)} -->\n${parts.filter(Boolean).join('\n\n')}\n`;
}

function binary(root, bin) {
  for (const base of [root, REPO]) {
    const candidate = path.join(base, 'node_modules', '.bin', bin);
    if (fs.existsSync(candidate)) return candidate;
  }
  return bin;
}

function args(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i];
    if (!['--report', '--root', '--lanes'].includes(name) || !argv[i + 1]) throw new Error(`usage: release-tests.mjs --report <out-dir> [--root <dir>] [--lanes <file>] (got ${name})`);
    options[name.slice(2)] = argv[++i];
  }
  if (!options.report) throw new Error('release-tests.mjs needs --report <out-dir>');
  return options;
}

export function main(argv = process.argv.slice(2)) {
  const options = args(argv);
  const root = path.resolve(options.root ?? process.cwd());
  const lanesFile = path.resolve(root, options.lanes ?? 'scripts/content/release-test-lanes.json');
  const lanes = JSON.parse(fs.readFileSync(lanesFile, 'utf8'));
  const plan = npmTestPlan(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts?.test);
  const { gate, report } = partition(expandGlobs(plan.globs, root), lanes);
  const env = { ...process.env };
  for (const name of plan.unset) delete env[name];
  // Check runs npm test with no NODE_ENV; the release step sets production for its export.
  // A test that passed in Check must meet the same environment here, or it can fail for a
  // reason no data caused (test-translation-review.ts on 2026-12-14, fixed in #400).
  delete env.NODE_ENV;
  // Under a parent test runner (this file's own test), a child runner would report to the
  // parent and exit 0 whatever happened; the lanes need each run's own result.
  delete env.NODE_TEST_CONTEXT;
  const bin = binary(root, plan.bin);

  console.log(`Release tests: ${gate.length} file(s) hold the release, ${report.length} only report (release-test-lanes.json).`);
  const gated = gate.length ? spawnSync(bin, [...plan.flags, ...gate], { cwd: root, env, stdio: 'inherit' }) : { status: 0 };
  if (gated.error) throw gated.error;

  const results = [];
  for (const file of report) {
    console.log(`\n# Report-only: ${file}`);
    const run = spawnSync(bin, [...plan.flags, '--test-reporter=tap', file], { cwd: root, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    if (run.error) throw run.error;
    const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
    process.stdout.write(output);
    results.push({ file, status: run.status ?? 1, failures: run.status === 0 ? [] : failuresIn(output), tail: output.trim().split('\n').slice(-30).join('\n') });
    if (run.status !== 0) console.log(`::warning title=Report-only test failed::${file} failed; the release is not held for it (scripts/content/release-test-lanes.json).`);
  }

  const out = path.resolve(options.report);
  fs.mkdirSync(out, { recursive: true });
  const failed = results.some(result => result.status !== 0);
  if (failed) {
    const runUrl = process.env.RUN_URL ?? (process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : '');
    fs.writeFileSync(path.join(out, 'body.md'), reportBody(results, { runUrl, lanes }));
  }
  fs.writeFileSync(path.join(out, 'state'), failed ? 'alert\n' : 'clear\n');
  if (gated.status !== 0) console.error(`::error::A test that holds the content release failed (exit ${gated.status ?? gated.signal}).`);
  return gated.status === 0 ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`::error::${error.message}`);
    process.exitCode = 1;
  }
}
