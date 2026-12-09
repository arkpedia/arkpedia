import { useCallback, useEffect, useState } from 'react';
import { SaidError, saidOf, type Said } from '@/lib/i18n/said';

const REFRESH_MS = 30_000;

/** Why results are missing: the server's own words, or that they could not be had at all. */
export type PollResultsError = Said<'unavailable' | 'loadFailed'>;

export function usePollResults<T>(request: (signal: AbortSignal) => Promise<Response>, validate: (value: T) => boolean, enabled = true) {
  const [result, setResult] = useState<T | null>(null);
  const [error, setError] = useState<PollResultsError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt(value => value + 1), []);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let lastRequest = -Infinity;
    let loading = false;
    const refresh = async () => {
      if (document.hidden || loading || performance.now() - lastRequest < REFRESH_MS) return;
      loading = true;
      lastRequest = performance.now();
      try {
        const response = await request(controller.signal);
        const data = await response.json();
        if (!response.ok || !validate(data)) throw data?.error != null ? Error(data.error) : new SaidError('unavailable', 'Results are temporarily unavailable.');
        if (!controller.signal.aborted) {
          setResult(data);
          setError(null);
        }
      } catch (error) {
        if (!controller.signal.aborted) setError(saidOf(error, 'loadFailed'));
      } finally {
        loading = false;
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [attempt, enabled, request, validate]);
  return { result, error, retry };
}
