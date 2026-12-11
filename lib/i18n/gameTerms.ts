/**
 * The glossary a translation keeps to: the game's own words for its terms, from arkpedia-data's
 * `game-terms` stage (data/game-terms.json). Japanese, Korean and Simplified Chinese take their
 * client's word ("Arts damage" is 術ダメージ, 마법 대미지, 法术伤害: magic, never "art"); a
 * language with no client takes the word a person decided for it, once per term.
 *
 * A translation that leaves a term's word out is reported, not refused: German and Russian
 * inflect, and a sentence can say a term another way. The report is what a person, or the
 * next AI pass, fixes.
 *
 * Which terms a text is held to depends on what the text is (`TermScope`), and every caller
 * says which:
 *   - `site`: the site's own text (menus, labels, explanations). Only the curated terms: a
 *     status name such as "Slow", "Shield" or "Move" is an ordinary word on a button, and a
 *     recruitment tag ("Guard" is 前衛タイプ on the Recruitment screen) is not how the class
 *     reads in a sentence.
 *   - `game`: the game's own text (a skill, a talent). Status and damage terms too, which the
 *     game itself links there.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { GameTerms } from './gameTermCheck';

export * from './gameTermCheck';

export const GAME_TERMS_FILE = 'data/game-terms.json';

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

/** The glossary in the data, or null where the data has none yet (a pin from before the stage).
 *  Server and scripts only. A file of another shape throws. */
export function readGameTerms(root: string = process.cwd()): GameTerms | null {
  const at = path.join(root, GAME_TERMS_FILE);
  if (!fs.existsSync(at)) return null;
  const data = JSON.parse(fs.readFileSync(at, 'utf8')) as unknown;
  if (!plain(data) || data.version !== 1 || !plain(data.terms)) throw new Error(`${GAME_TERMS_FILE} is not {"version":1,"terms":{...}}`);
  for (const [id, term] of Object.entries(data.terms)) {
    if (!plain(term) || typeof term.en !== 'string' || typeof term.kind !== 'string') throw new Error(`${GAME_TERMS_FILE}: ${id} has no English or kind`);
  }
  return data as unknown as GameTerms;
}
