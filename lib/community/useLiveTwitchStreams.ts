import { useEffect, useState } from 'react';
import type { Edition } from '@/lib/edition/editions';
import type { TwitchStream } from './twitch';

/** Live status is verified separately from the page's static content release. */
export function useLiveTwitchStreams(edition: Edition = 'arknights', loadArknights?: (options: RequestInit) => Promise<Response>) {
  const [state, setState] = useState<{ edition: Edition; streams: TwitchStream[]; available: boolean } | null>(null);
  useEffect(() => {
    let disposed = false;
    let request: AbortController | null = null;
    let expires: ReturnType<typeof setTimeout> | undefined;
    const clear = () => setState({ edition, streams: [], available: false });
    const refresh = async () => {
      if (document.visibilityState === 'hidden' || request) return;
      const controller = new AbortController();
      request = controller;
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const options: RequestInit = { cache: 'no-store', signal: controller.signal };
        const response = edition === 'endfield'
          ? await fetch('/api/twitch-streams?edition=endfield', options)
          : await (loadArknights ? loadArknights(options) : fetch('/api/twitch-streams', options));
        if (!response.ok) throw new Error('Live feed unavailable');
        const data = await response.json();
        if (data.available !== true || !Array.isArray(data.streams)) throw new Error('Invalid live feed');
        if (!disposed && request === controller && !controller.signal.aborted) {
          clearTimeout(expires);
          setState({ edition, streams: data.streams, available: true });
          // A stalled or sleeping tab must not retain a LIVE badge indefinitely.
          expires = setTimeout(clear, 60000);
        }
      } catch {
        if (!disposed && request === controller) clear();
      } finally {
        clearTimeout(timeout);
        if (request === controller) request = null;
      }
    };
    const visibility = () => {
      if (document.visibilityState === 'hidden') {
        request?.abort();
        request = null;
        clearTimeout(expires);
        clear();
      } else void refresh();
    };
    void refresh();
    const interval = setInterval(() => void refresh(), 30000);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('focus', refresh);
    return () => {
      disposed = true;
      request?.abort();
      clearTimeout(expires);
      clearInterval(interval);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('focus', refresh);
    };
  }, [edition, loadArknights]);
  // Never flash the last edition's live cards while the new request is in flight.
  return state?.edition === edition
    ? { streams: state.streams, available: state.available, loading: false }
    : { streams: [], available: true, loading: true };
}
