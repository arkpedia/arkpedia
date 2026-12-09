import { useMemo } from 'react';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

/** A Stronghold record's name as the reader sees it, by its English key. */
export interface StrongholdNames {
  operator: (name: string) => string;
  alliance: (name: string) => string;
  pool: (name: string) => string;
  boss: (name: string) => string;
  strategy: (name: string) => string;
}

const asIs = (name: string) => name;

/**
 * The one place the companion turns a record key into the name a reader reads. The key
 * itself stays English everywhere else: it is what the icons, the saved marks and the
 * playbook look things up by, so a translated name must never be fed back into one.
 *
 * Operators read the game's own names where the reader's language has them (ja, ko,
 * zh-CN). Alliances, pools, bosses and strategies stay English until arkpedia-data
 * carries the clients' names for the mode; this hook is where they will be read.
 */
export function useStrongholdNames(): StrongholdNames {
  const official = useOfficialRecordNames();
  return useMemo(() => ({
    operator: official.operatorName,
    alliance: asIs,
    pool: asIs,
    boss: asIs,
    strategy: asIs,
  }), [official]);
}
