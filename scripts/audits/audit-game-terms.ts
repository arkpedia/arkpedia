import fs from 'node:fs';
import path from 'node:path';
import { siteMessages } from '../../lib/i18n/catalogues';
import { readGameTerms, termProblems, undecidedTerms } from '../../lib/i18n/gameTerms';
import { STARTER_LANGUAGES } from '../../lib/i18n/languages';

/*
 * The shipped AI translations (lib/i18n/starter) against the game-term glossary
 * (lib/i18n/gameTerms.ts), as site text:
 *
 *   npm run audit:game-terms
 *
 * For Japanese, Korean and Simplified Chinese, each string whose English uses a game term and
 * whose translation leaves out that client's word for it. For the other languages, the terms
 * their strings use that nobody has decided a word for yet. Exits 1 on a missing client word.
 */
const glossary = readGameTerms();
if (!glossary) {
  console.log('data/game-terms.json is not in this data yet: nothing to check against.');
  process.exit(0);
}
const english = new Map(siteMessages().map(message => [message.key, message.english]));
let missing = 0;
for (const lang of STARTER_LANGUAGES) {
  const pack = JSON.parse(fs.readFileSync(path.join('lib/i18n/starter', `${lang}.json`), 'utf8')) as Record<string, string>;
  const undecided = new Map<string, number>();
  const problems: string[] = [];
  for (const [key, translation] of Object.entries(pack)) {
    const source = english.get(key);
    if (source === undefined) continue;
    for (const problem of termProblems(source, translation, lang, glossary, 'site', {})) {
      problems.push(`  ${key}: "${problem.en}" should read ${problem.expected.map(form => `"${form}"`).join(' or ')}\n      ${source}\n      ${translation}`);
    }
    for (const id of undecidedTerms(source, lang, glossary, 'site', {})) undecided.set(id, (undecided.get(id) ?? 0) + 1);
  }
  missing += problems.length;
  console.log(`${lang}: ${problems.length} strings without the client's word${undecided.size ? `; no word decided yet for ${[...undecided].map(([id, count]) => `${glossary.terms[id].en} (${id}, ${count})`).join(', ')}` : ''}`);
  for (const line of problems) console.log(line);
}
if (missing) process.exitCode = 1;
