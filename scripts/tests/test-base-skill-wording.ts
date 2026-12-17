import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllOperators } from '../../lib/operators/operators';
// @ts-expect-error a plain .mjs script, no types
import { baseDescriptionHash } from '../lib/base-description.mjs';
import fixture from './fixtures/base-skill-source.json';

/**
 * Global's base-skill descriptions say what the audited client tables said (words and numbers).
 * Apart from test-base-skills.ts, which holds the IDs, unlocks and facilities, because the content
 * release runs both on the day's data: a patch that rewords a skill is the game's own text, so it
 * reports there (scripts/content/release-test-lanes.json) and is reviewed by rebuilding the
 * fixture. On 2026-12-17 a capital letter on 32 steps held a whole patch's release.
 */
test('Global base-skill descriptions keep the words and numbers of the audited client tables', () => {
  const byId = new Map(getAllOperators().map(op => [op.internalName, op]));
  const reworded: string[] = [];
  for (const expected of fixture.operators) for (const [i, row] of expected.steps.entries()) {
    if (!row[5]) continue;
    const description = byId.get(expected.internalName)?.baseSkills?.[i]?.description ?? '';
    if (baseDescriptionHash(description) !== row[5]) reworded.push(`${expected.name} ${row[0]}: ${description}`);
  }
  assert.deepEqual(reworded, [], 'check each against the calculators (lib/base), then rebuild the fixture');
});

test('capitals and spacing are not wording, but words and numbers are', () => {
  const hash = baseDescriptionHash;
  const text = 'process elite material, the production rate of byproduct increases by 75%';
  assert.equal(hash(text), hash(text.replace('elite', 'Elite').replace('by 75%', 'by  75%')));
  assert.notEqual(hash(text), hash(text.replace('75%', '80%')));
  assert.notEqual(hash(text), hash(text.replace('elite', 'building')));
});
