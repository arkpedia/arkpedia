import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {shardPlan,validateShard,mergeShardReports,appendCompletion,executionGroups,longestWorker,SHARD_WORKERS,chromiumMode,expectedShardCount} from '../ci/browser-shards.mjs';
import {timingProfile} from '../ci/browser-timings.mjs';
import {validateSiteManifest,safeArchiveEntry} from '../ci/browser-site.mjs';
import {listedCases} from '../ci/browser-coverage.mjs';
import {parallelValidationPassed,browserShardsPassed,fullBrowserBaseline} from '../ci/full-browser-baseline.mjs';

const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const entry=(project,file,title)=>({project,file,titlePath:[title],line:'['+project+'] › '+file+' › '+title});
function plan(lane='full'){
  const selected=[];
  for(const project of ['desktop','mobile']) {
    for(const file of ['account-import.spec.ts','cloud-accounts.spec.ts','story.spec.ts','tier-list.spec.ts'])
      for(let i=0;i<3;i++)selected.push(entry(project,file,file+' case '+i));
    for(let i=0;i<16;i++)selected.push(entry(project,'layout-census.spec.ts','layout-census.spec.ts case '+i));
  }
  if(lane==='full')selected.push(entry('after-census','layout-census-after.spec.ts','global completion'));
  return {commit:'a'.repeat(40),tree:'b'.repeat(40),runId:17,policySha256:'c'.repeat(64),
    coverage:{policy:'shadow-coverage-v1',lane,reusableCheckProof:false,selected,omitted:[],inventorySha256:'d'.repeat(64)}};
}
const report=cases=>({errors:[],suites:cases.map(c=>({title:c.file,column:0,specs:[{title:c.titlePath[0],file:c.file,
  tests:[{projectName:c.project,expectedStatus:'passed',status:'expected',results:[{status:'passed',duration:1,errors:[]}]}]}]}))});
function results(p,partition){
  return partition.shards.map(s=>{
    const data=report(s.cases);
    return {report:data,record:{schema:1,index:s.index,total:s.total,commit:p.commit,tree:p.tree,runId:p.runId,
      policySha256:p.policySha256,planSha256:sha(p),reportSha256:sha(data),census:{}}};
  });
}
test('eight full runners preserve serial files, distribute heavy suites and parallel census cases, and reserve the global guard',()=>{
  const p=plan(),partition=shardPlan(p);
  assert.equal(partition.shards.length,8);assert.equal(partition.completion.length,1);
  for(const project of ['desktop','mobile'])for(const file of ['account-import.spec.ts','cloud-accounts.spec.ts','story.spec.ts','tier-list.spec.ts'])
    assert.equal(partition.shards.filter(s=>s.cases.some(c=>c.project===project&&c.file===file)).length,1);
  assert.ok(partition.shards.every(s=>s.cases.some(c=>c.file==='layout-census.spec.ts')));
  assert.ok(partition.shards.every(s=>s.cases.every(c=>c.project!=='after-census')));
  const accountImportShard=partition.shards.findIndex(s=>s.cases.some(c=>c.project==='desktop'&&c.file==='account-import.spec.ts'));
  const cloudAccountsShard=partition.shards.findIndex(s=>s.cases.some(c=>c.project==='desktop'&&c.file==='cloud-accounts.spec.ts'));
  assert.notEqual(accountImportShard,cloudAccountsShard);
  assert.deepEqual(shardPlan({...p,coverage:{...p.coverage,selected:[...p.coverage.selected].reverse()}}).shards,partition.shards);
  assert.equal(shardPlan(plan('targeted')).shards.length,1);
  assert.throws(()=>shardPlan({...p,coverage:{...p.coverage,selected:[...p.coverage.selected,p.coverage.selected[0]]}}),/Duplicate/);
});

test('targeted plans size runners by measured work and preserve each selected case once', () => {
  const target = count => Array.from({ length: count }, (_, i) =>
    entry(i % 2 ? 'mobile' : 'desktop', 'journey-' + Math.floor(i / 10) + '.spec.ts', 'case ' + i));
  for (const [size, workers] of [[20, 1], [151, 2], [370, 3], [601, 5], [1201, 8]]) {
    const input = plan('targeted');
    input.coverage.selected = target(size);
    const partition = shardPlan(input);
    assert.equal(partition.shards.length, workers);
    assert.equal(partition.completion.length, 0);
    assert.ok(partition.shards.every(shard => shard.cases.length > 0));
    const parts = results(input, partition);
    const merged = mergeShardReports(input, partition, parts);
    assert.deepEqual(listedCases(merged), input.coverage.selected.toSorted((a, b) => a.line.localeCompare(b.line, 'en')));
    assert.throws(() => mergeShardReports(input, partition, parts.slice(1)), /Missing/);
  }
  const selected = target(100);
  assert.equal(expectedShardCount({ lane: 'targeted', selected }), 1);
  // Same number of cases, slower files. Two serial groups cap the parallelism.
  for (const item of selected) item.file = 'chibi.spec.ts';
  assert.equal(expectedShardCount({ lane: 'targeted', selected }), 2);
  const mixed = target(700);
  // One 225-second file sets the floor, so four runners suffice instead of six.
  for (const item of mixed.slice(0, 90)) item.file = 'account-import.spec.ts';
  assert.equal(expectedShardCount({ lane: 'targeted', selected: mixed }), 4);
  for (const item of mixed) item.file = 'account-import.spec.ts';
  assert.equal(expectedShardCount({ lane: 'targeted', selected: mixed }), 2);
  assert.equal(expectedShardCount({ lane: 'none', selected: [] }), 0);
  assert.throws(() => expectedShardCount({ lane: 'targeted', selected: [] }));
});

test('only ordinary headless jobs can use the smaller Chromium install', () => {
  const zoom = entry('desktop', 'tabs-zoom.spec.ts', 'zoom');
  const ordinary = entry('desktop', 'tabs.spec.ts', 'tabs');
  assert.equal(chromiumMode([ordinary, { ...zoom, project: 'mobile' }]), 'shell');
  assert.equal(chromiumMode([ordinary, zoom]), 'full');
  for (const cases of [[], undefined, [null], [{ ...ordinary, project: 'unknown' }], [{ ...ordinary, file: 'unknown.spec.ts' }]]) {
    assert.equal(chromiumMode(cases), 'full');
  }

  // A new extension, browser channel or headed fixture needs explicit routing.
  const sources = fs.readdirSync('tests/browser', { recursive: true }).filter(file => /\.[cm]?[jt]sx?$/.test(file))
    .map(file => 'tests/browser/' + file)
    .concat('playwright.config.ts', 'scripts/content/test-runtime.mjs', 'endfield/browser.test.mjs', 'endfield/music.test.mjs');
  const full = /\blaunchPersistentContext\b|--load-extension|\bchannel\s*:|\bheadless\s*:\s*false|\bchromium\.executablePath\(/;
  assert.deepEqual(sources.filter(file => full.test(fs.readFileSync(file, 'utf8'))), ['tests/browser/tabs-zoom.spec.ts']);
  assert.match(fs.readFileSync('tests/browser/tabs-zoom.spec.ts', 'utf8'), /test\.skip\(info\.project\.name !== 'desktop'/);
});

test('a long serial suite cannot hide among many short tests with the same case count', () => {
  // A representative workload with the long, asymmetric files from recent
  // runs and ordinary new files. Avoid pinning a particular assignment.
  const files = [
    ['account-import', 54, 5, 5], ['cloud-accounts', 48, 6, 5],
    ['motion', 79, 6.5, 3], ['chibi', 32, 12, 11], ['trends', 27, 6, 4],
    ['planning-pages', 33, 3, 0], ['page-audio', 23, 8, 6],
    ['operator-artwork-volume', 2, 40, 36], ['dps-png', 47, 2.4, 2.4],
    ['layout-census', 191, 3, 3],
    ...Array.from({ length: 180 }, (_, i) => ['other' + i, 8, 3, 3]),
  ];
  const selected = [];
  for (const [name, count, desktop, mobile] of files) {
    for (const [project, seconds] of Object.entries({ desktop, mobile })) {
      for (let i = 0; i < count; i++) selected.push({ ...entry(project, name + '.spec.ts', String(i)), seconds });
    }
  }
  const work = selected.reduce((sum, item) => sum + item.seconds, 0);
  selected.push(entry('after-census', 'layout-census-after.spec.ts', 'global completion'));
  const { shards } = shardPlan({ coverage: { lane: 'full', selected } });
  const lowerBound = work / (SHARD_WORKERS * shards.length);
  for (const shard of shards) {
    const seconds = longestWorker(executionGroups(shard.cases, item => item.seconds));
    assert.ok(seconds <= lowerBound * 1.2, `runner ${shard.index} needs ${seconds}s vs ${lowerBound}s ideal`);
  }
});

test('a single worker must finish each serial file, but the census can occupy all workers', () => {
  const group = file => executionGroups([1, 2, 3].map(i => entry('desktop', file, String(i))), () => 8);
  assert.equal(longestWorker(group('new.spec.ts')), 24);
  assert.equal(longestWorker(group('layout-census.spec.ts')), 8);
});

test('offline timing profiles use per-run medians, count intentional skips and leave small errors at default', () => {
  const sample = (file, project, duration) => ({ file, project, execution: { results: [{ duration }] } });
  const runs = [60, 61, 160].map(seconds => [
    sample('slow.spec.ts', 'desktop', seconds * 1000), sample('slow.spec.ts', 'mobile', 0),
    sample('fast.spec.ts', 'desktop', 3000), sample('fast.spec.ts', 'mobile', 1000),
  ]);
  assert.deepEqual(timingProfile(runs), { 'slow.spec.ts': [61, 0.1] });
});
test('all shard identities merge exactly once before the full-census completion contract',()=>{
  const p=plan(),partition=shardPlan(p),parts=results(p,partition);
  const merged=mergeShardReports(p,partition,parts);
  assert.equal(listedCases(merged).length,p.coverage.selected.length-1);
  const complete=appendCompletion(p,partition,merged,report(partition.completion));
  assert.deepEqual(listedCases(complete).map(c=>c.line),p.coverage.selected.map(c=>c.line).sort((a,b)=>a.localeCompare(b,'en')));
  assert.throws(()=>mergeShardReports(p,partition,parts.slice(1)),/Missing/);
  assert.throws(()=>mergeShardReports(p,partition,[parts[0],parts[0],...parts.slice(2)]),/Repeated/);
  const skipped=report(partition.completion);Object.assign(skipped.suites[0].specs[0].tests[0],
    {expectedStatus:'skipped',status:'skipped',results:[{status:'skipped',duration:0,errors:[]}]});
  assert.throws(()=>appendCompletion(p,partition,merged,skipped),/did not pass/);
});
test('reports from another source, run or partition and unexecuted cases fail closed',()=>{
  const p=plan(),partition=shardPlan(p),part=results(p,partition)[0];
  for(const [key,value] of [['commit','e'.repeat(40)],['tree','e'.repeat(40)],['runId',18],
    ['policySha256','e'.repeat(64)],['planSha256','e'.repeat(64)],['reportSha256','e'.repeat(64)],['total',3]])
    assert.throws(()=>validateShard({...part.record,[key]:value},part.report,p,partition),undefined,key);
  const incomplete=structuredClone(part.report);incomplete.suites[0].specs[0].tests[0].results=[];
  assert.throws(()=>validateShard({...part.record,reportSha256:sha(incomplete)},incomplete,p,partition),/Missing execution/);
  const extra=report([...partition.shards[0].cases,entry('desktop','other.spec.ts','unselected')]);
  assert.throws(()=>validateShard({...part.record,reportSha256:sha(extra)},extra,p,partition),/identities differ/);
});
test('site artifacts bind source, run, dependencies and fixture pins; archive paths stay within public build inputs',()=>{
  const identity={commit:'a'.repeat(40),tree:'b'.repeat(40),runId:2,lockSha256:'c'.repeat(64),pinSha256:'d'.repeat(64)};
  const checksum='e'.repeat(64),manifest={schema:1,...identity,archiveSha256:checksum};
  validateSiteManifest(manifest,identity,checksum);
  for(const key of Object.keys(identity))assert.throws(()=>validateSiteManifest({...manifest,[key]:'wrong'},identity,checksum));
  assert.throws(()=>validateSiteManifest(manifest,identity,'f'.repeat(64)),/checksum/);
  for(const file of ['.next/server/pages/index.js','data/records.json','public/build-info.json','.cache/browser-plan.json',
    '.cache/story-supplement/aliases.json','.cache/story-supplement/related-links.json'])
    assert.equal(safeArchiveEntry(file),true,file);
  for(const file of ['/etc/passwd','../.env','.next/../../.env','.env','node_modules/a.js','.next/cache/private','.next/standalone/a','public\\a',
    '.cache/story-supplement/','.cache/story-supplement/aliases.json/','.cache/story-supplement/related-links.json/private',
    '.cache/story-supplement/dates.json','.cache/story-supplement/catalogue.json'])
    assert.equal(safeArchiveEntry(file),false,file);
});
const step=name=>({name,status:'completed',conclusion:'success'});
const job=(name,names,id=1)=>({name,id,run_id:17,status:'completed',conclusion:'success',steps:names.map(step)});
const build=()=>job('browser-build',['Build','Which browser regressions this change needs','Package checked browser site']);
const quality=()=>[
  build(),
  job('validation',['Application and Python regression tests']),
  job('validation-static',['Typecheck','Lint']),
  job('content-check',['Prepare runtime content fixture','Pages render the live content release','Content updates and rollback without rebuilding']),
  job('production-build',['Compile and check the production Worker']),
];
const legacyQuality=()=>[
  build(),
  job('validation',['Application and Python regression tests','Typecheck','Lint','Compile and validate runtime content']),
  job('content-check',['Pages render the live content release','Content updates and rollback without rebuilding']),
  job('production-build',['Compile and check the production Worker']),
];
const shards=(total=8)=>Array.from({length:total},(_,i)=>job('browser ('+(i+1)+'/'+total+')',
  ['Desktop and mobile browser regressions','Record browser shard','Share browser shard evidence'],i+10));
test('a green merge coordinator cannot stand in for missing quality checks or unexecuted matrix jobs',()=>{
  assert.equal(parallelValidationPassed(quality(),17),true);
  assert.equal(parallelValidationPassed(legacyQuality(),17),true);
  for(const missing of quality())assert.equal(parallelValidationPassed(quality().filter(j=>j.name!==missing.name),17),false,missing.name);
  assert.equal(browserShardsPassed(shards(),17,8,'full'),true);
  assert.equal(browserShardsPassed(shards(4),17,4,'full'),true);
  assert.equal(browserShardsPassed(shards().slice(1),17,8,'full'),false);
  assert.equal(browserShardsPassed([],17,0,'targeted'),true);
  assert.equal(browserShardsPassed([{id:99,run_id:17,name:'browser (${{ matrix.index }}/${{ matrix.total }})',status:'completed',conclusion:'skipped',steps:[]}],17,0,'targeted'),true);
  assert.equal(browserShardsPassed([{id:99,run_id:17,name:'browser (${{ matrix.index }}/${{ matrix.total }})',status:'completed',conclusion:'failure',steps:[]}],17,0,'targeted'),false);
  assert.equal(browserShardsPassed([{id:99,run_id:17,name:'browser (${{ matrix.index }}/${{ matrix.total }})',status:'in_progress',conclusion:null,steps:[]}],17,0,'targeted'),false);
  assert.equal(browserShardsPassed(shards(1),17,0,'targeted'),false);
  const noExecution=shards();noExecution[0].steps.shift();
  assert.equal(browserShardsPassed(noExecution,17,8,'full'),false);
  const run={id:17,status:'completed',conclusion:'success',path:'.github/workflows/check.yml',event:'push',
    head_sha:'a'.repeat(40),head_branch:'main',repository:{full_name:'arkpedia/arkpedia'},head_repository:{full_name:'arkpedia/arkpedia'}};
  const coordinator=job('check',['Validate full browser shard execution','Full-census completion contract',
    'Validate browser execution evidence','Require parallel checks']);
  const args={run,jobs:[...quality(),...shards(),coordinator],repository:'arkpedia/arkpedia',baseRef:'main',commit:'a'.repeat(40),tree:'b'.repeat(40)};
  assert.equal(fullBrowserBaseline(args)?.coverage,'full');
  assert.equal(fullBrowserBaseline({...args,jobs:[...legacyQuality(),...shards(4),coordinator]})?.coverage,'full');
  assert.equal(fullBrowserBaseline({...args,jobs:args.jobs.filter(j=>j.name!=='validation')}),null);
  assert.equal(fullBrowserBaseline({...args,jobs:args.jobs.filter(j=>j.name!=='validation-static')}),null);
  assert.equal(fullBrowserBaseline({...args,jobs:args.jobs.filter(j=>j.name!=='browser (8/8)')}),null);
});
