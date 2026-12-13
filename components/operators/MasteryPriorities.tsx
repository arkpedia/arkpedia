import Image from '@/components/content/ContentImage';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import { hasMasteryPriority, masteryOrderLabel, type MasteryPriorityGroup } from '@/lib/operators/skillRecommendation';
import type { SkillRecommendationEntry } from '@/lib/operators/operatorTypes';
import pageStyles from './OperatorPage.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';
import type { GuideText } from '@/lib/i18n/useGuideText';

/** Every line in English, for a list that shows the record's own words (Admin's English preview). */
export const ENGLISH_GUIDE: GuideText = (_field, english) => ({ text: english, lang: null });

/** The mastery and order beside a skill's name on the operator page: "M3 · 1st". */
export function RecommendationBadge({ entries, locale }: { entries: readonly SkillRecommendationEntry[] | null | undefined; locale?: string }) {
  if (!entries || entries.length === 0) return null;
  const visible = entries.filter(hasMasteryPriority);
  if (visible.length === 0) return null;
  return (
    <span className="op-skill-recommend-stack">
      {visible.map((e, i) => (
        <span key={i} className="op-skill-recommend-row">
          {e.mastery && <>
            <span className={pageStyles.recommendArt} aria-hidden="true"><OperatorGameIcon essential={e.mastery.toUpperCase()} label={e.mastery.toUpperCase()} color size={26} /></span>
            <span className={pageStyles.recommendLevel}>{e.mastery.toUpperCase()}</span>
          </>}
          {e.mastery && e.order && <span className="op-skill-recommend-dot">·</span>}
          {e.order && <span className="op-skill-recommend-mastery">{masteryOrderLabel(e.order, locale)}</span>}
        </span>
      ))}
    </span>
  );
}

/**
 * The operator page's Mastery priorities list. Admin's Operator guides draws the same
 * component as its live preview (without `onPickSkill`, so a skill is text, not a link).
 */
export function MasteryPriorityGrid({ groups, skillNames, guideText, locale, onPickSkill }: {
  groups: readonly MasteryPriorityGroup<SkillRecommendationEntry>[];
  locale?: string;
  skillNames: readonly (string | null)[];
  /** The written explanations in the reader's language (useGuideText). Required, so no list
   *  prints its explanations past the translations. */
  guideText: GuideText;
  onPickSkill?: (skillIndex: number) => void;
}) {
  const text = useSiteText(OPERATOR_TEXT);
  return (
    <div className={pageStyles.masteryGrid}>
      {groups.flatMap(group => group.entries.map((row, index) => {
        const skill = <>
          {row.iconPath && <Image src={row.iconPath} alt="" width={28} height={28} />}
          <span>{text('skills.tab', { number: row.skillIndex + 1 })}</span>
        </>;
        return (
          <article key={`${group.order}-${row.skillIndex}-${index}`} className={pageStyles.masteryCard}>
            <div className={pageStyles.masteryHeading}>
              <span className={pageStyles.priorityOrder}>{masteryOrderLabel(group.order, locale)}</span>
              {onPickSkill
                ? <a href="#skills" onClick={() => onPickSkill(row.skillIndex)} className={pageStyles.masterySkill} title={skillNames[row.skillIndex] || undefined}>{skill}</a>
                : <span className={pageStyles.masterySkill} title={skillNames[row.skillIndex] || undefined}>{skill}</span>}
              {row.entry.mastery && <OperatorGameIcon essential={row.entry.mastery.toUpperCase()} label={row.entry.mastery.toUpperCase()} color />}
              <span className={pageStyles.priorityKind}>{row.entry.priority === 'main' ? text('mastery.main') : row.entry.priority === 'sub' ? text('mastery.sub') : ''}</span>
            </div>
            {row.entry.explanation?.trim() && (() => {
              const shown = guideText(`s${row.skillIndex + 1}`, row.entry.explanation.trim());
              return <p lang={shown.lang ?? undefined}>{shown.text}</p>;
            })()}
          </article>
        );
      }))}
    </div>
  );
}
