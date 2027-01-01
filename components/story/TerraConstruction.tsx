import { useRef, type RefObject } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { TERRA_LANDMARKS, tileTransform } from '@/lib/story/terraAtlas';
import preview from '@/lib/story/terraPreviews.json';
import { constructionFrame, constructionProgress, constructionStep, constructionTiming } from '@/lib/story/terraConstruction';
import { useTerraCue } from './useTerraSounds';

const grid = preview.localGrid;
const timing = grid.keys.map(constructionTiming);

function prepare(canvas: HTMLCanvasElement, sheet: HTMLImageElement) {
  const { tilePixels: size, columns } = grid;
  const index = Number(canvas.dataset.cell);
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('No construction canvas');
  ctx.drawImage(sheet, index % columns * size, Math.floor(index / columns) * size, size, size, 0, 0, size, size);
  const source = ctx.getImageData(0, 0, size, size);
  const paint = constructionFrame(source.data, size);
  const frame = ctx.createImageData(size, size);
  let previous = -1;
  return (progress: number) => {
    const phase = constructionProgress(progress, timing[index]);
    // A waiting or completed model keeps its last pixels, including when
    // a reversal crosses its start or finish a second time.
    if (phase === previous) return phase;
    previous = phase;
    paint(frame.data, phase);
    ctx.putImageData(frame, 0, 0);
    return phase;
  };
}

// One clock for the crossing. Reversal changes only its sign. Panning,
// sharpening the tiles and changing the visible set never restart it.
export function TerraConstruction({ opening, sheet, finish }: {
  opening: boolean; sheet: RefObject<HTMLImageElement | null>; finish: (open: boolean) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const sound = useTerraCue('scan', true);
  const progress = useRef(opening ? 0 : 1);
  const direction = useRef(opening);
  useClientLayoutEffect(() => { direction.current = opening; }, [opening]);
  useClientLayoutEffect(() => {
    const root = host.current!;
    const draws = new Map<HTMLCanvasElement, ReturnType<typeof prepare>>();
    let frame = 0, last = performance.now();
    const paint = (canvas: HTMLCanvasElement) => {
      if (draws.has(canvas)) return;
      try {
        const draw = prepare(canvas, sheet.current!);
        draws.set(canvas, draw);
        draw(progress.current);
      } catch {
        // A restricted canvas must never prevent a decoded tile appearing.
        finish(direction.current);
      }
    };
    const nearby = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const canvas = entry.target as HTMLCanvasElement;
        if (entry.isIntersecting) paint(canvas);
        else if (draws.delete(canvas)) canvas.width = canvas.height = 1;
      }
    }, { rootMargin: '140px' });
    // The paint margin prewarms offscreen tiles. Only the visible ones
    // contribute to the single sound of this regional crossing.
    const visible = new Set<HTMLCanvasElement>();
    let audible = false;
    const sight = sound.current && new IntersectionObserver(entries => {
      for (const entry of entries) {
        const canvas = entry.target as HTMLCanvasElement;
        if (entry.isIntersecting) visible.add(canvas);
        else visible.delete(canvas);
      }
    });
    // Seed the visible region before the first paint, especially when a
    // full-colour model hands off to the descending scan on zoom-out.
    const rect = root.getBoundingClientRect(), k = rect.width / root.offsetWidth;
    root.querySelectorAll('canvas').forEach(canvas => {
      const { x, y, size } = TERRA_LANDMARKS[canvas.dataset.hologram!];
      const px = rect.left + x * k, py = rect.top + y * k, margin = size * k / 2 + 140;
      if (px > -margin && px < innerWidth + margin && py > -margin && py < innerHeight + margin) paint(canvas);
      nearby.observe(canvas);
      sight?.observe(canvas);
    });
    const tick = (now: number) => {
      const open = direction.current;
      progress.current = constructionStep(progress.current, open, now - last);
      last = now;
      root.dataset.progress = progress.current.toFixed(4);
      if (progress.current === Number(open)) { finish(open); return; }
      let total = 0, count = 0;
      for (const [canvas, draw] of draws) {
        const phase = draw(progress.current);
        if (sight && visible.has(canvas)) { total += phase; count++; }
      }
      if (count && total > 0 && total < count) {
        audible = true;
        sound.current?.(total / count);
      } else if (audible) sound.current?.(count ? total / count : null);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { nearby.disconnect(); sight?.disconnect(); cancelAnimationFrame(frame); };
  }, [sheet, finish, sound]);

  return <div ref={host} aria-hidden="true" data-terra-build={opening ? 'in' : 'out'}
    style={{ position: 'absolute', inset: 0, zIndex: 3, pointerEvents: 'none' }}>
    {grid.keys.map((id, index) => {
      const model = TERRA_LANDMARKS[id];
      return <canvas key={id} width={1} height={1} data-hologram={id} data-cell={index}
        data-delay-ms={timing[index].delay} data-duration-ms={timing[index].span}
        style={{ position: 'absolute', top: 0, left: 0, width: model.size, height: model.size, transform: tileTransform(model) }} />;
    })}
  </div>;
}
