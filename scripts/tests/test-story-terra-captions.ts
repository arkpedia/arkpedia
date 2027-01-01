import assert from 'node:assert/strict';
import test from 'node:test';
import { countryLabel, TERRA_SITES, TERRA_LANDMARKS } from '../../lib/story/terraAtlas';
import { CAPTION_ANCHORS, coversModel, crossesBox, planCaptions, type Box } from '../../lib/story/terraCaptions';
import type { Frame } from '../../lib/story/terraLayout';

// Browser measurements of English labels at 390 px, including wrapped
// titles. Keep the fixture keyed by site to catch missing or orphaned names.
const metrics: Record<string, [number, number, number?]> = {
  'iberia': [170, 24, 91],
  'abandoned-mine': [115, 24, 102],
  'under-tides': [98, 24, 65],
  'who-is-real': [95, 24],
  'lungmen': [126, 24, 97],
  'shangshu-inn': [74, 32, 64],
  'sui': [132, 32, 48],
  'stultifera-navis': [116, 24, 78],
  'dahuang-weir': [86, 32, 58],
  'forgotten-lighthouse': [121, 24, 125],
  'district-five': [74, 32, 58],
  'sky-mirror-pavilion': [130, 32, 108],
  'luo-park': [126, 24, 58],
  'yishan-temple': [140, 24, 90],
  'mangshan-market': [108, 32, 97],
  'sui-garden': [146, 38],
  'yu-restaurant': [146, 38, 47],
  'frost-rings': [74, 32, 123],
  'sauin-lungmen': [109, 24, 102],
  'lungmen-new-year': [108, 24, 88],
  'no-sequel': [60, 32, 96],
  'sami': [108, 32],
  'ursus': [123, 24, 41],
  'bolivar': [66, 32],
  'rim-billiton': [133, 24],
  'temple': [96, 32, 63],
  'aegir': [73, 24, 62],
  'columbia': [136, 32, 66],
  'victoria': [80, 24, 66],
  'hillock': [79, 24, 87],
  'leithania': [76, 32, 63],
  'laterano': [83, 24],
  'minos': [127, 24, 76],
  'ideal-city': [163, 24, 62],
  'catastrophe-avenue': [97, 24],
  'extinguished-flames': [79, 24, 81],
  'long-spring': [152, 24, 74],
  'galeria-krysztauowa': [173, 24, 118],
  'higashi': [29, 24, 59],
  'karlan-pass': [76, 32, 72],
  'white-volcano': [136, 32, 64],
  'chernobog': [66, 32],
  'sargon': [146, 32, 88],
  'siesta': [66, 46],
  'darknights': [76, 32],
  'kazimierz': [68, 24, 126],
  'siracusa': [86, 24, 48],
  'rhine-lab': [65, 24, 64],
  'caerula-arbor': [140, 24],
  'wolumonde': [139, 24],
  'hortus-de-escapismo': [76, 32, 139],
  'shrine-of-nurtury': [86, 32, 101],
  'mansfield': [101, 24, 127],
  'nuova-volsinii': [123, 24, 84],
  'crossing-cellar': [60, 24, 84],
  'roka-lake': [127, 24, 37],
  'command-tower': [84, 24, 97],
  'peterheim': [108, 24, 140],
  'katorga': [105, 24, 84],
  'zelgrad': [146, 24, 94],
  'test-site-359': [103, 24, 79],
  'destroyer': [143, 24, 62],
  'pinus-sylvestris': [100, 24],
  'propeller-paradise': [121, 24, 105],
  'todays-kitchen': [124, 24, 95],
  'wanderer-hamlet': [135, 24],
  'reefsteep-market': [112, 24, 133],
  'crisscrossing-shadows': [76, 32, 134],
  'dewville': [118, 32, 55],
  'sand-oasis': [123, 24],
  'azure-dream': [96, 32, 42],
  'siesta-farewell': [103, 24, 72],
  'furnaceside': [126, 32],
  'castle-of-dreams': [108, 32, 100],
  'babel-council': [42, 24],
  'highbury': [66, 32, 60],
  'blackflow-plantation': [112, 24, 100],
  'wrankwood-studio': [65, 24, 74],
  'sami-trail-supper': [113, 24, 69],
  'joklumarkar-gate': [165, 24, 55],
  'glasgow-gym': [96, 32, 119],
  'green-spark': [86, 32, 76],
  'gaeil': [96, 32, 109],
  'rhodes-landship': [96, 32, 59],
  'vigilo-bridge': [42, 24, 96],
  'lake-silberneherze': [118, 32],
  'core-city': [76, 32, 60],
  'qualifiers-bar': [75, 24, 126],
  'the-shard': [96, 32, 65],
  'kjerag': [66, 32, 81],
  'gastrell': [88, 24, 74],
  'na-saoirsi': [96, 32, 64],
  'spine-waystation': [96, 32, 100],
  'kazdel': [121, 24],
  'westhaleg': [66, 46, 116],
  'zwillingsturme': [108, 32, 71],
  'crimson-castle': [108, 32, 89],
};
const sizes = new Map<string, Frame>(), details = new Map<string, Frame>();
for (const [id, [width, height, place]] of Object.entries(metrics)) {
  sizes.set(id, { width, height });
  if (place) details.set(id, { width: place, height: 18 });
}
const countries: Record<string, number[]> = {
  'chernobog': [98, 22],
  'victoria': [74, 22],
  'ursus': [69, 27],
  'bolivar': [76, 27],
  'siesta': [63, 22],
  'higashi': [80, 27],
  'sargon': [77, 27],
  'aegir': [61, 27],
  'minos': [71, 27],
  'kazimierz': [98, 27],
  'leithania': [92, 22],
  'laterano': [81, 22],
  'siracusa': [80, 22],
  'rhine-lab': [96, 27],
  'sami': [62, 27],
  'kjerag': [65, 22],
  'sui': [54, 27],
  'rim-billiton': [105, 27],
  'kazdel': [68, 22],
  'columbia': [94, 27],
  'iberia': [67, 27],
  'lungmen': [85, 22],
};
const pins = Object.entries(countries).map(([id, [width, height]]) => ({ ...countryLabel(id, true), width, height }));

test('captions cover all sites and keep their anchors regardless of tile arrival', () => {
  assert.deepEqual([...sizes.keys()].sort(), TERRA_SITES.map(s => s.key).sort());
  assert.deepEqual(Object.keys(CAPTION_ANCHORS).sort(), [...sizes.keys()].sort());
  assert.equal(sizes.size, 97);
  const plan = planCaptions(sizes, pins, details);
  assert.equal(plan.length, sizes.size);
  assert.deepEqual(plan, planCaptions(new Map([...sizes].reverse()), [...pins].reverse(), details));
  for (const id of ['lungmen', 'sui', 'iberia']) assert.ok(plan.find(s => s.id === id)!.min <= 2.3, id);
  assert.ok(plan.find(s => s.id === 'chernobog')!.min <= 2.8);
  assert.ok(plan.filter(s => s.place).length >= 70);
  assert.ok(plan.find(s => s.id === 'victoria')!.y > plan.find(s => s.id === 'glasgow-gym')!.y);
});

test('every centered model has a reachable portrait title at button zoom steps', () => {
  const plan = planCaptions(sizes, pins, details);
  for (const width of [320, 360, 390]) {
    for (const slot of plan) {
      const { focus } = TERRA_LANDMARKS[slot.id];
      const stops = Array.from({ length: 6 }, (_, i) => Math.min(6.75, (width - 30) / 108 * 1.25 ** i));
      assert.ok(stops.some(k => {
        const left = (slot.x - focus.x) * k + slot.dx, top = (slot.y - focus.y) * k + slot.dy;
        return k >= slot.min + .05 && left > 8 - width / 2 && left + slot.width < width / 2 - 8 &&
          top > -250 && top + slot.height < 250;
      }), slot.id + ' at ' + width);
    }
  }
});

test('captions and place names clear terrain, country labels and each other through zoom', () => {
  const plan = planCaptions(sizes, pins, details);
  for (let i = 170; i <= 1250; i += 5) {
    const k = i / 100;
    const occupied: Box[] = pins.map(p => ({
      left: p.x - p.width / 2 / k, top: p.y - p.height / 2 / k,
      right: p.x + p.width / 2 / k, bottom: p.y + p.height / 2 / k,
    }));
    function check(id: string, left: number, top: number, width: number, height: number) {
      const box = { left, top, right: left + width / k, bottom: top + height / k };
      assert.ok(!occupied.some(b => crossesBox(box, b)), id + ' at ' + k);
      const touched = TERRA_SITES.filter(site => coversModel(box, site));
      assert.deepEqual(touched.map(site => site.key), [], id + ' at ' + k);
      occupied.push(box);
    }
    for (const s of plan) {
      if (k < s.min) continue;
      const left = s.x + s.dx / k, top = s.y + s.dy / k;
      check(s.id, left, top, s.width, s.height);
      if (s.place && k >= s.place.min) {
        const x = left + (s.width - s.place.width) / 2 / k;
        const y = top + (s.place.above ? -1 - s.place.height : s.height + 1) / k;
        check(s.id + ' place', x, y, s.place.width, s.place.height);
      }
    }
  }
});
