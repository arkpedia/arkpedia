import { operatorRelease, type ReleaseOperator } from '../operators/operatorAvailability';
import { getSkillIconPath } from '../operators/operatorIconPaths';
import { getSkillList, type GuideEntry, type Operator, type Skill, type SkillRecommendationEntry } from '../operators/operatorTypes';

export type EditorialGuideEntry = GuideEntry & { startSeconds?: number; editorialCaption?: { label: string; creator: string } };
type EditorialOperator = Omit<Operator, 'guides'> & { guides?: EditorialGuideEntry[] | null };

export type GuideValue =
  | { kind: 'mastery'; entries: SkillRecommendationEntry[] }
  | { kind: 'video'; label: string; creator: string };
/** What the editor needs to see of a skill while writing about it: its text at the highest
 *  rank the record carries, and that rank's SP and duration. */
export interface GuideSkillContext {
  name: string | null;
  description: string | null;
  spCost: number | string | null;
  initialSp: number | string | null;
  duration: number | string | null;
  recoveryType: string | null;
  activationType: string | null;
}
/** The operator a guide document belongs to, for the editor's header art. */
export interface GuideOperator { rarity: number | null; class: string | null; branch: string | null; faction: string | null }
/** One row of the editor's operator picker. */
export interface GuideRosterRow {
  name: string; rarity: number | null; class: string | null;
  /** How many of the operator's skills carry a mastery edit. Absent where none does, and
   *  from a roster an older deployment answered with. */
  edited?: number;
  /** When the operator was or will be released, in ms: the picker's order, newest first.
   *  Absent for a record with no release date. */
  released?: number;
}
export interface GuideField {
  key: string;
  title: string;
  icon?: string | null;
  /** Mastery fields only. Absent from a document an older deployment answered with. */
  skill?: GuideSkillContext;
  source: GuideValue;
  value: GuideValue;
  revision: number;
  customized: boolean;
}
export interface GuideDocument { name: string; operator?: GuideOperator; fields: GuideField[] }
export interface GuideEdit { field: string; revision: number; value: GuideValue | null }

function skillContext(skill: Skill): GuideSkillContext {
  // A skill may carry no level table (an older or hand-written record): the editor then
  // shows its name alone.
  const top = skill.levels?.at(-1);
  return { name: skill.name, description: top?.description ?? null, spCost: top?.spCost ?? null, initialSp: top?.initialSp ?? null,
    duration: top?.duration ?? skill.duration ?? null, recoveryType: skill.recoveryType ?? null, activationType: skill.activationType ?? null };
}

export const guideOperator = (op: Pick<Operator, 'rarity' | 'class' | 'branch' | 'faction'>): GuideOperator =>
  ({ rarity: op.rarity, class: op.class, branch: op.branch, faction: op.faction });

/** The picker's rows from the published operator list, which carries each operator's class. */
export function guideRoster(operators: readonly ({ name: string; rarity: number | null; class: string | null } & ReleaseOperator)[], edited?: ReadonlyMap<string, number>): GuideRosterRow[] {
  return operators.map(op => {
    const fields = edited?.get(op.name);
    const released = operatorRelease(op)?.at;
    return { name: op.name, rarity: op.rarity, class: op.class, ...(released !== undefined && { released }), ...(fields && { edited: fields }) };
  });
}

export function guideFields(op: Operator, edits: GuideEdit[]): GuideField[] {
  function field(key: string, title: string, source: GuideValue, icon?: string | null, skill?: GuideSkillContext): GuideField {
    const saved = edits.find(edit => edit.field === key);
    return { key, title, source, icon: icon ?? null, value: saved?.value ?? source,
      revision: saved?.revision ?? 0, customized: !!saved?.value, ...(skill && { skill }) };
  }
  return [
    ...getSkillList(op).map((skill, i) => field('s' + (i + 1), 'Skill ' + (i + 1) + (skill.name ? ' · ' + skill.name : ''),
      { kind: 'mastery', entries: skill.recommendation ?? [] }, skill.icon || getSkillIconPath(op.name, skill.name), skillContext(skill))),
    ...(op.guides ?? []).map((guide, i) => field('video:' + guide.videoId, guide.label || ['Guide ' + (i + 1), guide.creator].filter(Boolean).join(' · '),
      { kind: 'video', label: guide.label ?? '', creator: guide.creator ?? '' })),
  ];
}

export function applyGuideEdits(op: Operator, edits: GuideEdit[]): EditorialOperator {
  if (!edits.some(edit => edit.value)) return op;
  const values = new Map(edits.map(edit => [edit.field, edit.value]));
  const skills = getSkillList(op).map((skill, i) => {
    const edit = values.get('s' + (i + 1));
    return edit?.kind === 'mastery' ? { ...skill, recommendation: edit.entries } : skill;
  });
  return { ...op, skills: Array.isArray(op.skills) ? skills : { ...op.skills, skillList: skills },
    ...(op.guides && { guides: op.guides.map(guide => {
      const edit = values.get('video:' + guide.videoId);
      return edit?.kind === 'video' ? { ...guide, editorialCaption: { label: edit.label, creator: edit.creator } } : guide;
    }) }) };
}

export function validGuideValue(input: unknown, kind: GuideValue['kind']): input is GuideValue {
  if (!input || typeof input !== 'object' || !('kind' in input) || input.kind !== kind) return false;
  if (kind === 'video') return 'label' in input && typeof input.label === 'string' && input.label.length <= 500
    && 'creator' in input && typeof input.creator === 'string' && input.creator.length <= 200;
  return 'entries' in input && Array.isArray(input.entries) && input.entries.length <= 12 && input.entries.every(entry =>
    entry && [null, 'm1', 'm2', 'm3'].includes(entry.mastery) && [null, 'main', 'sub', 'primary'].includes(entry.priority)
    && (entry.order === null || typeof entry.order === 'string' && /^\d{1,2}(st|nd|rd|th)$/.test(entry.order))
    && (entry.explanation === null || typeof entry.explanation === 'string' && entry.explanation.length <= 5000));
}
