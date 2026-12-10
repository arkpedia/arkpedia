import type { TextParams } from '@/lib/i18n/siteText';
import type { PLANNER_TEXT } from '@/components/planner/strings';

/** A message of the planner's catalogue (components/planner/strings.ts). */
export type PlannerKey = keyof typeof PLANNER_TEXT.messages & string;

/**
 * What a planner helper has to say: one of the planner's messages by key, worded by the page in
 * the reader's language. A value may itself be a phrase ("the Factory", "a run or a shop"),
 * worded first and put in its place.
 */
export interface Phrase {
  key: PlannerKey;
  params?: Record<string, string | number | Phrase>;
}

/** A phrase in words, through `say` (the page's useSiteText, or the English in a test). */
export function wordPhrase(phrase: Phrase, say: (key: PlannerKey, params?: TextParams) => string): string {
  if (!phrase.params) return say(phrase.key);
  const params: TextParams = {};
  for (const [name, value] of Object.entries(phrase.params)) params[name] = typeof value === 'object' ? wordPhrase(value, say) : value;
  return say(phrase.key, params);
}
