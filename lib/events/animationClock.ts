/** One clock per event stage. Keep the scene and its GPU resources alive between visits
 * to the viewport, but cancel every pending frame and freeze the remaining timer delays. */
export function createAnimationClock() {
  let running = false;
  let still = false;
  let dirty = false;
  let compositeDirty = false;
  const composites = new Set<FrameRequestCallback>();
  let frame: number | null = null;
  let nextId = 0;
  const draws = new Set<FrameRequestCallback>();
  const timers = new Map<number, { callback: () => void; remaining: number; started: number; handle?: number }>();

  function tick(now: number) {
    frame = null;
    const repaint = running || dirty;
    dirty = compositeDirty = false;
    // The room uploads the chibis' canvases. Even when a model arrives after
    // the room, its first pose must be ready before compositing that frame.
    if (repaint) draws.forEach(draw => draw(now));
    composites.forEach(draw => draw(now));
    scheduleFrame();
  }
  function scheduleFrame() {
    const requested = running || (still && (dirty || compositeDirty));
    if (requested && (draws.size || composites.size) && frame === null) frame = requestAnimationFrame(tick);
  }
  function stopFrame() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  }
  function startTimer(id: number) {
    const timer = timers.get(id)!;
    timer.started = performance.now();
    timer.handle = window.setTimeout(() => {
      timers.delete(id);
      timer.callback();
    }, timer.remaining);
  }
  function setTimeout(callback: () => void, delay: number) {
    const id = ++nextId;
    timers.set(id, { callback, remaining: delay, started: 0 });
    if (running) startTimer(id);
    return id;
  }
  function clearTimeout(id: number) {
    window.clearTimeout(timers.get(id)?.handle);
    timers.delete(id);
  }

  function invalidate() {
    dirty = true;
    scheduleFrame();
  }
  function invalidateComposite() {
    compositeDirty = true;
    scheduleFrame();
  }
  function subscribe(collection: Set<FrameRequestCallback>, draw: FrameRequestCallback) {
    collection.add(draw);
    invalidate();
    return () => {
      collection.delete(draw);
      if (!draws.size && !composites.size) stopFrame();
    };
  }
  return {
    onFrame: (draw: FrameRequestCallback) => subscribe(draws, draw),
    onComposite: (draw: FrameRequestCallback) => subscribe(composites, draw),
    invalidate,
    invalidateComposite,
    get running() { return running; },
    setTimeout,
    clearTimeout,
    repeat(callback: () => void, delay: number) {
      function run() {
        id = setTimeout(run, delay);
        callback();
      }
      let id = setTimeout(run, delay);
      return () => clearTimeout(id);
    },
    // A visible still repaints only on asset arrival, a resize or a user edit.
    // Hidden stages retain those requests until they come back into view.
    setRunning(next: boolean, paintStill = false) {
      still = !next && paintStill;
      if (running === next) {
        if (still || running) scheduleFrame();
        else stopFrame();
        return;
      }
      running = next;
      if (running) {
        scheduleFrame();
        timers.forEach((_, id) => startTimer(id));
      } else {
        stopFrame();
        scheduleFrame();
        const now = performance.now();
        timers.forEach(timer => {
          window.clearTimeout(timer.handle);
          timer.remaining = Math.max(0, timer.remaining - (now - timer.started));
          timer.handle = undefined;
        });
      }
    },
  };
}
