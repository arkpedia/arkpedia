// Offline reports only. CI never fetches previous results to schedule a job.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { listedCases } from './browser-coverage.mjs';
import { DEFAULT_CASE_SECONDS, FULL_SHARD_COUNT, distribute, executionGroups, longestWorker } from './browser-shards.mjs';

const duration = item => item.execution.results[0].duration;

function readRun(root) {
  const names = fs.readdirSync(root).filter(name => name.startsWith('browser-result-')).sort();
  const prefix = names[0]?.match(/^browser-result-[a-f0-9]{64}-/)?.[0];
  if (!prefix || names.length !== FULL_SHARD_COUNT || names.some((name, i) => name !== prefix + (i + 1))) {
    throw Error(`Expected a complete browser matrix in ${root}`);
  }
  return names.map(name => {
    const report = JSON.parse(fs.readFileSync(path.join(root, name, 'report.json'), 'utf8'));
    const cases = listedCases(report, true);
    if (cases.some(item => item.execution.results?.length !== 1 || !Number.isFinite(duration(item))
        || duration(item) < 0 || !['expected', 'skipped'].includes(item.execution.status))) {
      throw Error(`Invalid or incomplete browser timings in ${name}`);
    }
    return cases;
  });
}

const median = values => {
  const sorted = values.toSorted((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
};

// Cases that intentionally skip still appear in the inventory the scheduler sees.
// Keep overrides only when the default misses by at least 40 s for a whole suite.
export function timingProfile(runs) {
  const files = new Map();
  for (const cases of runs) {
    const projects = Map.groupBy(cases, item => item.file + ':' + item.project);
    for (const items of projects.values()) {
      const { file, project } = items[0];
      if (!files.has(file)) files.set(file, { desktop: [], mobile: [] });
      const seconds = items.reduce((sum, item) => sum + duration(item), 0) / 1000;
      files.get(file)[project].push({ seconds, count: items.length });
    }
  }
  const profile = {};
  for (const file of [...files.keys()].sort()) {
    const samples = Object.values(files.get(file));
    if (samples.some(rows => rows.length !== runs.length)) continue;
    const rates = samples.map(rows => median(rows.map(row => row.seconds / row.count)));
    if (samples.some((rows, i) => Math.abs(rates[i] - DEFAULT_CASE_SECONDS) * median(rows.map(row => row.count)) >= 40)) {
      profile[file] = rates.map(rate => Math.max(0.1, Math.round(rate * 10) / 10));
    }
  }
  return profile;
}

function replay(shards) {
  const seconds = groups => Math.round(Math.max(...groups.map(items => longestWorker(executionGroups(items, duration)))) / 1000);
  const cases = shards.flat();
  return { cases: cases.length, originalSeconds: seconds(shards), proposedSeconds: seconds(distribute(cases)) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [mode, ...roots] = process.argv.slice(2);
  if (!['profile', 'replay'].includes(mode) || !roots.length) {
    throw Error('Use profile or replay followed by one or more full browser result directories');
  }
  if (mode === 'profile') console.log(timingProfile(roots.map(root => readRun(root).flat())));
  else for (const root of roots) console.log(root, replay(readRun(root)));
}
