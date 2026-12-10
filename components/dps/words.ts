import { useMemo } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { rankLabel } from '@/lib/dps/calculator';
import { DPS_MODEL_TEXT, wordModel, type ModelSaying } from '@/lib/dps/strings';
import { DPS_TEXT } from './strings';

/** The DPS Calculator's words: its own text (`t`), and what the model says about a build (`word`). */
export function useDpsWords() {
  const t = useSiteText(DPS_TEXT);
  const model = useSiteText(DPS_MODEL_TEXT);
  return useMemo(() => {
    const word = (saying: ModelSaying, separator?: string) => wordModel(model, saying, separator);
    return {
      t,
      /** Words one model message by key, as the PNG export does. */
      model,
      word,
      /** A skill rank: 7 → "Lv 7", 10 → "M3". */
      rankLabel: (rank: number) => word(rankLabel(rank)),
    };
  }, [t, model]);
}
