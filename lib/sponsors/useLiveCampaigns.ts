import { useEffect, useState } from 'react';
import { publicFeedOptions } from '@/lib/edition/liveApi';
import type { SponsorCampaignTable } from './campaigns';

/** One check for the entire page, including an open drawer. Keep the last
 * successful snapshot during a temporary network or storage failure. The Endfield site
 * passes www's address: its campaigns are kept here. */
export function useLiveCampaigns(enabled: boolean, endpoint = '/api/sponsor-campaigns') {
  const [kept, setKept] = useState<{ endpoint: string; table: SponsorCampaignTable }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let pending = false;
    let timer: number;
    let lastSuccess = -Infinity;
    let signature: string | undefined;
    async function refresh() {
      const started = performance.now();
      // The endpoint allows 15 seconds of browser caching. A tab return
      // starts a new polling cycle so the old one can't fire just after it.
      if (pending || document.hidden || started - lastSuccess < 15_000) return;
      window.clearTimeout(timer);
      pending = true;
      try {
        const response = await fetch(endpoint, publicFeedOptions(controller.signal));
        if (!response.ok) return;
        const next: SponsorCampaignTable = await response.json();
        if (controller.signal.aborted) return;
        lastSuccess = started;
        // The server clock seeds hydration. SponsoredSlot watches the actual
        // boundaries locally, so a clock tick alone needn't render every page.
        const content = JSON.stringify({ ...next, now: undefined });
        if (signature !== content) {
          signature = content;
          setKept({ endpoint, table: next });
        }
      } catch { /* Keep the campaign already on screen. */ }
      finally {
        pending = false;
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 60_000);
      }
    }
    void refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, endpoint]);
  // The other edition's table stands for nothing here, until this page's own arrives.
  return enabled && kept?.endpoint === endpoint ? kept.table : undefined;
}
