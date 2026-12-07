import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import catalogue from '../../data/material-catalogue.json';
import farmingTiers from '../../data/farming-tiers.json';
import farmingEvents from '../../data/farming-events.json';
import materialNames from '../../data/material-names.json';
import permanentRewards from '../../data/permanent-rewards.json';
import { normalizeRewardSummary, rowOf, type RewardSummary, type SummaryContext } from '../../lib/events/rewardSummary';
import { checkMaterialCatalogue, depotNames, plannerCostNames } from '../../lib/farming/materialCatalogue.mjs';
import { canonicalizeMaterialCounts, canonicalMaterialNames } from '../../lib/farming/materialCatalogueServer';
import { materialOrderFor } from '../../lib/farming/materialSortOrder';

const checkedCatalogue = checkMaterialCatalogue(catalogue);

const baseContext: SummaryContext = {
  groups: checkedCatalogue.groups,
  operators: new Set(),
  outfits: new Set(),
  furniture: new Set(),
  kinds: new Map(),
};

function expectedRowForCatalogueMaterial(name: string): string {
  const tierGroup = checkedCatalogue.groups.find(group => /^Tier \d$/.test(group.tag) && group.names.includes(name));
  if (tierGroup) return `${tierGroup.tag} materials`;
  if (name === 'LMD') return 'LMD';
  if (name === 'Purchase Certificate') return 'Vouchers';
  if (name === 'Chip Catalyst') return 'Chip catalysts';
  if (/Battle Record$/.test(name)) return 'EXP';
  if (/^Skill Summary - \d$/.test(name)) return 'Skill summaries';
  if (/^(?:Module Data Block|Data Supplement)/.test(name)) return 'Module materials';
  if (/^(?:Caster|Defender|Guard|Medic|Sniper|Specialist|Supporter|Vanguard) (?:Dualchip|Chip Pack|Chip)$/.test(name)) return 'Chips';
  throw new Error(`Unexpected catalogue material with no expected reward row: ${name}`);
}

test('every material in material-catalogue.json lands in its exact tier or category row, never Other', () => {
  const names = depotNames(checkedCatalogue);
  assert.ok(names.length >= 90, `expected >= 90 catalogue materials, got ${names.length}`);
  for (const name of names) {
    const actual = rowOf(name, baseContext);
    const expected = expectedRowForCatalogueMaterial(name);
    assert.equal(actual, expected, `${name}: expected ${expected}, got ${actual}`);
    assert.notEqual(actual, 'Other', `${name} must never land in Other`);
  }
});

test('every material referenced by any operator promotion, skill, mastery, or module is catalogued and never Other', () => {
  const dataDir = path.join(process.cwd(), 'data');
  const opDirs = fs.readdirSync(dataDir).filter(entry => /^operators-\dstar$/.test(entry)).sort();
  assert.ok(opDirs.length >= 6, 'expected operator rarity directories in data/');

  const seen = new Set<string>();
  let operatorCount = 0;
  for (const dir of opDirs) {
    const files = fs.readdirSync(path.join(dataDir, dir)).filter(file => file.endsWith('.json')).sort();
    for (const file of files) {
      operatorCount += 1;
      const op = JSON.parse(fs.readFileSync(path.join(dataDir, dir, file), 'utf8'));
      for (const name of plannerCostNames(op)) {
        seen.add(name);
        assert.ok(checkedCatalogue.order.includes(name), `${op.name}: cost material "${name}" missing from material-catalogue.json`);
        if (name === 'EXP') continue;
        const row = rowOf(name, baseContext);
        assert.equal(row, expectedRowForCatalogueMaterial(name), `${op.name}: "${name}" landed in ${row}`);
        assert.notEqual(row, 'Other', `${op.name}: "${name}" must not land in Other`);
      }
    }
  }
  assert.ok(operatorCount >= 400, `expected >= 400 operators, checked ${operatorCount}`);
  assert.ok(seen.size >= 80, `expected >= 80 unique operator cost materials, checked ${seen.size}`);
});

test('every material in farming-tiers.json matches its catalogue Tier 1-3 row', () => {
  const tiers = farmingTiers as { materials: { name: string }[] }[];
  assert.equal(tiers.length, 3);
  tiers.forEach((tier, index) => {
    const expected = `Tier ${index + 1} materials`;
    assert.ok(tier.materials.length > 0, `${expected} should not be empty`);
    for (const material of tier.materials) {
      assert.equal(rowOf(material.name, baseContext), expected, `${material.name} should classify as ${expected}`);
    }
  });
});

test('non-promotion chips stay out of Chips and Integrated Module Data Chunk lands in Module materials', () => {
  assert.equal(rowOf('Gold Chip', baseContext), 'Other');
  assert.equal(rowOf('Flight Data Recorder Chip', baseContext), 'Other');
  assert.equal(rowOf('Integrated Module Data Chunk', baseContext), 'Module materials');

  for (const cls of ['Caster', 'Defender', 'Guard', 'Medic', 'Sniper', 'Specialist', 'Supporter', 'Vanguard']) {
    for (const suffix of ['Chip', 'Chip Pack', 'Dualchip']) {
      assert.equal(rowOf(`${cls} ${suffix}`, baseContext), 'Chips', `${cls} ${suffix}`);
    }
  }
});

test('canonicalMaterialNames maps retired pre-Global names via itemId and merges counts cleanly', () => {
  const aliases = canonicalMaterialNames(checkedCatalogue, {
    version: 1,
    byItemId: {
      '31103': 'Liquified High-Energy Gas',
      '31104': 'Liquified Ether Absorber',
      '31113': 'Electrode Unit',
      '31114': 'Concentrated Power Unit',
      '99999': 'Unknown Future Material',
    },
  });
  assert.deepEqual(aliases, {
    'Liquified High-Energy Gas': 'Liquefied High-Energy Gas',
    'Liquified Ether Absorber': 'Liquefied Ether Adsorbent',
    'Concentrated Power Unit': 'Energy Accumulation Motor Unit',
  });
  assert.deepEqual(canonicalMaterialNames(checkedCatalogue, { version: 1, byItemId: {} }), {});
  assert.deepEqual(
    canonicalizeMaterialCounts({ 'Concentrated Power Unit': 3, 'Energy Accumulation Motor Unit': 2, 'Orirock Cube': 5 }, aliases),
    { 'Energy Accumulation Motor Unit': 5, 'Orirock Cube': 5 },
  );
});

test('normalizeRewardSummary reclassifies retired pre-Global Tier 4 names, Gold Chip, and Integrated Module Data Chunk', () => {
  const aliases = canonicalMaterialNames(checkedCatalogue, {
    version: 1,
    byItemId: { '31114': 'Concentrated Power Unit' },
  });
  const stale: RewardSummary = {
    sources: ['Events Store'],
    rows: [
      { label: 'Tier 4 materials', items: [{ name: 'Orirock Concentration', count: 3, iconPath: '/material-icons/Orirock Concentration.webp' }] },
      { label: 'Chips', items: [{ name: 'Guard Chip', count: 4, iconPath: null }, { name: 'Gold Chip', count: 5, iconPath: null }] },
      { label: 'Headhunting', items: [{ name: '封缄诺言寻访凭证', count: 1, iconPath: null }] },
      { label: 'Outfits', items: [{ name: 'Unseen Terrain', count: 1, iconPath: '/five-star-icons/Scene - Unseen Terrain.webp' }] },
      { label: 'Other', items: [
        { name: 'Concentrated Power Unit', count: 3, iconPath: '/material-icons/Concentrated Power Unit.webp' },
        { name: 'Integrated Module Data Chunk', count: 1, iconPath: '/material-icons/Integrated Module Data Chunk.webp' },
      ] },
    ],
  };
  const order = materialOrderFor(checkedCatalogue, ['Energy Accumulation Motor Unit', 'Orirock Concentration']);
  const fixed = normalizeRewardSummary(
    stale,
    checkedCatalogue.groups,
    aliases,
    order,
    (name) => `/material-icons/${name}.webp`,
  );
  const byLabel = new Map(fixed.rows.map(row => [row.label, row.items]));
  assert.deepEqual(
    byLabel.get('Tier 4 materials')?.map(item => [item.name, item.count, item.iconPath]),
    [
      ['Energy Accumulation Motor Unit', 3, '/material-icons/Energy Accumulation Motor Unit.webp'],
      ['Orirock Concentration', 3, '/material-icons/Orirock Concentration.webp'],
    ],
  );
  assert.deepEqual(byLabel.get('Chips')?.map(item => item.name), ['Guard Chip']);
  assert.deepEqual(byLabel.get('Module materials')?.map(item => item.name), ['Integrated Module Data Chunk']);
  assert.deepEqual(byLabel.get('Other')?.map(item => item.name), ['Gold Chip']);
  assert.deepEqual(byLabel.get('Headhunting')?.map(item => item.name), ['封缄诺言寻访凭证']);
  assert.deepEqual(byLabel.get('Outfits')?.map(item => item.name), ['Unseen Terrain']);
});

test('normalizeRewardSummary with catalogue.order sorts Energy Accumulation Motor Unit first in Tier 4 materials', () => {
  const aliases = canonicalMaterialNames(checkedCatalogue, {
    version: 1,
    byItemId: { '31114': 'Concentrated Power Unit' },
  });
  const stale: RewardSummary = {
    sources: ['Events Store'],
    rows: [
      {
        label: 'Tier 4 materials',
        items: [
          { name: 'Oriron Block', count: 3, iconPath: null },
          { name: 'Refined Solvent', count: 3, iconPath: null },
        ],
      },
      {
        label: 'Other',
        items: [{ name: 'Concentrated Power Unit', count: 3, iconPath: null }],
      },
    ],
  };
  const fixed = normalizeRewardSummary(stale, checkedCatalogue.groups, aliases, checkedCatalogue.order);
  assert.deepEqual(
    fixed.rows.find(row => row.label === 'Tier 4 materials')?.items.map(item => item.name),
    ['Energy Accumulation Motor Unit', 'Refined Solvent', 'Oriron Block'],
  );
  assert.equal(fixed.rows.find(row => row.label === 'Other'), undefined);
});

test('all farming-events and permanent-rewards materials resolve into material-catalogue.json after canonicalization', () => {
  const aliases = canonicalMaterialNames(checkedCatalogue, materialNames);
  const known = new Set(checkedCatalogue.order);
  for (const event of farmingEvents.events) {
    for (const key of [
      ...Object.keys(canonicalizeMaterialCounts(event.free, aliases)),
      ...Object.keys(canonicalizeMaterialCounts(event.shop.limited, aliases)),
      ...event.shop.unlimited.map(name => aliases[name] ?? name),
    ]) {
      assert.ok(known.has(key), `farming-events (${event.name}): "${key}" is not in material-catalogue.json`);
    }
  }
  for (const mode of permanentRewards.modes) {
    for (const reward of mode.rewards) {
      for (const key of Object.keys(canonicalizeMaterialCounts(reward.materials, aliases))) {
        assert.ok(known.has(key), `permanent-rewards (${mode.id}/${reward.id}): "${key}" is not in material-catalogue.json`);
      }
    }
  }
});
