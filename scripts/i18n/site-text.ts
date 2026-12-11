import fs from 'node:fs';
import { siteMessages } from '../../lib/i18n/catalogues';
import { STARTER_LANGUAGES } from '../../lib/i18n/languages';
import { draftProblem, draftTermNotes } from './draftChecks';
import { readGameTerms } from '../../lib/i18n/gameTerms';

/*
 * The AI translations of the site's interface text, one language at a time, so several
 * translators can work at once without touching each other's files:
 *
 *   npm run i18n:text status                          how much of each language is translated, by feature
 *   npm run i18n:text missing <lang> [features] [out] the English a language still lacks, as JSON to translate
 *                                                     (features: comma-separated, e.g. "dps,base"; out: a file)
 *   npm run i18n:text check <lang> <file>             what is wrong with a translated file (exit 1 on anything), and
 *                                                     for ja, ko and zh-CN the game terms written without the
 *                                                     client's word (notes, read each: draftTermNotes)
 *   npm run i18n:text apply <lang> <file>             check it, then write it into lib/i18n/starter/<lang>.json
 *
 * A translated file is the missing file with each English value replaced: the same keys, a
 * translation for each. `apply` takes only a file with no problems, keeps what the pack
 * already holds, and writes the pack in the site's own message order. The rules a translation
 * must meet are in draftChecks.ts; test-site-languages applies the same ones to every pack.
 */

const messages = siteMessages();
const english = new Map(messages.map(message => [message.key, message.english]));
const packFile = (lang: string) => `lib/i18n/starter/${lang}.json`;
const readPack = (lang: string): Record<string, string> => (fs.existsSync(packFile(lang)) ? JSON.parse(fs.readFileSync(packFile(lang), 'utf8')) : {});
const featureOf = (key: string) => key.slice(0, key.indexOf(':'));

function language(lang: string | undefined): string {
  if (!lang || !STARTER_LANGUAGES.includes(lang)) throw new Error(`Name a language: ${STARTER_LANGUAGES.join(', ')}`);
  return lang;
}

function problems(lang: string, draft: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [key, value] of Object.entries(draft)) {
    const source = english.get(key);
    if (source === undefined) { found.push(`${key}: not a message the site has`); continue; }
    const problem = draftProblem(lang, source, value);
    if (problem) found.push(`${key}: ${problem}`);
  }
  return found;
}

function readDraft(file: string | undefined): Record<string, string> {
  if (!file) throw new Error('Name the translated file.');
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
}

const [command, ...args] = process.argv.slice(2);
if (command === 'status') {
  const features = [...new Set(messages.map(message => featureOf(message.key)))];
  console.log(`${messages.length} messages in ${features.length} features`);
  for (const lang of STARTER_LANGUAGES) {
    const pack = readPack(lang);
    const lacking = features.map(feature => [feature, messages.filter(message => featureOf(message.key) === feature && !(message.key in pack)).length] as const).filter(([, count]) => count);
    const held = messages.filter(message => message.key in pack).length;
    console.log(`${lang.padEnd(6)} ${String(held).padStart(5)} / ${messages.length}${lacking.length ? `   lacks ${lacking.map(([feature, count]) => `${feature} ${count}`).join(', ')}` : ''}`);
  }
} else if (command === 'missing') {
  const lang = language(args[0]);
  const wanted = args[1] && !args[1].endsWith('.json') ? new Set(args[1].split(',')) : null;
  const out = args.find(arg => arg.endsWith('.json'));
  const pack = readPack(lang);
  const lacking = Object.fromEntries(messages.filter(message => !(message.key in pack) && (!wanted || wanted.has(featureOf(message.key)))).map(message => [message.key, message.english]));
  const json = `${JSON.stringify(lacking, null, 2)}\n`;
  if (out) { fs.writeFileSync(out, json); console.error(`${Object.keys(lacking).length} messages written to ${out}`); } else process.stdout.write(json);
} else if (command === 'check' || command === 'apply') {
  const lang = language(args[0]);
  const draft = readDraft(args[1]);
  const found = problems(lang, draft);
  const glossary = readGameTerms();
  const notes = Object.entries(draft).flatMap(([key, value]) => (english.has(key) && typeof value === 'string' ? draftTermNotes(lang, english.get(key)!, value, glossary).map(note => `${key}: ${note}`) : []));
  console.log(`${lang}: ${Object.keys(draft).length} messages, ${found.length} problems, ${notes.length} term notes`);
  for (const problem of found) console.log(`  ${problem}`);
  for (const note of notes) console.log(`  note ${note}`);
  if (found.length) process.exit(1);
  if (command === 'apply') {
    const merged = { ...readPack(lang), ...draft };
    const ordered = Object.fromEntries(messages.filter(message => message.key in merged).map(message => [message.key, merged[message.key]]));
    fs.writeFileSync(packFile(lang), `${JSON.stringify(ordered, null, 2)}\n`);
    console.log(`${packFile(lang)}: ${Object.keys(ordered).length} of ${messages.length} messages`);
  }
} else {
  console.log('npm run i18n:text status | missing <lang> [features] [out.json] | check <lang> <file> | apply <lang> <file>');
  process.exit(command ? 1 : 0);
}
