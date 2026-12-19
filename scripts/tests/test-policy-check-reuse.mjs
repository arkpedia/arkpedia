import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { policyVouching, policyProofStillValid, legacyProof } from '../ci/already-checked.mjs';
import { BROWSER_POLICY, POLICY_ARTIFACT_PREFIX } from '../ci/browser-evidence.mjs';

function fixture(lane = 'targeted') {
  const repository = 'arkpedia/arkpedia', baseRef = 'main', tree = 'a'.repeat(40), policySha256 = 'b'.repeat(64);
  const item = (project, file, title) => ({ project, file, titlePath: [title], line: `[${project}] › ${file} › ${title}` });
  const inventory = [item('desktop', 'story-library.spec.ts', 'story'), item('mobile', 'story-library.spec.ts', 'story'),
    item('after-census', 'layout-census-after.spec.ts', 'completion')].sort((a,b) => a.line.localeCompare(b.line, 'en'));
  const selected = lane === 'none' ? [] : inventory.filter(value => value.project !== 'after-census');
  const baseline = { coverage: 'full', commit: 'c'.repeat(40), tree: 'd'.repeat(40), runId: 10, jobId: 20, artifactId: null,
    event: 'push', repository, baseRef, sourceCommit: 'c'.repeat(40) };
  const record = { schema: 1, policy: BROWSER_POLICY, commit: 'e'.repeat(40), tree, policySha256, repository, baseRef, runId: 40,
    baseline, comparisonBase: baseline.commit, coverage: { policy: 'shadow-coverage-v1', lane,
      inventorySha256: createHash('sha256').update(JSON.stringify(inventory)).digest('hex'), reusableCheckProof: false,
      outcome: lane === 'none' ? 'no-browser-impact' : 'executed-contracts-satisfied', counts: { passed: selected.length, skipped: 0, expectedFailed: 0 },
      caseMilliseconds: lane === 'none' ? 0 : 100, selected, omitted: inventory.filter(value => !selected.includes(value)), completionAudit: 'omitted-requires-full-census' } };
  const run = { id: 40, status: 'completed', conclusion: 'success', event: 'pull_request', path: '.github/workflows/check.yml',
    repository: { full_name: repository }, head_repository: { full_name: repository }, pull_requests: [{ base: { ref: baseRef } }] };
  const step = (name, conclusion) => ({ name, status: 'completed', conclusion });
  const jobs = [{ id: 50, run_id: 40, name: 'check', status: 'completed', conclusion: 'success', steps: [
    step('Desktop and mobile browser regressions', 'skipped'), step('Selected browser regressions', lane === 'none' ? 'skipped' : 'success'),
    step('Validate browser execution evidence', 'success'), step('Record selected browser coverage', 'success'),
  ] }];
  const artifact = { id: 60, name: `${POLICY_ARTIFACT_PREFIX}${tree}-${policySha256}`, expired: false, workflow_run: { id: 40 } };
  return { repository, baseRef, tree, policySha256, artifact, run, jobs, record };
}

test('a legacy single-job result cannot stand in for current parallel policy evidence', () => {
  for (const lane of ['targeted', 'none']) {
    const input = fixture(lane); assert.equal(policyVouching(input), null);
  }
});

function parallelFixture(lane='targeted') {
  const input=fixture(lane),step=(name,conclusion='success')=>({name,status:'completed',conclusion});
  const job=(name,names,id)=>({id,run_id:40,name,status:'completed',conclusion:'success',steps:names.map(name=>step(name))});
  input.jobs[0].steps=[
    step('Require parallel checks'),step('Validate full browser shard execution','skipped'),
    step('Validate selected browser shard execution',lane==='targeted'?'success':'skipped'),
    step('Validate browser execution evidence'),step('Record selected browser coverage'),
  ];
  input.jobs.push(
    job('browser-build',['Build','Which browser regressions this change needs','Package checked browser site'],51),
    job('validation',['Application and Python regression tests'],52),
    job('validation-static',['Typecheck','Lint'],56),
    job('content-check',['Prepare runtime content fixture','Pages render the live content release','Content updates and rollback without rebuilding'],53),
    job('production-build',['Compile and check the production Worker'],54),
  );
  if(lane==='targeted')input.jobs.push(job('browser (1/1)',['Selected browser regressions','Record browser shard','Share browser shard evidence'],55));
  return input;
}
test('parallel targeted and no-impact proofs require every independent gate and actual shard execution',()=>{
  for(const lane of ['targeted','none']){
    const input=parallelFixture(lane);assert.equal(policyVouching(input),input.record);
    for(const required of ['validation','validation-static','content-check','production-build','browser-build']){
      const missing=parallelFixture(lane);missing.jobs=missing.jobs.filter(j=>j.name!==required);
      assert.equal(policyVouching(missing),null,required);
    }
  }
  for(const mutate of [
    x=>{x.jobs.find(j=>j.name==='browser (1/1)').steps.shift();},
    x=>{x.jobs.find(j=>j.name==='validation').conclusion='failure';},
    x=>{x.jobs.find(j=>j.name==='browser (1/1)').run_id=999;},
    x=>{x.jobs[0].steps[0].conclusion='skipped';},
    x=>{x.jobs.push(structuredClone(x.jobs.find(j=>j.name==='browser (1/1)')));},
  ]){const input=parallelFixture();mutate(input);assert.equal(policyVouching(input),null);}
});

test('targeted evidence requires the number of runners independently predicted by the verified selection', () => {
  const input = parallelFixture();
  const { coverage } = input.record;
  coverage.selected = Array.from({ length: 360 }, (_, i) => {
    const project = i % 2 ? 'desktop' : 'mobile';
    const file = `journey-${Math.floor(i / 10)}.spec.ts`;
    return { project, file, titlePath: [String(i)], line: `[${project}] › ${file} › ${i}` };
  });
  coverage.counts.passed = coverage.selected.length;
  const inventory = [...coverage.selected, ...coverage.omitted].sort((a, b) => a.line.localeCompare(b.line, 'en'));
  coverage.inventorySha256 = createHash('sha256').update(JSON.stringify(inventory)).digest('hex');
  assert.equal(policyVouching(input), null, 'one green job is insufficient');
  const runner = input.jobs.pop();
  for (let i = 1; i <= 3; i++) input.jobs.push({ ...runner, id: 60 + i, name: `browser (${i}/3)` });
  assert.equal(policyVouching(input), input.record);
  for (const alter of [
    jobs => jobs.pop(),
    jobs => { jobs.at(-1).id = jobs.at(-2).id; },
    jobs => { jobs.at(-1).name = 'browser (3/2)'; },
    jobs => { jobs.at(-1).conclusion = 'failure'; },
    jobs => { jobs.at(-1).steps[0].conclusion = 'skipped'; },
  ]) {
    const jobs = structuredClone(input.jobs);
    alter(jobs);
    assert.equal(policyVouching({ ...input, jobs }), null);
  }
});

test('draft/skipped/failed/wrong-repository jobs or missing verification cannot vouch', () => {
  for (const mutate of [x => { x.run.event = 'workflow_dispatch'; }, x => { x.run.conclusion = 'failure'; },
    x => { x.run.head_repository.full_name = 'fork/arkpedia'; }, x => { x.run.pull_requests = []; },
    x => { x.run.pull_requests[0].base.ref = 'dev'; }, x => { x.jobs[0].name = 'draft'; },
    x => { x.jobs[0].conclusion = 'skipped'; }, x => { x.jobs[0].run_id = 999; }, x => { x.jobs[0].id = null; },
    x => { x.jobs.push(structuredClone(x.jobs[0])); }, x => { x.jobs[0].steps.pop(); },
    x => { x.jobs[0].steps[2].conclusion = 'skipped'; }, x => { x.jobs[0].steps[1].conclusion = 'success'; },
    x => { x.jobs[0].steps[0].conclusion = 'cancelled'; }]) {
    const input = parallelFixture(); mutate(input); assert.equal(policyVouching(input), null);
  }
});

test('expired, mismatched, malformed or self-rebound coverage artifacts fail closed', () => {
  for (const mutate of [x => { x.artifact.expired = true; }, x => { x.artifact.workflow_run.id = 999; },
    x => { x.artifact.name = `checked-tree-${x.tree}`; }, x => { x.record.runId = 999; },
    x => { x.record.policySha256 = 'f'.repeat(64); }, x => { x.record.coverage.outcome = 'planned-only'; },
    x => { x.record.coverage.counts.passed++; }, x => { x.record.baseline.baseRef = 'dev'; }]) {
    const input = parallelFixture(); mutate(input); assert.equal(policyVouching(input), null);
  }
  const none = parallelFixture('none'); none.jobs[0].steps[2].conclusion = 'success'; assert.equal(policyVouching(none), null);
});

test('reuse revalidates the exact full source and requires that ancestor on the current head', () => {
  const { record } = fixture();
  const full = { id: 10, status: 'completed', conclusion: 'success', event: 'push', path: '.github/workflows/check.yml', head_sha: record.baseline.commit,
    head_branch: 'main', repository: { full_name: record.repository }, head_repository: { full_name: record.repository } };
  const job = { id: 20, run_id: 10, name: 'check', status: 'completed', conclusion: 'success',
    steps: [{ name: 'Desktop and mobile browser regressions', status: 'completed', conclusion: 'success' }] };
  const query = path => {
    if (path.includes('status=failure')) return { total_count: 0, workflow_runs: [] };
    if (path.includes('/git/commits/')) return { tree: { sha: record.baseline.tree } };
    if (path.endsWith('/actions/runs/10')) return full;
    if (path.includes('/jobs?')) return { jobs: [job], total_count: 1 };
    if (path.includes('/compare/')) return { status: 'ahead', merge_base_commit: { sha: record.baseline.commit } };
    assert.fail(path);
  };
  assert.equal(policyProofStillValid(record, 'f'.repeat(40), { query }), true);
  assert.equal(policyProofStillValid(record, 'f'.repeat(40), { query: path => path.includes('/compare/')
    ? { status: 'diverged', merge_base_commit: { sha: record.baseline.commit } } : query(path) }), false);
  assert.equal(policyProofStillValid(record, 'f'.repeat(40), { query: path => path.includes('/compare/')
    ? { status: 'ahead', merge_base_commit: { sha: '0'.repeat(40) } } : query(path) }), false);
  job.steps[0].name = 'Selected browser regressions';
  assert.equal(policyProofStillValid(record, 'f'.repeat(40), { query }), false);
});

test('legacy full-tree PR reuse recovers deleted-head metadata without dropping target provenance', () => {
  const input = fixture(), head = 'f'.repeat(40), merged = 'e'.repeat(40);
  const run = { ...input.run, head_sha: head, pull_requests: [] };
  const artifact = { ...input.artifact, name: `checked-tree-${input.tree}` };
  const query = path => {
    if (path.includes('status=failure')) return { total_count: 0, workflow_runs: [] };
    if (path.includes('/pulls?')) return [{ head: { sha: head, repo: { full_name: input.repository } },
      base: { ref: 'main', repo: { full_name: input.repository } }, merged_at: '2026-10-24', merge_commit_sha: merged }];
    if (path.includes('/git/commits/')) return { tree: { sha: input.tree } };
    assert.fail(path);
  };
  const recovered = legacyProof(input.tree, [artifact], { [run.id]: run }, input.repository, 'main', { query });
  assert.equal(recovered.id, run.id);
  assert.equal(legacyProof(input.tree, [artifact], { [run.id]: run }, input.repository, 'dev', { query }), null);
});

test('even exact-tree main reuse cannot ignore a later failed browser audit', () => {
  const input = fixture();
  const artifact = { ...input.artifact, name: `checked-tree-${input.tree}` };
  const run = { ...input.run, created_at: '2026-12-19T02:00:00Z' };
  const query = () => ({ total_count: 1, workflow_runs: [{ path: '.github/workflows/browser-audit.yml',
    head_branch: 'main', head_sha: input.record.commit, repository: run.repository, conclusion: 'failure', updated_at: '2026-12-19T03:51:00Z' }] });
  const reuse = () => legacyProof(input.tree, [artifact], { [run.id]: run }, input.repository, undefined,
    { query, auditBranch: 'main', auditCommit: input.record.commit });
  assert.equal(reuse(), null);
  run.run_started_at = '2026-12-19T05:00:00Z';
  assert.equal(reuse(), run);
});
