import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import { GetStaticProps } from 'next';
import Link from 'next/link';
import Image from '@/components/content/ContentImage';
import { useMemo, useState } from 'react';
import { getAllOperators } from '@/lib/operators/operators';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { operatorRelease } from '@/lib/operators/operatorAvailability';
import { RosterOperator } from '@/lib/operators/operatorTypes';
import { LIMITED_SUBTYPES, WELFARE_SUBTYPES, obtainMethodsOf, welfareMatches, welfareSourceOf } from '@/lib/operators/obtainMethods';
import { getLimitedBannerInfoLookup, getCelebrationBannerDates, LimitedBannerType, LimitedOperatorInfo } from '@/lib/gacha/limitedBannerType';
import { getAllHeadhuntingBanners } from '@/lib/gacha/headhuntingBannerData';
import { portraitStatus } from '@/lib/operators/operatorPortrait';
import { limitedOperatorNote } from '@/lib/gacha/limitedRerunNotes';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SearchInput from '@/components/ui/SearchInput';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { operatorHref } from '@/lib/operators/operatorHref';
import s from '@/styles/obtain-method/ObtainMethod.module.css';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import { useLimitedNoteText } from '@/components/operators/useLimitedNoteText';
import { useSiteText } from '@/lib/i18n/useSiteText';

interface Props {
  operators: RosterOperator[];
  limitedBannerInfo: Record<string, LimitedOperatorInfo>;
  celebrationBannerDates: string[];
  /** The request's clock (contentPageClock). Every day count renders from it, so the
   *  server HTML and hydration agree in any reader's timezone. */
  now: number;
}

type MainSection = 'limited' | 'standard' | 'kernel' | 'recruitment' | 'welfare';

/** Each section's label is OPERATOR_TEXT obtainPage.<key>, its note obtainPage.note.<key>. */
const MAIN_SECTIONS: MainSection[] = ['limited', 'standard', 'kernel', 'recruitment', 'welfare'];
/** The welfare sources the roster filter words too (pages/operators/index.tsx); one the
 *  catalogue does not know is shown as its label. */
const WELFARE_KEYS: Record<string, keyof typeof OPERATOR_TEXT.messages> = {
  'Record Restore': 'welfare.record-restore', 'IS, RA, Main Story': 'welfare.modes-story', 'Credit Shop': 'welfare.credit-shop',
  'Purchase Certificates': 'welfare.purchase-certificates', 'Gold/Blue Certs': 'welfare.gold-blue-certs',
  'April Fools / Anniversary': 'welfare.april-fools-anniversary', 'Limited': 'welfare.limited',
};

function OperatorCard({ op, note }: { op: RosterOperator; note?: string | null }) {
  const tier = op.rarity ? rarityLevel(op.rarity) : null;
  const officialNames = useOfficialRecordNames();
  return (
    <Link prefetch={false}
      href={operatorHref(op.name, null)}
      className="card roster-card rise-in"
    >
      <div className={tier ? `avatar tier-${tier}` : 'avatar'}>
        <Image src={getOperatorIconPath(op)} alt={officialNames.operatorName(op.name)} fill sizes="160px" />
      </div>
      <p className="op-name">{officialNames.operatorName(op.name)}</p>
      {/* One flex item, not two: .roster-class-branch is a wrapping flex row, and with
          the rarity and the note as siblings the note wrapped onto a line of its own
          that began with the dash. Each dash is glued to the word before it with a
          no-break space, so however the note wraps no line starts with one
          (tests/browser/planning-pages.spec.ts). */}
      <p className="hint roster-class-branch">
        <span>
          {tier ? <Rarity n={tier} /> : null}
          {note ? `${tier ? '\u00a0— ' : ''}${note.replace(/ — /g, '\u00a0— ')}` : ''}
        </span>
      </p>
    </Link>
  );
}

/** Shows every matching operator at once -- no pagination. */
function OperatorGrid({ operators, getNote, query, onClearSearch }: { operators: RosterOperator[]; getNote?: (op: RosterOperator) => string | null; query: string; onClearSearch: () => void }) {
  const text = useSiteText(OPERATOR_TEXT);
  if (operators.length === 0) {
    return (
      <div className={`panel ${s.emptyState}`}>
        <p>{query ? text('obtainPage.noneQuery', { query }) : text('obtainPage.none')}</p>
        {query && <button type="button" className="ghost btn-sm" onClick={onClearSearch}>{text('obtainPage.clearSearch')}</button>}
      </div>
    );
  }

  return (
    <div className="grid roster-grid">
      {operators.map((op) => (
        <OperatorCard key={op.name} op={op} note={getNote ? getNote(op) : null} />
      ))}
    </div>
  );
}

function releaseDateValue(op: RosterOperator): number {
  return operatorRelease(op)?.at ?? -Infinity;
}

// Limited notes (days until an announced rerun, or an estimate of the next one) are
// worked out by lib/gacha/limitedRerunNotes.ts from `now`, in the server's calendar.

export default function ObtainMethodPage({ operators, limitedBannerInfo, celebrationBannerDates, now }: Props) {
  const text = useSiteText(OPERATOR_TEXT);
  const limitedNoteText = useLimitedNoteText();
  const officialNames = useOfficialRecordNames();
  const [activeSection, setActiveSection] = useState<MainSection>('limited');
  const [limitedSubType, setLimitedSubType] = useState<LimitedBannerType | 'all'>('all');
  const [welfareSubType, setWelfareSubType] = useState<string>('all');
  const [query, setQuery] = useState('');
  const switchHold = useSwitchHold('obtain-method');

  const byCategory = useMemo(() => {
    const limited: RosterOperator[] = [];
    const standard: RosterOperator[] = [];
    const kernel: RosterOperator[] = [];
    const pureRecruitment: RosterOperator[] = [];
    const welfare: RosterOperator[] = [];

    const rarityFirst = [...operators].sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0));

    for (const op of rarityFirst) {
      const methods = obtainMethodsOf(op.howToObtain);
      if (methods.includes('limited')) limited.push(op);
      if (methods.includes('standard')) standard.push(op);
      if (methods.includes('kernel')) kernel.push(op);
      if (methods.includes('recruitment-only')) pureRecruitment.push(op);
      if (methods.includes('welfare')) welfare.push(op);
    }

    // Limited: release date, newest first -- reruns make recency the
    // relevant signal here, not rarity (they're a mix of 5-star and
    // 6-star anyway).
    limited.sort((a, b) => releaseDateValue(b) - releaseDateValue(a));

    // Standard/Kernel: rarity first, release date as the tiebreak.
    const rarityThenDate = (a: RosterOperator, b: RosterOperator) => {
      const r = (b.rarity ?? 0) - (a.rarity ?? 0);
      return r !== 0 ? r : releaseDateValue(b) - releaseDateValue(a);
    };
    standard.sort(rarityThenDate);
    kernel.sort(rarityThenDate);

    return { limited, standard, kernel, pureRecruitment, welfare };
  }, [operators]);

  const limitedList = useMemo(() => {
    if (limitedSubType === 'all') return byCategory.limited;
    return byCategory.limited.filter((op) => limitedBannerInfo[op.name]?.type === limitedSubType);
  }, [byCategory.limited, limitedSubType, limitedBannerInfo]);

  const welfareList = useMemo(() => {
    if (welfareSubType === 'all') return byCategory.welfare;
    return byCategory.welfare.filter((op) => welfareMatches(welfareSourceOf(op.howToObtain) ?? undefined, welfareSubType));
  }, [byCategory.welfare, welfareSubType]);

  const baseList = activeSection === 'limited'
    ? limitedList
    : activeSection === 'standard'
      ? byCategory.standard
      : activeSection === 'kernel'
        ? byCategory.kernel
        : activeSection === 'recruitment'
          ? byCategory.pureRecruitment
          : welfareList;

  const trimmedQuery = query.trim().toLowerCase();
  const visibleList = useMemo(() => {
    if (!trimmedQuery) return baseList;
    return baseList.filter((op) => op.name.toLowerCase().includes(trimmedQuery)
      || officialNames.operatorName(op.name).toLowerCase().includes(trimmedQuery));
  }, [baseList, trimmedQuery, officialNames]);

  const countLabel = trimmedQuery
    ? text('obtainPage.countFiltered', { shown: visibleList.length, count: baseList.length })
    : text('obtainPage.count', { count: baseList.length });

  const getNote = activeSection === 'limited'
    ? (op: RosterOperator) => {
      const note = limitedOperatorNote(op, limitedBannerInfo[op.name], celebrationBannerDates, now);
      return note && limitedNoteText(note);
    }
    : activeSection === 'welfare'
      ? (op: RosterOperator) => welfareSourceOf(op.howToObtain)?.note ?? null
      : undefined;

  return (
    <>
      <PageMeta title={text('obtainPage.title')} description={text('obtainPage.description')} path="/obtain-method" />

      {/* Outside <main>, like every page header: nested inside it, the title started
          24px right of the grid it heads. */}
      <PageHeader
        title={text('obtainPage.heading')}
        sub={text('obtainPage.sub')}
      />

      <main>
        <section className="op-section obtain-method">
          <div className={s.controlDeck}>
            <div className={s.primaryRow}>
              <SegmentedControl<MainSection>
                label={text('obtainPage.sections')}
                value={activeSection}
                onChange={(next) => { switchHold.capture(); setActiveSection(next); }}
                options={MAIN_SECTIONS.map((key) => ({ value: key, label: text(`obtainPage.${key}`) }))}
              />
              <SearchInput
                className={s.searchField}
                label={text('obtainPage.filterLabel')}
                placeholder={text('obtainPage.filterPlaceholder')}
                value={query}
                onChange={setQuery}
              />
            </div>

            {activeSection === 'limited' && (
              <div className={s.subfilterRow}>
                <span className={s.subfilterLabel}>{text('obtainPage.bannerType')}</span>
                <SegmentedControl<LimitedBannerType | 'all'>
                  label={text('obtainPage.limitedType')}
                  value={limitedSubType}
                  onChange={(next) => { switchHold.capture(); setLimitedSubType(next); }}
                  options={[{ value: 'all', label: text('obtainPage.all') }, ...LIMITED_SUBTYPES.map((t) => ({ value: t, label: text(`limited.${t}`) }))]}
                />
              </div>
            )}

            {activeSection === 'welfare' && (
              <div className={s.subfilterRow}>
                <span className={s.subfilterLabel}>{text('obtainPage.source')}</span>
                <SegmentedControl<string>
                  label={text('obtainPage.welfareSource')}
                  value={welfareSubType}
                  onChange={(next) => { switchHold.capture(); setWelfareSubType(next); }}
                  options={[{ value: 'all', label: text('obtainPage.all') }, ...WELFARE_SUBTYPES.map((w) => ({ value: w.label, label: WELFARE_KEYS[w.label] ? text(WELFARE_KEYS[w.label]) : w.label }))]}
                />
              </div>
            )}
          </div>

          <div className={s.metaBar}>
            <p className={s.resultCount} aria-live="polite">{countLabel}</p>
            <p className={s.categoryNote}>{text(`obtainPage.note.${activeSection}`)}</p>
          </div>

          <div ref={switchHold.ref} style={switchHold.style}>
            <OperatorGrid
              operators={visibleList}
              getNote={getNote}
              query={query.trim()}
              onClearSearch={() => setQuery('')}
            />
          </div>
        </section>
      </main>
    </>
  );
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/obtain-method", async () => {
  const operators: RosterOperator[] = getAllOperators().map((op) => ({
    name: op.name,
    rarity: op.rarity,
    class: op.class,
    branch: op.branch,
    faction: op.faction,
    howToObtain: op.howToObtain,
    isFuture: op.isFuture ?? false,
    ...portraitStatus(op),
    ...(op.releaseAt ? { releaseAt: op.releaseAt } : {}),
    // Only 'Release Date' is actually read anywhere on this page --
    // the full characterInfo object (description, position, tags,
    // etc.) is a large chunk of unused payload otherwise.
    characterInfo: op.characterInfo?.['Release Date'] ? { 'Release Date': op.characterInfo['Release Date'] } : null,
  }));
  const banners = getAllHeadhuntingBanners();
  const limitedBannerInfo = getLimitedBannerInfoLookup(banners);
  const celebrationBannerDates = getCelebrationBannerDates(banners);
  return { props: { operators, limitedBannerInfo, celebrationBannerDates } };
});
