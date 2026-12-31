// All positions use the relief's 1200-unit projection. The marks below are
// scenery, never story links, borders or selectable points of interest.
export type Brush = CanvasRenderingContext2D;
export type Point = [number, number];
export interface Scenery {
  name: string;
  bounds: [left: number, top: number, width: number, height: number];
  /** Omit effects that would float without this decoded miniature. */
  anchor?: string;
  light: (ctx: Brush, ultra: boolean, seconds: number) => void;
}

export function line(ctx: Brush, points: Point[], color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.stroke();
}

export function facet(ctx: Brush, color: string, ...points: Point[]) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.fill();
}

export function pool(ctx: Brush, x: number, y: number, w: number, h: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w, h);
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  glow.addColorStop(0, color);
  glow.addColorStop(1, color.slice(0, 7) + '00');
  ctx.fillStyle = glow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

// Deterministic spacing keeps particles, spray and stars still when paused.
export const scatter = (n: number) => (Math.sin(17.71 * n + 12.23) * 4975.342 % 1 + 1) % 1;
