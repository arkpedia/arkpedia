import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { expeditionPlayback } from '../../lib/is-planner/playback';
import { initialOperation, stageDestination } from '../../lib/is-planner/session';
import { defaultRunState, runBuffs } from '../../lib/is-planner/runs';
import type { RunData } from '../../lib/is-planner/runTypes';
import { buildSchedule } from '../../lib/stages/stagePlayback';
import type { Contract } from '../../lib/ccb/types';
import { compareVariants, enemyStats, entryNumber, hasEmergency, minDifficulty, stagesForFloor } from '../../lib/is-planner/stages';
import type { StageBook, Variant } from '../../lib/is-planner/stageTypes';

const close = (value: number | null, expected: number) =>
  assert.ok(value != null && Math.abs(value - expected) < 1e-8, String(value) + ' vs ' + expected);

function sample(season: number, level: number, hpPerFloor: number, atkPerFloor = hpPerFloor) {
  const variant: Variant = {
    slug: 'sample', label: 'Sample',
    enemies: ['Normal', 'Elite', 'Boss'].map(rank => ({
      id: rank, name: rank, rank, count: 1, level: 0,
      base: { hp: 1000, atk: 100, def: 100, res: 10, move_speed: 1, attack_interval: 2, aspd: 100,
        weight: 3, physicalTaken: 100, artsTaken: 100 },
    })),
  };
  const stage = { id: 'sample', name: 'Sample', floors: ['1'], variants: [variant], kind: 'Operation' };
  const book = { season, stages: [stage], floors: ['1'],
    difficulties: [{ level, hpPerFloor, atkPerFloor, name: 'Sample', effects: [] }] };
  return (floor: number, opening = false, contracts: Contract[] = []) =>
    enemyStats(book, stage, variant, level, floor, false, contracts, opening).enemies.map(e => e.modified);
}

test('Surging Waves compounds strength from F1 and layers elite and boss effects separately', () => {
  const waves = sample(3, 18, 30, 20);
  const [normal, elite, boss] = waves(3);
  close(normal.hp, 1000 * 1.3 ** 3);
  close(normal.atk, 100 * 1.2 ** 3);
  close(elite.hp, normal.hp! * 1.2 ** 2);
  close(boss.atk, normal.atk! * 1.15 * 1.2);
  close(boss.def, 138);
  close(boss.res, 30);
  close(elite.attack_interval, 2 / 1.15);
  const opening = waves(3, true);
  close(opening[2].atk, boss.atk! * 1.3);
  close(opening[0].physicalTaken, 100);
  close(opening[1].artsTaken, 50);
});

test('Braving Nature sums additive grade bonuses, then scopes run effects to eligible ranks', () => {
  const effect: Contract = {
    id: 'sample', name: 'Sample', group: 'IS', runeId: 'sample', x: 0, y: 0, score: 0,
    adjacent: [], exclusion: null, description: '',
    effects: [{ key: 'enemy_attribute_mul', selector: { enemyRanks: ['NORMAL', 'ELITE'] },
      blackboard: [{ key: 'atk', value: 0.8 }] }],
  };
  const [normal, elite, boss] = sample(4, 15, 16)(1, false, [effect]);
  close(normal.hp, 1000 * 1.16 * 1.2);
  close(normal.atk, 100 * 1.16 * 1.25 * .8);
  close(elite.atk, 100 * 1.16 * 1.35 * .8);
  close(boss.atk, 100 * 1.16 * 1.25);
  close(boss.artsTaken, 85);
});

test('low grade reductions and Sui boss damage replacement', () => {
  close(sample(5, 1, 0)(1)[0].hp, 850);
  close(sample(6, 0, 0)(1)[0].atk, 80);
  const [normal, , boss] = sample(6, 18, 25)(2);
  close(normal.hp, 1000 * 1.25 ** 2 * 1.4);
  close(boss.hp, normal.hp! * 1.2);
  close(boss.atk, 100 * 1.25 ** 2 * 1.2 ** 2);
  close(normal.artsTaken, 90);
  close(boss.artsTaken, 80);
});

const file = (n: number) => 'data/is-planner/stages-' + n + '.json';
const read = (n: number): StageBook => JSON.parse(readFileSync(file(n), 'utf8'));
// The app repository is code-only. Exercise the real tables whenever data is hydrated.
const archive = existsSync(file(2)) ? test : test.skip;

archive('every stage link resolves to its own eligible operation and variant in the global season', () => {
  for (let season = 2; season <= 6; season++) {
    const book = read(season);
    const start = { difficulty: 0, floor: '1', depth: 1, selected: '', operation: initialOperation };
    for (const stage of book.stages) {
      for (const variant of stage.variants) {
        const target = stageDestination(book, variant.slug, start);
        assert.ok(target, variant.slug);
        assert.equal(target.selected, stage.id);
        assert.equal(stage.variants[target.operation.index], variant);
        assert.ok(stagesForFloor(book, target.floor, target.depth, target.difficulty).includes(stage), variant.slug);
      }
    }
  }
});

test('enemy artifacts stack additive penalties separately from flat weight changes and rank-specific multipliers', () => {
  const artifact: Contract = {
    id: 'gravity', runeId: 'gravity', name: 'Gravity', group: 'IS', x: 0, y: 0, score: 0,
    adjacent: [], exclusion: null, description: '',
    effects: [
      { key: 'enemy_weight_add', selector: {}, blackboard: [{ key: 'value', value: -2 }] },
      { key: 'enemy_attribute_additive_mul', selector: {}, blackboard: [{ key: 'max_hp', value: -.1 }] },
      { key: 'enemy_attribute_additive_mul', selector: {}, blackboard: [{ key: 'max_hp', value: -.15 }] },
      { key: 'enemy_attribute_mul', selector: { enemyRanks: ['BOSS'] }, blackboard: [{ key: 'max_hp', value: 1.2 }] },
    ],
  };
  const stage = sample(6, 2, 0);
  const [normal, , boss] = stage(1, false, [artifact]);
  close(normal.hp, 750);
  close(boss.hp, 900);
  close(normal.weight, 1);
  close(boss.weight, 1);
  close(stage(1)[0].weight, 3);
});

archive('Hook, Line, and Sinker reports one enemy, with separate strength, grade and Emergency factors', () => {
  const book = read(6);
  const stage = book.stages.find(s => s.id === 'ro5_n_3_1')!;
  for (const variant of stage.variants) {
    const report = (hard: boolean, source = variant) => enemyStats(book, stage, source, 5, 3, hard);
    const normal = report(false);
    const performer = normal.enemies.find(row => row.name === 'Professional Performer')!;
    assert.equal(performer.count, 16);
    assert.equal(performer.base.hp, 4500);
    close(performer.modified.hp, 6685.6104);
    close(performer.modified.atk, 371.4228);
    close(performer.modified.physicalTaken, 90);
    close(performer.modified.artsTaken, 90);
    assert.match(performer.factors.join(' '), /2%.*3 floors.*Guided Tour 4.*HP \+40%.*Guided Tour 5.*10%/);
    assert.ok(normal.applied.includes('Guided Tour 4 · HP +40%'));
    const single = report(false, { ...variant, enemies: [{ ...performer, count: 1 }] });
    assert.deepEqual(single.enemies[0].modified, performer.modified);
    const gopnik = normal.enemies.filter(row => row.name === 'Gopnik');
    assert.deepEqual(gopnik.map(row => row.condition), ['Coin effect', 'Random draw']);
    for (const row of gopnik) {
      assert.equal(row.level, 1);
      assert.equal(row.base.hp, 70000);
      close(row.modified.hp, 103998.384);
    }
    const sui = normal.enemies.find(row => row.name.includes('Body of Sui'))!;
    assert.equal(sui.base.hp, 240000);
    close(sui.modified.hp, 356565.888);
    const emergency = report(true).enemies.find(row => row.id === performer.id)!;
    close(emergency.modified.hp, 6685.6104 * 1.2);
    close(emergency.modified.atk, 371.4228 * 1.2);
    close(emergency.modified.def, 180);
    close(emergency.modified.move_speed, 2.25);
    assert.ok(emergency.factors.some(line => line.includes('Emergency')));
    assert.deepEqual(report(false), normal);
  }
});

archive('real enemy artifacts apply to one unit and leave conditional Weightless changes out of steady stats', () => {
  for (const season of [2, 3, 4, 5, 6]) {
    const data: RunData = JSON.parse(readFileSync('data/is-planner/runs-' + season + '.json', 'utf8'));
    const name = season < 4 ? "Angelina's Inspiration" : season === 4 ? 'Cloud-Moving Totem' : 'Gravity Defying Machine';
    const artifact = data.artifacts.find(a => a.name === name)!;
    const state = { ...defaultRunState(data), artifacts: [artifact.id] };
    const buffs = runBuffs(data, state, 0);
    const book = read(season);
    const stage = book.stages.find(s => s.variants[0].enemies.some(row =>
      (row.base.weight ?? 0) > 2 && (row.base.move_speed ?? 0) > 0 && !row.form && !row.gate))!;
    const rows = enemyStats(book, stage, stage.variants[0], 0, 1, false, buffs.contracts).enemies;
    const baseline = enemyStats(book, stage, stage.variants[0], 0, 1, false).enemies;
    const index = baseline.findIndex(row => (row.base.weight ?? 0) > 2 && (row.base.move_speed ?? 0) > 0);
    const row = rows[index];
    const before = baseline[index].modified;
    assert.ok(row.factors.some(line => line.includes(name)), name);
    close(row.modified.weight, before.weight! - (season < 4 ? 1 : season === 4 ? 0 : 2));
    close(row.modified.move_speed, before.move_speed! * (season <= 4 ? .85 : 1));
    if (season === 4) assert.ok(buffs.enemyConditions.some(line => line.includes('Weightless')));
  }
});

archive('IS6 combines known artifact, coin and stage modifiers without clamping negative weight', () => {
  const book = read(6);
  const data: RunData = JSON.parse(readFileSync('data/is-planner/runs-6.json', 'utf8'));
  const artifactNames = ['Gravity Defying Machine', "'Avenger'", "'Brilliant Lament'", "Great Banshee's Veil"];
  const artifacts = artifactNames.map(name => data.artifacts.find(a => a.name === name)!.id);
  const coins = data.mechanics.find(control => control.id === 'tongbao')!.options;
  const tongbao = ['Lone Aegis', "Fate's Decree"].map(name => coins.find(coin => coin.name === name)!.id);
  const { contracts } = runBuffs(data, { ...defaultRunState(data), artifacts, choices: { tongbao } }, 5);
  const stage = book.stages.find(s => s.id === 'ro5_n_3_1')!;
  const row = enemyStats(book, stage, stage.variants[0], 5, 3, false, contracts)
    .enemies.find(e => e.name === 'Professional Performer')!;
  close(row.base.weight, 1);
  close(row.modified.weight, -3);
  close(row.modified.physicalTaken, 90 * 1.35);
  close(row.modified.artsTaken, 90 * (1 + .4 + .1));
  const muted = book.stages.find(s => s.id === 'ro5_n_5_4')!;
  for (const variant of muted.variants) for (const hard of [false, true]) {
    const report = enemyStats(book, muted, variant, 5, 5, hard, contracts);
    for (const enemy of report.enemies) {
      if (enemy.base.weight == null) assert.equal(enemy.modified.weight, null);
      else close(enemy.modified.weight, enemy.base.weight - 4 + Number(hard));
    }
  }
});

archive('Revenge of the Toys supports the linked Emergency Op in both variants', () => {
  const book = read(5);
  const stage = book.stages.find(s => s.id === 'ro4_t_8')!;
  for (const variant of stage.variants) {
    assert.ok(hasEmergency(variant));
    const normal = enemyStats(book, stage, variant, 3, 1, false);
    const emergency = enemyStats(book, stage, variant, 3, 1, true);
    for (const enemy of emergency.enemies) {
      const original = normal.enemies.find(row => row.id === enemy.id)!;
      close(enemy.modified.hp, original.modified.hp! * 1.8);
    }
  }
});

archive('Spike of Lament adds Facing Souls 3 and 4 HP bonuses before floor and Emergency scaling', () => {
  const book = read(5);
  const stage = book.stages.find(s => s.id === 'ro4_n_4_10')!;
  const spike = (level: number, hard = false) => enemyStats(book, stage, stage.variants[0], level, 4, hard)
    .enemies.find(row => row.id === 'enemy_2073_skzrck')!;
  assert.equal(spike(3).name, 'Spike of Lament');
  assert.equal(spike(3).rank, 'Elite');
  close(spike(3).base.hp, 50000);
  close(spike(3).modified.hp, 60000);
  close(spike(4).modified.hp, 70000);
  assert.match(spike(4).factors.join(' '), /Facing Souls 3.*20%.*Facing Souls 4.*20%.*HP \+40%/);
  close(spike(5, true).modified.hp, 70000 * 1.01 ** 4 * 1.3);
  const regular = book.stages.find(s => s.id === 'ro4_n_5_8')!;
  const mark = enemyStats(book, regular, regular.variants[0], 3, 5, false).enemies
    .find(row => row.id === 'enemy_2086_skzdwx')!;
  assert.equal(mark.modified.hp, mark.base.hp);
});

archive('Halo changes the speed and factor list of Sarkaz enemies only', () => {
  const book = read(5);
  const data: RunData = JSON.parse(readFileSync('data/is-planner/runs-5.json', 'utf8'));
  const halo = data.artifacts.find(item => item.name === 'Halo')!;
  const { contracts } = runBuffs(data, { ...defaultRunState(data), artifacts: [halo.id] });
  const stage = book.stages.find(s => s.id === 'ro4_n_1_1')!;
  const rows = enemyStats(book, stage, stage.variants[0], 0, 1, false, contracts).enemies;
  const sarkaz = rows.find(row => row.name === 'Sarkaz Swordsman')!;
  const hound = rows.find(row => row.name === 'Hound')!;
  close(sarkaz.modified.move_speed, .7);
  close(hound.modified.move_speed, 1.9);
  assert.ok(sarkaz.factors.some(line => line.includes('Halo') && !line.includes('enemy_')));
  assert.ok(hound.factors.every(line => !line.includes('Halo')));
});

archive('every archived variant has an independent roster and map, and all difficulty previews stay finite', () => {
  const slugs = new Set<string>();
  for (const season of [2, 3, 4, 5, 6]) {
    const book = read(season);
    assert.equal(book.season, season);
    for (const stage of book.stages) for (const variant of stage.variants) {
      assert.ok(variant.render, variant.slug);
      assert.ok(!slugs.has(variant.slug), variant.slug);
      slugs.add(variant.slug);
      for (const { level } of book.difficulties) for (const hard of hasEmergency(variant) ? [false, true] : [false]) {
        const rows = enemyStats(book, stage, variant, level, Number(stage.floors[0]) || 1, hard).enemies;
        assert.ok(rows.length, variant.slug);
        for (const row of rows) {
          assert.ok(row.count > 0 && Object.values(row.modified).every(n => n == null || Number.isFinite(n)), variant.slug);
        }
      }
    }
  }
  assert.ok(slugs.size >= 525);
});

archive('Whack-A-Mus distinguishes random and coin spawns, Emergency and grade reinforcements', () => {
  const book = read(6);
  const stage = book.stages.find(s => s.id === 'ro5_n_1_1')!;
  const rows = (hard: boolean) => enemyStats(book, stage, stage.variants[0], 0, 1, hard).enemies;
  assert.equal(rows(false).filter(e => e.name === 'Duck Lord' && e.condition).length, 2);
  assert.ok(rows(false).find(e => e.name.includes('Body of Sui'))?.condition);
  assert.equal(rows(false).find(e => e.name === 'Fieldmus Bruiser')?.count, 2);
  assert.equal(rows(true).find(e => e.name === 'Fieldmus Bruiser')?.count, 4);
  close(rows(true).find(e => e.name === 'Fieldmus')!.modified.hp, 1700 * .8 * 1.2);
  const scramble = book.stages.find(s => s.id === 'ro5_n_4_1')!;
  const count = (d: number) => enemyStats(book, scramble, scramble.variants[2], d, 4, false)
    .enemies.filter(e => !e.condition).reduce((total, e) => total + e.count, 0);
  assert.ok(count(18) > count(17));
});

archive('Phantom final fight gains Lost Colossus at D12 without an Emergency toggle', () => {
  const book = read(2);
  const stage = book.stages.find(s => s.id === 'ro1_b_6')!;
  const variant = stage.variants[0];
  assert.ok(!variant.emergency && !variant.emergencyRender);
  const rows = (d: number) => enemyStats(book, stage, variant, d, 5, false).enemies;
  assert.ok(!rows(11).some(e => e.name === 'Lost Colossus'));
  const extra = rows(12).find(e => e.name === 'Lost Colossus')!;
  close(extra.modified.hp, extra.base.hp! * 1.2 * 1.15);
});

archive('special pools respect depth and alternate Dreadful Foes unlock on Braving Nature 12', () => {
  const book = read(4);
  const hidden = (d: number) => stagesForFloor(book, '5', 5, d).some(s => s.id === 'ro3_b_4_b');
  assert.equal(hidden(11), false);
  assert.equal(hidden(12), true);
  const floors = (book: StageBook, name: string, depth: number) => new Set(stagesForFloor(book, name, depth, 0)
    .filter(s => s.kind === 'Operation').map(s => s.floors[0]));
  assert.deepEqual(floors(book, 'Bosky', 3), new Set(['3']));
  assert.deepEqual(floors(read(5), 'Fragment', 3), new Set(['3', '4']));
  assert.deepEqual(floors(read(3), 'Indigo Cradle', 3), new Set(['5', '6']));
});

test('comparison preserves trigger identity, changed counts and Emergency forms', () => {
  const base = { hp: 100, atk: 100, def: 10, res: 0, move_speed: 1, attack_interval: 1,
    aspd: 100, weight: 1, physicalTaken: 100, artsTaken: 100 };
  const entry = { id: 'duck', name: 'Duck', rank: 'Elite', level: 0, count: 1, base };
  const original: Variant = { slug: 'a', label: 'Original', emergency: 'More ducks',
    enemies: [entry, { ...entry, condition: 'Random draw' }, { ...entry, gate: 'copper_r' }] };
  const other: Variant = { ...original, slug: 'b', label: 'Variant 2', enemies: [
    { ...entry, form: 'normal' }, { ...entry, form: 'emergency', count: 4 }, { ...entry, gate: 'copper_r' },
  ] };
  const stage = { id: 'a', name: 'Test', kind: 'Operation', floors: ['1'], variants: [original, other] };
  const changes = (hard: boolean) => compareVariants(stage, 6, 0, hard)[0].changes
    .map(({ enemy, before, after }) => [enemy.condition, before, after]);
  assert.deepEqual(changes(false), [['Random draw', 1, 0]]);
  assert.deepEqual(changes(true), [[undefined, 1, 4], ['Random draw', 1, 0]]);
  assert.ok(hasEmergency(other));
  assert.equal(entry.count, 1);
});

archive('variant differences include possible enemies and unlock only the active difficulty gates', () => {
  const book = read(6);
  const find = (name: string) => book.stages.find(stage => stage.name === name)!;
  const changes = (name: string, d = 0) => compareVariants(find(name), 6, d, false);
  const duck = changes('Whack-A-Mus')[0].changes;
  assert.equal(duck.length, 1);
  assert.equal(duck[0].enemy.name, "Little Ba'jie");
  assert.equal(duck[0].enemy.condition, 'Random draw');
  assert.deepEqual(changes('The Suppression of Sui')[0].changes, []);
  assert.equal(changes('Stasis').length, 4);
  assert.ok(changes('Stasis')[3].changes.length > 40);
  assert.ok(changes('Stasis')[3].changes.some(({ before, after }) => before === 6 && after === 12));
  const duel = find('Bout by the Dusk River');
  assert.ok(enemyStats(book, duel, duel.variants[0], 0, 1, false).enemies.every(e => e.condition));
  const liang = changes('Stasis')[0].changes.filter(({ enemy }) => enemy.name === 'Liang');
  assert.deepEqual(liang.map(({ enemy }) => entryNumber(find('Stasis'), enemy)), [1, 2]);
  const stage = find('Shanhaizhong Scramble');
  assert.equal(enemyStats(book, stage, stage.variants[2], 17, 4, false).upcoming, 18);
  assert.equal(enemyStats(book, stage, stage.variants[2], 18, 4, false).upcoming, undefined);
  const scramble = (d: number) => changes('Shanhaizhong Scramble', d)[1].changes;
  assert.ok(scramble(17).every(({ enemy }) => enemy.condition));
  assert.ok(scramble(18).some(({ enemy }) => !enemy.condition && enemy.reinforcement?.level === 18));
  const gated = read(4).stages.find(stage => stage.id === 'ro3_b_4_b')!;
  assert.equal(minDifficulty(gated), 12);
  assert.equal(minDifficulty(duel), undefined);
});

archive('every generated IS timeline plays exactly the guaranteed enemy IDs under each run configuration', t => {
  // The pre-build suite has source books only. Repeat this check after generate:public.
  const first = read(2).stages[0].variants[0].slug;
  if (!existsSync('public/stage-detail/' + first + '.json')) return t.skip('Stage detail files have not been built');
  for (const season of [2, 3, 4, 5, 6]) {
    const book = read(season);
    for (const stage of book.stages) for (const variant of stage.variants) {
      const detail = JSON.parse(readFileSync('public/stage-detail/' + variant.slug + '.json', 'utf8'));
      for (const { level } of book.difficulties) for (const hard of hasEmergency(variant) ? [false, true] : [false]) {
        const rows = enemyStats(book, stage, variant, level, Number(stage.floors[0]) || 1, hard).enemies;
        const { data, timed, total } = expeditionPlayback(detail, variant, rows, hard);
        const forecast = buildSchedule(data.geometry, {}, data.playbackPaths);
        const message = [variant.slug, level, hard].join(' ');
        assert.equal(timed, total, message);
        assert.deepEqual(forecast?.spawns.map(s => s.enemyId).sort(),
          rows.flatMap(row => row.condition ? [] : Array(row.count).fill(row.id)).sort(), message);
      }
    }
  }
});
