import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// @ts-expect-error -- a plain .mjs script without types
import { npmTestPlan, expandGlobs, partition, failuresIn } from '../content/release-tests.mjs';

/*
 * The content release runs npm test in two lanes (scripts/content/release-tests.mjs): files
 * release-test-lanes.json lists only report, every other file holds the release. These keep
 * the lanes honest: the release runs what npm test runs, a report entry names a real file with
 * its reason, the reader-facing data checks still hold, and the workflow falls back to npm
 * test on a serving commit published before the lanes existed.
 */

const RUNNER = path.resolve('scripts/content/release-tests.mjs');
const lanes = JSON.parse(fs.readFileSync('scripts/content/release-test-lanes.json', 'utf8'));
const script: string = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts.test;

test('the release runs exactly the files npm test runs, with the same variables unset', () => {
  const plan = npmTestPlan(script);
  assert.equal(plan.bin, 'tsx');
  assert.deepEqual(plan.flags, ['--test']);
  for (const name of ['ARKPEDIA_RELEASE_BRANCH', 'ARKPEDIA_DATA_BRANCH', 'ARKPEDIA_CONTENT_POINTER', 'ARKPEDIA_CONTENT_CHANNEL']) {
    assert.ok(plan.unset.includes(name), `the release lanes unset ${name} like npm test`);
  }
  const files: string[] = expandGlobs(plan.globs, process.cwd());
  assert.ok(files.includes('scripts/tests/test-release-test-lanes.ts'), 'not vacuous: this file is in the expansion');
  assert.ok(files.includes('scripts/palettes/test-color-palette.ts'));
  assert.ok(files.some((file) => file.startsWith('scripts/content/') && file.endsWith('.test.mjs')));
  const { gate, report } = partition(files, lanes);
  assert.equal(gate.length + report.length, files.length, 'every file is in exactly one lane');
});

test('report-only entries name real npm test files with a reason, and the reader-facing data checks still hold the release', () => {
  const entries = Object.keys(lanes.report);
  assert.ok(entries.length > 0 && entries.length <= 12, 'the report lane is for a few files: most failures on fresh data are real');
  for (const file of entries) assert.ok(fs.existsSync(file), `${file} exists`);
  // Each of these guards what readers see on fresh data; a failure must hold the release (or
  // its stage quarantines the record).
  for (const file of ['scripts/tests/test-medal-catalogue.mjs', 'scripts/tests/test-data-records.ts', 'scripts/tests/test-content-releases.ts']) {
    if (fs.existsSync(file)) assert.ok(!entries.includes(file), `${file} holds the release`);
  }
  assert.throws(() => partition(['a.ts'], { report: { 'gone.ts': 'x'.repeat(60) } }), /does not run: gone\.ts/);
  assert.throws(() => partition(['a.ts'], { report: { 'a.ts': 'short' } }), /needs its reason/);
});

test('npm test shapes the lanes cannot run exactly are refused, not guessed', () => {
  assert.throws(() => npmTestPlan('tsx --test a.ts && echo done'), /single command/);
  assert.throws(() => npmTestPlan('tsx scripts/tests/test-a.ts'), /test runner/);
  assert.throws(() => npmTestPlan('tsx --test scripts/**/test-*.ts'), /glob this runner does not expand/);
  assert.deepEqual(npmTestPlan('env -u A -u B tsx --test --test-concurrency=1 x/test-*.ts y.mjs'),
    { unset: ['A', 'B'], bin: 'tsx', flags: ['--test', '--test-concurrency=1'], globs: ['x/test-*.ts', 'y.mjs'] });
});

test('a failing gate file holds the release; a failing report file only reports, with its test and error', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'arkpedia-release-lanes-'));
  try {
    fs.mkdirSync(path.join(root, 't'));
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ scripts: { test: 'env -u ARKPEDIA_LANES_PROBE tsx --test t/test-*.mjs' } }));
    const write = (name: string, body: string) => fs.writeFileSync(path.join(root, 't', name), `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n${body}\n`);
    write('test-gate.mjs', `test('the probe variable is unset like npm test does, and NODE_ENV like Check', () => { assert.equal(process.env.ARKPEDIA_LANES_PROBE, undefined); assert.equal(process.env.NODE_ENV, undefined); if (process.env.ARKPEDIA_LANES_GATE_FAILS) assert.fail('gate broke'); });`);
    write('test-note.mjs', `test('a glossary note', () => { if (process.env.ARKPEDIA_LANES_NOTE_FAILS) assert.equal('Arts', 'arts', 'wording differs'); });`);
    fs.writeFileSync(path.join(root, 'lanes.json'), JSON.stringify({ report: { 't/test-note.mjs': 'A wording note: readers see the same text whether the release publishes or not.' } }));
    const run = (env: Record<string, string>) => {
      const out = path.join(root, `out-${Object.keys(env).join('-') || 'none'}`);
      const result = spawnSync(process.execPath, [RUNNER, '--report', out, '--root', root, '--lanes', path.join(root, 'lanes.json')],
        { encoding: 'utf8', env: { ...process.env, ARKPEDIA_LANES_PROBE: 'set', NODE_ENV: 'production', RUN_URL: 'https://example.invalid/run', ...env } });
      const read = (name: string) => (fs.existsSync(path.join(out, name)) ? fs.readFileSync(path.join(out, name), 'utf8') : null);
      return { status: result.status, state: read('state')?.trim(), body: read('body.md'), output: result.stdout + result.stderr };
    };

    const clean = run({});
    assert.equal(clean.status, 0, clean.output);
    assert.equal(clean.state, 'clear');
    assert.equal(clean.body, null);

    const note = run({ ARKPEDIA_LANES_NOTE_FAILS: '1' });
    assert.equal(note.status, 0, 'a report-only failure does not fail the release');
    assert.equal(note.state, 'alert');
    assert.match(note.body!, /^<!-- arkpedia-alert-digest:[0-9a-f]{16} -->\n/);
    assert.match(note.body!, /t\/test-note\.mjs/);
    assert.match(note.body!, /- a glossary note/);
    assert.match(note.body!, /wording differs/);
    assert.match(note.body!, /https:\/\/example\.invalid\/run/);
    assert.match(note.output, /::warning title=Report-only test failed::t\/test-note\.mjs/);

    const gate = run({ ARKPEDIA_LANES_GATE_FAILS: '1' });
    assert.equal(gate.status, 1, 'a gate failure holds the release');
    assert.equal(gate.state, 'clear', 'the report lane still ran and says so');
    assert.match(gate.output, /::error::A test that holds the content release failed/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('failuresIn reads the failing tests out of TAP, without stack frames', () => {
  const tap = [
    'ok 1 - fine',
    'not ok 2 - every file the site shares is the same',
    '  ---',
    '  duration_ms: 1.5',
    "  location: '/x/test-importer-copies.ts:36:1'",
    "  failureType: 'testCodeFailure'",
    '  error: |-',
    '    + actual - expected',
    "    +   'scripts/sync/regional-board.mjs'",
    "  code: 'ERR_ASSERTION'",
    '  stack: |-',
    '    TestContext.<anonymous> (/x/test-importer-copies.ts:44:10)',
    '  ...',
  ].join('\n');
  const failures = failuresIn(tap);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].name, 'every file the site shares is the same');
  assert.match(failures[0].detail, /regional-board\.mjs/);
  assert.doesNotMatch(failures[0].detail, /TestContext/);
});

test('the release job runs the lanes, falls back to npm test on an older serving commit, and reports report-only failures', () => {
  const workflow = fs.readFileSync('.github/workflows/prepare-content.yml', 'utf8');
  const validate = workflow.slice(workflow.indexOf('- name: Validate and compile data'), workflow.indexOf('- name: Publish the validated public release'));
  assert.match(validate, /if \[ -f scripts\/content\/release-tests\.mjs \]; then\n\s+node scripts\/content\/release-tests\.mjs --report "\$RUNNER_TEMP\/release-tests"\n\s+else\n\s+npm test\n\s+fi\n/);
  const commands = validate.replace(/\n\s+else\n\s+npm test\n/, '\n').split('\n').filter((line) => !line.trim().startsWith('#')).join('\n');
  assert.doesNotMatch(commands, /\bnpm test\b/, 'npm test runs only as the fallback');
  assert.ok(validate.indexOf('check:published-assets:release') < validate.indexOf('release-tests.mjs'), 'the published-asset quarantine is written before the tests read it');
  const step = workflow.slice(workflow.indexOf('- name: Report release tests'), workflow.indexOf('- name: Keep discovery evidence on failure'));
  assert.match(step, /continue-on-error: true/);
  assert.match(step, /\[ -f "\$report\/state" \] \|\| exit 0/);
  assert.match(step, /--alert release-tests-reporting/);
});

test('Check runs npm test without NODE_ENV, which is what the release lanes reproduce', () => {
  const check = fs.readFileSync('.github/workflows/check.yml', 'utf8');
  // Jobs are the two-space keys under `jobs:`; the ones whose steps run npm test.
  const jobs = check.slice(check.indexOf('\njobs:\n')).split(/\n(?=  [a-z][a-z0-9_-]*:\n)/).slice(1);
  const running = jobs.filter((job) => /^\s+(?:run: )?npm test\b/m.test(job));
  assert.ok(running.some((job) => job.startsWith('  validation:')), 'not vacuous: Check\'s validation job runs npm test');
  for (const job of running) {
    const name = job.trim().split(':')[0];
    const [head, ...steps] = job.split(/\n      - /);
    assert.doesNotMatch(head, /NODE_ENV/, `${name}: no job-wide NODE_ENV`);
    for (const step of steps.filter((text) => /^\s+(?:run: )?npm test\b/m.test(text))) {
      assert.doesNotMatch(step, /NODE_ENV/, `${name}: the step that runs npm test sets no NODE_ENV`);
    }
  }
  assert.doesNotMatch(check.slice(0, check.indexOf('\njobs:\n')), /NODE_ENV/, 'no workflow-wide NODE_ENV');
  assert.match(fs.readFileSync(RUNNER, 'utf8'), /delete env\.NODE_ENV;/);
});
