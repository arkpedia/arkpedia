import { homeOrbit } from '@/lib/story/terraOrbit';
import { createScene } from './terraRenderer';

type Mesh = ReturnType<ReturnType<typeof createScene>['add']>;
interface Crop {
  model: Mesh;
  output: CanvasRenderingContext2D;
  resize: () => void;
  painted: (effects: string) => void;
  visible: boolean;
  x: number;
  y: number;
}

/** Ultra uses one GPU context for the entire map. Pack disjoint viewports
 * into one frame, then copy the completed regions into the world layer so
 * CSS can move them with the relief without redrawing during a gesture. */
export function createMotionAtlas(lost: () => void) {
  const sheet = document.createElement('canvas');
  const scene = createScene(sheet, true, true);
  const crops = new Map<Element, Crop>();
  let frame = 0, last = 0, seconds = 0, closed = false;
  let paused = false, moving = false, panning = false;
  const pending = new Set<() => Promise<void>>();
  let loading = 0;
  const pump = () => {
    while (!closed && !paused && loading < 4 && pending.size) {
      const job = pending.values().next().value!;
      pending.delete(job);
      loading++;
      void job().finally(() => { loading--; pump(); });
    }
  };

  function paint(active: Crop[]) {
    // Grow with projected pixel size. A full sheet flushes and is reused
    // within this frame, so its dimensions never limit the landmark count.
    let area = 0, edge = 256;
    for (const crop of active) {
      crop.resize();
      const { width, height } = crop.output.canvas;
      area += width * height;
      edge = Math.max(edge, width, height);
    }
    // Crossing an edge during a pan should not repeatedly shrink and
    // regrow the drawing buffer. Release the excess at rest.
    const desired = Math.min(2048, Math.ceil(Math.max(edge, Math.sqrt(area)) / 256) * 256);
    const side = panning ? Math.max(sheet.width, desired) : desired;
    if (sheet.width !== side) sheet.width = side;
    if (sheet.height !== side) sheet.height = side;
    const batch: Crop[] = [];
    const copy = () => {
      for (const { output, x, y, painted, model } of batch) {
        const { width, height } = output.canvas;
        // GL has its origin at bottom left. Canvas uses top left.
        output.globalCompositeOperation = 'copy';
        output.drawImage(sheet, x, side - y - height, width, height, 0, 0, width, height);
        painted(model.effects);
      }
      batch.length = 0;
    };
    let x = 0, y = 0, row = 0;
    scene.clear();
    for (const crop of active) {
      const { width, height } = crop.output.canvas;
      if (x + width > side) { x = 0; y += row; row = 0; }
      if (y + height > side) {
        copy();
        scene.clear();
        x = y = row = 0;
      }
      crop.x = x;
      crop.y = y;
      crop.model.draw(homeOrbit, seconds, x, y, width, height);
      batch.push(crop);
      x += width;
      row = Math.max(row, height);
    }
    copy();
  }

  const tick = (now: number) => {
    frame = requestAnimationFrame(tick);
    if (last && now - last < 1000 / (panning ? 15 : 30) - 1) return;
    if (last) seconds += Math.min(.25, (now - last) / 1000);
    last = now;
    try { paint([...crops.values()].filter(crop => crop.visible)); }
    catch { fail(); }
  };
  const sync = () => {
    paused = moving || document.hidden || !!document.querySelector('dialog[open], [aria-modal="true"]');
    let active = false;
    for (const { visible, output } of crops.values()) {
      const run = visible && !paused;
      const motion = run ? 'running' : 'paused';
      if (output.canvas.dataset.motion !== motion) output.canvas.dataset.motion = motion;
      active ||= run;
    }
    if (active && !frame) frame = requestAnimationFrame(tick);
    if (!active && frame) {
      cancelAnimationFrame(frame);
      last = frame = 0;
    }
    pump();
  };
  const dialogs = new MutationObserver(sync);
  const viewport = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const crop = crops.get(entry.target);
      if (crop) crop.visible = entry.isIntersecting;
    }
    sync();
  });
  const dispose = () => {
    if (closed) return;
    closed = true;
    pending.clear();
    cancelAnimationFrame(frame);
    dialogs.disconnect();
    viewport.disconnect();
    document.removeEventListener('visibilitychange', sync);
    sheet.removeEventListener('webglcontextlost', fail);
    scene.dispose();
  };
  const fail = () => { dispose(); lost(); };
  sheet.addEventListener('webglcontextlost', fail);
  document.addEventListener('visibilitychange', sync);
  dialogs.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'aria-modal'] });
  sync();

  return {
    setMoving(value: boolean, pan: boolean) {
      panning = pan;
      if (moving === value || closed) return;
      moving = value;
      sync();
    },
    enqueue(job: () => Promise<void>) {
      pending.add(job);
      pump();
      return () => pending.delete(job);
    },
    add(canvas: HTMLCanvasElement, mesh: ArrayBuffer, projection: number[], resize: Crop['resize'], painted: Crop['painted']) {
      const holder = canvas.parentElement!;
      const output = canvas.getContext('2d');
      if (!output) throw new Error('Map canvas unavailable');
      const model = scene.add(mesh, projection);
      crops.set(holder, { output, model, resize, painted, x: 0, y: 0, visible: false });
      viewport.observe(holder);
      return {
        effects: model.effects, fps: model.fps,
        dispose() {
          viewport.unobserve(holder);
          crops.delete(holder);
          model.dispose();
          if (!closed) sync();
        },
      };
    },
    dispose,
  };
}
