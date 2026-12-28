import assert from 'node:assert/strict';
import test from 'node:test';
import type { Floor2Layout } from '../../lib/is-planner/floorRoute';
import { readFloorNumber, readFloorMap, readFloorObservation, type Frame } from '../../lib/is-planner/mapCapture';
import { surveyView, type RoadSurvey } from '../../lib/is-planner/visionRoads';
import { readEnergy } from '../../lib/is-planner/visionEnergy';
import { readNode } from '../../lib/is-planner/visionNodes';
import { signatures, bossSignatures } from '../../lib/is-planner/visionSignatures';

function blank(): Frame {
  return { width: 1080, height: 540, data: new Uint8ClampedArray(1080 * 540 * 4) };
}

function rect(frame: Frame, x: number, y: number, w: number, h: number, rgb = 0xffffff) {
  for (let row = y; row < y + h; row++) for (let col = x; col < x + w; col++) {
    frame.data.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], (row * frame.width + col) * 4);
  }
}

function paint(frame: Frame, source: string, x: number, y: number, block = 5) {
  const edge = (n: number) => Math.ceil((n - 4.5) * block);
  for (let i = 0; i < 81; i++) {
    const rgb = parseInt(source.slice(3 * i, 3 * i + 3).replace(/./g, digit => digit + digit), 16);
    const col = i % 9, row = Math.floor(i / 9);
    rect(frame, x + edge(col), y + edge(row), edge(col + 1) - edge(col), edge(row + 1) - edge(row), rgb);
  }
}

test('Floor 3 layout 7 D2 distinguishes a compact Obscure Trader from a portal at both PC zoom levels', () => {
  for (const pitch of [75.5, 130]) {
    for (const [kind, scale] of [['SCRAP_SHOP', .65], ['PORTAL', .90]] as const) {
      const frame = blank();
      paint(frame, signatures[kind], 480, 335, pitch * scale / 20);
      assert.equal(readNode(frame, 480, 335, pitch), kind);
      assert.equal(readNode(frame, 482, 333, pitch), kind);
    }
  }
});

test('visible icons match despite small alignment errors, hidden icons do not reveal nodes', () => {
  const frame = blank();
  for (const [kind, signature] of Object.entries(signatures)) {
    paint(frame, signature, 340, 300);
    assert.equal(readNode(frame, 343, 298, 100), kind.startsWith('HIDE_') ? undefined : kind, kind);
  }
  assert.equal(readNode(blank(), 340, 300, 100), undefined);
});

const layout: Floor2Layout = { id: 1, nodes: [0, 1, 5, 6, 16, 17], start: 0, exits: [17], edges: [] };

function board(current: number, exit = true) {
  const frame = blank();
  const x = 340 + current % 5 * 100, y = 400 - Math.floor(current / 5) * 100;
  rect(frame, x - 24, y - 3, 8, 12);
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
    for (let d = 20; d <= 36; d++) rect(frame, x + dx * d - 1, y + dy * d, 2, 1);
  }
  if (exit) rect(frame, 531, 91, 18, 18, 0x80a030);
  paint(frame, signatures.EXPEDITION, 340, 300);
  paint(frame, signatures.HIDE_BATTLE, 440, 300);
  return frame;
}

test('only the locked layout follows a move, and no marker or exit means no update', () => {
  assert.equal(readFloorMap(board(0), [layout]), layout);
  assert.equal(readFloorMap(board(1), [layout]), undefined);
  const next = readFloorObservation(board(1), [layout], layout);
  assert.equal(next?.current, 1);
  assert.deepEqual(next?.nodes, { 5: 'EXPEDITION' });
  assert.equal(next?.energy, undefined);
  assert.equal(readFloorObservation(board(1, false), [layout], layout), undefined);
  assert.equal(readFloorObservation(blank(), [layout], layout), undefined);
  assert.equal(readFloorMap(board(0), [layout, { ...layout, id: 2 }]), undefined);
});

// Synthetic strokes with slight differences from the OCR mask.
const glyphs = [
  '..###.. .#...#. ##...## #.....# #.....# #.....# #.....# #.....# #.....# .#...#. ..###..',
  '..## ..## .### ..## ..## ..## ..## ..## ..## ..## ####',
  '.#####. ##...## ......# .....## ....##. ....##. ...##.. ..##... .##.... ##..... #######',
  '.#####. ##...## ......# .....## ....##. ..###.. .....## ......# .....## ##...## .#####.',
  '....##. ...###. ..####. ..#.##. .#..##. .#..##. #...##. ####### ....##. ....##. ...####',
  '.###### .#..... .#..... .#..... .#####. .....## ......# ......# ......# ##...## .#####.',
  '..####. .#...#. ##..... #..##.. #.####. ###..## #....## #.....# ##...## .#...#. .#####.',
  '####### .....#. .....#. ....##. ....#.. ...##.. ...#... ..##... ..##... ..##... ..##...',
  '..###.. .#...#. .##..#. .##.##. ..###.. ##..##. #....## #.....# #.....# ##...## .#####.',
  '..###.. .#...#. ##...## #....## #....## ##...## .##.### ..##.## .....## ....##. .####..',
];

test('Energy counter reads zero, single and multiple digits, rejecting unrelated blobs', () => {
  for (const energy of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 23]) {
    const frame = blank();
    String(energy).split('').forEach((digit, i) => {
      glyphs[Number(digit)].split(' ').forEach((row, y) => {
        row.split('').forEach((ink, x) => {
          if (ink === '#') rect(frame, 932 + i * 16 + x * 2, 90 + y * 2, 2, 2);
        });
      });
    });
    assert.equal(readEnergy(frame), energy, String(energy));
  }
  const pc = blank();
  '####### .....#. ....##. ...#... ..####. .....## ......# ......# #.....# .#...#. ..###..'.split(' ').forEach((row, y) => {
    row.split('').forEach((ink, x) => {
      if (ink === '#') rect(pc, 860 + x * 2, 82 + y * 2, 2, 2);
    });
  });
  assert.equal(readEnergy(pc), 3);
  const curve = blank();
  '.#####. .#..##. ...##.. ...##.. ..####. .....## ......# #.....# #.....# #...##. .####..'.split(' ').forEach((row, y) => {
    row.split('').forEach((ink, x) => {
      if (ink === '#') rect(curve, 861 + x * 2, 81 + y * 2, 2, 2);
    });
  });
  assert.equal(readEnergy(curve), 3);
  const five = blank();
  '..####. ..#.... ..#.... ..###.. .#...## ......# ......# .....## .....#. #...#.. .###...'.split(' ').forEach((row, y) => {
    row.split('').forEach((ink, x) => {
      if (ink === '#') rect(five, 860 + x * 2, 82 + y * 2, 2, 2);
    });
  });
  assert.equal(readEnergy(five), 5);
  const noise = blank();
  rect(noise, 940, 90, 16, 26);
  assert.equal(readEnergy(noise), undefined);
});

// Scale the board independently of the frame. Any area outside the window
// is unavailable to the recognizer and stays black in these generated cases.
function view(source: Frame, scale: number, x: number, y: number): Frame {
  const frame = blank();
  const input = new Uint32Array(source.data.buffer);
  const output = new Uint32Array(frame.data.buffer);
  for (let v = 0; v < frame.height; v++) {
    const row = Math.round(400 + (v - y) / scale);
    if (row < 0 || row >= source.height) continue;
    for (let u = 0; u < frame.width; u++) {
      const col = Math.round(340 + (u - x) / scale);
      if (col >= 0 && col < source.width) output[v * frame.width + u] = input[row * source.width + col];
    }
  }
  return frame;
}

test('follow a previously identified tile through zoom and pan even as the exit leaves view', () => {
  const source = board(0);
  paint(source, signatures.BATTLE_NORMAL, 440, 300);
  let last = readFloorObservation(source, [layout]);
  assert.ok(last);
  for (const [scale, x] of [[1.25, 295], [1.5, 240], [1.75, 220], [2, 324]]) {
    const next = readFloorObservation(view(source, scale, x, 400), [layout], layout, last);
    assert.equal(next?.current, 0, String(scale));
    assert.equal(next?.nodes[5], 'EXPEDITION');
    last = next;
  }
});

test('a single PC zoom toggle can recenter the same marker by a full cell with distinct landmarks', () => {
  const source = board(0, false);
  paint(source, signatures.DUEL, 440, 300);
  paint(source, signatures.INCIDENT, 440, 400);
  const first = readFloorObservation(source, [layout], layout, 0)!;
  const zoom = view(source, 1.72, 530, 285);
  const next = readFloorObservation(zoom, [layout], layout, first);
  assert.equal(next?.current, 0);
  assert.equal(next?.roads, undefined);
  assert.equal(readFloorObservation(source, [layout], layout, next)?.current, 0);
  // Just one landmark is insufficient after the camera jumps.
  const sparse = { ...first, nodes: { 5: 'EXPEDITION' } };
  assert.equal(readFloorObservation(zoom, [layout], layout, sparse), undefined);
});

test('a completed encounter becomes a clearing without blocking the next move', () => {
  const before = board(0);
  paint(before, signatures.INCIDENT, 440, 400);
  const start = readFloorObservation(before, [layout])!;
  const onEvent = readFloorObservation(board(1), [layout], layout, start)!;
  assert.equal(onEvent.current, 1);
  const remembered = { ...onEvent, nodes: { ...start.nodes, ...onEvent.nodes } };
  const after = board(0);
  paint(after, signatures.EMPTY, 440, 400);
  assert.equal(readFloorObservation(after, [layout], layout, remembered)?.current, 0);
  // A different revealed event on an unvisited tile still contradicts this alignment.
  paint(after, signatures.WISH, 340, 300);
  assert.equal(readFloorObservation(after, [layout], layout, remembered), undefined);
});

test('a zoomed move needs a matching landmark, or a user-specified tile and visible marker', () => {
  const first = readFloorObservation(board(0), [layout]);
  const clipped = view(board(1, false), 1.32, 276, 448);
  assert.equal(readFloorObservation(clipped, [layout], layout), undefined);
  const moved = readFloorObservation(clipped, [layout], layout, first);
  assert.equal(moved?.current, 1);
  assert.equal(moved?.nodes[5], 'EXPEDITION');
  const shifted = view(board(1, false), 1.32, 348, 300);
  assert.equal(readFloorObservation(shifted, [layout], layout, first), undefined);
  assert.equal(readFloorObservation(shifted, [layout], layout, 1)?.current, 1);
  assert.equal(readFloorObservation(shifted, [layout], layout, 3), undefined);
  assert.equal(readFloorObservation(blank(), [layout], layout, 1), undefined);
  assert.equal(readNode(shifted, 0, 200, 132), undefined);
});

test('a one-column pan with unchanged surrounding battles must not move the player', () => {
  const junction = { ...layout, start: 6, nodes: Array.from({ length: 20 }, (_, i) => i), exits: [9, 17] };
  const source = board(6, false);
  for (const [x, y] of [[340, 300], [540, 300], [440, 200]]) paint(source, signatures.BATTLE_NORMAL, x, y);
  const first = readFloorObservation(view(source, 1.94, 210, 558), [junction], junction, 6);
  assert.equal(first?.current, 6);
  assert.equal(Object.keys(first!.nodes).length, 3);
  for (const dx of [-194, 194]) {
    const translated = view(source, 1.94, 210 + dx, 558);
    const result = readFloorObservation(translated, [junction], junction, first);
    assert.ok(!result || result.current === 6);
  }
});

test('a diagonal pan leaving only one repeated clearing visible cannot confirm a move', () => {
  const start = { ...layout, start: 2, nodes: Array.from({ length: 20 }, (_, i) => i), exits: [0, 14] };
  const source = board(2, false);
  paint(source, signatures.EMPTY, 440, 400);
  paint(source, signatures.EMPTY, 340, 300);
  paint(source, signatures.LIGHT, 740, 300);
  const first = readFloorObservation(view(source, 1.74, 234, 389), [start], start, 2);
  assert.equal(first?.nodes[1], 'EMPTY');
  assert.equal(first?.nodes[5], 'EMPTY');
  const shifted = view(source, 1.74, 60, 215);
  assert.equal(readFloorObservation(shifted, [start], start, first), undefined);
});

// Draw the HUD independently of the board. Use narrow gold strokes and
// rounded brackets, with and without a title bar. No screenshot is embedded.
function numeral(frame: Frame, text: string, top = 33) {
  const span = 11 + (text.length - 1 + Number(text.includes('V'))) * 5;
  for (let y = 0; y <= 10; y++) {
    const bend = Math.round(Math.abs(y - 5) ** 2 / 15);
    const put = (x: number) => rect(frame, Math.round(510 + x), top + y, 2, 1, 0xf7b900);
    put(bend);
    put(span - bend);
    let x = 5.5;
    for (const glyph of text) {
      if (glyph === 'I') put(x);
      else {
        put(x + .3 * y);
        put(x + 6 - .3 * y);
        x += 5;
      }
      x += 5;
    }
  }
}

test('Roman HUD is independent of map recognition and ignores a blank or noisy title', () => {
  for (const [i, text] of ['I', 'II', 'III', 'IV', 'V', 'VI'].entries()) {
    for (const offset of [0, 22]) {
      const frame = blank();
      if (offset) rect(frame, 0, 0, frame.width, offset);
      numeral(frame, text, 33 + offset);
      assert.equal(readFloorNumber(frame), i + 1, text);
      assert.equal(readFloorObservation(frame, [layout]), undefined);
    }
  }
  const frame = blank();
  rect(frame, 460, 20, 115, 45, 0xffc200);
  assert.equal(readFloorNumber(frame), undefined);
});

test('boss location distinguishes shared openings and Roman floor changes invalidate an old anchor', () => {
  for (const [floor, width, text, icon] of [
    [3, 7, 'III', bossSignatures.BATTLE_MID_BOSS_SHDBJG],
    [6, 6, 'VI', bossSignatures.BATTLE_BOSS_CADEJO],
  ] as const) {
    const start = width * 2;
    const boss = start + width - 2;
    const area = { id: 1, width, height: 5, floor, nodes: [start, start + 1, boss], edges: [], exits: [], bosses: [boss], start };
    const alternative = { ...area, id: 2, bosses: [boss - 1] };
    const x = 540 - 50 * (width - 1);
    const frame = view(board(0, false), 1, x, 254);
    numeral(frame, text);
    paint(frame, icon, x + (width - 2) * 100, 254);
    const matched = readFloorObservation(frame, [alternative, area]);
    assert.equal(matched?.layout, area);
    assert.equal(matched?.current, start);
    assert.equal(matched?.nodes[boss], 'BATTLE_BOSS');
    assert.equal(readFloorObservation(frame, [layout], layout, 0), undefined);
  }
});

test('the nine-column Floor 5 variant uses its own dimensions for position and boss', () => {
  const frame = view(board(0, false), 1, 740, 154);
  numeral(frame, 'V');
  paint(frame, bossSignatures.BATTLE_BOSS_CADEJO, 340, 454);
  const area: Floor2Layout = {
    id: 8, width: 9, height: 5, floor: 5, start: 33, nodes: [33, 32, 2], edges: [[33, 32]], exits: [], bosses: [2],
  };
  const matched = readFloorObservation(frame, [{ ...area, width: 10, id: 1 }, area]);
  assert.equal(matched?.layout.id, 8);
  assert.equal(matched?.current, 33);
  assert.equal(matched?.nodes[2], 'BATTLE_BOSS');
});

function roadBoard() {
  const frame = board(0);
  paint(frame, signatures.BATTLE_NORMAL, 440, 400);
  rect(frame, 370, 384, 40, 32, 0x12251a);
  rect(frame, 370, 398, 40, 4, 0xb0b1b2);
  rect(frame, 424, 330, 32, 40, 0x12251a);
  rect(frame, 438, 330, 4, 40, 0xb0b1b2);
  // Smooth tinted terrain without a road, connecting neither icon.
  for (let x = 320; x <= 360; x++) {
    rect(frame, x, 330, 1, 40, 0x10251a + Math.floor((x - 320) / 5) * 0x010101);
  }
  return frame;
}

test('live road scans skip saved pairs and finish without stopping position tracking', () => {
  const frame = roadBoard();
  const first = readFloorObservation(frame, [layout]);
  assert.ok(first?.roads?.length && first.grid);
  const survey: RoadSurvey = { settled: [first.roads[0]] };
  const sample = () => readFloorObservation(frame, [layout], layout, first, false, survey);
  assert.deepEqual(sample()?.roads, [{ a: 1, b: 6, connected: true }]);
  for (let i = 1; i < 10; i++) sample();
  const idle = sample();
  assert.equal(idle?.roads, undefined);
  assert.equal(idle?.current, first.current);
  assert.deepEqual(idle?.nodes, first.nodes);
  assert.equal(surveyView(survey, first.current, { ...first.grid, x: first.grid.x + .12 }), true);
  assert.equal(surveyView(survey, first.current + 1, first.grid), true);
  const saved = { settled: first.roads };
  assert.deepEqual(readFloorObservation(frame, [layout], layout, first, false, saved)?.roads, []);
});

test('visible roads and gaps are independent of the template, including at the player', () => {
  const frame = roadBoard();
  const expected = [
    { a: 0, b: 1, connected: true },
    { a: 0, b: 5, connected: false },
    { a: 1, b: 6, connected: true },
  ];
  for (const edges of [[[0, 1]], [[0, 1], [0, 5]], [[1, 6]]] as Floor2Layout['edges'][]) {
    const template = { ...layout, edges };
    const first = readFloorObservation(frame, [template]);
    assert.deepEqual(first?.roads, expected);
    assert.deepEqual(readFloorObservation(frame, [template], template, first)?.roads, expected);
    assert.equal(first?.nodes[6], undefined);
  }
});

test('blank, covered and partial corridors are unknown, not evidence for removal', () => {
  for (const color of [0x000000, 0xffffff, 0x12251a]) {
    const frame = roadBoard();
    rect(frame, 324, 330, 32, 40, color);
    assert.equal(readFloorObservation(frame, [layout])?.roads?.some(r => r.b === 5), false);
  }
  const frame = roadBoard();
  rect(frame, 420, 348, 40, 5);
  assert.equal(readFloorObservation(frame, [layout])?.roads?.some(r => r.b === 6), false);
  rect(frame, 314, 274, 52, 52, 0);
  assert.equal(readFloorObservation(frame, [layout])?.roads?.some(r => r.b === 5), false);
  rect(frame, 370, 384, 40, 32, 0);
  assert.deepEqual(readFloorObservation(frame, [layout])?.roads, []);
});

test('pan, zoom and player movement suspend evidence until the next settled observation', () => {
  const frame = roadBoard();
  const initial = readFloorObservation(frame, [layout])!;
  for (const grid of [
    { ...initial.grid!, x: initial.grid!.x + .02 },
    { ...initial.grid!, pitch: initial.grid!.pitch * 1.06 },
  ]) {
    const moving = readFloorObservation(frame, [layout], layout, { ...initial, grid });
    assert.ok(moving);
    assert.equal(moving.roads, undefined);
    assert.deepEqual(readFloorObservation(frame, [layout], layout, moving)?.roads, initial.roads);
  }
  const moved = readFloorObservation(board(1), [layout], layout, initial);
  assert.equal(moved?.current, 1);
  assert.equal(moved?.roads, undefined);
});

test('Floor 4 can reacquire D5 after an off-route move from C1 and a large pan', () => {
  const map = { ...layout, floor: 4, width: 8, height: 5, nodes: Array.from({ length: 40 }, (_, i) => i),
    start: 1, exits: [32, 36, 13] };
  const last = { layout: map, current: 2, grid: { x: .67, y: .74, pitch: .14 }, nodes: { 2: 'INCIDENT', 26: 'SCRAP_SHOP' } };
  const frame = view(board(0, false), .75, 456, 162);
  rect(frame, 437, 159, 6, 12);
  rect(frame, 320, 50, 230, 84, 0);
  paint(frame, signatures.SCRAP_SHOP, 381, 237, 2.44);
  paint(frame, signatures.EMPTY, 381, 462, 3.75);
  rect(frame, 224, 155, 13, 13, 0x80a030);
  assert.equal(readFloorObservation(frame, [map], map, last), undefined);
  rect(frame, 524, 155, 13, 13, 0x80a030);
  rect(frame, 599, 380, 13, 13, 0x80a030);
  assert.equal(readFloorObservation(frame, [map], map, last)?.current, 35);
  assert.equal(readFloorObservation(frame, [map], map)?.current, 35);
  numeral(frame, 'IV');
  assert.equal(readFloorObservation(frame, [map]), undefined);
  assert.equal(readFloorObservation(frame, [map], undefined, undefined, true)?.current, 35);
  assert.equal(readFloorObservation(frame, [map, { ...map, id: 9 }], undefined, undefined, true), undefined);
});
