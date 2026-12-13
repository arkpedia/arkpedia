import fs from 'node:fs';
import path from 'node:path';
import { OPERATOR_DRAFT_LANGUAGES, operatorDraftPath, parseOperatorDraft, type OperatorDraft } from '../../lib/i18n/operatorDraft';
import { buildSynergyGroups } from '../../lib/techniques/buildSynergyGroups';
import { packScopedWords, scopedCombatWords, type CombatKeywordSupplement } from '../../lib/operators/combatGlossary';
import type { BaseSkillKeyword } from '../../lib/operators/operatorTypes';
import { getAllOperators } from '../../lib/operators/operators';
import { recordTextFiles } from '../../lib/i18n/officialRecordText';
import { operatorLinker, traditionalBaseTerms, type DraftTerms, type LinkStatus } from './operatorLinks';
import { operatorDraftProblem, operatorSources, reviewedRankVariants } from './operatorSources';
import { reviewSources } from './reviewSources';
import { quoteWriter, readerSources } from './quoteSources';

const groups = buildSynergyGroups();
const { records: sources, combat, ranks } = operatorSources(groups);
fs.mkdirSync('.cache', { recursive: true });
if (process.argv.includes('--extract')) {
  fs.writeFileSync('.cache/operator-source.json', JSON.stringify(sources));
  console.log(`Extracted game text for ${Object.keys(sources).length} operators.`);
  process.exit(0);
}

const audit = process.argv.includes('--audit');
const tsv = (...values: string[]) => values.map(value => value.replaceAll('\n', '\\n').replaceAll('\t', '\\t')).join('\t');
const write = process.argv.includes('--build');
const output = 'public/_operator-drafts';
const staging = '.cache/operator-draft-build';
if (write) fs.rmSync(staging, { recursive: true, force: true });
const keywordCounts = ['language,term,eligible_lines,linked_lines,missing_links,missing_translations,unchanged,unmatched_aliases'];
const badges = groups.flatMap(g => g.entries.flatMap(e => e.badges));
const synergySources = badges.flatMap(b => [b.label, b.sourceText].filter((s): s is string => !!s));
combat.synergies = new Set(badges.map(b => b.sourceText).filter((s): s is string => !!s));
const keywords: BaseSkillKeyword[] = JSON.parse(fs.readFileSync('data/combat-keywords.json', 'utf8'));
const operators = new Map(getAllOperators().map(op => [op.internalName, op]));
const supplement: CombatKeywordSupplement = JSON.parse(fs.readFileSync('data/combat-keyword-supplement.json', 'utf8'));
const direct = new Map([...operators].map(([id, op]) => [id, scopedCombatWords(op, keywords, supplement)]));
const quotes = new Map([...direct.values()].flatMap(rows => [...rows]).filter(([line]) => combat.synergies.has(line)));
const rankVariants = reviewedRankVariants(sources, ranks);
// Reviewed activation labels for the pending data corrections. Do not change
// the displayed mode until the operator record itself requests the new label.
const activationUpdates: Record<string, string> = { char_4230_mcnist: 'Manual', char_1015_aglna2: 'Passive' };

// A quoted effect inherits the source operator's client keywords only for the exact
// paragraph. English needs just the marks, never an authored translation.
let projected: ReturnType<typeof quoteWriter> | undefined;
if (write) {
  const terms: DraftTerms = Object.fromEntries([...keywords, ...supplement.terms].map(({ term, name, definition }) =>
    [term, { name, description: definition }]));
  const identity = Object.fromEntries([...combat.synergies].map(source => [source, source]));
  const links = operatorLinker('en', keywords, terms, identity)({}, combat.synergies, identity, packScopedWords(quotes));
  const linker = operatorLinker('en', keywords, terms, identity);
  const original = new Map(Object.keys(sources).map(id => {
    const text = Object.fromEntries([...combat[id]].map(line => [line, line]));
    return [id, linker({}, combat[id], text, packScopedWords(direct.get(id) ?? new Map()))];
  }));
  projected = quoteWriter(operators.values(), groups, original);
  fs.mkdirSync(path.join(staging, 'en'), { recursive: true });
  fs.writeFileSync(path.join(staging, 'en/synergies.json'), JSON.stringify({ version: 1, lang: 'en', id: 'synergies', text: {}, ...links }));
}
const published = Object.fromEntries(Object.entries(sources).map(([id, sections]) =>
  [id, readerSources(operators.get(id)!, sections)]));
const reviewGlossary = write ? reviewSources(published, synergySources, operators.values(), [...keywords, ...supplement.terms]) : null;
const coverage = ['language,section,unique,translated,unchanged,fallback'];
for (const lang of OPERATOR_DRAFT_LANGUAGES) {
  const file = path.join('lib/i18n/operator-drafts', lang + '.json');
  const drafts: Record<string, string> = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!parseOperatorDraft({ version: 1, lang, id: 'synergies', text: drafts }, lang, 'synergies')) throw Error(`Invalid ${file}`);
  const termFile = path.join('lib/i18n/operator-terms', lang + '.json');
  const terms: DraftTerms = JSON.parse(fs.readFileSync(termFile, 'utf8'));
  for (const [id, row] of Object.entries(terms)) {
    if (!row.name?.trim() || !row.description?.trim() || row.aliases?.some(alias => !alias.trim())) throw Error(`Invalid ${termFile} term ${id}`);
  }
  const glossary = reviewGlossary?.(lang);
  glossary?.include(terms);
  const stats = new Map<string, Map<string, LinkStatus>>();
  const baseTerms = lang === 'zh-TW'
    ? traditionalBaseTerms(recordTextFiles(JSON.parse(fs.readFileSync('data/official-record-text.json', 'utf8')), 'zh-CN').values())
    : {};
  const links = operatorLinker(lang, keywords, terms, drafts, (source, term, status) => {
    const matched = stats.get(term) ?? new Map<string, LinkStatus>();
    matched.set(source, status);
    stats.set(term, matched);
  }, baseTerms);
  const donorDrafts = new Map<string, OperatorDraft>();
  const sections = new Map<string, Set<string>>();
  function include(section: string, words: string[]) {
    const entries = sections.get(section) ?? new Set();
    for (const line of words) entries.add(line);
    sections.set(section, entries);
  }
  const extras = rankVariants(drafts);
  function pack(id: string, words: string[]) {
    const url = operatorDraftPath(lang, id);
    if (!url) throw Error(`Invalid draft target ${lang} ${id}`);
    const effects = new Set(combat[id]);
    const scoped = new Map(direct.get(id));
    for (const source of id === 'synergies' ? combat.synergies : sources[id].synergies ?? []) {
      const origin = quotes.get(source);
      if (origin) scoped.set(source, origin);
    }
    for (const [line, peer] of extras.get(id) ?? []) {
      words.push(line);
      effects.add(line);
      const origin = scoped.get(peer);
      if (origin) scoped.set(line, origin);
    }
    // An explicit source fallback is not a translation. For an effect only,
    // retain the original spans so its glossary can still explain them locally.
    const text = Object.fromEntries(words.filter(line => Object.hasOwn(drafts, line) && drafts[line] !== line).map(line => [line, drafts[line]]));
    const originals = [...effects].filter(line => drafts[line] === line);
    const mode = activationUpdates[id];
    if (mode && Object.hasOwn(drafts, mode)) text[mode] = drafts[mode];
    const linkText = originals.length ? { ...text, ...Object.fromEntries(originals.map(line => [line, line])) } : text;
    const linked = links(operators.get(id) ?? {}, effects, linkText, packScopedWords(scoped));
    glossary?.include(linked.terms);
    if (write) {
      const file: OperatorDraft = { version: 1, lang, id, text, ...linked };
      fs.writeFileSync(path.join(staging, lang, id + '.json'), JSON.stringify(file));
      donorDrafts.set(id, file);
    }
  }
  if (write) fs.mkdirSync(path.join(staging, lang), { recursive: true });
  for (const [id, record] of Object.entries(sources)) {
    const words = Object.values(record).flat();
    pack(id, Object.entries(published[id]).flatMap(([key, values]) => key === 'baseDefinitions' ? [] : values));
    include('all', words);
    for (const [section, entries] of Object.entries(record)) include(section, entries);
  }
  projected?.drafts(lang, donorDrafts);
  pack('synergies', synergySources);
  glossary?.write();
  const missed = ['term\tsource\ttranslation'];
  const missing = ['term\tsource'];
  for (const [term, counts] of stats) {
    const totals = { linked: 0, missing: 0, unchanged: 0, unmatched: 0 };
    for (const [source, status] of counts) {
      totals[status]++;
      if (audit && status === 'unmatched') missed.push(tsv(term, source, drafts[source]));
      if (audit && status === 'missing') missing.push(tsv(term, source));
    }
    keywordCounts.push([lang, term, counts.size, totals.linked, counts.size - totals.linked,
      totals.missing, totals.unchanged, totals.unmatched].join(','));
  }
  if (audit) {
    fs.writeFileSync(`.cache/operator-missed-${lang}.tsv`, missed.join('\n') + '\n');
    fs.writeFileSync(`.cache/operator-missing-${lang}.tsv`, missing.join('\n') + '\n');
  }
  for (const [section, entries] of sections) {
    const provided = [...entries].filter(line => Object.hasOwn(drafts, line));
    if (section !== 'all') for (const source of provided) {
      const problem = operatorDraftProblem(source, drafts[source], section, lang);
      if (problem) throw Error(`${file} (${section}) ${problem}: ${source.slice(0, 120)}`);
    }
    const translated = provided.filter(line => drafts[line] !== line);
    coverage.push([lang, section, entries.size, translated.length, provided.length - translated.length, entries.size - provided.length].join(','));
    if (section === 'all') console.log(`${lang}: ${translated.length}/${entries.size} unique operator strings translated, ${provided.length - translated.length} unchanged, ${entries.size - provided.length} missing`);
  }
}
if (write) {
  projected?.finish();
  fs.rmSync(output, { recursive: true, force: true });
  fs.renameSync(staging, output);
}
fs.writeFileSync('.cache/operator-keywords.csv', keywordCounts.join('\n') + '\n');
fs.writeFileSync('.cache/operator-coverage.csv', coverage.join('\n') + '\n');
