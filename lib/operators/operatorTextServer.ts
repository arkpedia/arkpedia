import type { BaseSkillGlossary } from './baseSkillGlossary';
import { combatKeywordsFor, type CombatKeywordSupplement } from './combatGlossary';
import type { Operator } from './operatorTextTypes';
import type { BaseSkillKeyword } from './operatorTypes';
import { enrichOperatorText, type Translation } from './operatorTranslations';
import { readShippedTable } from '@/lib/content/shippedTable';

// Cache resolved data only. Workers cannot await another request's ASSETS fetch.
let combat: [BaseSkillKeyword[], CombatKeywordSupplement] | undefined;
async function combatRecords() {
  if (combat) return combat;
  combat = await Promise.all([
    process.env.ARKPEDIA_WORKER === '1'
      ? readShippedTable<BaseSkillKeyword[]>('combat-keywords.json')
      : import('@/data/combat-keywords.json').then(module => module.default as BaseSkillKeyword[]),
    process.env.ARKPEDIA_WORKER === '1'
      ? readShippedTable<CombatKeywordSupplement>('combat-keyword-supplement.json')
      : import('@/data/combat-keyword-supplement.json').then(module => module.default as CombatKeywordSupplement),
  ]);
  return combat;
}

let legacy: [Record<string, Translation>, BaseSkillGlossary] | undefined;
async function legacyRecords() {
  if (legacy) return legacy;
  legacy = await Promise.all([
    process.env.ARKPEDIA_WORKER === '1'
      ? readShippedTable<Record<string, Translation>>('operator-translations.json')
      : import('@/data/operator-translations.json').then(module => module.default as Record<string, Translation>),
    process.env.ARKPEDIA_WORKER === '1'
      ? readShippedTable<BaseSkillGlossary>('base-skill-glossary.json')
      : import('@/data/base-skill-glossary.json').then(module => module.default as BaseSkillGlossary),
  ]);
  return legacy;
}

/** Backfill old published pages from the checked deployment's canonical data snapshot.
 * Newly compiled releases already carry the result and never read this fallback. */
export async function completeOperatorText<P extends { operator: Operator }>(page: P): Promise<P> {
  const { operator } = page;
  if (operator.operatorTextVersion === 7) return page;
  const [keywords, supplement] = await combatRecords();
  if (operator.operatorTextVersion === 6) {
    // v6 has already translated the records. Applying the translation a second
    // time would also translate rawName and discard the original CN spelling.
    const combatKeywords = combatKeywordsFor(operator, keywords, supplement);
    return { ...page, operator: { ...operator, combatKeywords, operatorTextVersion: 7 } };
  }
  const [translations, glossary] = await legacyRecords();
  return { ...page, operator: enrichOperatorText(operator, translations, keywords, glossary, supplement) };
}
