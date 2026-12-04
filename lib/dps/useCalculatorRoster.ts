import { useEffect, useMemo, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import type { Profile } from './calculator';
import { calculatorRosterVersion, loadDpsCatalogue, mergeCalculatorProfiles, type CalculatorRoster } from './survivalRoster';

export function useCalculatorRoster(reviewed: Profile[], enabled = true) {
  const contentUrl = useContentUrl();
  const [roster, setRoster] = useState<CalculatorRoster>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const path = '/dps-roster.json';
    void loadDpsCatalogue<CalculatorRoster>(contentUrl(path), path, controller.signal, value =>
      value?.version === calculatorRosterVersion && Array.isArray(value.operators),
    ).then(value => {
      if (!controller.signal.aborted) { setRoster(value); setError(false); }
    }).catch(() => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [attempt, contentUrl, enabled]);

  const profiles = useMemo(() => roster ? mergeCalculatorProfiles(roster, reviewed) : reviewed, [roster, reviewed]);
  return { roster, profiles, error, retry: () => { setError(false); setAttempt(value => value + 1); } };
}
