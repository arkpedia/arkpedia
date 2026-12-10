import assert from 'node:assert/strict';
import test from 'node:test';
import { BASE_TEXT } from '../../components/base/strings';
import { optimizerLayouts } from '../../lib/base/accountOptimizer';
import { BASE_PRESET_IDS, BASE_PRESETS, FACILITY_KIND_LABELS, presetLevels, presetSpots, PRODUCTION_KINDS } from '../../lib/base/baseConfig';
import { said } from '../../lib/base/note';
import { baseEnglish } from '../../lib/base/noteEnglish';
import { BASE_CALC_TEXT } from '../../lib/base/strings';
import type { AccountRecord } from '../../lib/account/accountStore';

const message = (key: string) => (BASE_TEXT.messages as Record<string, string>)[key];

test('the base page words a facility, layout or preset the code names in English the same way', () => {
  // The calculator keys skills by these English labels (activeBaseSkills, hasSkill) and the
  // optimizer and saved setups keep the layout labels; the page words them by kind and id.
  for (const [kind, label] of Object.entries(FACILITY_KIND_LABELS)) {
    if (kind !== 'elevator') assert.equal(message(`facility.${kind}`), label, kind);
  }
  for (const id of BASE_PRESET_IDS) {
    assert.equal(message(`layout.${id}`), BASE_PRESETS[id].label, id);
    assert.equal(message(`layout.${id}.summary`), BASE_PRESETS[id].summary, id);
  }
  const mine = { productionSpots: presetSpots('2-4-3'), facilityLevels: presetLevels('2-4-3') } as unknown as AccountRecord['base'];
  for (const layout of optimizerLayouts(mine)) assert.equal(message(`layout.${layout.id}`), layout.label, layout.id);
  for (const kind of PRODUCTION_KINDS) assert.ok(message(`setup.full.${kind}`), kind);
});

test('what the calculator says reads in English as one sentence, with rooms and lists filled in', () => {
  assert.equal(baseEnglish(said('optimizer.fiammetta', undefined, { rooms: { room: ['Factory', 'Trading Post'] } })).includes('Factory, Trading Post'), true);
  assert.equal(baseEnglish(said('rotation.exhausted', { name: 'Texas', hours: '8.5' })), BASE_CALC_TEXT.messages['rotation.exhausted'].replace('{name}', 'Texas').replace('{hours}', '8.5'));
});
