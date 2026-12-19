import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
import yaml from 'js-yaml';
import { SHARD_WORKERS } from '../ci/browser-shards.mjs';

const workflow=name=>yaml.load(fs.readFileSync('.github/workflows/'+name+'.yml','utf8'));
const jobs=workflow('check').jobs,guard=jobs.check.steps.find(s=>s.name==='Require parallel checks');
const chromiumAction = './.github/actions/setup-playwright-chromium';
test('Check and audit install Chromium for the prepared shard before executing any browser tests', () => {
  for (const job of [jobs['browser-tests'], workflow('browser-audit').jobs['browser-tests']]) {
    const prepare = job.steps.find(step => step.id === 'prepare');
    const install = job.steps.find(step => step.uses === chromiumAction);
    assert.match(prepare.run, /browser-shards\.mjs prepare .*>> "\$GITHUB_OUTPUT"/);
    assert.equal(install.with.mode, '${{ steps.prepare.outputs.chromium }}');
    assert.ok(job.steps.indexOf(prepare) < job.steps.indexOf(install));
    for (const step of job.steps.filter(step => step.run?.includes('npm run test:browser'))) {
      assert.ok(job.steps.indexOf(install) < job.steps.indexOf(step));
    }
  }
  for (const job of [jobs['content-check'], workflow('endfield').jobs['static-site']]) {
    assert.equal(job.steps.find(step => step.uses === chromiumAction).with.mode, 'shell');
  }
});
test('Chromium caches isolate browser revisions and modes and retry with the same binaries', () => {
  const action = yaml.load(fs.readFileSync(chromiumAction + '/action.yml', 'utf8'));
  const [cache, install] = action.runs.steps;
  assert.equal(action.inputs.mode.default, 'full');
  assert.match(cache.with.key, /runner\.os.*runner\.arch.*inputs\.mode == 'shell'.*'full'/);
  assert.match(cache.with.key, /hashFiles\('node_modules\/playwright-core\/browsers\.json'\) \|\| hashFiles\('package-lock\.json'\)/);
  assert.equal(install.env.ONLY_SHELL, "${{ inputs.mode == 'shell' }}");
  const script = `
    attempts=0
    npx() { echo "$*"; ((++attempts)); ((attempts > FAILS)); }
    sudo() { if [[ "$1" == tee ]]; then cat >/dev/null; fi; }
    ${install.run.replace('. /etc/os-release', 'VERSION_CODENAME=test')}`;
  for (const shell of [true, false]) for (const fails of [0, 1, 2]) {
    const result = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', script], {
      env: { ONLY_SHELL: String(shell), FAILS: String(fails) }, encoding: 'utf8',
    });
    const command = 'playwright install --with-deps ' + (shell ? '--only-shell ' : '') + 'chromium';
    assert.equal(result.status, fails === 2 ? 1 : 0, result.stderr);
    assert.deepEqual(result.stdout.split('\n').filter(line => line.startsWith('playwright ')), fails ? [command, command] : [command]);
  }
});

test('the shard estimate uses the number of workers in Check and the scheduled audit', () => {
  for (const workflowName of ['check', 'browser-audit']) {
    const command = workflow(workflowName).jobs['browser-tests'].steps.find(s => s.name === 'Desktop and mobile browser regressions');
    assert.equal(Number(command.env.PW_WORKERS), SHARD_WORKERS);
  }
});
test('both browser builds store the Zstandard archive without a second compression pass', () => {
  for (const workflowName of ['check', 'browser-audit']) {
    const upload = workflow(workflowName).jobs['browser-build'].steps.find(s => s.with?.name === 'browser-site');
    assert.match(upload.with.path, /browser-site\.tar\.zst/);
    assert.equal(upload.with['compression-level'], 0);
  }
});
test('approval requires all parallel checks, including failures and skipped browser matrices',()=>{
  const good={VALIDATION:'success',STATIC:'success',CONTENT:'success',WORKER:'success',BUILD:'success',BROWSERS:'success',LANE:'targeted'};
  const run=env=>spawnSync('bash',['--noprofile','--norc','-eo','pipefail','-c',guard.run],{env:{...process.env,...env},encoding:'utf8',timeout:5000}).status;
  assert.equal(run(good),0);
  for(const key of ['VALIDATION','STATIC','CONTENT','WORKER','BUILD','BROWSERS'])for(const status of ['failure','cancelled','skipped',''])
    assert.notEqual(run({...good,[key]:status}),0,key+' '+status);
  assert.equal(run({...good,LANE:'none',BROWSERS:'skipped'}),0);
  assert.notEqual(run({...good,LANE:'none'}),0);
});
test('build and validation jobs overlap; only the coordinator waits for every verdict',()=>{
  for(const name of ['validation','validation-static','production-build','browser-build','content-check'])assert.equal(jobs[name].needs,'seen',name);
  assert.equal(jobs['browser-tests'].needs,'browser-build');
  assert.deepEqual(jobs.check.needs,['seen','validation','validation-static','production-build','content-check','browser-build','browser-tests']);
  assert.equal(jobs['browser-tests'].strategy['fail-fast'],false,'one shard failure must not cancel evidence from others');
  assert.match(jobs['browser-tests'].strategy.matrix,/needs.browser-build.outputs.matrix/);
  assert.equal(jobs['browser-tests'].name,'browser ('+'$'+'{{ matrix.index }}/'+'$'+'{{ matrix.total }})');
});
test('full census completion consumes merged records and cannot rerun or erase the browser shards',()=>{
  const completion=jobs.check.steps.find(s=>s.name==='Full-census completion contract');
  assert.match(completion.run,/--project after-census --no-deps --output test-results-completion/);
  assert.equal(completion.env.ARKPEDIA_BROWSER_COMPLETION_ONLY,'1');
  assert.equal(completion.env.ARKPEDIA_CENSUS_STACK_DIR,'.cache/census-stack-align');
  assert.match(completion.run,/browser-shards.mjs complete/);
  const order=jobs.check.steps.map(s=>s.name);
  assert.ok(order.indexOf('Merge browser shard evidence')<order.indexOf('Full-census completion contract'));
  assert.ok(order.indexOf('Full-census completion contract')<order.indexOf('Validate browser execution evidence'));
});
test('the coordinator downloads every targeted shard and no release label can replace the selection', () => {
  assert.equal(jobs['browser-build'].outputs.shards, '${{ steps.shards.outputs.shards }}');
  const downloads = jobs.check.steps.filter(step => step.name?.startsWith('Download') && step.name.includes('shard evidence'));
  assert.equal(downloads.length, 2);
  assert.equal(downloads[0].if, 'fromJSON(needs.browser-build.outputs.shards) > 1');
  assert.match(downloads[0].with.pattern, /partition .*?-\*$/);
  assert.equal(downloads[1].if, "needs.browser-build.outputs.shards == '1'");
  assert.ok(!JSON.stringify(jobs).includes('release:expedite'));
});
test('the coordinator revalidates partial evidence with read-only access to runs and merged PRs', () => {
  assert.deepEqual(jobs.check.permissions, { contents: 'read', actions: 'read', 'pull-requests': 'read' });
  const validating = jobs.check.steps.filter(step => step.env?.GH_TOKEN);
  assert.equal(validating.length, 1);
  assert.equal(validating[0].name, 'Validate browser execution evidence');
  assert.match(validating[0].env.GH_TOKEN, /lane != 'full' && github.token/);
});
test('the scheduled and manual audit accept only an exhaustive matrix', () => {
  const config = workflow('browser-audit');
  assert.equal(config.on.schedule[0].cron, '17 3 * * *');
  assert.ok(Object.hasOwn(config.on, 'workflow_dispatch'));
  const audit = config.jobs;
  assert.match(audit['browser-build'].steps.find(step => step.id === 'browser').run, /browser-lane\.mjs plan --full/);
  assert.doesNotMatch(JSON.stringify(audit), /targeted|expedite|verify-targeted/i);
  const guard = audit.audit.steps.find(step => step.name === 'Require complete audit execution');
  const run = env => spawnSync('bash', ['-eo', 'pipefail', '-c', guard.run], {
    env: { BUILD: 'success', BROWSERS: 'success', LANE: 'full', SHARDS: '8', ...env },
  }).status;
  assert.equal(run({}), 0);
  for (const bad of [{ LANE: 'targeted' }, { LANE: 'none' }, { SHARDS: '7' }, { BROWSERS: 'skipped' }]) assert.notEqual(run(bad), 0);
});
test('nightly audit uses pinned Check inputs and never uploads deployment approval artifacts',()=>{
  const audit=workflow('browser-audit').jobs;
  const build=audit['browser-build'].steps;
  assert.match(build.find(s=>s.name==='Pull the pinned game records for the browser specs').run,/--pinned/);
  assert.equal(build.find(s=>s.name==='Build').env.ARKPEDIA_YOUTUBE_FEED_FIXTURE,'tests/fixtures/youtube-feeds.xml');
  assert.equal(audit['browser-tests'].name,jobs['browser-tests'].name);
  assert.ok(audit.audit.steps.some(s=>s.name==='Validate full browser shard execution'));
  for(const job of Object.values(audit))for(const step of job.steps??[])
    assert.ok(!String(step.with?.name??'').startsWith('checked-'),'an audit cannot approve deployment');
});

test('the isolated content job creates its own live runtime fixture before using pinned browser records',()=>{
  const steps=jobs['content-check'].steps;
  const index=name=>steps.findIndex(s=>s.name===name);
  assert.match(steps[index('Prepare runtime content fixture')].run,/content:export -- --check && npm run content:validate/);
  assert.ok(index('Pull the live game records for runtime fixtures')<index('Prepare runtime content fixture'));
  assert.ok(index('Prepare runtime content fixture')<index('Pull the pinned game records for the browser specs'));
  assert.ok(index('Prepare runtime content fixture')<index('Content updates and rollback without rebuilding'));
});
