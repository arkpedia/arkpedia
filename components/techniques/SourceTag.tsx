import Image from '@/components/content/ContentImage';
import { useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { TECHNIQUES_TEXT } from './strings';

/** Where a technique or synergy comes from on an operator: a badge of either page. */
export interface SourceBadge {
  label: string;
  skillIconPath: string | null;
  talentLabel: string | null;
  skillNumber?: number;
}

export type SourceKind = 'skill' | 'talent' | 'trait' | 'module';

/** A skill badge carries no talentLabel; talents are "T1".."T3", the trait is "Trait", and
 *  anything else is a module's letter (lib/techniques/buildTechniqueGroups.ts). */
export function sourceKind(badge: Pick<SourceBadge, 'talentLabel'>): SourceKind {
  if (badge.talentLabel === null) return 'skill';
  if (/^T\d+$/.test(badge.talentLabel)) return 'talent';
  if (badge.talentLabel === 'Trait') return 'trait';
  return 'module';
}

/** "S2 · Skill name", "Talent 1", "Trait", "Module DEA-Y (Stage 3)". */
export function sourceName(badge: SourceBadge, t: SiteText<typeof TECHNIQUES_TEXT.messages>): string {
  const kind = sourceKind(badge);
  if (kind === 'skill') return badge.skillNumber ? t('source.skillNamed', { number: badge.skillNumber, name: badge.label }) : badge.label;
  if (kind === 'talent') return t('source.talentNumbered', { number: badge.talentLabel!.slice(1) });
  if (kind === 'trait') return t('source.traitName');
  const moduleStage = /^Module (.+) \(Stage ([1-3])\)$/.exec(badge.label);
  return moduleStage ? t('source.moduleStage', { code: moduleStage[1], stage: moduleStage[2] }) : badge.label;
}

/** The skill's icon, or the talent's, trait's or module's short label, then its name. */
export default function SourceTag({ badge, labelLang }: { badge: SourceBadge; labelLang?: string }) {
  const kind = sourceKind(badge);
  const t = useSiteText(TECHNIQUES_TEXT);
  return (
    <span className="technique-source-tag">
      {kind === 'skill' && badge.skillIconPath
        ? <Image className="technique-source-icon" src={badge.skillIconPath} alt="" width={22} height={22} />
        : <span className="technique-source-chip" aria-hidden="true">{kind === 'skill' ? 'S' : kind === 'trait' ? t('source.traitChip') : badge.talentLabel}</span>}
      <span className="technique-source-name" lang={kind === 'skill' ? labelLang : undefined}>{sourceName(badge, t)}</span>
    </span>
  );
}
