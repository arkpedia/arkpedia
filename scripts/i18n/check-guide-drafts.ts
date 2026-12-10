import fs from 'node:fs';
import path from 'node:path';
import { getAllOperators } from '../../lib/operators/operators';
import { STARTER_LANGUAGES } from '../../lib/i18n/languages';
import { guideDraftProblems, guideRoster, sourceOfficialName } from '../../lib/i18n/guideDrafts';
import type { OfficialNamesSource } from '../../lib/i18n/officialRecordNames';

/*
 * Checks the shipped guide drafts (lib/i18n/guide-drafts/<lang>.json) against the English they
 * translate: every key is a current line, every number the English states is kept, and every
 * operator it names is named, by the client's official name or the English one.
 * `npx tsx scripts/i18n/check-guide-drafts.ts [lang]` prints each problem and exits 1 on any.
 * test-guide-text.ts runs the same check.
 */
const names = fs.existsSync('data/official-names.json') ? JSON.parse(fs.readFileSync('data/official-names.json', 'utf8')) as OfficialNamesSource : null;
const sites = getAllOperators().map(op => op.name);
const sources = JSON.parse(fs.readFileSync('lib/i18n/guide-drafts/sources.json', 'utf8')) as Record<string, Record<string, string>>;
const wanted = process.argv[2] ? [process.argv[2]] : STARTER_LANGUAGES;
let failed = false;
for (const lang of wanted) {
  const file = path.join('lib/i18n/guide-drafts', `${lang}.json`);
  if (!fs.existsSync(file)) { console.log(`${lang}: no drafts`); continue; }
  const drafts = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, Record<string, string>>;
  const problems = guideDraftProblems(sources, drafts, guideRoster(sites, sourceOfficialName(names, lang)));
  const count = Object.values(drafts).reduce((sum, lines) => sum + Object.keys(lines).length, 0);
  const total = Object.values(sources).reduce((sum, lines) => sum + Object.keys(lines).length, 0);
  console.log(`${lang}: ${count} of ${total} lines drafted, ${problems.length} problems`);
  for (const problem of problems) console.log(`  ${problem.id} ${problem.key}: ${problem.problem}`);
  if (problems.length) failed = true;
}
process.exit(failed ? 1 : 0);
