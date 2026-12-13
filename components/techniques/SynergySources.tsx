import Link from 'next/link';
import Image from '@/components/content/ContentImage';
import CombatText, { CombatKeywords } from '@/components/operators/CombatText';
import type { OperatorRecordTextLookups } from '@/lib/i18n/useOperatorRecordText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import type { QuoteBook } from '@/lib/i18n/quotedEffects';
import { useQuotedOwner } from '@/lib/i18n/useQuotedEffects';
import type { SynergyOperatorEntry } from '@/lib/techniques/buildSynergyGroups';
import { synergyBuffs } from '@/lib/techniques/synergyBuffs';
import { operatorHref } from '@/lib/operators/operatorHref';
import { useTechniqueText } from './useTechniqueText';
import { markSynergyKeyword } from './MatchText';
import QuotedText from './QuotedText';
import SourceTag, { sourceName } from './SourceTag';

type Props = {
  entry: Omit<SynergyOperatorEntry, 'rarity'>;
  book: QuoteBook | null;
  fallback: OperatorRecordTextLookups;
}

/** The portrait, accessible name and quotation must identify the same
 * contributor even on a recipient's operator page. */
export function SynergyPortrait({ entry, book, fallback }: Props) {
  const official = useOfficialRecordNames();
  const { t } = useTechniqueText();
  const name = official.operatorName(entry.operatorName);
  const lookup = useQuotedOwner(book, entry.operatorName);
  const labels = entry.badges.map(badge => sourceName({
    ...badge, label: lookup?.(badge)?.label ?? fallback.translate(badge.label),
  }, t));
  return (
    <Link prefetch={false} href={operatorHref(entry.operatorName, 'synergy')}
      className="op-synergy-operator" aria-label={entry.isContributor ? `${name} — ${labels.join(', ')}` : name}>
      <div className="op-synergy-icons">
        <Image src={entry.operatorIconPath} alt={name} width={40} height={40} />
        {entry.badges.length > 0 && (
          <div className="technique-entry-badge-row">
            {entry.badges.slice(0, 3).map((b, i) => b.skillIconPath
              ? <Image key={i} src={b.skillIconPath} alt={labels[i]} width={16} height={16} className="technique-entry-badge-icon" />
              : <span key={i} className="technique-entry-badge-talent">{b.talentLabel}</span>)}
          </div>
        )}
      </div>
    </Link>
  );
}

export function SynergySources({ entry, book, fallback, operatorPage = false }: Props & {operatorPage?: boolean}) {
  const official = useOfficialRecordNames();
  const words = useTechniqueText();
  const lookup = useQuotedOwner(book, entry.operatorName);
  const rows = entry.badges.map((b, i) => {
    const quote = lookup?.(b);
    const label = quote?.label ?? fallback.translate(b.label);
    const badge = { ...b, label };
    const text = quote?.text ?? fallback.translate(b.sourceText);
    const labelLang = quote?.labelLang ?? (label !== b.label ? fallback.lang ?? undefined : 'en');
    const lang = quote?.lang ?? (text !== b.sourceText ? fallback.lang ?? undefined : 'en');
    const links = quote ? null : fallback.marks(text);
    const source = quote ? <QuotedText quote={quote} keyword={b.matchedKeyword} /> : links?.marks.length
      ? <CombatKeywords marks={() => links}><CombatText text={text} /></CombatKeywords>
      : markSynergyKeyword(text, b.matchedKeyword);
    if (operatorPage) return (
      <p key={i} className="op-synergy-source-row">
        <Link prefetch={false} href={operatorHref(entry.operatorName, 'synergy')} className="op-synergy-source-name">
          {official.operatorName(entry.operatorName)}
        </Link>
        <span className="hint" lang={b.talentLabel === null ? labelLang : undefined}> ({sourceName(badge, words.t)})</span>:{' '}
        <span ref={quote?.bind} lang={lang}>{source}</span>
      </p>
    );
    return (
      <li key={i} className="technique-source">
        <span className="synergy-source-head">
          <SourceTag badge={badge} labelLang={labelLang} />
          <span className="synergy-buffs">
            {synergyBuffs(b.sourceText, b.matchedKeyword).map(buff => <span key={buff} className="synergy-buff">{words.buff(buff)}</span>)}
          </span>
        </span>
        {text && <p className="technique-source-text" ref={quote?.bind} lang={lang}>{source}</p>}
      </li>
    );
  });
  return operatorPage ? <>{rows}</> : <ul className="technique-row-sources">{rows}</ul>;
}
