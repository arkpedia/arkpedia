import { facet, scatter, type Scenery } from './terraEnvironmentPaint';
import { at, ripples, scene } from './terraMotifs';

const petals: Scenery['light'] = (ctx, ultra, t) => {
  for (let n = 0; n < (ultra ? 23 : 11); n++) {
    const a = (scatter(n + 1) + t / (7 + scatter(n) * 5)) % 1;
    const dx = (a - .5) * 41 + Math.sin(15 * a + n) * 2;
    const dy = a * 17 - 14 + (scatter(n + 63) - .5) * 17;
    ctx.save();
    ctx.translate(dx, dy);
    ctx.rotate(n + a * 8);
    ctx.globalAlpha = Math.sin(Math.PI * a) * .79;
    facet(ctx, n % 2 ? '#ffa7ad' : '#fff4dc', [-.7, 0], [0, -.38], [.7, 0], [0, .3]);
    ctx.restore();
  }
};

export const yan = { ...scene('sui', [petals], [-48, -30, 96, 60]), name: 'yan' };
export const scroll = { ...scene('who-is-real', [
  petals, at('water', ripples(0, 0, 5, '#b6f2ea')),
]), name: 'yan-scroll' };
