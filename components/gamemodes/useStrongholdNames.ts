import { useMemo } from 'react';
import { useOfficialEnemyStageNames, useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import type { StrongholdBoss } from '@/lib/gamemodes/stronghold';

/** A Stronghold record's name as the reader sees it, by its English key. */
export interface StrongholdNames {
  operator: (name: string) => string;
  alliance: (name: string) => string;
  pool: (name: string) => string;
  boss: (boss: Pick<StrongholdBoss, 'name' | 'slug'>) => { text: string; lang?: string };
  strategy: (name: string) => string;
}

const asIs = (name: string) => name;

/**
 * The one place the companion turns a record key into the name a reader reads. The key
 * itself stays English everywhere else: it is what the icons, the saved marks and the
 * playbook look things up by, so a translated name must never be fed back into one.
 *
 * Operators and bosses read the game's names in the reader's language when available.
 * Mode-specific alliances, pools and strategies still use their English records.
 */
export function useStrongholdNames(): StrongholdNames {
  const official = useOfficialRecordNames();
  const enemies = useOfficialEnemyStageNames(true);
  return useMemo(() => ({
    operator: official.operatorName,
    alliance: asIs,
    pool: asIs,
    boss: boss => {
      const text = enemies.enemy(boss.slug);
      return text ? { text, lang: enemies.lang } : { text: boss.name };
    },
    strategy: asIs,
  }), [official, enemies]);
}
