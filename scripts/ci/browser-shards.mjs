// Split execution, never coverage: every selected identity must return exactly once.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {executionEvidence, listedCases} from './browser-coverage.mjs';

const AFTER = 'after-census', ROOT = '.cache/browser-shard-result';
export const FULL_SHARD_COUNT = 8;
export const SHARD_WORKERS = 3;
export const DEFAULT_CASE_SECONDS = 3;
// Aim for about 2½ minutes of browser work per worker, before setup and
// indivisible serial suites. Tiny selections pay for only one site restore.
const TARGET_RUNNER_MS = 150_000 * SHARD_WORKERS;

// Median seconds per listed case [desktop, mobile]. See ci-impact-planning.md
// for the three source runs and the offline refresh command. No CI network or
// historical results participate in selecting tests or validating outcomes.
const SPEC_SECONDS = {
  'account-import.spec.ts': [5, 4.7],
  'cards-and-headings.spec.ts': [4.6, 0.6],
  'chibi.spec.ts': [10.4, 10.1],
  'cloud-accounts.spec.ts': [6.2, 4.9],
  'event-entrance.spec.ts': [6.3, 4.5],
  'event-reward-export.spec.ts': [7.3, 7.6],
  'home-preview.spec.ts': [9.5, 6.2],
  'layout-census.spec.ts': [3.2, 2.6],
  'motion.spec.ts': [6.4, 2.7],
  'music-preload.spec.ts': [7.3, 6.7],
  'music-standalone.spec.ts': [26.4, 18.1],
  'operator-artwork-volume.spec.ts': [40.8, 28.6],
  'page-audio.spec.ts': [8.2, 5.3],
  'planning-pages.spec.ts': [3, 0.1],
  'request-clock.spec.ts': [1.8, 1.5],
  'tabs.spec.ts': [5.9, 4.5],
  'trends.spec.ts': [7.3, 4.6],
};

const caseMilliseconds = ({ file, project }) =>
  Math.round(1000 * (SPEC_SECONDS[file]?.[project === 'desktop' ? 0 : 1] ?? DEFAULT_CASE_SECONDS));
const digest = value => createHash('sha256').update(value).digest('hex');
const json = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => {fs.mkdirSync(path.dirname(file), {recursive:true});fs.writeFileSync(file, JSON.stringify(value));};
const requireValue = (value, message) => {if (!value) throw Error(message);};

// A serial file is one unit of work in each project. The layout census
// explicitly opts into parallel execution, so each of its cases is a unit.
export function executionGroups(cases, duration = caseMilliseconds) {
  const groups = new Map();
  for (const item of cases) {
    const file = item.project + ':' + item.file;
    const key = item.file === 'layout-census.spec.ts' ? file + ':' + item.line : file;
    if (!groups.has(key)) groups.set(key, { key, cases: [], cost: 0 });
    const group = groups.get(key);
    group.cases.push(item);
    group.cost += duration(item);
  }
  return [...groups.values()];
}

// Approximate Playwright's project/file dispatch order. A late serial suite
// occupies one worker even if its peers finish early.
export function longestWorker(groups) {
  const workers = Array(SHARD_WORKERS).fill(0);
  for (const group of groups.toSorted((a, b) => a.key.localeCompare(b.key, 'en'))) {
    workers[workers.indexOf(Math.min(...workers))] += group.cost;
  }
  return Math.max(...workers);
}

export function distribute(cases, total = FULL_SHARD_COUNT) {
  if (total === 1) return [cases];
  const queues = Array.from({ length: total }, () => ({ groups: [], cost: 0 }));
  const groups = executionGroups(cases).sort((a, b) =>
    b.cost - a.cost || b.cases.length - a.cases.length || a.key.localeCompare(b.key, 'en'));
  for (const group of groups) {
    // Distribute work by cost while each runner has idle workers. Once
    // queuing, balance the average and longest worker time on that runner.
    let best = queues[0], score = Infinity;
    for (const queue of queues) {
      const tail = queue.groups.length >= SHARD_WORKERS ? longestWorker([...queue.groups, group]) : 0;
      const next = queue.cost + SHARD_WORKERS * tail;
      if (next < score || (next === score && queue.cost < best.cost)) {
        best = queue;
        score = next;
      }
    }
    best.groups.push(group);
    best.cost += group.cost;
  }
  return queues.map(queue => queue.groups.flatMap(group => group.cases));
}

// Recompute this from the verified selection during main's exact-tree check.
// Neither a reported count nor the number of returned jobs can set the quorum.
export function expectedShardCount(coverage) {
  if (coverage?.lane === 'full') return FULL_SHARD_COUNT;
  if (coverage?.lane === 'none') return 0;
  requireValue(coverage?.lane === 'targeted' && coverage.selected?.length, 'Missing browser coverage plan');
  const groups = executionGroups(coverage.selected);
  const cost = groups.reduce((sum, group) => sum + group.cost, 0);
  if (cost <= TARGET_RUNNER_MS) return 1;
  // The longest serial file still runs on one worker. Additional runners
  // cannot finish a selection faster than that file can finish by itself.
  const longest = groups.reduce((max, group) => Math.max(max, group.cost), 0);
  const budget = Math.max(TARGET_RUNNER_MS, SHARD_WORKERS * longest);
  return Math.min(FULL_SHARD_COUNT, groups.length, Math.max(2, Math.ceil(cost / budget)));
}

export function shardPlan(plan) {
  // GitHub needs a nonempty matrix even when the whole job is skipped.
  const total = expectedShardCount(plan.coverage) || 1;
  const completion = plan.coverage.selected.filter(item => item.project === AFTER);
  const cases = plan.coverage.selected.filter(item => item.project !== AFTER);
  const outputShards = distribute(cases, total).map((items, i) => ({
    index: i + 1, total, cases: items.sort((a, b) => a.line.localeCompare(b.line, 'en')),
  }));
  const all = [...outputShards.flatMap(s => s.cases),...completion].map(c => c.line);
  requireValue(new Set(all).size === all.length && all.length === plan.coverage.selected.length, 'Duplicate selected browser identities');
  requireValue(completion.length === (plan.coverage.lane === 'full' ? 1 : 0), 'Only full coverage needs one completion contract');
  return {schema:1,commit:plan.commit,tree:plan.tree,runId:plan.runId,policySha256:plan.policySha256,
    planSha256:digest(JSON.stringify(plan)),shards:outputShards,completion};
}

export function validateShard(record, report, plan, partition) {
  const expected = partition.shards.find(s => s.index === record?.index);
  requireValue(expected && record.schema === 1 && record.total === expected.total, 'Unknown browser shard');
  for (const key of ['commit','tree','runId','policySha256','planSha256'])
    requireValue(record[key] === partition[key], 'Shard identity differs: ' + key);
  requireValue(partition.planSha256 === digest(JSON.stringify(plan)), 'Browser plan changed');
  requireValue(record.reportSha256 === digest(JSON.stringify(report)), 'Shard reporter checksum differs');
  executionEvidence({...plan.coverage,selected:expected.cases},report);
  return expected;
}

export function mergeShardReports(plan, partition, results) {
  requireValue(results.length === partition.shards.length, 'Missing browser shard results');
  const seen = new Set();
  for (const {record,report} of results) {
    validateShard(record,report,plan,partition);
    requireValue(!seen.has(record.index), 'Repeated browser shard');
    seen.add(record.index);
  }
  return {suites:results.flatMap(r => r.report.suites),errors:results.flatMap(r => r.report.errors)};
}

export function appendCompletion(plan, partition, report, completion) {
  const actual = listedCases(completion,true);
  requireValue(actual.length === partition.completion.length, 'Completion reporter differs');
  executionEvidence({...plan.coverage,selected:partition.completion},completion);
  // A full census must run its global guard, never silently skip after losing shard records.
  requireValue(actual.every(item => item.execution.results[0].status === 'passed'), 'Full-census completion guard did not pass');
  const merged = {suites:[...report.suites,...completion.suites],errors:[...report.errors,...completion.errors]};
  executionEvidence(plan.coverage,merged);
  return merged;
}

// Desktop browser zoom uses an extension in a persistent Chromium session.
// Only opt known specs and projects into the smaller headless installation.
export function chromiumMode(cases) {
  if (!Array.isArray(cases) || !cases.length) return 'full';
  const specs = new Set(fs.readdirSync('tests/browser').filter(name => name.endsWith('.spec.ts')));
  return cases.every(item => specs.has(item?.file) && (
    item.project === 'mobile' || (item.project === 'desktop' && item.file !== 'tabs-zoom.spec.ts')
  )) ? 'shell' : 'full';
}

function current(plan) {
  const git = args => execFileSync('git',args,{encoding:'utf8'}).trim();
  requireValue(git(['rev-parse','HEAD']) === plan.commit && git(['rev-parse','HEAD^{tree}']) === plan.tree, 'Browser source changed');
  requireValue(Number(process.env.GITHUB_RUN_ID) === plan.runId, 'Browser run changed');
}

function main() {
  const [command,indexText,totalText] = process.argv.slice(2);
  const plan = json('.cache/browser-plan.json');current(plan);
  if (command === 'plan') {
    const partition = shardPlan(plan);write('.cache/browser-shards-plan.json',partition);
    const matrix = {include:partition.shards.map(({index,total}) => ({index,total}))};
    console.log('matrix=' + JSON.stringify(matrix));
    console.log('partition=' + partition.planSha256);
    console.log('shards=' + expectedShardCount(plan.coverage));
    return;
  }
  const partition = json('.cache/browser-shards-plan.json');
  requireValue(JSON.stringify(partition) === JSON.stringify(shardPlan(plan)), 'Browser partition differs from the checked plan');
  if (command === 'verify-full' || command === 'verify-targeted') {
    const lane = command === 'verify-full' ? 'full' : 'targeted';
    requireValue(plan.coverage.lane === lane, 'Browser execution lane differs');
    const report = json('.cache/browser-results.json');
    executionEvidence(plan.coverage,report);
    if (lane === 'full') requireValue(listedCases(report,true).filter(c => c.project === AFTER)
      .every(c => c.execution.results[0].status === 'passed'), 'Completion guard was skipped');
    console.log('Verified '+lane+' execution across '+partition.shards.length+' browser runners');return;
  }
  if (command === 'prepare' || command === 'record') {
    const index = Number(indexText),total = Number(totalText),shard = partition.shards.find(s => s.index === index && s.total === total);
    requireValue(shard && shard.cases.length, 'Missing executable shard');
    if (command === 'prepare') {
      fs.writeFileSync('.cache/browser-shard-tests.txt',shard.cases.map(c => c.line).join('\n')+'\n');
      console.log('chromium=' + chromiumMode(shard.cases));
      return;
    }
    const report = json('.cache/browser-shard-report.json');
    const record = {schema:1,index,total,...Object.fromEntries(['commit','tree','runId','policySha256','planSha256'].map(k => [k,partition[k]])),
      reportSha256:digest(JSON.stringify(report)),census:{}};
    const census = 'test-results/layout-census-stack-align';
    if (fs.existsSync(census)) for (const name of fs.readdirSync(census)) {
      requireValue(/^(desktop|mobile)-\d+\.json$/.test(name), 'Unexpected census record');
      const raw = fs.readFileSync(path.join(census,name));
      const data = JSON.parse(raw);
      requireValue([390,1440].includes(data.width) && typeof data.route === 'string' && Array.isArray(data.seen)
        && data.seen.every(s => typeof s === 'string'), 'Invalid census record');
      record.census[name] = digest(raw);
      fs.mkdirSync(ROOT+'/census',{recursive:true});fs.writeFileSync(ROOT+'/census/'+name,raw);
    }
    validateShard(record,report,plan,partition);
    write(ROOT+'/report.json',report);write(ROOT+'/record.json',record);return;
  }
  if (command === 'merge') {
    const folder = '.cache/browser-shard-downloads';
    const prefix='browser-result-'+partition.planSha256+'-';
    requireValue(JSON.stringify(fs.readdirSync(folder).sort()) === JSON.stringify(partition.shards.map(s => prefix+s.index).sort()),
      'Unexpected browser shard artifacts');
    const results = partition.shards.map(s => {
      const root = path.join(folder,prefix+s.index);
      return {root,record:json(root+'/record.json'),report:json(root+'/report.json')};
    });
    const merged = mergeShardReports(plan,partition,results),seen = new Set();
    for (const {root,record} of results) for (const [name,checksum] of Object.entries(record.census)) {
      requireValue(/^(desktop|mobile)-\d+\.json$/.test(name) && !seen.has(name), 'Duplicate or unsafe census record');
      const raw = fs.readFileSync(root+'/census/'+name);requireValue(digest(raw) === checksum, 'Census checksum differs');
      seen.add(name);fs.mkdirSync('.cache/census-stack-align',{recursive:true});fs.writeFileSync('.cache/census-stack-align/'+name,raw);
    }
    write('.cache/browser-results.json',merged);
    fs.writeFileSync('.cache/browser-completion-tests.txt',partition.completion.map(c => c.line).join('\n')+'\n');return;
  }
  if (command === 'complete') {
    const report = appendCompletion(plan,partition,json('.cache/browser-results.json'),json('.cache/browser-completion-report.json'));
    write('.cache/browser-results.json',report);return;
  }
  throw Error('Use plan, prepare, record, merge or complete');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {main();} catch (error) {console.error(error.message);process.exitCode=1;}
}
