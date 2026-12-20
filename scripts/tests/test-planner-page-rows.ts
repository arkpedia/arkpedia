import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packBaseRows } from '@/lib/base/basePageRows.server';
import { restoreBaseColumns, restoreBasePage } from '@/lib/base/basePageRows';
import { packPageProps, restorePageProps } from '@/lib/content/pageRows';
import { readIndices, readStrings, readText } from '@/lib/content/plannerColumns';
import { packIndices, packStrings, textReferences } from '@/lib/content/plannerColumns.server';
import { packSkinPage } from '@/lib/skins/skinPageRows';
import { packSkinPlannerRows } from '@/lib/skins/skinPlannerRows.server';
import { restoreSkinPlannerColumns, restoreSkinPlannerPage } from '@/lib/skins/skinPlannerRows';

const release = { release: 'previous', baseUrl: 'https://example.org/', assets: { images: 'old' }, media: { extra: {} } };
const sponsor = { campaigns: [{ name: 'A <&> B' }], now: 123 };
const frozen = <T>(value: T): T => JSON.parse(JSON.stringify(value), (_, child) => Object.freeze(child));

test('planner text only uses prior rows and preserves separators, shared endings and UTF-16', () => {
  const texts = ['🍎 share 🍕', '🍏 share 🍕', '🍎 share 🍔', 'share', '', 'share', ' | ^ ', '\u2028<>', '🍎 share 🍕'];
  const rows: string[] = [];
  for (const [i, [j, prefix, suffix, middle]] of textReferences(texts).entries()) {
    assert.ok(i === 0 || j < i);
    rows.push(i ? readText(rows[j], prefix, suffix, middle) : middle);
  }
  assert.deepEqual(rows, texts);
  for (const list of [texts, [], [''], ['x', '', 'x']]) assert.deepEqual(readStrings(packStrings(list)), list);
  const indices = [0, 1, 11, 12, 40, 41, 71, 281, 1024];
  assert.deepEqual(readIndices(packIndices(indices)), indices);
  for (const invalid of [-1, 1.5, 0xd800, 65536]) assert.throws(() => packIndices([invalid]));
});

function baseFixture() {
  const operators = Array.from({ length: 81 }, (_, i) => {
    const kind = i % 2, word = 'Term ' + (i % 40);
    const common = {
      facility: kind ? 'Factory' : 'Workshop', eliteLevel: 'Elite ' + kind,
      slot: kind, phase: kind, level: kind ? 30 : 1,
    };
    const name = i === 1 ? 'NewReplacesSkill 0' : 'Skill ' + (i % 79);
    const skills = [{
      name, ...common, description: 'When assigned, +' + (i % 6) + '%.', buffId: 'factory[' + (100 + i) + ']',
    }, {
      name: 'Keyword ' + i, ...common, description: 'When assigned, +' + i + '% and morale.',
      buffId: i ? 'control[' + (200 + i) + ']' : 'older:id',
      keywords: [{
        name: word, term: 'cc.' + word, text: i ? word : 'Other | display',
        definition: word + ' — ' + 'A repeated definition. '.repeat(8),
      }],
    }];
    return {
      name: 'Operator ' + i, rarity: kind + 4, class: 'Class ' + kind, faction: 'Faction ' + kind,
      branch: 'Branch ' + kind, baseSkills: skills, ...(i === 80 ? { aliases: ['Previous name'] } : {}),
    };
  });
  return {
    operators, __contentRelease: release,
    __contentTables: {
      'base-group-rosters': { team: ['Operator 1', 'Unlisted', 'Operator 1'] },
      'base-skill-slots': { 'Operator 1|Shop|30': [0, 1] },
      'base-workshop-recipes': [{ id: '1' }], 'sponsor-campaigns': sponsor,
    },
  };
}

const packRoster = (props: ReturnType<typeof baseFixture>) =>
  packPageProps(props, ['operators'], { indexText: ['description', 'definition'] });

test('Base restores roster order, projected skill columns, keyword spelling and prior slot tables', () => {
  const props = baseFixture(), previous = frozen(packRoster(props));
  const compact = packBaseRows(previous);
  assert.ok('__baseRows' in compact && !('__rowFields' in compact));
  assert.ok('__contentRelease' in compact);
  assert.equal(compact.__contentRelease, previous.__contentRelease);
  const wire = frozen(compact);
  assert.equal(JSON.stringify(restoreBaseColumns(wire)), JSON.stringify(previous));
  for (const cached of [wire, wire, previous, props]) {
    const page = restorePageProps({ restorePageProps: restoreBasePage }, cached);
    assert.equal(JSON.stringify(page), JSON.stringify(props));
  }
});

test('a different level for the same label or an old column shape keeps the previous Base wire', () => {
  const props = baseFixture();
  props.operators[4].baseSkills[0].level = 30;
  const previous = frozen(packRoster(props));
  assert.equal(packBaseRows(previous), previous);
  assert.deepEqual(restorePageProps({ restorePageProps: restoreBasePage }, previous), props);
  const earlier = { operators: Array.from({ length: 15 }, (_, i) => ({ name: 'Early ' + i })) };
  const older = frozen(packPageProps(earlier, ['operators']));
  assert.ok('__rowFields' in older);
  assert.equal(packBaseRows(older), older);
  assert.deepEqual(restorePageProps({ restorePageProps: restoreBasePage }, older), earlier);
});

const root = 'https://example.org/assets/revision/models/';
function skinFixture() {
  const catalogue = Array.from({ length: 97 }, (_, i) => {
    const operator = 'Operator ' + i % 60, name = 'Name ' + i + ' — 雪';
    const skinId = 'char_' + i + '@shop#' + i % 2;
    const model = root + skinId.replace(/[@#]/g, '_');
    return {
      name, operator, id: operator + ' / ' + name, skinId,
      series: 'Series ' + i % 2, illustrator: 'Artist ' + i % 4, op: 15 + i % 3,
      howToObtain: 'Store ' + i % 3, description: 'Design for the stage and the sea: ' + i + ' | holiday outfit',
      image: (i % 2 ? '/four' : '/five') + '-star-skins/' + encodeURIComponent(operator + ' - ' + name) + '.webp',
      dynamic: i === 2 ? model + '/abc/model.json' : i === 3 ? 'https://other.org/revision/model.json' : null,
      alternate: i === 4 ? model + '_sp_dyn/xyz/model.json' : null,
      ...(i === 96 ? { searchAliases: ['Nickname'] } : {}),
    };
  });
  const collections = Array.from({ length: 16 }, (_, i) => ({
    id: 'Shop ' + i + ' / 2026-12-20 / Returning', name: 'Shop ' + i + ' · Returning',
    start: '2026-12-20', source: 'https://example.org/shops/' + i,
    skinIds: i < 2 ? [catalogue[1].id, 'missing', catalogue[1].id] : [catalogue[i].id],
    featuredIds: [catalogue[0].id], ...(i === 3 ? { futureField: [true, null] } : {}),
  }));
  const windows = Array.from({ length: 24 }, (_, i) => {
    const day = String(i + 1).padStart(2, '0');
    return {
      event: 'Event ' + (i >> 1), label: i % 2 ? 'New' : 'Returning', newRelease: !!(i % 2),
      startAt: '2026-10-' + day + 'T02:00:00.000Z', endAt: '2026-11-' + day + 'T15:45:00.000Z',
      source: 'https://example.org/news/' + (i >> 1), skinIds: [catalogue[i].id, catalogue[i + 1].id],
    };
  });
  return {
    catalogue, collections, eventArt: { shop: '/poster.webp' }, now: 123, __contentRelease: release,
    __contentTables: {
      'sponsor-campaigns': sponsor,
      'regional-schedules': { servers: {
        en: { skinWindows: windows },
        jp: { skinWindows: structuredClone(windows).reverse() },
        kr: { skinWindows: [{ ...windows[0], skinIds: ['late', catalogue[3].id] }] },
      } },
    },
  };
}

function replaySkin(props: ReturnType<typeof skinFixture>) {
  const previous = frozen(packSkinPage(props, 'catalogue', ['catalogue']));
  const compact = packSkinPlannerRows(previous);
  assert.ok('__skinPlannerRows' in compact && !('__rowFields' in compact));
  const wire = frozen(compact);
  assert.equal(JSON.stringify(restoreSkinPlannerColumns(wire)), JSON.stringify(previous));
  for (const cached of [wire, wire, previous, props]) {
    const page = restorePageProps({ restorePageProps: restoreSkinPlannerPage }, cached);
    assert.equal(JSON.stringify(page), JSON.stringify(props));
  }
}

test('Skin Planner keeps prior model URLs, aliases, unfinished inventories and independent server orders', () => {
  const props = skinFixture();
  const { jp } = props.__contentTables['regional-schedules'].servers;
  jp.skinWindows[2].skinIds.push('later notice');
  jp.skinWindows[3].source = 'https://other.org/notice';
  jp.skinWindows[4].event = 'Title | second part';
  replaySkin(props);
});

test('Skin Planner preserves exact UTC minutes, offsets, overflow and unusual time strings', () => {
  const props = skinFixture();
  const { en } = props.__contentTables['regional-schedules'].servers;
  const times = [
    '2000-02-29T00:00:00.000Z', '2099-12-31T23:59:00.000Z', '2071-03-01T10:30:00.000Z',
    '2026-03-29T02:00:00.000Z', '2026-10-25T02:15:00.000Z', '2026-10-25T02:15:00.000Z',
    '2026-12-31T00:00:00.017Z', '2026-12-31T19:00:30Z', '2026-01-01T00:00:00+09:00',
    '2026-02-30T12:00:00.000Z', '2026-12-01T24:00:00.000Z', '2100-03-14T00:00:00.000Z',
  ];
  times.forEach((start, i) => { en.skinWindows[i].startAt = start; });
  replaySkin(props);
  en.skinWindows[0].startAt = 'TBD!';
  const previous = frozen(packSkinPage(props, 'catalogue', ['catalogue']));
  assert.equal(packSkinPlannerRows(previous), previous);
  assert.deepEqual(restorePageProps({ restorePageProps: restoreSkinPlannerPage }, previous), props);
});
