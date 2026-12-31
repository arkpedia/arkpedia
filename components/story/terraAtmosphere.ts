import { TERRA_LANDMARKS, TERRA_YAW } from '@/lib/story/terraAtlas';
import { facet, line, pool, scatter, type Scenery } from './terraEnvironmentPaint';
import { at, drift, motes, rain, rings, ripples, scene } from './terraMotifs';

const gold = '#ffc36e', ice = '#a8f3ff', rose = '#ff86af', ember = '#ff8848';

// Relief south of the crater drops several levels before the water.
// Keep these crests below the lip, clear of the green resort hexes.
const crests = [[-21, 36], [-8, 36], [1, 36], [36, 45], [44, 52]].map(([x, y]) => {
  const lift = TERRA_LANDMARKS.siesta.ground!.z;
  const c = Math.cos(TERRA_YAW), s = Math.sin(TERRA_YAW);
  return [c * x - s * (y - lift) / .75, .75 * s * x + c * (y - lift) + lift];
});
const breakers: Scenery['light'] = (ctx, ultra, t) => {
  for (const [x, y] of crests) {
    pool(ctx, x, y + 3, 11, 5, '#6be6d684');
    for (let i = 0; i < (ultra ? 21 : 12); i++) {
      const dx = (scatter(i + x) - .5) * 11;
      const p = (t * .24 + scatter(i) * .3 + x * .012 + 1) % 1;
      const py = y + Math.abs(dx) * .42 + (1 - p) * 5 + scatter(i + 4) * 1.6;
      ctx.globalAlpha = Math.sin(p * Math.PI);
      facet(ctx, '#d5ffffd8', [x + dx - 1, py], [x + dx, py - .52], [x + dx + 1.42, py], [x + dx, py + .17]);
      ctx.fillStyle = '#f5ffffb8';
      ctx.fillRect(x + dx, py - 1.2, .32, .41);
    }
    ctx.globalAlpha = 1;
  }
};

const fireworks: Scenery['light'] = (ctx, ultra, t) => {
  for (const side of [-1, 1]) {
    const p = (t * .24 + (side < 0 ? .2 : .65)) % 1;
    if (p >= .55) continue;
    ctx.globalAlpha = Math.sin(p * Math.PI / .55);
    const count = ultra ? 17 : 11;
    for (let j = 0; j < count; j++) {
      const a = j * Math.PI * 2 / count, r = 2 + p * 13;
      const dx = Math.cos(a), dy = Math.sin(a);
      const u = side * 6 + r * dx, v = r * dy + p * p * 15;
      line(ctx, [[u, v], [u - dx * 1.46, v - dy * 1.46 - p]], side < 0 ? '#ff947a' : '#ffe692', .33);
    }
  }
};

export const atmosphere: Scenery[] = [
  scene('higashi', [rain(0, -2, 48)]),
  scene('roka-lake', [drift(0, -12, 34, '#ff8c46'), at('water', rings(0, 0, 5.8, ice))]),
  scene('district-five', [rain(1, -3, 34), at('water', ripples(0, 0, 9, '#87cfff'))]),
  scene('frost-rings', [at('mist', rings(0, 0, 6, ice)), motes(0, 7, 11, 10, ice)]),
  scene('abandoned-mine', [drift(0, 2, 32, '#ffe7bcab', true)]),
  scene('no-sequel', [rain(0, -5, 26)]),
  scene('luo-park', [at('water', ripples(0, 0, 8)), drift(-1, -10, 27, '#f6cbff')]),
  scene('sauin-lungmen', [drift(-1, -8, 31, rose), drift(2, -4, 22, gold)]),
  scene('lungmen-new-year', [at('fireworks', fireworks), drift(0, -12, 27, '#ffc980')]),

  scene('dahuang-weir', [at('water', motes(0, 0, 5, 5, '#e1ffff')), drift(1, 9, 25, '#ffe6a4bc', true)]),
  scene('shangshu-inn', [at('water', ripples(0, 0, 10))]),
  scene('yu-restaurant', [at('steam', motes(0, 0, 5, 7, '#ffebd7'))]),
  scene('yishan-temple', [drift(0, -6, 30, '#bd7541')]),
  scene('sky-mirror-pavilion', [rain(1, -4, 34), at('water', rings(0, 0, 5, ice))]),
  scene('mangshan-market', [at('steam', motes(0, 0, 5, 8, '#ffe1bc'))]),
  scene('sui-garden', [drift(-1, -9, 30, '#ffc1d8'), at('mist', motes(0, 0, 11, 7, '#ffabdb'), 1)]),

  scene('columbia', [drift(-1, 12, 55, '#e8ffffd9', true)]),
  scene('rhine-lab', [at('glow', motes(0, 0, 10, 23, '#ffcd6f'), 1)]),
  scene('test-site-359', [at('glow', (ctx, ultra, t) => {
    for (let i = 0; i < (ultra ? 14 : 7); i++) {
      const a = t * .74 + i * 2.4, x = 8 * Math.cos(a), y = 4 * Math.sin(a) - x * .31;
      ctx.fillStyle = i % 2 ? '#91bbdd' : '#ebfcff';
      ctx.fillRect(x, y, .37, .37);
    }
  }, 3)]),
  scene('mansfield', [rain(1, -4, 32)]),
  scene('propeller-paradise', [drift(-1, -12, 37, '#ffdb5d'), drift(1, -7, 29, '#fb8a87'), at('water', rings(0, 0, 4.1, ice))]),
  scene('wrankwood-studio', [motes(0, 6, 21, 16, rose)]),

  scene('bolivar', [at('wake', ripples(0, 0, 14)), at('water', rings(0, 0, 5, ice))]),
  scene('galeria-krysztauowa', [at('water', ripples(0, 0, 6))]),
  scene('blackflow-plantation', [drift(1, -9, 26, '#b8d069')]),
  scene('siesta', [breakers, at('steam', motes(0, 0, 10, 16, '#ffa13b'))], [-42, -42, 110, 106]),
  scene('siesta-farewell', [at('water', ripples(0, 0, 15)), motes(-2, 4, 5, 8, '#ffd78e')]),
  scene('white-volcano', [drift(1, -14, 37, '#ffabd9'), at('water', ripples(0, 0, 14))]),
  scene('minos', [at('water', ripples(0, 0, 12)), at('water', ripples(0, 0, 12), 1), drift(-1, -15, 34, '#ffd4d1')]),

  scene('siracusa', [rain(1, -3, 46), at('water', ripples(0, 0, 12, gold))]),
  scene('nuova-volsinii', [drift(0, -9, 29, '#fde45a')]),
  scene('crossing-cellar', [motes(0, 10, 11, 9, gold)]),
  scene('leithania', [motes(0, 3, 15, 28, gold)]),
  scene('wolumonde', [at('steam', motes(0, 0, 3, 10, ember))]),
  scene('zwillingsturme', [motes(0, 0, 7, 22, '#cabaff'), at('water', rings(0, 0, 3.7, ice))]),
  scene('laterano', [motes(0, 4, 22, 24, '#fff1ac')]),
  scene('hortus-de-escapismo', [drift(0, -7, 33, '#b898ff')]),
  scene('shrine-of-nurtury', [at('water', rings(0, 0, 4.7, ice)), at('water', motes(0, 0, 4, 8, '#a5ecff'))]),

  scene('sargon', [drift(-52, -1, 48, '#ffe2afb8', true), at('water', ripples(0, 0, 18)),
    drift(1, -7, 51, '#fff1ba9c', true)], [-80, -37, 120, 86]),
  scene('temple', [drift(2, -11, 38, '#ffcf82')]),
  scene('sand-oasis', [at('water', rings(0, 0, 5, ice)), at('glow', motes(0, 0, 4, 9, ember), 1), drift(1, 1, 37, '#ffedaebe', true)]),
  scene('long-spring', [drift(0, 3, 37, '#ffefb4c9', true), at('water', ripples(0, 0, 4, ice))]),
  scene('reefsteep-market', [drift(0, 6, 30, '#ffebaaa5', true)]),
  scene('azure-dream', [drift(0, 7, 30, '#ffd584', true)]),
  scene('ideal-city', [at('mist', rings(0, 0, 6, ice)), at('mist', motes(0, 0, 9, 9, ice))]),

  scene('kazdel', [at('steam', motes(0, 0, 12, 18, '#ffbd58'))]),
  scene('furnaceside', [at('steam', motes(0, 0, 4, 12, ember)), drift(9, -2, 12, '#fff1cf')]),
  scene('babel-council', [at('glow', motes(0, 0, 10, 13, '#ecfaff'))]),
  scene('darknights', [at('glow', motes(0, 0, 8, 13, ember))]),
  scene('rim-billiton', [drift(0, 13, 52, '#edc192b8', true), at('glow', motes(0, 0, 5, 9, gold))]),
  scene('todays-kitchen', [at('steam', motes(0, 0, 4, 8, '#ffeed7')), at('steam', motes(0, 0, 3, 7, '#fff3dc'), 1)]),
  scene('crisscrossing-shadows', [motes(0, 2, 5, 12, '#ffc9e5')]),
  scene('rhodes-landship', [drift(0, -9, 36, '#b7edffa9', true)]),
  scene('vigilo-bridge', [rain(-1, -10, 29)]),

  scene('forgotten-lighthouse', [drift(0, 5, 33, '#e4fcffbb', true)]),
  scene('aegir', [motes(0, 7, 49, 32, ice), at('glow', rings(0, 0, 13, '#65f2ff'), 1)]),
  scene('caerula-arbor', [at('wake', ripples(0, 0, 13, '#76dfff')), motes(0, 8, 23, 22, ice)]),
];
