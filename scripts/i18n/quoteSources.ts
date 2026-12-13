import fs from 'node:fs';
import path from 'node:path';
import { displayRecordText, recordTextFiles, recordTextLanguage, RECORD_TEXT_LANGUAGES, type RecordTextFile, type RecordTextTerm } from '../../lib/i18n/officialRecordText';
import { nativeControl } from '../../lib/i18n/recordCoverage';
import type { OperatorDraft } from '../../lib/i18n/operatorDraft';
import { quoteKey, quotePath, type QuoteBook, type QuotedBadge, type QuotedEffect, type QuotedLine } from '../../lib/i18n/quotedEffects';
import { getSkillList, type Operator } from '../../lib/operators/operatorTypes';
import { synergyNote, techniqueNote } from '../../lib/techniques/techniqueNotes';
import { buildTechniqueGroups } from '../../lib/techniques/buildTechniqueGroups';
import type { SynergyGroup } from '../../lib/techniques/buildSynergyGroups';

type Sections = Record<string, string[]>;

/** Keep the source inventory intact for historical drafts, but expose a shared
 * editorial note only in the site catalogue. Remove one exact occurrence per
 * matching source so unrelated uses of the same words keep their own editor. */
export function readerSources(op: Operator, sections: Sections): Sections {
  const result = { ...sections };
  function omit(section: string, text?: string | null) {
    if (!text || !result[section]) return;
    const at = result[section].indexOf(text);
    if (at === -1) return;
    if (result[section] === sections[section]) result[section] = [...sections[section]];
    result[section].splice(at, 1);
    if (!result[section].length) delete result[section];
  }
  const tips = [...getSkillList(op).flatMap(skill => skill.techniques ?? []),
    ...(op.talents ?? []).flatMap(talent => talent.technique ?? [])];
  for (const tip of tips) if (techniqueNote(tip.name, tip.description)) omit('techniques', tip.description);
  for (const row of op.synergies ?? []) if (synergyNote(op.internalName, row.type, row.description)) omit('synergies', row.description);
  return result;
}

interface Reference { path: string; source: string }
interface Donor {
  title?: Reference;
  lines?: Reference[];
  separator?: string;
  editorial?: boolean;
  control?: boolean;
}

const indexed = (entries: { description?: string | null }[], text: string, synergy: boolean) =>
  synergy ? entries.length - 1 : entries.findLastIndex(row => row.description === text);

/** Replay the source selection in buildTechniqueGroups and buildSynergyGroups.
 * The two producers use different module labels and skill rank selection. Never
 * substitute a similar ability or a row from another operator. */
export function quoteDonor(op: Operator, b: QuotedBadge, synergy: boolean): Donor | null {
  const source = b.sourceText;
  if (!source) return null;
  if (b.talentLabel === null) {
    const skills = getSkillList(op);
    const i = synergy ? skills.findIndex(s => s.name === b.label) : (b.skillNumber ?? 0) - 1;
    const skill = skills[i];
    if (skill?.name !== b.label || (synergy && skills.filter(s => s.name === b.label).length !== 1)) return null;
    const title = { path: 'skills/' + i + '/name', source: b.label };
    const j = indexed(skill.levels, source, synergy);
    if (skill.levels[j]?.description === source) return { title, lines: [{ path: 'skills/' + i + '/levels/' + j, source }] };
    if (synergy) return null;
    if (skill.recoveryType === source) return { title, control: true, lines: [{ path: '', source }] };
    if (skill.techniques?.some(t => t.description === source)) return { title, editorial: true };
    return null;
  }
  if (/^T\d+$/.test(b.talentLabel)) {
    const i = Number(b.talentLabel.slice(1)) - 1;
    const talent = op.talents?.[i];
    if (!talent || b.label !== b.talentLabel) return null;
    const j = indexed(talent.rows, source, synergy);
    if (talent.rows[j]?.description === source) return { lines: [{ path: 'talents/' + i + '/rows/' + j, source }] };
    return !synergy && talent.technique?.some(t => t.description === source) ? { editorial: true } : null;
  }
  if (b.talentLabel === 'Trait') {
    if (synergy || b.label !== 'Trait') return null;
    if (typeof op.trait === 'string') return op.trait === source ? { lines: [{ path: 'trait', source }] } : null;
    const lines = Object.entries(op.trait ?? {}).map(([phase, value]) => ({ path: 'trait/' + phase, source: value }));
    return lines.map(line => line.source).join(' ; ') === source ? { lines, separator: ' ; ' } : null;
  }
  const matches: Donor[] = [];
  const upgrades = op.modules?.filter(m => m.type === 'Upgrade') ?? [];
  for (const [i, mod] of upgrades.entries()) {
    const code = synergy ? 'αβγδε'[i] ?? '#' + (i + 1)
      : mod.name?.match(/^([^:]+):/)?.[1]?.trim() || mod.badgeText || mod.name || 'Module';
    if (!mod.moduleId || b.talentLabel !== code.split('-').pop()) continue;
    for (const [j, stage] of mod.stages.entries()) {
      if (stage.effectText !== source || b.label !== 'Module ' + code + ' (' + stage.stage + ')') continue;
      const parts = source.split('\n');
      const count = stage.effectLabel?.split(' · ').length;
      const lines = count === parts.length ? parts : [source];
      matches.push({ lines: lines.map((value, n) => ({
        path: 'modules/' + mod.moduleId + '/stages/' + j + '/effects/' + n + '/text', source: value,
      })) });
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

type Linked = Pick<OperatorDraft, 'links' | 'terms'>;
type Sources = {
  drafts?: Map<string, OperatorDraft>;
  official?: Map<string, RecordTextFile>;
  english: Map<string, Linked>;
};
interface Quotation { name: string; id: string; badge: QuotedBadge; donor: Donor }

function at(file: RecordTextFile, key: string): string | undefined {
  let value: unknown = file;
  for (const part of key.split('/')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) return;
    value = (value as Record<string, unknown>)[part];
  }
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function include(terms: Record<string, RecordTextTerm>, links: string | undefined, donor?: Linked) {
  for (const span of links?.split(' ') ?? []) {
    const id = span.split(':').slice(2).join(':');
    const item = donor?.terms?.[id];
    if (!item) throw Error('Missing quoted effect ' + id);
    if (terms[id] && JSON.stringify(terms[id]) !== JSON.stringify(item)) throw Error('Conflicting quoted effect ' + id);
    terms[id] = item;
  }
}

/** Only the visible lines, annotated with the same offsets the source record
 * uses. A missing official Module effect keeps the complete stage in English. */
export function quoteBook(lang: string, technique: string | null, rows: Quotation[], sources: Sources): QuoteBook {
  const book: QuoteBook = { version: 1, lang, technique, owners: {}, terms: {} };
  for (const { name, id, badge, donor } of rows) {
    const draft = sources.drafts?.get(id);
    const file = sources.official?.get(id);
    if ((draft && (draft.id !== id || draft.lang !== lang)) || (file && (file.id !== id || file.lang !== lang))) {
      throw Error('Incorrect quote donor for ' + id + ' in ' + lang);
    }
    const english = sources.english.get(id);
    const original = ({ source }: Reference): QuotedLine => {
      const links = english?.links?.[source];
      if (links) include(book.english ??= {}, links, english);
      return { value: source, original: true, links };
    };
    const translate = (ref: Reference): QuotedLine | null => {
      if (file && ref.path) {
        const value = at(file, ref.path);
        if (!value) return null;
        const links = file.links?.[ref.path];
        include(book.terms, links, file);
        return { value, path: ref.path, links };
      }
      if (draft) {
        const value = draft.text[ref.source] || ref.source;
        const links = draft.links?.[value];
        include(book.terms, links, draft);
        return { value, source: ref.source, original: !draft.text[ref.source] || undefined, links };
      }
      return null;
    };
    const record: QuotedEffect = {};
    if (donor.title) record.title = translate(donor.title) ?? { value: donor.title.source, original: true };
    if (donor.editorial) record.editorial = true;
    if (donor.lines) {
      // Recovery labels belong to the client, even if the operator has
      // no client record yet. This does not localize the missing Skill title.
      const control = donor.control && sources.official && nativeControl(recordTextLanguage(lang), badge.sourceText);
      const lines = control ? [{ value: control }] : donor.lines.map(translate);
      record.lines = lines.every((line): line is QuotedLine => line !== null) ? lines : donor.lines.map(original);
      if (donor.separator) record.separator = donor.separator;
    }
    const owner = book.owners[name] ??= { id, quotes: {} };
    if (owner.id !== id) throw Error('Ambiguous quote owner ' + name);
    owner.quotes[quoteKey(badge)] = record;
  }
  return book;
}

export function quoteWriter(operators: Iterable<Operator>, groups: SynergyGroup[], english: Map<string, Linked>) {
  const names = new Map<string, Operator>();
  for (const op of operators) {
    if (names.has(op.name) && names.get(op.name)?.internalName !== op.internalName) throw Error('Ambiguous quote owner ' + op.name);
    names.set(op.name, op);
  }
  const collections = new Map<string | null, Quotation[]>();
  function add(key: string | null, entries: {operatorName: string; badges: QuotedBadge[]}[]) {
    const rows = collections.get(key) ?? [];
    for (const { operatorName: name, badges } of entries) {
      const op = names.get(name);
      if (!op?.internalName) continue;
      for (const badge of badges) {
        const donor = quoteDonor(op, badge, key === null);
        if (donor) rows.push({ name, id: op.internalName, badge, donor });
      }
    }
    collections.set(key, rows);
  }
  for (const group of buildTechniqueGroups()) add(group.name, group.entries);
  for (const group of groups) add(null, group.entries);

  const staging = '.cache/quote-build';
  const emitted = new Set<string>();
  fs.rmSync(staging, { recursive: true, force: true });
  function write(lang: string, sources: Omit<Sources, 'english'>) {
    fs.mkdirSync(path.join(staging, lang), { recursive: true });
    for (const [key, rows] of collections) {
      if (key === null && !sources.official) continue; // Existing shared synergy drafts handle these.
      const dest = path.join(staging, lang, path.basename(quotePath(lang, key)));
      if (emitted.has(dest)) throw Error('Duplicate quote file ' + dest);
      emitted.add(dest);
      fs.writeFileSync(dest, JSON.stringify(quoteBook(lang, key, rows, { ...sources, english })));
    }
  }
  return {
    drafts(lang: string, drafts: Map<string, OperatorDraft>) { write(lang, { drafts }); },
    finish() {
      write('en', {});
      const source = JSON.parse(fs.readFileSync('data/official-record-text.json', 'utf8'));
      for (const lang of RECORD_TEXT_LANGUAGES) {
        const official = recordTextFiles(source, lang);
        for (const [id, file] of official) official.set(id, displayRecordText(file)!);
        write(lang, { official });
      }
      fs.rmSync('public/_operator-quotes', { recursive: true, force: true });
      fs.renameSync(staging, 'public/_operator-quotes');
    },
  };
}
