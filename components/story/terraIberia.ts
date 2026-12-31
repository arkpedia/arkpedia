import { TERRA_LANDMARKS, terraYaw } from '@/lib/story/terraAtlas';
import { facet, line, pool, scatter, type Brush, type Point, type Scenery } from './terraEnvironmentPaint';

// The shore was traced at sea level, seven units below the logical
// ground origin on screen. Project the crests, keeping birds and light
// upright. Emitter coordinates already arrive in the new camera frame.
function sea(x: number, y: number): Point {
  const p = terraYaw(x, y - 7);
  return [p.x, p.y + 7];
}

function crop(x: number, y: number, width: number, height: number): Scenery['bounds'] {
  const [u, v] = sea(x, y);
  return [Math.floor(u - width / 2), Math.floor(v - height / 2), width, height];
}

// Traced along the foot of the stepped cliffs, below the dry salt flats.
const shore: Point[][] = [
  [[535, 588], [540, 589], [547, 587], [547, 594], [555, 599]],
  [[571, 604], [578, 608], [584, 613], [584, 624], [592.5, 628]],
  [[592.5, 628], [600, 625], [607.5, 632], [615, 636], [622.5, 630], [630, 625]],
  [[562.5, 610], [562.5, 614], [555, 617.5], [547.5, 614], [547.5, 610]],
  [[666, 658], [666, 673], [675, 677], [683, 673], [683, 663]],
];

function tide(ctx: Brush, contour: Point[], t: number, ultra: boolean) {
  // Broken crests advance independently, then dissolve into spray.
  // Avoid a uniform contour that could be read as a border or a route.
  for (let i = 1; i < contour.length; i++) {
    const [x, y] = contour[i], [a, b] = contour[i - 1];
    const dx = x - a, dy = y - b;
    const nx = Math.abs(dx) < 2 ? (dy > 0 ? -1 : 1) : -.45 * Math.sign(dy);
    for (let n = 0; n < (ultra ? 16 : 9); n++) {
      const seed = a + b * .12 + n;
      const f = scatter(seed);
      const phase = (t * .23 + .18 * f + .27 * scatter(seed + 53) + a * .034) % 1;
      const drift = (1 - phase) ** 2 * (5 + scatter(seed + 4) * 4);
      const [px, py] = sea(a + f * dx + nx * drift, b + f * dy + drift * .82);
      ctx.globalAlpha = Math.sin(phase * Math.PI);
      if (n % 3 === 0) pool(ctx, px, py, 4.3, 2.4, '#7ce4ed99');
      const wing = .5 + scatter(seed + 7) * 1.52;
      facet(ctx, n % 3 ? '#a6f5f8a3' : '#eeffffd6', [px - wing, py], [px, py - .58], [px + wing, py - .2], [px + .3, py + .26]);
      ctx.fillStyle = '#f4ffffcd';
      ctx.fillRect(px + wing, py - 1.8 * phase, .34, .38);
    }
  }
  ctx.globalAlpha = 1;
}

export const coast: Scenery = {
  name: 'iberia', anchor: 'iberia',
  bounds: crop(616, 639, 187, 121),
  light(ctx, ultra, t) {
    for (const segment of shore) tide(ctx, segment, t, ultra);
    for (let i = 0; i < (ultra ? 8 : 4); i++) {
      const x = 556 + i * 14 + 5 * Math.sin(i + t * .26);
      const y = 603 + i * 8 + 3 * Math.sin(t * .32 - i);
      pool(ctx, ...sea(x, y), 25, 6.3, '#d8fff960');
      pool(ctx, ...sea(x + 8, y + 2), 19, 4, '#dcfff964');
    }
    // A loose flock follows the wind along the bluffs.
    for (let i = 0; i < 5; i++) {
      const [x, y] = sea(590 + Math.sin(t * .17) * 24 + i * 3.8, 637 + Math.cos(t * .17) * 6 + scatter(i) * 9);
      const wing = .9 * Math.sin(t * 4.6 + i * .6);
      ctx.beginPath();
      ctx.moveTo(x - 2.25, y + wing);
      ctx.quadraticCurveTo(x - 1.24, y - 1.28, x, y + .36);
      ctx.quadraticCurveTo(x + 1.45, y - 1.18, x + 2.1, y + wing);
      ctx.strokeStyle = '#fff9e6';
      ctx.lineWidth = .41;
      ctx.stroke();
    }
  },
};

export const tides: Scenery = {
  name: 'iberia-cliff',
  anchor: 'under-tides',
  bounds: crop(644, 668, 68, 56),
  light(ctx, ultra, t) {
    tide(ctx, [[622.5, 654], [630, 657], [630, 663], [637.5, 666], [645, 663], [652.5, 666], [660, 663], [660, 657], [667.5, 654]], t, ultra);
    const mist = TERRA_LANDMARKS['under-tides'].effects.find(point => point.kind === 'mist');
    if (mist) pool(ctx, mist.x + Math.sin(t) * 1.8, mist.y, 8, 3, '#f2fffe73');
  },
};

export const eye: Scenery = {
  name: 'iberia-eye',
  anchor: 'stultifera-navis',
  bounds: crop(614, 695, 116, 89),
  light(ctx, ultra, t) {
    const beacon = TERRA_LANDMARKS['stultifera-navis'].effects.find(point => point.kind === 'beacon');
    if (!beacon) return;
    const { x, y, angle } = beacon;
    // Extend the beacon's warm glow through the fog. The atlas supplies
    // the narrow central beam, using the very same lantern origin.
    pool(ctx, x, y, 7, 7, '#ffd077ba');
    pool(ctx, x, y, 2, 2, '#fffdd2');
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle * Math.PI / 180 - .1 * Math.cos(t * .87));
    const range = ultra ? 74 : 53;
    const glare = ctx.createLinearGradient(0, 0, range, 0);
    glare.addColorStop(0, '#fff3bfa8');
    glare.addColorStop(.56, '#ffeec746');
    glare.addColorStop(1, '#ffeec700');
    ctx.fillStyle = glare;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(range, -9);
    ctx.lineTo(range, 9);
    ctx.fill();
    ctx.restore();
    pool(ctx, ...sea(617 + 12 * Math.cos(t * .27), 686), 27, 5, '#ddfffa75');
    for (let i = 0; i < (ultra ? 24 : 9); i++) {
      const dx = 578 + scatter(i) * 64;
      const dy = 713 + scatter(i + 8) * 14 + Math.sin(i + t) * .45;
      line(ctx, [sea(dx, dy), sea(dx + 1.7 + Math.sin(i + t), dy)], '#c5ece785', .35);
    }
  },
};
