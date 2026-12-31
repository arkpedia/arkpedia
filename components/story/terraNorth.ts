import { line, scatter, type Brush, type Point, type Scenery } from './terraEnvironmentPaint';
import { at, drift, motes, rain, rings, ripples, scene } from './terraMotifs';

function frost(ctx: Brush, t: number, width: number, count: number, falling = false) {
  ctx.save();
  const power = ctx.globalAlpha;
  ctx.fillStyle = '#f7ffff';
  for (let i = 0; i < count; i++) {
    const a = (scatter(i + 23) + t / (4 + scatter(i) * 5)) % 1;
    const r = scatter(i + 72) - .5;
    const x = (falling ? r : a - .5) * width + Math.sin(a * 6 + i) * 1.6;
    const y = (falling ? a - .64 : r - .14) * width * .75 + Math.cos(a * 11 + i) * 1.3;
    ctx.globalAlpha = Math.sin(Math.PI * a) * .91 * power;
    const size = .28 + scatter(i + 38) * .44;
    ctx.fillRect(x, y, falling ? size : size * 3.5, size * (falling ? 1.3 : .56));
  }
  ctx.restore();
}

// The folds have a sharp green lower edge and fade into blue overhead.
function aurora(ctx: Brush, t: number, y: number, width: number, ultra: boolean) {
  const steps = ultra ? 64 : 32;
  const band = ctx.createLinearGradient(0, y - 13, 0, y + 3);
  band.addColorStop(0, '#9a81ff00');
  band.addColorStop(.42, '#68bcff55');
  band.addColorStop(1, '#70ffbfce');
  ctx.save();
  for (let j = 0; j < (ultra ? 2 : 1); j++) {
    const edge: Point[] = [];
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const a = i / steps, wave = a * 13 + t * .49 + j * 4;
      const p: Point = [width * (a - .5), y - j * 4 + 3 * Math.sin(wave) + Math.sin(2.5 * wave - t * .42)];
      edge.push(p);
      ctx.lineTo(...p);
    }
    for (let i = steps; i >= 0; i--) {
      const [x, v] = edge[i];
      ctx.lineTo(x + 1, v - (13 + 2 * Math.sin(x + t)) * Math.sin(i * Math.PI / steps));
    }
    ctx.globalAlpha = j ? .28 : .55;
    ctx.fillStyle = band;
    ctx.fill();
    line(ctx, edge.slice(3, -3), '#8affd5a0', .52);
    if (ultra) for (const [x, v] of edge.slice(8, -8)) {
      line(ctx, [[x, v], [x + .5, v - 2 - 4 * scatter(x)]], '#bbffe53b', .32);
    }
  }
  ctx.restore();
}

function embers(ctx: Brush, t: number, x: number, y: number, n: number, color = '#ffbc58') {
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const a = (scatter(i) + t / (2.6 + 2 * scatter(i + 21))) % 1;
    const dx = x + 5 * a + Math.sin(a * 13 + i) + 5 * (scatter(i + 13) - .5);
    ctx.globalAlpha = Math.sin(Math.PI * a);
    ctx.fillRect(dx, y - a * (6 + 8 * scatter(i + 31)), .34, .73);
  }
  ctx.restore();
}

function ash(ctx: Brush, t: number, width: number, n: number) {
  ctx.save();
  for (let i = 0; i < n; i++) {
    const a = (scatter(i) + t / (11 + 8 * scatter(i + 19))) % 1;
    ctx.globalAlpha = Math.sin(a * Math.PI) * .78;
    ctx.fillStyle = i % 3 ? '#373139' : '#e4cdb8';
    ctx.fillRect(width * (a - .5), width * (.48 * scatter(i + 12) - .4 + .19 * a) + Math.sin(24 * a + i), .64, .37);
  }
  ctx.restore();
}

const gold = '#ffcd77', ice = '#a3edff', violet = '#c196ff';
const sparks: Scenery['light'] = (ctx, ultra, t) => embers(ctx, t, 0, 0, ultra ? 11 : 5);
const snow: Scenery['light'] = (ctx, ultra, t) => frost(ctx, t, 39, ultra ? 26 : 12, true);
const cinders: Scenery['light'] = (ctx, ultra, t) => ash(ctx, t, 39, ultra ? 24 : 10);

export const north: Scenery[] = [
  scene('sami', [(ctx, ultra, t) => {
    aurora(ctx, t, -27, 77, ultra);
    frost(ctx, t, 78, ultra ? 59 : 21);
  }]),
  scene('ursus', [(ctx, ultra, t) => {
    aurora(ctx, t + 11, -26, 66, false);
    frost(ctx, t, 72, ultra ? 39 : 15);
  }, at('water', ripples(0, 0, 6, '#94fcd0'))]),
  scene('kjerag', [(ctx, ultra, t) => {
    ctx.globalAlpha = .64 + .35 * Math.cos(t * .46);
    frost(ctx, t, 78, ultra ? 87 : 35, true);
  }]),
  scene('chernobog', [(ctx, ultra, t) => ash(ctx, t, 81, ultra ? 65 : 24), at('glow', sparks)]),
  // The factories already have animated stacks. Sparks lift from the
  // projected furnace opening and soot drifts across the district.
  scene('victoria', [at('glow', sparks), (ctx, ultra, t) => ash(ctx, t, 64, ultra ? 33 : 15)]),
  scene('kazimierz', [drift(-1, -14, 55, '#ffe6a6'), drift(3, -8, 47, '#e890a6')]),

  scene('joklumarkar-gate', [(ctx, ultra, t) => {
    ctx.save();
    ctx.scale(1, .65);
    aurora(ctx, t, -29, 39, ultra);
    ctx.restore();
    frost(ctx, t, 40, ultra ? 24 : 11);
  }, at('glow', (ctx, ultra, t) => {
    for (let i = 0; i < (ultra ? 26 : 12); i++) {
      const r = 1 + scatter(i) * 8, a = t * .31 + r * 1.5 + i % 2 * Math.PI;
      ctx.fillStyle = i % 3 ? '#a1e6ff' : '#f9efff';
      ctx.fillRect(r * Math.cos(a), r * Math.sin(a), .36, .36);
    }
  })]),
  scene('sami-trail-supper', [snow, at('glow', sparks, 1)]),
  scene('lake-silberneherze', [snow, drift(0, 9, 30, '#aeecff89', true)]),
  scene('karlan-pass', [(ctx, ultra, t) => frost(ctx, t, 40, ultra ? 31 : 16)]),

  scene('catastrophe-avenue', [cinders, at('glow', sparks)]),
  scene('extinguished-flames', [at('glow', sparks), snow]),
  scene('core-city', [drift(0, 10, 37, '#d1ad8cba', true), cinders]),
  scene('command-tower', [cinders, at('steam', sparks)]),
  scene('peterheim', [drift(0, 7, 30, '#efffff', true), snow]),
  scene('katorga', [at('glow', sparks), snow]),
  scene('zelgrad', [at('glow', (ctx, ultra, t) => {
    for (let i = 0; i < (ultra ? 12 : 6); i++) {
      const a = t * .72 + i * 2.4, x = 5 * Math.cos(a), y = 2 * Math.sin(a) - .46 * x;
      ctx.fillStyle = i % 2 ? '#80eed2' : '#ecff62';
      ctx.fillRect(x, y, .42, .42);
    }
  })]),
  scene('destroyer', [rain(2, -3, 33), at('water', rings(0, 0, 3, ice))]),

  scene('qualifiers-bar', [motes(0, 3, 21, 12, '#ff8294')]),
  scene('pinus-sylvestris', [at('mist', motes(0, 0, 12, 8, '#fa83a8'))]),
  scene('wanderer-hamlet', [at('water', ripples(0, 0, 8)), drift(-2, -6, 27, '#f2ce6f')]),
  scene('dewville', [at('glow', motes(0, 0, 6, 5, '#ffe593'))]),

  scene('crimson-castle', [motes(0, 6, 14, 9, '#df8546')]),
  scene('castle-of-dreams', [motes(0, 12, 18, 13, '#ffcf8c')]),
  scene('hillock', [drift(0, 6, 35, '#baa088ac', true), at('glow', sparks), cinders]),
  scene('highbury', [at('glow', (ctx, ultra, t) => sparks(ctx, ultra, t * 1.8))]),
  scene('glasgow-gym', [motes(0, 4, 7, 10, '#f6ddad89')]),
  scene('spine-waystation', [at('mist', drift(0, 0, 24, '#ffacbc9c', true))]),
  scene('the-shard', [motes(0, 5, 16, 19, '#ff2948')]),
  scene('green-spark', [at('glow', motes(0, 0, 8, 7, '#fff1bf99'))]),
  scene('westhaleg', [motes(0, 3, 9, 11, '#ffeca486')]),
  scene('gastrell', [at('glow', motes(0, 0, 7, 15, violet), 1)]),
  scene('gaeil', [at('water', ripples(0, 0, 12, gold)), motes(1, 4, 4, 7, gold)]),
  scene('na-saoirsi', [motes(0, 7, 15, 15, '#bd83ff')]),
];
