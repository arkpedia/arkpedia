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
  const portraits = operators.length <= 2;
  const size = portraits ? 180 : 48;
  return <div className={portraits ? 'front-featured-ops-row front-featured-portraits' : 'front-featured-ops-row'}>
    {operators.map(op => <button type="button" key={`${op.rarity}-${op.name}`} onClick={() => onSelect(op)} className="front-featured-op btn-bare" title={officialNames.operatorName(op.name)} aria-label={t('featured.view', { operator: officialNames.operatorName(op.name) })} aria-haspopup="dialog">
      <Image src={iconPathFor(op.name, op.rarity)} alt="" width={size} height={size} className={`tier-${op.rarity}`} />
      <span className="front-featured-op-meta">
        <span className="front-featured-op-name">{officialNames.operatorName(op.name)}</span>
        <Rarity n={op.rarity} className="front-featured-op-rarity" />
      </span>
    </button>)}
  </div>;
}

export default function FeaturedOperatorsPanel({ banner, showHeaderLink = true }: { banner: GachaBannerWithWindow | null; showHeaderLink?: boolean }) {
  const t = useSiteText(HOME_TEXT);
  const [preview, setPreview] = useState<OperatorPreviewItem | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  const openPreview = (operator: BannerOperator) => setPreview({ ...operator, icon: iconPathFor(operator.name, operator.rarity) });
  if (!banner) {
    return (
      <section className="front-panel front-home-panel front-featured-ops-panel">
        <div className="front-panel-head">
          <h2 className="section-title">{t('featured.title')}</h2>
          {showHeaderLink && <Link prefetch={false} href="/operators" className="front-panel-link">{t('featured.operators')}</Link>}
        </div>
        <p className="hint">{t('featured.noBanner')}</p>
      </section>
    );
  }

  const { featured, returning } = getBannerLineup(banner);
  /* The two fixed notes are the layer's. A lineup an official CN announcement names is listed
     as lineupPendingNote writes it: the operators' names, which no language replaces yet. */
  const pendingNote = (pending: GachaBannerWithWindow) => pending.globalLineupPending ? t('featured.awaitingGlobal')
    : pending.announcedLineup ? lineupPendingNote(pending) : t('featured.pending');

  // A banner out before its lineup is known says so, rather than "none listed".
  if (featured.length === 0 || isLineupPending(banner)) {
    return (
      <section className="front-panel front-home-panel front-featured-ops-panel">
        <div className="front-panel-head">
          <h2 className="section-title">{t('featured.title')}</h2>
          {showHeaderLink && <Link prefetch={false} href="/operators" className="front-panel-link">{t('featured.operators')}</Link>}
        </div>
        <p className="hint">{isLineupPending(banner) ? pendingNote(banner) : t('featured.none')}</p>
      </section>
    );
  }

  return (
    <section className="front-panel front-home-panel front-featured-ops-panel">
      <div className="front-panel-head">
        <h2 className="section-title">{t('featured.title')}</h2>
        {showHeaderLink && <Link prefetch={false} href="/operators" className="front-panel-link">{t('featured.operators')}</Link>}
      </div>
      <OperatorRow operators={featured} onSelect={openPreview} />
      {returning.length > 0 && <div className="front-returning-ops">
        <h3>{t('featured.returning')}</h3>
        <p className="hint front-returning-note">{t('featured.returningNote')}</p>
        <OperatorRow operators={returning} onSelect={openPreview} />
      </div>}
      {preview && <OperatorPreviewModal key={preview.name} item={preview} onClose={closePreview} />}
    </section>
  );
}