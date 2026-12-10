import { useEffect, useState } from 'react';
import { publishLiveLanguages } from '@/lib/i18n/liveLanguages';
import { isManagedPage, type ManagedPage, type PublicPageVisibility } from './settings';

const DEFAULT: PublicPageVisibility = { listed: [], refreshAfterMs: 60_000 };

export function usePageDiscovery(enabled = true): PublicPageVisibility {
  const [settings, setSettings] = useState(DEFAULT);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: number;
    let loading = false;
    async function read() {
      if (document.hidden || loading) return;
      loading = true;
      window.clearTimeout(timer);
      let delay = 60_000;
      try {
        const response = await fetch('/api/page-visibility', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Page visibility could not be loaded');
        const next: PublicPageVisibility = await response.json();
        if (controller.signal.aborted) return;
        const pages = { ...next, listed: next.listed.filter(isManagedPage) };
        publishLiveLanguages(next.languages);
        setSettings(previous => JSON.stringify(previous) === JSON.stringify(pages) ? previous : pages);
        if (Number.isFinite(next.refreshAfterMs)) delay = Math.max(100, Math.min(delay, next.refreshAfterMs));
      } catch {
        // Keep the last confirmed listing during a transient refresh failure.
      } finally {
        loading = false;
        if (!controller.signal.aborted) timer = window.setTimeout(read, delay);
      }
    }
    void read();
    window.addEventListener('focus', read);
    window.addEventListener('arkpedia:navigation-saved', read);
    document.addEventListener('visibilitychange', read);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('focus', read);
      window.removeEventListener('arkpedia:navigation-saved', read);
      document.removeEventListener('visibilitychange', read);
    };
  }, [enabled]);
  return enabled ? settings : DEFAULT;
}

export function usePageVisibility(enabled = true): readonly ManagedPage[] {
  return usePageDiscovery(enabled).listed;
}
