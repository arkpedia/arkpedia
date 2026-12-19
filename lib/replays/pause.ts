const paused = () => new DOMException('Paused', 'AbortError');

export function ensureReplayActive(signal: AbortSignal) {
  if (signal.aborted) throw paused();
}

/** Admission, cloud and game pacing share pause behavior but have independent timers. */
export async function waitForReplay(ms: number, signal: AbortSignal) {
  ensureReplayActive(signal);
  await new Promise<void>((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(paused());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}
