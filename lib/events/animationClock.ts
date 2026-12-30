/** One clock per event stage. Keep the scene and its GPU resources alive between visits
 * to the viewport, but cancel every pending frame and freeze the remaining timer delays. */
export function createAnimationClock() {
  let running = false;
  let frame: number | null = null;
  let nextId = 0;
  const draws = new Set<FrameRequestCallback>();
  const timers = new Map<number, { callback: () => void; remaining: number; started: number; handle?: number }>();

  function tick(now: number) {
    frame = null;
    draws.forEach(draw => draw(now));
    scheduleFrame();
  }
  function scheduleFrame() {
    if (running && draws.size > 0 && frame === null) frame = requestAnimationFrame(tick);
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

  return {
    onFrame(draw: FrameRequestCallback) {
      draws.add(draw);
      scheduleFrame();
      return () => {
        draws.delete(draw);
        if (!draws.size) stopFrame();
      };
    },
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
    setRunning(next: boolean) {
      if (running === next) return;
      running = next;
      if (running) {
        scheduleFrame();
        timers.forEach((_, id) => startTimer(id));
      } else {
        stopFrame();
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
