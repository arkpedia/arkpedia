import { useContext, useEffect, useMemo, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { talentDisplayName } from '@/lib/operators/operatorIconPaths';
import type { OperatorModule, Talent } from '@/lib/operators/operatorTypes';
import { nativeControl, recordCoverage } from './recordCoverage';
import { displayRecordText, linkedTextMarks, loadRecordText, recordTextId, recordTextLanguage, recordTextMarks, recordTextPath, type ModuleEffectKind, type ModuleStageText, type RecordTextFile, type RecordTextMark, type SummonRecordText } from './officialRecordText';
import { draftWord, type OperatorDraft } from './operatorDraft';
import { SiteTextContext } from './useSiteText';
import { readerClient, useRecordChanges } from './review/useRecordChanges';

export interface OperatorRecordTextLookups {
  /** The language the text is in, for `lang` on the element that prints it; null while English. */
  lang: string | null;
  native: ReturnType<typeof recordCoverage>;
  edited?: boolean;
  control: <E extends string | null | undefined>(value: E) => string | E;
  translate: <E extends string | null | undefined>(english: E) => string | E;
  skillName: <E extends string | null | undefined>(skill: number, english: E) => string | E;
  skillLevel: <E extends string | null | undefined>(skill: number, level: number, english: E) => string | E;
  /** The record's talents with the client's names and rows, for display. */
  talents: (talents: Talent[]) => Talent[];
  /** The record's trait in the same shape (one string, or by promotion). */
  trait: <T>(english: T) => T;
  potential: <E extends string | null | undefined>(index: number, english: E) => string | E;
  baseSkill: <E extends { name: string; description: string | null }>(buffId: string | null | undefined, english: E) => E;
  /** A module with the client's name, missions and stage lines. Stage labels stay the record's
   *  English, which getModuleStageEffects keys by; moduleLabel words them. */
  module: <M extends Pick<OperatorModule, 'name' | 'stages' | 'moduleId' | 'mission'>>(module: M) => M;
  /** A talent name a module label names ("Tal improved"), in the client's words. */
  moduleTalentName: (english: string) => string;
  /* For summaries that show one row of a talent or skill (the quick preview). */
  talentName: <E extends string | null | undefined>(talent: number, english: E) => string | E;
  talentRow: <E extends string | null | undefined>(talent: number, row: number, english: E) => string | E;
  /** One promotion's trait line ("Elite 2"), or the trait when it has one line (stage null). */
  traitPhase: (stage: string | null, english: string) => string;
  moduleName: <E extends string | null | undefined>(moduleId: string | null | undefined, english: E) => string | E;
  /** A module stage's lines in the client's words, or null to keep the record's. */
  moduleStage: (moduleId: string | null | undefined, stage: number) => ModuleStageText | null;
  summon: (tokenId: string) => SummonRecordText | null;
  /** The terms the game links in a string this file gave, with the language they are in; null
   *  for any other string (the record's English, which the English keywords explain). */
  marks: RecordTextMarks;
}

export type RecordTextMarks = (text: string | null | undefined, buffId?: string) => { lang: string; sourceLang?: 'en'; marks: readonly RecordTextMark[] } | null;

const loads = new Map<string, Promise<RecordTextFile | null>>();
const ownKey = <V,>(object: Record<string, V> | undefined, key: string | null | undefined) => (object && key && Object.hasOwn(object, key) ? object[key] : undefined);

export function recordTextLookups(source: RecordTextFile | null, draft: OperatorDraft | null = null, client = source?.lang ?? null): OperatorRecordTextLookups {
  const file = displayRecordText(source);
  const translate = <E extends string | null | undefined>(english: E) => draftWord(file ? null : draft, english);
  // The client's name for each talent a module label names, from the paired stages.
  const talentNames = new Map<string, string>();
  let marks: Map<string, RecordTextMark[]> | null = null;
  let translated: Set<string> | null = null;
  return {
    lang: file?.lang ?? draft?.lang ?? null,
    native: recordCoverage(file),
    control: value => nativeControl(client, value) ?? translate(value),
    translate,
    skillName: (skill, english) => file?.skills?.[skill]?.name || translate(english),
    skillLevel: (skill, level, english) => (level >= 0 && file?.skills?.[skill]?.levels[level]) || translate(english),
    talents: talents => talents.map((talent, index) => {
      if (draft && !file) return {
        ...talent, name: talent.name ? translate(talentDisplayName(talent.name)) : talent.name,
        rows: talent.rows.map(row => ({ ...row, description: translate(row.description),
          ...(row.name ? { name: translate(talentDisplayName(row.name)) } : {}) })),
      };
      const own = file?.talents?.[index];
      if (!own || own.rows.length !== talent.rows.length) return talent;
      return {
        ...talent, name: own.name || talent.name,
        rows: talent.rows.map((row, i) => ({ ...row, description: own.rows[i] || row.description, ...(row.name && own.rowNames?.[i] ? { name: own.rowNames[i] } : {}) })),
      };
    }),
    trait: <T,>(english: T): T => {
      if (draft && !file) {
        if (typeof english === 'string') return translate(english) as T;
        if (english && typeof english === 'object' && !Array.isArray(english)) {
          return Object.fromEntries(Object.entries(english).map(([key, value]) => [key, typeof value === 'string' ? translate(value) : value])) as T;
        }
      }
      const own = file?.trait;
      if (own === undefined) return english;
      // The same shape only: one string for one string, the same promotions for an object.
      if (typeof english === 'string') return (typeof own === 'string' ? own : english) as T;
      if (english && typeof english === 'object' && typeof own === 'object'
        && Object.keys(english).sort().join() === Object.keys(own).sort().join()) return own as T;
      return english;
    },
    potential: (index, english) => file?.potentials?.[index] || translate(english),
    baseSkill: (buffId, english) => {
      if (draft && !file) return { ...english, name: translate(english.name), description: translate(english.description) };
      const own = ownKey(file?.baseSkills, buffId);
      return own ? { ...english, name: own.name || english.name, description: own.description || english.description } : english;
    },
    module: module => {
      // Translate effect text only after the record's labels and lines have been merged.
      if (draft && !file) return {
        ...module, name: translate(module.name),
        ...(module.mission ? { mission: Object.fromEntries(Object.entries(module.mission).map(([key, value]) => [key, translate(value)])) } : {}),
      };
      const own = ownKey(file?.modules, module.moduleId);
      if (!own) return module;
      const out = { ...module };
      if (own.name) out.name = own.name;
      if (own.missions?.length && module.mission) {
        const mission = module.mission;
        out.mission = { ...mission, requirement1: own.missions[0] ?? mission.requirement1, requirement2: own.missions[1] ?? mission.requirement2 };
      }
      // Every stage with text paired, or none: a module half in one language and half in the
      // other would merge both into one stage's effects.
      const stages = own.stages ?? [];
      const paired = stages.length === module.stages.length && module.stages.every((stage, i) => !stage.effectText?.trim() || stages[i]);
      if (paired) {
        out.stages = module.stages.map((stage, i) => {
          const effects = stages[i]?.effects;
          if (!effects?.length) return stage;
          const labels = (stage.effectLabel ?? '').split(' · ');
          labels.forEach((label, j) => {
            const english = /^New talent: (.*)$/.exec(label)?.[1] ?? /^(.*) improved$/.exec(label)?.[1];
            if (english && effects[j]?.name) talentNames.set(english, effects[j].name as string);
          });
          return { ...stage, effectText: effects.map(effect => effect.text).join('\n') };
        });
      }
      return out;
    },
    moduleTalentName: english => talentNames.get(english) ?? translate(english),
    talentName: (talent, english) => file?.talents?.[talent]?.name || translate(english),
    talentRow: (talent, row, english) => (row >= 0 && file?.talents?.[talent]?.rows[row]) || translate(english),
    traitPhase: (stage, english) => {
      if (draft && !file) return translate(english);
      const own = file?.trait;
      if (stage == null) return typeof own === 'string' ? own : english;
      return own && typeof own === 'object' && Object.hasOwn(own, stage) ? own[stage] || english : english;
    },
    moduleName: (moduleId, english) => ownKey(file?.modules, moduleId)?.name || translate(english),
    moduleStage: (moduleId, stage) => ownKey(file?.modules, moduleId)?.stages?.[stage] ?? null,
    summon: tokenId => ownKey(file?.summons, tokenId) ?? null,
    marks: (text, buffId) => {
      if (!text) return null;
      if (!file && draft) {
        marks ??= linkedTextMarks(draft, value => value);
        const override = buffId && draft.baseLinks?.[buffId];
        let found = override
          ? linkedTextMarks({ links: { [text]: override }, terms: draft.terms }, value => value).get(text)
          : marks.get(text);
        // The preview can show two individually translated Module effects in one paragraph.
        if (!found && text.includes('\n')) {
          const combined: RecordTextMark[] = [];
          let start = 0;
          for (const line of text.split('\n')) {
            for (const mark of marks.get(line) ?? []) combined.push({ ...mark, start: start + mark.start });
            start += line.length + 1;
          }
          if (combined.length) found = combined;
        }
        // Never guess links by finding an English word in an unrelated translation.
        translated ??= new Set(Object.values(draft.text));
        // The definition can be localized even when the effect itself falls back.
        if (found && draft.lang !== 'en' && !translated.has(text) && draft.links?.[text]) return { lang: draft.lang, sourceLang: 'en', marks: found };
        return found || translated.has(text) ? { lang: draft.lang, marks: found ?? [] } : null;
      }
      if (!file) return null;
      marks ??= recordTextMarks(file);
      const found = marks.get(text);
      return found ? { lang: file.lang, marks: found } : null;
    },
  };
}

/* Official client files come from the content release. Other supported languages use
   the app's draft file for this operator. Both paths fall back to the original per field. */
export function useOperatorRecordText(internalName: string | null | undefined, draft: OperatorDraft | null = null): OperatorRecordTextLookups {
  const { lang, index } = useContext(SiteTextContext);
  const contentUrl = useContentUrl();
  const official = recordTextLanguage(lang);
  const id = recordTextId(internalName);
  const url = official && id ? contentUrl(recordTextPath(official, id)) : null;
  const [file, setFile] = useState<RecordTextFile | null>(null);
  useEffect(() => {
    setFile(null);
    if (!official || !id || !url) return;
    let current = true;
    let load = loads.get(url);
    if (!load) { load = loadRecordText(url, official, id, { local: process.env.NODE_ENV === 'development' }); loads.set(url, load); }
    load.then(found => { if (current) setFile(found); });
    return () => { current = false; };
  }, [official, id, url]);
  const changes = useRecordChanges(official ? id : null);
  return useMemo(() => {
    const current = file && file.lang === official && file.id === id ? displayRecordText(file) : null;
    const result = recordTextLookups(current ? readerClient(current, changes, index) : null, official ? null : draft, official);
    if (changes.lines.length || draft?.edited) result.edited = true;
    return result;
  }, [file, official, id, draft, changes, index]);
}

/** A module effect's label in the reader's words: the record's English label, by its kind. */
export function moduleEffectKind(label: string): { kind: ModuleEffectKind; name?: string } | null {
  if (label === 'New trait') return { kind: 'newTrait' };
  if (label === 'Trait improved') return { kind: 'traitImproved' };
  const added = /^New talent: (.*)$/.exec(label);
  if (added) return { kind: 'newTalent', name: added[1] };
  const improved = /^(.*) improved$/.exec(label);
  return improved ? { kind: 'talentImproved', name: improved[1] } : null;
}
