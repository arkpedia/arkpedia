import fs from 'node:fs';
import path from 'node:path';
import { getAllOperators } from '../../lib/operators/operators';
import { getSkillList } from '../../lib/operators/operatorTypes';
import { guideLines } from '../../lib/i18n/guideText';

/*
 * The English the shipped guide drafts translate, by operator game id and line key:
 * lib/i18n/guide-drafts/sources.json, and each operator's site name (operators.json, for Admin
 * Preview's overview). Run after the records' guides change, then draft the
 * new lines in every language (`--context` also writes a list with operator and skill names
 * for whoever drafts). Guide edits made in Admin are not in the records, so they get no draft.
 */
const out = path.resolve('lib/i18n/guide-drafts/sources.json');
const sources: Record<string, Record<string, string>> = {};
const names: Record<string, string> = {};
const context: { id: string; operator: string; skill: string | null; key: string; english: string }[] = [];
for (const op of getAllOperators().sort((a, b) => (a.internalName ?? '').localeCompare(b.internalName ?? ''))) {
  if (!op.internalName) continue;
  const skills = getSkillList(op);
  const lines = guideLines(skills);
  if (!lines.length) continue;
  sources[op.internalName] = Object.fromEntries(lines.map(line => [line.key, line.english]));
  names[op.internalName] = op.name;
  for (const line of lines) context.push({ id: op.internalName, operator: op.name, skill: skills[Number(line.field.slice(1)) - 1]?.name ?? null, key: line.key, english: line.english });
}
fs.writeFileSync(out, `${JSON.stringify(sources, null, 1)}\n`);
fs.writeFileSync(path.join(path.dirname(out), 'operators.json'), `${JSON.stringify(names, null, 1)}\n`);
console.log(`Wrote ${context.length} lines for ${Object.keys(sources).length} operators to ${path.relative(process.cwd(), out)}`);
const at = process.argv.indexOf('--context');
if (at > 0 && process.argv[at + 1]) fs.writeFileSync(process.argv[at + 1], `${JSON.stringify(context, null, 1)}\n`);
