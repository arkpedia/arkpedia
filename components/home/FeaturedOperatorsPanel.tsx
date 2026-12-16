import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import type { OperatorPreviewItem } from '@/components/operators/OperatorPreviewModal';
import { getBannerLineup, isLineupPending, lineupPendingNote, type BannerOperator } from '@/lib/gacha/bannerLineup';
import { GachaBannerWithWindow } from '@/lib/home/frontPageContent';
import Rarity from '@/components/ui/Rarity';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { HOME_TEXT } from './strings';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

const OperatorPreviewModal = dynamic(() => import('@/components/operators/OperatorPreviewModal'), { ssr: false });

// Icon paths follow the same "<Name> - Base.webp" naming convention as
// lib/gacha/gachaIconPools.ts's own folder scan -- banner six_stars/
// five_stars/four_stars are always that exact rarity, so the path can
// be built directly without needing a server-only icon-pool read here.
function iconPathFor(name: string, rarity: 6 | 5 | 4): string {
  const folder = rarity === 6 ? 'six-star-icons' : rarity === 5 ? 'five-star-icons' : 'four-star-icons';
  return `/${folder}/${name} - Base.webp`;
}

function OperatorRow({ operators, onSelect }: { operators: BannerOperator[]; onSelect: (operator: BannerOperator) => void }) {
  const officialNames = useOfficialRecordNames();
  const t = useSiteText(HOME_TEXT);
  return <div className="front-featured-ops-row">
    {operators.map(op => <button type="button" key={`${op.rarity}-${op.name}`} onClick={() => onSelect(op)} className="front-featured-op btn-bare" title={officialNames.operatorName(op.name)} aria-label={t('featured.view', { operator: officialNames.operatorName(op.name) })} aria-haspopup="dialog">
      <Image src={iconPathFor(op.name, op.rarity)} alt="" width={36} height={36} className={`tier-${op.rarity}`} />
      <span className="front-featured-op-meta">
        <span className="front-featured-op-name">{officialNames.operatorName(op.name)}</span>
        <Rarity n={op.rarity} className="front-featured-op-rarity" />
      </span>
    </button>)}
  </div>;
}

/** What a banner puts under the panel's heading: its lineup, or the note that stands in for one. */
type Lineup = { note: string } | { note: null; featured: BannerOperator[]; returning: BannerOperator[] };

/** A lineup's room with nothing in it: as many card-sized boxes as it has operators. */
function LineupRoom({ lineup }: { lineup: Lineup }) {
  const t = useSiteText(HOME_TEXT);
  const cards = (count: number) => <div className="front-featured-ops-row">{Array.from({ length: count }, (_, i) => <span key={i} className="front-featured-op-room" />)}</div>;
  return <div className="front-featured-lineup-room" aria-hidden="true">
    {lineup.note !== null ? <p className="hint">{lineup.note}</p> : <>
      {cards(lineup.featured.length)}
      {lineup.returning.length > 0 && <div className="front-returning-ops">
        <h3>{t('featured.returning')}</h3>
        <p className="hint front-returning-note">{t('featured.returningNote')}</p>
        {cards(lineup.returning.length)}
      </div>}
    </>}
  </div>;
}

/** `banners`: every banner the reader can pick beside this panel. Their lineups run from a note
 *  to a dozen operators, so each holds its room in one cell and a pick never moves the panels
 *  below (a pick shortened the page by up to 212px). Required, so no caller can forget it.
 *  `showHeaderLink`: the small link to /operators beside the heading (pageIsDisclosed on the home page). */
export default function FeaturedOperatorsPanel({ banner, banners, showHeaderLink = true }: { banner: GachaBannerWithWindow | null; banners: GachaBannerWithWindow[]; showHeaderLink?: boolean }) {
  const t = useSiteText(HOME_TEXT);
  const head = <div className="front-panel-head">
    <h2 className="section-title">{t('featured.title')}</h2>
    {showHeaderLink && <Link prefetch={false} href="/operators" className="front-panel-link">{t('featured.operators')}</Link>}
  </div>;
  const [preview, setPreview] = useState<OperatorPreviewItem | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  const openPreview = (operator: BannerOperator) => setPreview({ ...operator, icon: iconPathFor(operator.name, operator.rarity) });
  if (!banner) {
    return (
      <section className="front-panel front-home-panel front-featured-ops-panel">
        {head}
        <p className="hint">{t('featured.noBanner')}</p>
      </section>
    );
  }

  /* The two fixed notes are the layer's. A lineup an official CN announcement names is listed
     as lineupPendingNote writes it: the operators' names, which no language replaces yet. */
  const pendingNote = (pending: GachaBannerWithWindow) => pending.globalLineupPending ? t('featured.awaitingGlobal')
    : pending.announcedLineup ? lineupPendingNote(pending) : t('featured.pending');

  const lineupOf = (of: GachaBannerWithWindow): Lineup => {
    // A banner out before its lineup is known says so, rather than "none listed".
    if (isLineupPending(of)) return { note: pendingNote(of) };
    const { featured, returning } = getBannerLineup(of);
    return featured.length ? { note: null, featured, returning } : { note: t('featured.none') };
  };
  const lineup = lineupOf(banner);
  // One room per size, the shown lineup holding its own: lineups of as many operators share one.
  const size = (of: Lineup) => of.note ?? `${of.featured.length}/${of.returning.length}`;
  const rooms = new Map(banners.map(lineupOf).map(l => [size(l), l]));
  rooms.delete(size(lineup));

  return (
    <section className="front-panel front-home-panel front-featured-ops-panel">
      {head}
      <div className="front-featured-lineups">
        <div className="front-featured-lineup">
          {lineup.note !== null ? <p className="hint">{lineup.note}</p> : <>
            <OperatorRow operators={lineup.featured} onSelect={openPreview} />
            {lineup.returning.length > 0 && <div className="front-returning-ops">
              <h3>{t('featured.returning')}</h3>
              <p className="hint front-returning-note">{t('featured.returningNote')}</p>
              <OperatorRow operators={lineup.returning} onSelect={openPreview} />
            </div>}
          </>}
        </div>
        {[...rooms].map(([key, room]) => <LineupRoom key={key} lineup={room} />)}
      </div>
      {preview && <OperatorPreviewModal key={preview.name} item={preview} onClose={closePreview} />}
    </section>
  );
}
