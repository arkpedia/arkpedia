import { fetchAsset } from '@/lib/assets/assetRetry';
import { useEffect, useState } from 'react';
import { storyReaderUrl } from '@/lib/story/storyRelease';
import { mapEvents, type TerraStop } from './terraChronology';

export function useTerraChronology() {
  const chronologyUrl = storyReaderUrl('chronology');
  const [events, setEvents] = useState<TerraStop[]>([]);
  useEffect(() => {
    const abort = new AbortController();
    fetchAsset(chronologyUrl, { signal: abort.signal })
      .then(res => res.ok ? res.json() : [])
      .then(records => { if (!abort.signal.aborted && Array.isArray(records)) setEvents(mapEvents(records)); })
      .catch(() => { if (!abort.signal.aborted) setEvents([]); });
    return () => abort.abort();
  }, [chronologyUrl]);
  return events;
}
