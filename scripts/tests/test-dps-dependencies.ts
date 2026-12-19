import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';
import { browserImports, pathToTarget } from './browser-graph';

test('DPS runtime dependencies are acyclic, including the calculator and every timeline model', () => {
  const done = new Set<string>();
  const visit = (file: string, chain: string[]) => {
    if (done.has(file) || !file.startsWith('lib/dps/')) return;
    assert.ok(!chain.includes(file), `Circular DPS import: ${[...chain, file].join(' -> ')}`);
    const next = [...chain, file];
    for (const dependency of browserImports(file, false)) visit(dependency, next);
    done.add(file);
  };
  for (const name of readdirSync('lib/dps', { recursive: true, encoding: 'utf8' })) {
    if (/\.tsx?$/.test(name)) visit(`lib/dps/${name}`, []);
  }
});

test('build stats, target math and equipment lookup can run independently of calculation, module effects and presentation', () => {
  for (const entry of ['lib/dps/build.ts', 'lib/dps/buildStats.ts', 'lib/dps/mitigation.ts', 'lib/dps/moduleData.ts']) {
    assert.equal(pathToTarget(entry, ['lib/dps/calculator.ts', 'lib/dps/modules.ts', 'lib/dps/strings.ts'], { clientOnly: false }), null);
  }
});
