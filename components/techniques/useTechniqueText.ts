import { techniqueNote } from '@/lib/techniques/techniqueNotes';
import { useMemo } from 'react';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { currentTechniqueText } from '@/lib/techniques/techniqueText';
import type { TechniqueKind } from '@/lib/techniques/techniqueKinds';
import type { SynergyBuff } from '@/lib/techniques/synergyBuffs';
import { TECHNIQUES_TEXT } from './strings';

type Key = keyof typeof TECHNIQUES_TEXT.messages;

/** The English kinds and buffs stay the keys (the address's ?kind= and ?buff=); these are
 *  the words shown for them. */
const KIND_KEYS: Record<TechniqueKind, Key> = {
  'Crowd control': 'kind.crowdControl',
  Debuffs: 'kind.debuffs',
  Damage: 'kind.damage',
  Defense: 'kind.defense',
  'SP & skills': 'kind.sp',
  Utility: 'kind.utility',
  Other: 'kind.other',
};
const BUFF_KEYS: Record<SynergyBuff, Key> = {
  ATK: 'buff.atk',
  ASPD: 'buff.aspd',
  DEF: 'buff.def',
  'Max HP': 'buff.maxHp',
  'HP recovery': 'buff.hpRecovery',
  Protection: 'buff.protection',
  SP: 'buff.sp',
  'DP & redeploy': 'buff.dp',
  Ammo: 'buff.ammo',
  Damage: 'buff.damage',
  Other: 'buff.other',
};

/** The techniques catalogue, with a technique's kind and a synergy's buff worded. */
export function useTechniqueText() {
  const t = useSiteText(TECHNIQUES_TEXT);
  const record = useRecordEditorialText('record-techniques');
  return useMemo(() => ({
    t,
    kind: (kind: TechniqueKind) => t(KIND_KEYS[kind]),
    buff: (buff: SynergyBuff) => t(BUFF_KEYS[buff]),
    /** A technique's name and definition in the reader's language where translated (record-techniques):
     *  `{ text, lang }`, lang set where the text is not in the page's language. The English name stays the key. */
    name: (name: string) => record(name, 'name', name),
    definition: (name: string, definition: string) => {
      const note = techniqueNote(name, definition);
      return note ? { text: t(note), lang: undefined } : record(name, 'definition', currentTechniqueText(name, 'definition', definition));
    },
    /** An umbrella's note on how its members stack (UMBRELLA_DESCRIPTIONS). */
    umbrella: (name: string, note: string) => record(name, 'umbrella', currentTechniqueText(name, 'umbrella', note)),
  }), [t, record]);
}
