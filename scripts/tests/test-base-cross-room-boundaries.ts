import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateBase } from '../../lib/base/calculateBase';
import { buildSheetCase, sheetCases } from './helpers/baseCombinationCases';

const scenario = (id: string) => buildSheetCase(sheetCases.find(c => c.id === id)!).input;
const near = (actual: number, expected: number) => assert(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);

for (const ling of [12, 12.01]) for (const dusk of [12, 12.01]) {
  test(`complete base Worldly Plight: Ling ${ling}, Dusk ${dusk}, concurrent consumers`, () => {
    const input = scenario('Advanced:24');
    input.importedMorale = { Ling: ling, Dusk: dusk };
    input.assignments.prod1 = [{ operatorName: 'Jieyun', eliteLevel: 'Elite 2' }];
    const result = calculateBase(input);
    // Twenty resting workers + five non-dorm Sui + two extra Office slots.
    const wp = 20 + 25 + 20 + (ling > 12 ? 15 : 0) + (dusk <= 12 ? 15 : 0);
    near(result.resourcePools.worldlyPlight, wp);
    near(result.resourcePools.witchcraftCrystal, Math.floor(wp / 5));
    near(result.rooms.prod1.productivity!.yellow, Math.floor(wp / 5) * 0.02);
    const withoutJieyun = calculateBase({ ...input, assignments: { ...input.assignments, prod1: [] } });
    near(result.rooms.prod5.productivity!.yellow, withoutJieyun.rooms.prod5.productivity!.yellow);
    near(result.resourcePools.perceptionInformation, (ling <= 12 ? 10 : 0) + (dusk > 12 ? 10 : 0));
  });
}

for (const officeLevel of [1, 2, 3]) test(`shared PI conversions: Office ${officeLevel}, different dorm levels`, () => {
  const input = scenario('Advanced:3');
  input.facilities = input.facilities.map(f => f.id === 'office' ? { ...f, level: officeLevel } : f.id === 'dormitory1' ? { ...f, level: 2 } : f.id === 'dormitory2' ? { ...f, level: 4 } : f);
  // Swap Iris into another dorm without changing either dorm's occupancy.
  [input.assignments.dormitory1[2], input.assignments.dormitory2[0]] = [input.assignments.dormitory2[0], input.assignments.dormitory1[2]];
  const result = calculateBase(input);
  const pi = 20 + 20 + 10 + 2 + 4 + 10 * (officeLevel - 1);
  near(result.resourcePools.memoryFragments, 10 * (officeLevel - 1));
  near(result.resourcePools.measure, 2);
  near(result.resourcePools.dreamland, 4);
  near(result.resourcePools.perceptionInformation, pi);
  near(result.resourcePools.chainOfThought, pi);
  near(result.resourcePools.soundlessResonance, pi + 5);
  near(result.rooms.prod1.productivity!.yellow, pi * 0.01);
  near(result.rooms.prod5.productivity!.yellow, Math.floor((pi + 5) / 2) * 0.01);
});

for (const trainer of ['Ela', 'Doc', 'Iana', 'Fuze']) for (const eliteLevel of ['Base', 'Elite 1', 'Elite 2']) {
  test(`complete base ${trainer} ${eliteLevel}: correct R6 subgroup across rooms`, () => {
    const input = scenario('FAC:3');
    const defending = ['Ela', 'Doc', 'Frost', 'Tachanka'];
    const attacking = ['Iana', 'Fuze', 'Blitz', 'Ash'];
    const own = defending.includes(trainer) ? defending : attacking;
    const other = defending.includes(trainer) ? attacking : defending;
    input.assignments = {
      trainingRoom: [{ operatorName: trainer, eliteLevel }],
      dormitory1: own.filter(n => n !== trainer).map(operatorName => ({ operatorName, eliteLevel: 'Base', morale: 0 })),
      controlCenter: other.map(operatorName => ({ operatorName, eliteLevel: 'Base' })),
      prod1: [{ operatorName: 'Amiya', eliteLevel: 'Base' }],
    };
    near(calculateBase(input).rooms.trainingRoom.trainingSpeed!, 1.45);
    input.assignments.dormitory1 = [];
    near(calculateBase(input).rooms.trainingRoom.trainingSpeed!, 1.15);
  });
}

test('complete base awake imported morale reproduces the manual plan; exhausted plant and Office skills stop', () => {
  const input = scenario('FAC:3');
  input.assignments = {
    prod7: [{ operatorName: 'Greyy', eliteLevel: 'Base' }],
    office: [{ operatorName: 'Orchid', eliteLevel: 'Base' }],
  };
  const manual = calculateBase(input);
  const awake = calculateBase({ ...input, importedMorale: { Greyy: 24, Orchid: 24 } });
  near(manual.rooms.prod7.droneRate!, awake.rooms.prod7.droneRate!);
  near(manual.rooms.office.office!.speed, awake.rooms.office.office!.speed);
  const tired = calculateBase({ ...input, importedMorale: { Greyy: 0, Orchid: 0 } });
  near(tired.rooms.prod7.droneRate!, 0);
  near(tired.rooms.office.office!.speed, 0);
});

test("Control Center morale uses 1.00/hr grey base without room-occupancy discount (Kirin R Yato + Alters + Wiš'adel)", () => {
  const input = scenario('FAC:3');
  const factoryWorkers = ['Yato', 'Noir Corne', 'Rangers'].map(operatorName => ({ operatorName, eliteLevel: 'Base' as const }));
  const ccWithoutCE = ['Kirin R Yato', 'Kroos the Keen Glint', 'Rathalos S Noir Corne', 'Lava the Purgatory', "Wiš'adel"];
  input.assignments = {
    controlCenter: ccWithoutCE.map(operatorName => ({ operatorName, eliteLevel: 'Elite 2' })),
    prod1: factoryWorkers,
  };
  const withoutCE = calculateBase(input);
  const cc = withoutCE.rooms.controlCenter;
  near(cc.morale.grey, 1);
  near(cc.perOperatorMorale!['Kirin R Yato'], 0.75);
  near(cc.deadTime!, 32);
  for (const op of ['Kroos the Keen Glint', 'Rathalos S Noir Corne', 'Lava the Purgatory', "Wiš'adel"]) {
    near(cc.perOperatorMorale![op], 0.25);
  }
  // Banner of Babel (+0.1 without Civilight Eterna) applies to other buildings (Factory: 0.90 - 0.25 - 0.10 = 0.55).
  near(withoutCE.rooms.prod1.combinedMoraleRate, 0.55);

  // Swapping Civilight Eterna in boosts Banner of Babel to +0.2 in other buildings, never in Control Center itself.
  const ccWithCE = ['Kirin R Yato', 'Kroos the Keen Glint', 'Civilight Eterna', 'Lava the Purgatory', "Wiš'adel"];
  const withCE = calculateBase({
    ...input,
    assignments: {
      controlCenter: ccWithCE.map(operatorName => ({ operatorName, eliteLevel: 'Elite 2' })),
      prod1: factoryWorkers,
    },
  });
  near(withCE.rooms.controlCenter.morale.grey, 1);
  // 4 Alternate Operators (Civilight Eterna is not an alter) -> Kroos +0.20, Lava +0.20, CC base +0.25 = -0.65 -> 0.35/hr; Yato +0.50 = 0.85/hr.
  near(withCE.rooms.controlCenter.perOperatorMorale!['Kirin R Yato'], 0.85);
  near(withCE.rooms.controlCenter.deadTime!, 24 / 0.85);
  for (const op of ['Kroos the Keen Glint', 'Civilight Eterna', 'Lava the Purgatory', "Wiš'adel"]) {
    near(withCE.rooms.controlCenter.perOperatorMorale![op], 0.35);
  }
  // Factory: 0.90 - 0.25 (CC base) - 0.20 (Banner of Babel + CE) = 0.45/hr.
  near(withCE.rooms.prod1.combinedMoraleRate, 0.45);
});

test('Control Center headcount scaling vs regular multi-slot room occupancy discount', () => {
  const input = scenario('FAC:3');
  input.assignments = {
    controlCenter: [{ operatorName: 'Yato', eliteLevel: 'Base' }],
  };
  const oneCC = calculateBase(input);
  near(oneCC.rooms.controlCenter.morale.grey, 1);
  near(oneCC.rooms.controlCenter.combinedMoraleRate, 0.95);

  input.assignments = {
    controlCenter: ['Yato', 'Noir Corne', 'Rangers', 'Durin', '12F'].map(operatorName => ({ operatorName, eliteLevel: 'Base' })),
    prod1: ['Fang', 'Vanilla', 'Plume'].map(operatorName => ({ operatorName, eliteLevel: 'Base' })),
    receptionRoom: ['Melantha', 'Cardigan'].map(operatorName => ({ operatorName, eliteLevel: 'Base' })),
  };
  const fiveCC = calculateBase(input);
  near(fiveCC.rooms.controlCenter.morale.grey, 1);
  near(fiveCC.rooms.controlCenter.combinedMoraleRate, 0.75);
  near(fiveCC.rooms.controlCenter.deadTime!, 32);
  // Regular multi-slot rooms keep their -0.05*(N-1) occupancy discount plus CC base relief (-0.25).
  near(fiveCC.rooms.prod1.morale.grey, 0.9);
  near(fiveCC.rooms.prod1.combinedMoraleRate, 0.65);
  near(fiveCC.rooms.receptionRoom.morale.grey, 0.95);
  near(fiveCC.rooms.receptionRoom.combinedMoraleRate, 0.7);

  // 3 Alternate Operator skills (+0.75) + 5 CC operators (-0.25) = 0.00/hr drain (infinite).
  input.assignments = {
    controlCenter: ['Kroos the Keen Glint', 'Lava the Purgatory', 'Hibiscus the Purifier', 'Rathalos S Noir Corne', "Ch'en the Holungday"].map(
      operatorName => ({ operatorName, eliteLevel: 'Elite 2' })
    ),
  };
  const zeroDrain = calculateBase(input);
  near(zeroDrain.rooms.controlCenter.combinedMoraleRate, 0);
  assert.equal(zeroDrain.rooms.controlCenter.deadTime, null);
});
