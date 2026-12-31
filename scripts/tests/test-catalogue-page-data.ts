import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packAccountPage, restoreAccountPage } from '../../lib/account/accountPageData';
import { friendOperators } from '../../lib/account/friendCatalogue';
import { restorePageProps, unpackPageProps } from '../../lib/content/pageRows';
import { packFarmingPage, restoreFarmingPage } from '../../lib/farming/farmingPageData';
import { getOperatorIconPath, operatorPortraitFile, OPERATOR_PORTRAIT_PLACEHOLDER } from '../../lib/operators/operatorIcon';
import { getAllOperators } from '../../lib/operators/operators';
import { plannerOperators } from '../../lib/operators/operatorAvailability';
import type { GameAccountMap } from '../../lib/planner/gameAccount';
import { packOperatorPlanner, plannerBaseArt, restoreOperatorPlanner, type OperatorPlannerProps } from '../../lib/planner/operatorPlannerPage';
import type { FarmingEvent } from '../../lib/schedule/countdownWindows';

const json = <T>(value: T): T => JSON.parse(JSON.stringify(value));

test('Account and public profiles share a roster only when its entire map-derived catalogue matches', () => {
  const map: GameAccountMap = {
    version: 1,
    chars: {
      a: { name: 'Amiya', rarity: 5, modules: { mod2: 1, mod1: 0 } },
      b: { name: 'Beta', rarity: 4, modules: {} },
    },
    moduleTypes: { mod1: 'core-x' },
  };
  const operators = friendOperators(map, []);
  operators[0].className = 'Caster';
  const props = { skins: [], operators, __contentTables: { 'game-account-map': map }, __contentRelease: { release: 'same' } };
  const wire = packAccountPage(props);
  assert.ok('__operatorClasses' in wire && !('operators' in wire));
  assert.equal(wire.__contentTables, props.__contentTables);
  assert.deepEqual(restorePageProps({ restorePageProps: restoreAccountPage }, json(wire)), props);
  assert.equal(restoreAccountPage(props), props);
  const [first, second] = operators;
  for (const changed of [
    [second, first], [first], [{ ...first, icon: OPERATOR_PORTRAIT_PLACEHOLDER }, second],
    [{ ...first, modules: [...first.modules].reverse() }, second], [{ ...first, skills: 2 }, second],
    [{ ...first, futureField: true }, second],
  ]) {
    const other = { ...props, operators: changed };
    assert.equal(packAccountPage(other), other, 'a mismatched catalogue stays intact');
  }
  const legacy = { skins: [], __contentTables: props.__contentTables };
  assert.equal(packAccountPage(legacy), legacy);
  assert.equal(restoreAccountPage(legacy), legacy);
});

test('encoded operator icons and planner portraits preserve the complete published filename', () => {
  for (const op of [...getAllOperators(), { name: "  斬/β² #?:' ", rarity: null, portraitPending: false }]) {
    const [folder, file] = operatorPortraitFile(op).split('/');
    const icon = op.portraitPending ? OPERATOR_PORTRAIT_PLACEHOLDER : `/${folder}/${encodeURIComponent(file)}`;
    assert.equal(getOperatorIconPath(op), icon);
    assert.equal(plannerBaseArt(op), icon.replace('-star-icons/', '-star-skins/'));
  }
});

test('Operator Planner keeps custom and absent art, release markers, formula choices and aliases', () => {
  const operators: OperatorPlannerProps['operators'] = Array.from({ length: 30 }, (_, i) => {
    const op = { name: `Operator ${i}`, rarity: 5 };
    return { ...op, art: plannerBaseArt(op), aliases: [`Alias ${i}`], releasedAt: i * 10 };
  });
  operators[0].art = '/custom/%2F.webp';
  operators[1].art = OPERATOR_PORTRAIT_PLACEHOLDER;
  delete operators[2].art;
  operators[5].hasEliteArt = true;
  operators[6].hasEliteArt = false;
  operators[3].releasedAt = null;
  operators[3].isFuture = true;
  // A legacy override can use the usual folder even when the name cannot be URI-encoded.
  operators[4] = { name: '\ud800', rarity: 6, art: '/six-star-skins/legacy.webp' };
  const formulas = Object.fromEntries(operators.map(({ name }, i) => [name, {
    type: 'F_EVOLVE', room: 'WORKSHOP', count: 1, lmd: i, costs: [{ name, count: 3 }],
    alternatives: [{ lmd: i * 2, costs: [] }],
  }]));
  const props = { operators, now: 120, __contentTables: { 'base-formulas': formulas } };
  const wire = packOperatorPlanner(props);
  assert.ok('__baseArt' in wire && '__rowFields' in wire);
  const sent = json(wire);
  for (let i = 0; i < 2; i++) {
    const restored = restorePageProps({ restorePageProps: restoreOperatorPlanner }, sent);
    assert.deepEqual(restored, props);
    assert.deepEqual(plannerOperators(restored.operators, restored.now), plannerOperators(operators, props.now));
  }
  assert.deepEqual(sent, wire, 'decoding never edits the cached response');
  assert.equal(restoreOperatorPlanner(props), props);
  operators[0].art = '';
  assert.equal(packOperatorPlanner(props), props, 'a literal empty path cannot become a reference');
});

test('Farming keeps duplicate drops, exact exceptions, separate shop times and pre-window countdowns', () => {
  const drop = { event: 'Example', start: 10, end: 40, stageCode: 'EX-1' };
  const event: FarmingEvent = {
    event: drop.event, start: 10, end: 40, releaseTiming: 'confirmed', estimated: false,
    stages: [{ stageCode: 'EX-1', material: 'Salt' }],
  };
  const exceptions = [{ ...drop, event: 'Rerun' }, { ...drop, start: 9 }, { ...drop, end: 42 },
    { ...drop, stageCode: 'EX-2' }, { ...drop, extra: 'retain' }];
  const windows = {
    stageEvents: [event], materials: { Salt: [drop, ...exceptions, drop] },
    eventStore: [{ event: drop.event, start: 10, end: 90 }],
  };
  const props = { windows, now: 42 };
  const wire = packFarmingPage(props);
  assert.ok('__stageWindows' in wire && !('__rowFields' in wire));
  const indexed = unpackPageProps(wire.windows);
  assert.deepEqual(indexed.materials.Salt, [0, ...exceptions, 0]);
  const restored = restoreFarmingPage(json(wire));
  assert.deepEqual(restored, props);
  assert.notEqual(restored.windows?.materials.Salt[0], restored.windows?.materials.Salt.at(-1));
  const legacy = { now: 10, countdowns: { Salt: { status: 'now' as const, text: 'Current' } }, eventStoreCountdown: null };
  assert.equal(packFarmingPage(legacy), legacy);
  assert.equal(restoreFarmingPage(legacy), legacy);
});
