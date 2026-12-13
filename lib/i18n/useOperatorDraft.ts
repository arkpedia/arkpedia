import { useContext, useEffect, useState } from 'react';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { SiteTextContext } from './useSiteText';
import { operatorDraftPath, parseOperatorDraft, type OperatorDraft } from './operatorDraft';

// Record and story panels share one static file. Keep the most recently opened operators
// available across quick previews, without retaining the entire roster for a long visit.
const loads = new Map<string, Promise<OperatorDraft | null>>();

export function useOperatorDraft(id: string | null | undefined, language?: 'en') {
  const context = useContext(SiteTextContext);
  const lang = language ?? context.lang;
  const url = operatorDraftPath(lang, id);
  const [file, setFile] = useState<OperatorDraft | null>(null);
  useEffect(() => {
    if (!url || !id) return;
    let current = true;
    let load = loads.get(url);
    if (!load) {
      load = fetchAsset(url).then(async response => response.ok ? parseOperatorDraft(await response.json(), lang, id) : null).catch(() => null);
      if (loads.size >= 32) loads.delete(loads.keys().next().value!);
      loads.set(url, load);
    }
    load.then(found => {
      if (!found && loads.get(url) === load) loads.delete(url);
      if (current) setFile(found);
    });
    return () => { current = false; };
  }, [id, lang, url]);
  return file && file.lang === lang && file.id === id ? file : null;
}
