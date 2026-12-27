import { useEffect, useMemo, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { loadOperatorSearchIndex, OPERATOR_SEARCH_PATH, type OperatorSearchIndex } from './operatorSearch';

const loads = new Map<string, Promise<OperatorSearchIndex>>();
const EMPTY: OperatorSearchIndex = { operators: [], temporary: [] };

/** Share one catalogue request per release across operator search fields. */
export function useOperatorSearchCatalogue(enabled: boolean) {
  const url = useContentUrl()(OPERATOR_SEARCH_PATH);
  const [state, setState] = useState<{ url: string; index: OperatorSearchIndex } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let pending = loads.get(url);
    if (!pending) {
      pending = loadOperatorSearchIndex(url);
      loads.set(url, pending);
      pending.catch(() => loads.delete(url));
    }
    pending.then(index => {
      if (active) setState({ url, index });
    }).catch(() => {
      if (active) setState({ url, index: EMPTY });
    });
    return () => { active = false; };
  }, [enabled, url]);

  const { operators, temporary = EMPTY.temporary } = state?.url === url ? state.index : EMPTY;
  const aliases = useMemo(() => new Map(operators.flatMap(operator =>
    operator.aliases?.length ? [[operator.name, operator.aliases] as const] : [])), [operators]);
  return { operators, temporary, aliases, loading: enabled && state?.url !== url };
}
