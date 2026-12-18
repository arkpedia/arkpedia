import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { endingGuides } from '../../lib/is-planner/endingGuides';
import type { RunData } from '../../lib/is-planner/runTypes';

// Checklist storage uses the original step text. If the source changes, review
// the mapping before pairing an old check with a different instruction.
const stepRevisions = {
  2: '1040d1024266',
  3: '5d1f783e6bdd',
  4: '94c51a6db342',
  5: '4e0b0b886172',
  6: '60ad97fe0cd9',
};

for (const [season, revision] of Object.entries(stepRevisions)) {
  const path = `data/is-planner/runs-${season}.json`;
  test(`IS${season} guides match saved steps and resolve every route item`, { skip: !existsSync(path) }, () => {
    const { endings, artifacts }: RunData = JSON.parse(readFileSync(path, 'utf8'));
    const keys = endings.map(({ id, steps }) => [id, steps]);
    assert.equal(createHash('sha256').update(JSON.stringify(keys)).digest('hex').slice(0, 12), revision);
    for (const ending of endings) {
      const guide = endingGuides[ending.id];
      assert.ok(guide, ending.id);
      assert.equal(guide.steps.length, ending.steps.length, ending.name);
      if (!['ro3_ending_c', 'ro4_ending_5'].includes(ending.id)) assert.ok(guide.art, ending.name);
      for (const step of guide.steps) {
        assert.ok(step.title.trim(), ending.id);
        const items = step.items ?? [];
        assert.equal(new Set(items.map(item => item.id)).size, items.length, step.title);
        for (const item of items) {
          const entry = { ...artifacts.find(a => a.id === item.id), ...item };
          assert.ok(entry.name && entry.icon && entry.description && entry.how.trim(), item.id);
        }
      }
    }
  });
}
