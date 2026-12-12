/**
 * The fixed sentences an operator record writes in English: a promotion's prerequisite and
 * upgrades ("Raise Shaw to Elite 1 Level 60.", "DP cost +2 .") and when a file unlocks
 * ("Unlocked at 25 trust"). Read here as kinds with their numbers and names, so the page can
 * word them in the reader's language (components/operators/recordLineWords.ts).
 *
 * A sentence no pattern reads stays `{ kind: 'text' }` and prints as the record wrote it.
 */

export type PromotionPrerequisite =
  | { kind: 'level'; name: string | null; elite: number | null; level: number }
  | { kind: 'text'; text: string };

export type PromotionUpgrade =
  | { kind: 'attributes' | 'range' | 'trait' | 'modules' }
  | { kind: 'dp' | 'block'; amount: number }
  | { kind: 'skill' | 'talent' | 'improved'; name: string }
  | { kind: 'becomes'; from: string; to: string }
  | { kind: 'text'; text: string };

export type FileUnlock =
  | { kind: 'trust'; trust: number }
  | { kind: 'elite'; elite: number }
  | { kind: 'default' | 'obtain' }
  | { kind: 'form'; form: string }
  | { kind: 'trustWith'; trust: number; operator: string; atLeast: boolean }
  | { kind: 'text'; text: string };

/** "Raise Shaw to Elite 1 Level 60." or, on a few records, "Level 45". */
export function readPrerequisite(english: string): PromotionPrerequisite {
  const text = english.trim();
  const match = /^(?:Raise (.+?) to )?(?:Elite (\d) )?Level (\d+)\.?$/.exec(text);
  return match
    ? { kind: 'level', name: match[1] ?? null, elite: match[2] ? Number(match[2]) : null, level: Number(match[3]) }
    : { kind: 'text', text };
}

const FIXED: Record<string, 'attributes' | 'range' | 'trait' | 'modules'> = {
  'Maximum attributes increased': 'attributes',
  'Maximum atributes increased': 'attributes',
  'Range extended': 'range',
  'Trait improved': 'trait',
  'Operator Modules available': 'modules',
};

function readOne(sentence: string): PromotionUpgrade {
  const text = sentence.trim().replace(/\s*\.$/, '');
  if (Object.hasOwn(FIXED, text)) return { kind: FIXED[text] };
  let match = /^DP cost \+(\d+)$/.exec(text);
  if (match) return { kind: 'dp', amount: Number(match[1]) };
  match = /^Block(?: count)? \+(\d+)$/.exec(text);
  if (match) return { kind: 'block', amount: Number(match[1]) };
  match = /^New skill: (.+)$/.exec(text);
  if (match) return { kind: 'skill', name: match[1].trim() };
  match = /^New talents? ?: (.+)$/.exec(text);
  if (match) return { kind: 'talent', name: match[1].trim() };
  match = /^(.+) becomes (.+)$/.exec(text);
  if (match) return { kind: 'becomes', from: match[1].trim(), to: match[2].trim() };
  match = /^(.+) improved$/.exec(text);
  if (match) return { kind: 'improved', name: match[1].trim() };
  return { kind: 'text', text: sentence.trim() };
}

/** One record line may hold two sentences ("Maximum attributes increased. DP cost +1 ."). */
export function readUpgrade(english: string): PromotionUpgrade[] {
  const sentences = english.split(/(?<=\.)\s+(?=Maximum|DP cost|Block|Range|Trait|Operator Modules|New )/);
  const read = sentences.map(readOne);
  return read.some(line => line.kind === 'text') ? [{ kind: 'text', text: english.trim() }] : read;
}

export function readFileUnlock(english: string): FileUnlock {
  const text = english.trim();
  let match = /^Unlocked at (\d+) trust$/i.exec(text) ?? /^FAVOR (\d+)$/.exec(text);
  if (match) return { kind: 'trust', trust: Number(match[1]) };
  match = /^Unlocked at E(\d)$/.exec(text);
  if (match) return { kind: 'elite', elite: Number(match[1]) };
  if (text === 'Unlocked by default') return { kind: 'default' };
  if (text === 'Obtain the operator') return { kind: 'obtain' };
  match = /^Unlocked with (.+) form$/.exec(text);
  if (match) return { kind: 'form', form: match[1] };
  match = /^Have (at least )?(\d+)% Trust with (.+)$/.exec(text);
  if (match) return { kind: 'trustWith', trust: Number(match[2]), operator: match[3], atLeast: !!match[1] };
  return { kind: 'text', text };
}
