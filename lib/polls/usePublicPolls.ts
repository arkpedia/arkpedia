import { useEffect, useState } from 'react';
import type { PublicPolls } from './settings';

export function usePublicPolls(initialTimeoutMs?: number) {
  const [polls, setPolls] = useState<PublicPolls | null>(null), [error, setError] = useState(false);
  useEffect(() => {
    let controller: AbortController | undefined, stopped = false;
    let timer: number, deadline: number | undefined, loading = false;
    async function load() {
      if (loading || document.hidden) return;
      loading = true;
      window.clearTimeout(timer);
      let delay = 30_000;
      const first = !controller;
      const request = new AbortController();
      controller = request;
      if (first && initialTimeoutMs) deadline = window.setTimeout(() => request.abort(),initialTimeoutMs);
      try {
        const response = await fetch('/api/polls/settings',{cache:'no-store',signal:request.signal});
        if (!response.ok) throw Error();
        const next: PublicPolls = await response.json();
        if (stopped) return;
        setPolls(next); setError(false);
        for (const poll of Object.values(next)) {
          if (poll.open && poll.closesAt !== null) delay = Math.min(delay, Math.max(500, poll.closesAt - Date.now()));
        }
      } catch { if (!stopped) { setPolls(null); setError(true); } }
      finally {
        window.clearTimeout(deadline);
        loading = false;
        if (!stopped) timer = window.setTimeout(load,delay);
      }
    }
    void load(); window.addEventListener('focus',load); document.addEventListener('visibilitychange',load);
    return () => { stopped = true; controller?.abort(); window.clearTimeout(deadline); window.clearTimeout(timer); window.removeEventListener('focus',load); document.removeEventListener('visibilitychange',load); };
  },[initialTimeoutMs]);
  return {polls,error};
}
