import { TERRA_LANDMARKS, type TerraEffect } from '@/lib/story/terraAtlas';
import { facet, line, pool, scatter, type Scenery } from './terraEnvironmentPaint';

type Paint = Scenery['light'];
type Emission = { kind: TerraEffect; paint: Paint; index: number };

// Weather fills a crop. Local emissions follow the producer's projected
// model points, even when the camera bearing or model scale changes.
export function at(kind: TerraEffect, paint: Paint, index = 0): Emission {
  return { kind, paint, index };
}

export function scene(key: string, marks: (Paint | Emission)[], crop?: Scenery['bounds']): Scenery {
  const { x, y, localOnly, effects } = TERRA_LANDMARKS[key];
  const phase = scatter(x + 3 * y) * 8;
  const layers = marks.flatMap(mark => {
    if (typeof mark === 'function') return [{ x, y, paint: mark }];
    const point = effects.filter(effect => effect.kind === mark.kind)[mark.index];
    return point ? [{ x: point.x, y: point.y, paint: mark.paint }] : [];
  });
  return {
    name: key, anchor: key,
    bounds: crop ? [x + crop[0], y + crop[1], crop[2], crop[3]] : localOnly ? [x - 25, y - 30, 50, 50] : [x - 42, y - 42, 84, 76],
    light(ctx, ultra, seconds) {
      for (const layer of layers) {
        ctx.save();
        ctx.translate(layer.x, layer.y);
        layer.paint(ctx, ultra, seconds + phase);
        ctx.restore();
      }
    },
  };
}

// Rising light catches on small dust, ash or drops of spray.
export function motes(x: number, y: number, width: number, lift: number, hue: string): Paint {
  return (ctx, ultra, t) => {
    ctx.fillStyle = hue;
    for (let i = 0; i < (ultra ? 16 : 9); i++) {
      const p = (scatter(i + x) + t / (3.1 + scatter(i) * 3)) % 1;
      const dx = x + (scatter(i + y) - .5) * width + Math.sin(p * 5 + i) * 1.8;
      const dy = y - p * lift;
      ctx.globalAlpha = Math.sin(p * Math.PI) * .72;
      ctx.fillRect(dx, dy, .17 + scatter(i) * .28, .49);
    }
  };
}

export function ripples(x: number, y: number, width: number, hue = '#e3fcff'): Paint {
  return (ctx, ultra, t) => {
    if (ultra) pool(ctx, x, y, width * .65, 4, hue + '26');
    for (let i = 0; i < (ultra ? 18 : 9); i++) {
      const dx = x + (scatter(i + x) - .5) * width;
      const dy = y + (scatter(i + y) - .5) * 4 + .45 * Math.sin(t + i);
      ctx.globalAlpha = .32 + .27 * Math.sin(i * 3 + t * 2);
      line(ctx, [[dx - .8, dy], [dx + .7, dy - .2]], hue, .29);
    }
  };
}

export function rings(x: number, y: number, radius: number, color: string): Paint {
  return (ctx, ultra, t) => {
    const count = ultra ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const p = (t * .29 + i / count) % 1;
      ctx.globalAlpha = Math.sin(p * Math.PI) * .51;
      ctx.lineWidth = .32;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, p * radius, p * radius * .39, -.06, 0, Math.PI * 2);
      ctx.stroke();
    }
  };
}

export function drift(x: number, y: number, span: number, hue: string, dust = false): Paint {
  return (ctx, ultra, t) => {
    for (let i = 0; i < (ultra ? 21 : 12); i++) {
      const p = (scatter(i + x) + t / (dust ? 4.2 : 8)) % 1;
      const dx = x + (p - .5) * span;
      const dy = y + (scatter(i) - .5) * 10 + 1.2 * Math.sin(9 * p + i) + (dust ? 0 : 13 * p);
      ctx.globalAlpha = Math.sin(Math.PI * p) * .67;
      if (dust) line(ctx, [[dx, dy], [dx + 2.8, dy - .21]], hue, .27);
      else facet(ctx, hue, [dx - .52, dy], [dx, dy - .34], [dx + .53, dy + Math.sin(19 * p) * .56], [dx, dy + .32]);
    }
  };
}

export function rain(x: number, y: number, width: number): Paint {
  return (ctx, ultra, t) => {
    for (let i = 0; i < (ultra ? 36 : 16); i++) {
      const p = (t * .93 + scatter(i + y)) % 1;
      const dx = x + (scatter(i + 17) - .5) * width - p * 4, dy = y + (p - .5) * 31;
      ctx.globalAlpha = Math.sin(Math.PI * p) * .66;
      line(ctx, [[dx, dy], [dx - .49, dy + 3.1]], '#cff4ff', .19);
    }
  };
}
