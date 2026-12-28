import type { TemporaryOperator } from './temporaryOperators';
import type { BaseSkillGlossary } from './baseSkillGlossary';
import fs from 'fs';
import path from 'path';
import type { CombatKeywordSupplement } from './combatGlossary';
import { enrichOperatorText, type Translation } from './operatorTranslations';
import type { Operator } from './operatorTextTypes';
import type { BaseSkillKeyword } from './operatorTypes';
import { resolveOperatorDebut } from './operatorReleaseSchedule';
import { getCurrentOperatorVoiceCredits } from './operatorVoices';
import { isPortraitPending } from './operatorPortrait';

const DATA_DIR = path.join(process.cwd(), 'data');

// Reference only. Keep temporary forms outside getAllOperators and its account,
// planner and banner consumers. Older source snapshots have no such record.
let cachedTemporary: TemporaryOperator[] | null = null;
export function getTemporaryOperators(): TemporaryOperator[] {
  if (cachedTemporary) return cachedTemporary;
  const file = path.join(DATA_DIR, 'temporary-operators.json');
  return cachedTemporary = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
}

const RARITY_FOLDERS = [
  'operators-6star',
  'operators-5star',
  'operators-4star',
  'operators-3star',
  'operators-2star',
  'operators-1star',
];
/**
 * Reads every .json file in a rarity folder (e.g. data/operators-6star/)
 * and returns the parsed contents -- one operator per file, replacing
 * the old single monolithic operators-Nstar.json array. Missing
 * folders (e.g. a rarity not scraped yet) return an empty array rather
 * than throwing.
 */
function readOperatorFolder(folderName: string): unknown[] {
  const dir = path.join(DATA_DIR, folderName);
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return [];
  }

  return files
    .filter((f) => f.toLowerCase().endsWith('.json'))
    .map((f) => {
      try {
        const raw = fs.readFileSync(path.join(dir, f), 'utf-8');
        return JSON.parse(raw);
      } catch {
        return null;
      }
    })
    .filter((op): op is unknown => op !== null);
}

interface TalentRow {
  name?: string | null;
  stage: string | null;
  potential: string | null;
  description: string | null;
}
interface RawTalent {
  name?: string | null;
  rows?: TalentRow[];
  technique?: unknown;
  [key: string]: unknown;
}

// Potential-upgraded talent names use either Roman numerals or Arabic digits.
// Robots such as Lancet-2 and Castle-3 use "Support Spray 1" and "Tactical
// Configuration 1", while most other chains use I-VI. Operators cap at
// Potential 6, so keep this deliberately narrow to avoid stripping meaningful
// numbers from unrelated talent names.
const TRAILING_TALENT_RANK = /\s+(VI|IV|III|II|I|V|[1-6])$/;
const ROMAN_TALENT_RANKS = ['I', 'II', 'III', 'IV', 'V', 'VI'];

function baseTalentName(rawName: string): string {
  // The "Replaces X" label got concatenated onto the name with no
  // separator during scraping -- cut everything from "Replaces" onward
  // first, then strip the trailing upgrade rank from what's left.
  const beforeReplaces = rawName.split('Replaces')[0].trim();
  return beforeReplaces.replace(TRAILING_TALENT_RANK, '').trim();
}

/** Merges a scraped talents array's "one entry per potential level"
 * replacement chains (detected via the scraped `Replaces` marker and a
 * matching base name) back
 * into single talent objects with all their rows combined -- see the
 * comment above the caller for the full explanation. Talents that
 * don't match this pattern (genuinely separate, e.g. a second real
 * talent unlocked at Elite 2) are left untouched. */
function normalizeTalents(rawTalents: RawTalent[] | undefined): RawTalent[] {
  if (!rawTalents || rawTalents.length === 0) return [];

  const groups = new Map<string, RawTalent[]>();
  const order: string[] = [];
  for (const t of rawTalents) {
    const base = baseTalentName(t.name || '');
    if (!groups.has(base)) {
      groups.set(base, []);
      order.push(base);
    }
    groups.get(base)!.push(t);
  }

  return order.flatMap((base) => {
    const entries = groups.get(base)!;
    // Some genuinely separate talents end in I/II (for example Mechanist's
    // Expert Backup talents). Only collapse a group when the source explicitly
    // says that one entry replaces another.
    const isReplacementChain = entries.some(entry => entry.name?.includes('Replaces'));
    if (entries.length === 1) return [entries[0]];
    if (!isReplacementChain) return entries;
    const usesRomanRanks = entries.some(entry => /\s+(?:VI|IV|III|II|I|V)$/.test(entry.name?.split('Replaces')[0].trim() || ''));
    return [{
      ...entries[0],
      name: base,
      rows: entries.flatMap((entry) => (entry.rows || []).map((row) => {
        const rank = Number(row.potential?.match(/\d+/)?.[0] ?? 1);
        const suffix = usesRomanRanks ? ROMAN_TALENT_RANKS[rank - 1] : String(rank);
        return { ...row, name: `${base} ${suffix}` };
      })),
      technique: entries.flatMap((e) => (Array.isArray(e.technique) ? e.technique : [])),
    }];
  });
}

// getAllOperators() is called repeatedly across the build -- once per
// page for most pages, but for the per-operator detail page it's
// called (directly, or indirectly via getOperatorByName) inside
// getStaticProps, which itself runs once per operator. Without this
// cache, that meant re-reading and re-parsing every operator JSON file
// from disk hundreds of times in a single build. The data can't change
// mid-build, so computing it once and reusing the result is always
// safe.
let cachedOperators: Operator[] | null = null;

export function getAllOperators(): Operator[] {
  if (cachedOperators) return cachedOperators;

  const allData = RARITY_FOLDERS.flatMap((folder) => readOperatorFolder(folder));
  // Filter out any entries that failed to scrape (they only have
  // { name, error } rather than the full Operator shape).
  const releasedRaw = allData.filter((op) => !('error' in (op as Record<string, unknown>))) as Operator[];
  // Older content snapshots remain readable until their next data release.
  const readSupplement = <T,>(name: string, fallback: T): T => {
    const file = path.join(DATA_DIR, name);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as T : fallback;
  };
  const translations = readSupplement<Record<string, Translation>>('operator-translations.json', {});
  const supplement = readSupplement<CombatKeywordSupplement>('combat-keyword-supplement.json', { version: 1, terms: [] });
  const keywords = readSupplement<BaseSkillKeyword[]>('combat-keywords.json', []);
  const glossary = readSupplement<BaseSkillGlossary>('base-skill-glossary.json', { terms: [], buffs: {} });
  const released = releasedRaw.map(op => enrichOperatorText(op, translations, keywords, glossary, supplement)).map((op) => ({
    ...op,
    characterVoices: getCurrentOperatorVoiceCredits(op.internalName, op.characterVoices),
    talents: normalizeTalents(op.talents as unknown as RawTalent[] | undefined) as unknown as Operator['talents'],
  }));
  cachedOperators = released.map(op => {
    // Decided here, where the release's asset index is, and carried with the record:
    // the browser renders the placeholder from the flag instead of loading the index.
    if (isPortraitPending(op)) op = { ...op, portraitPending: true };
    return resolveOperatorDebut(op);
  }).sort((a, b) => a.name.localeCompare(b.name));
  return cachedOperators;
}

export function getOperatorByName(name: string): Operator | undefined {
  return getAllOperators().find((op) => op.name === name || op.aliases?.includes(name));
}
