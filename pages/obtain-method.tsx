import { withContentPage, withPageRows } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import type { KeyboardEvent } from 'react';
import Image from '@/components/content/ContentImage';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import { useClassWord } from '@/components/operators/classStrings';
import { getClassIconPath } from '@/lib/operators/classBranchIcons';
import { gridArrows } from '@/lib/ui/gridArrows';
import { useMemo, useState } from 'react';
import { useSiteServer } from '@/lib/time/siteServer';
import { useReaderClock } from '@/lib/time/readerClock';
import { getAllOperators } from '@/lib/operators/operators';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { operatorRelease } from '@/lib/operators/operatorAvailability';
import { RosterOperator } from '@/lib/operators/operatorTypes';
import { LIMITED_SUBTYPES, WELFARE_SUBTYPES, obtainMethodsOf, welfareMatches, welfareSourceOf } from '@/lib/operators/obtainMethods';
import { getLimitedBannerInfoLookup, getCelebrationBannerDates, LimitedBannerType, LimitedOperatorInfo } from '@/lib/gacha/limitedBannerType';
import { getAllHeadhuntingBanners } from '@/lib/gacha/headhuntingBannerData';
import { portraitStatus } from '@/lib/operators/operatorPortrait';
import { regionalLimitedNote, rosterForServer, type RegionalRosters } from '@/lib/operators/regionalRoster';
import { buildRegionalRosters, withRegionalRosters } from '@/lib/operators/regionalRosterServer';
import { limitedOperatorNote } from '@/lib/gacha/limitedRerunNotes';
import PageHeader from '@/components/ui/PageHeader';
import SegmentedControl from '@/components/ui/SegmentedControl';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { operatorHref } from '@/lib/operators/operatorHref';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import { useLimitedNoteText } from '@/components/operators/useLimitedNoteText';
import { useSiteText } from '@/lib/i18n/useSiteText';

interface Props {
  operators: RosterOperator[];
  regionalRosters?: RegionalRosters;
  limitedBannerInfo: Record<string, LimitedOperatorInfo>;
  celebrationBannerDates: string[];
  /** The request's clock (contentPageClock). Every day count renders from it, so the
   *  server HTML and hydration agree in any reader's timezone. */
  now: number;
}

type MainSection = 'limited' | 'standard' | 'kernel' | 'recruitment' | 'welfare';

/** Each section's label is OPERATOR_TEXT obtainPage.<key>. */
const MAIN_SECTIONS: MainSection[] = ['limited', 'standard', 'kernel', 'recruitment', 'welfare'];
/** The welfare sources the roster filter words too (pages/operators/index.tsx); one the
 *  catalogue does not know is shown as its label. */
const WELFARE_KEYS: Record<string, keyof typeof OPERATOR_TEXT.messages> = {
  'Record Restore': 'welfare.record-restore', 'IS, RA, Main Story': 'welfare.modes-story', 'Credit Shop': 'welfare.credit-shop',
  'Purchase Certificates': 'welfare.purchase-certificates', 'Gold/Blue Certs': 'welfare.gold-blue-certs',
  'April Fools / Anniversary': 'welfare.april-fools-anniversary', 'Limited': 'welfare.limited',
};

function OperatorCard({ op, note, onKeyDown }: { op: RosterOperator; note?: string | null; onKeyDown: (event: KeyboardEvent<HTMLAnchorElement>) => void }) {
  const officialNames = useOfficialRecordNames();
  const classWord = useClassWord();
  const tier = op.rarity ? rarityLevel(op.rarity) : null;
  const classIcon = op.class ? getClassIconPath(op.class) : null;
  return (
    <Link prefetch={false}
      href={operatorHref(op.name, null)}
      className="card roster-card rise-in"
      onKeyDown={onKeyDown}
    >
      {/* The roster's tile (pages/operators/index.tsx): the rarity edge under the portrait,
          and the class mark in its corner that opens to the class word. */}
      <div className={tier ? `avatar tier-${tier}` : 'avatar'}>
        <Image src={getOperatorIconPath(op)} alt="" fill sizes="160px" />
        {op.class && classIcon && (
          <span className="roster-class-mark" aria-hidden="true">
            <OperatorGameIcon src={classIcon} label={classWord(op.class)} size={22} />
            <span className="roster-class-mark-label">{classWord(op.class)}</span>
          </span>
        )}
      </div>
      <p className="op-name">{officialNames.operatorName(op.name)}</p>
      {/* One flex item, not two: .roster-class-branch is a wrapping flex row, and with
          the rarity and the note as siblings the note wrapped onto a line of its own
          that began with the dash. Each dash is glued to the word before it with a
          no-break space, so however the note wraps no line starts with one
          (tests/browser/planning-pages.spec.ts). */}
      <p className="hint roster-class-branch">
        <span>
          {op.rarity ? <Rarity n={rarityLevel(op.rarity)} /> : null}
          {note ? `${op.rarity ? '\u00a0— ' : ''}${note.replace(/ — /g, '\u00a0— ')}` : ''}
        </span>
      </p>
    </Link>
  );
}

/** Shows every matching operator at once -- no pagination. */
function OperatorGrid({ operators, getNote }: { operators: RosterOperator[]; getNote?: (op: RosterOperator) => string | null }) {
  const text = useSiteText(OPERATOR_TEXT);
  if (operators.length === 0) {
    return <p className="hint">{text('obtainPage.none')}</p>;
  }

  return (
    <div className="grid roster-grid">
      {operators.map((op, index) => (
        <OperatorCard key={op.name} op={op} note={getNote ? getNote(op) : null} onKeyDown={event => gridArrows(event, index)} />
      ))}
    </div>
  );
}

function releaseDateValue(op: RosterOperator): number {
  return operatorRelease(op)?.at ?? -Infinity;
}

// Limited notes (days until an announced rerun, or an estimate of the next one) are
// worked out from the selected server's calendar. Only Global shows estimates.

export default function ObtainMethodPage(props: Props) {
  const { celebrationBannerDates } = props;
  const now = useReaderClock(props.now, { tickMs: 60_000, onFocus: true });
  const siteServer = useSiteServer();
  const { operators, limitedBannerInfo } = useMemo(() => rosterForServer(props, siteServer), [props, siteServer]);
  const text = useSiteText(OPERATOR_TEXT);
  const limitedNoteText = useLimitedNoteText();
  const [activeSection, setActiveSection] = useState<MainSection>('limited');
  const [limitedSubType, setLimitedSubType] = useState<LimitedBannerType | 'all'>('all');
  const [welfareSubType, setWelfareSubType] = useState<string>('all');

  const byCategory = useMemo(() => {
    const limited: RosterOperator[] = [];
    const standard: RosterOperator[] = [];
    const kernel: RosterOperator[] = [];
    const pureRecruitment: RosterOperator[] = [];
    const welfare: RosterOperator[] = [];

    const rarityFirst = [...operators].sort((a, b) => (b.rarity ?? 0) - (a.rarity ?? 0));

    for (const op of rarityFirst) {
      const methods = obtainMethodsOf(op.howToObtain);
      if (methods.includes('limited') && (siteServer === 'en' || limitedBannerInfo[op.name])) limited.push(op);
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
  }, [operators, siteServer, limitedBannerInfo]);

  const limitedList = useMemo(() => {
    if (limitedSubType === 'all') return byCategory.limited;
    return byCategory.limited.filter((op) => limitedBannerInfo[op.name]?.type === limitedSubType);
  }, [byCategory.limited, limitedSubType, limitedBannerInfo]);

  const welfareList = useMemo(() => {
    if (welfareSubType === 'all') return byCategory.welfare;
    return byCategory.welfare.filter((op) => welfareMatches(welfareSourceOf(op.howToObtain) ?? undefined, welfareSubType));
  }, [byCategory.welfare, welfareSubType]);

  return (
    <>
      <PageMeta title={text('obtainPage.title')} description={text('obtainPage.description')} path="/obtain-method" />

      {/* Outside <main>, like every page header: nested inside it, the title started
          24px right of the grid it heads. The way back to the roster is the eyebrow's
          crumb rather than a separate button. */}
      <PageHeader
        eyebrow={text('obtainPage.eyebrow')}
        title={text('obtainPage.heading')}
        sub={text('obtainPage.sub')}
      />

      <main>
        <section className="op-section obtain-method">
          <SegmentedControl<MainSection>
            label={text('obtainPage.sections')}
            className="obtain-filter-row"
            value={activeSection}
            onChange={setActiveSection}
            options={MAIN_SECTIONS.map((key) => ({ value: key, label: text(`obtainPage.${key}`) }))}
          />

          {activeSection === 'limited' && (
            <>
              <SegmentedControl<LimitedBannerType | 'all'>
                label={text('obtainPage.limitedType')}
                className="obtain-filter-row obtain-subfilter-row"
                value={limitedSubType}
                onChange={setLimitedSubType}
                options={[{ value: 'all', label: text('obtainPage.all') }, ...LIMITED_SUBTYPES.map((t) => ({ value: t, label: text(`limited.${t}`) }))]}
              />
              <OperatorGrid
                operators={limitedList}
                getNote={(op) => {
                  const note = siteServer === 'en'
                    ? limitedOperatorNote(op, limitedBannerInfo[op.name], celebrationBannerDates, now)
                    : regionalLimitedNote(limitedBannerInfo[op.name], now, siteServer);
                  return note && limitedNoteText(note);
                }}
              />
            </>
          )}

          {activeSection === 'standard' && <OperatorGrid operators={byCategory.standard} />}

          {activeSection === 'kernel' && <OperatorGrid operators={byCategory.kernel} />}

          {activeSection === 'recruitment' && <OperatorGrid operators={byCategory.pureRecruitment} />}

          {activeSection === 'welfare' && (
            <>
              <SegmentedControl<string>
                label={text('obtainPage.welfareSource')}
                className="obtain-filter-row obtain-subfilter-row"
                value={welfareSubType}
                onChange={setWelfareSubType}
                options={[{ value: 'all', label: text('obtainPage.all') }, ...WELFARE_SUBTYPES.map((w) => ({ value: w.label, label: WELFARE_KEYS[w.label] ? text(WELFARE_KEYS[w.label]) : w.label }))]}
              />
              <OperatorGrid
                operators={welfareList}
                getNote={(op) => welfareSourceOf(op.howToObtain)?.note ?? null}
              />
            </>
          )}
        </section>
      </main>
    </>
  );
}

export const getStaticProps = withPageRows(withContentPage<Props>("/obtain-method", async () => {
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
  return { props: { operators, limitedBannerInfo, celebrationBannerDates, regionalRosters: await buildRegionalRosters(banners) } };
}, { finalize: withRegionalRosters }), ['operators']);
