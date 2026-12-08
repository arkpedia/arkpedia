import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { operatorHref } from '@/lib/operators/operatorHref';
import ImportDialog from '@/components/account/ImportDialog';
import InfoPopover from '@/components/ui/InfoPopover';
import PriceDisplay from '@/components/ui/PriceDisplay';
import CommunityStats from '@/components/community/CommunityStats';
import { parsePrices } from '@/lib/skins/skinPrice';
import { acquisitionLabel, skinWindowTiming, type SkinCountdown } from '@/lib/skins/skinAvailability';
import { timingQualifier } from '@/lib/time/releaseTiming';
import type { Skin } from '@/lib/skins/skinTypes';
import { SERVER_TIME, serverOffsetLabel } from '@/lib/time/servers.mjs';
import ResponsiveSkinArtwork from './ResponsiveSkinArtwork';
import SkinZoomOverlay from './SkinZoomOverlay';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

interface Props {
  skin: Skin;
  onClose: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  positionLabel?: string;
  availability?: SkinCountdown;
  dataminedDebut?: string | null;
  wishlist?: { wished: boolean; owned: boolean; toggle: () => void };
  dynamic?: string | null;
  alternate?: string | null;
  footer?: ReactNode;
}

const exactDate = (value: string) => new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: SERVER_TIME.en.timeZone }) + ` (${serverOffsetLabel('en')})`;

/** One outfit record across the gallery, homepage and schedule. Artwork stays uncropped;
 * the native dialog keeps actions available while its single body scrolls. */
export default function SkinDetailDialog({ skin, onClose, onPrev, onNext, positionLabel, availability, dataminedDebut, wishlist, dynamic = skin.dynamic ?? null, alternate = skin.alternate ?? null, footer }: Props) {
  const [zooming, setZooming] = useState(false);
  // The outfit's official name in the reader's language, shown as the title only.
  const official = useOfficialRecordNames();
  const ownName = official.outfit(skin.skinId);
  const [navMotion, setNavMotion] = useState<{ dir: 'prev' | 'next'; seq: number } | null>(null);

  const handlePrev = useCallback(() => {
    if (!onPrev) return;
    setNavMotion((prev) => ({ dir: 'prev', seq: (prev?.seq ?? 0) + 1 }));
    onPrev();
  }, [onPrev]);

  const handleNext = useCallback(() => {
    if (!onNext) return;
    setNavMotion((prev) => ({ dir: 'next', seq: (prev?.seq ?? 0) + 1 }));
    onNext();
  }, [onNext]);

  useEffect(() => {
    if (zooming || (!onPrev && !onNext)) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (event.key === 'ArrowLeft' && onPrev) { event.preventDefault(); handlePrev(); }
      else if (event.key === 'ArrowRight' && onNext) { event.preventDefault(); handleNext(); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zooming, onPrev, onNext, handlePrev, handleNext]);

  const prices = parsePrices(skin.howToObtain);
  const release = availability?.live ? skin.release?.replace(/\[CN\]\s*/g, '') : skin.release;
  const originalShop = !!availability && availability.kind !== 'shop';
  const timing = availability ? skinWindowTiming(availability) : 'confirmed';
  const heading = dataminedDebut ? 'Datamined debut' : !availability ? 'Original acquisition' : availability.live ? 'Available now' : timingQualifier(timing) ?? 'Upcoming';
  const canNavigate = !!(onPrev || onNext);
  const headerActions = (canNavigate || positionLabel || wishlist) ? (
    <div className="skin-detail-header-actions">
      {canNavigate ? (
        <div className="skin-nav-stepper" role="group" aria-label="Browse skins">
          <button type="button" className="btn-bare skin-nav-stepper-btn" onClick={handlePrev} disabled={!onPrev || zooming} aria-label="Previous skin">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          {positionLabel && <span className="skin-nav-position" aria-live="polite">{positionLabel}</span>}
          <button type="button" className="btn-bare skin-nav-stepper-btn" onClick={handleNext} disabled={!onNext || zooming} aria-label="Next skin">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
          </button>
        </div>
      ) : positionLabel ? <span className="skin-nav-position" aria-live="polite">{positionLabel}</span> : null}
      {wishlist && <button type="button" className="filter-chip skin-detail-wishlist" aria-pressed={wishlist.wished} disabled={wishlist.owned} onClick={wishlist.toggle}>
        <span aria-hidden="true">{wishlist.owned ? '✓' : wishlist.wished ? '★' : '☆'}</span>{' '}<span>{wishlist.owned ? 'Owned' : wishlist.wished ? 'Wishlisted' : 'Wishlist'}</span>
      </button>}
    </div>
  ) : undefined;
  return <ImportDialog title={ownName ?? skin.name} titleLang={ownName ? official.lang : undefined} className={`skin-modal${canNavigate ? ' skin-modal-navigable' : ''}`} onClose={onClose} dismissible={!zooming} actions={headerActions}>
    {onPrev && (
      <button type="button" className="btn-bare skin-nav-arrow skin-nav-prev" onClick={handlePrev} aria-label="Previous skin" disabled={zooming}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
      </button>
    )}
    {onNext && (
      <button type="button" className="btn-bare skin-nav-arrow skin-nav-next" onClick={handleNext} aria-label="Next skin" disabled={zooming}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
      </button>
    )}
    <div key={navMotion?.seq ?? 0} className={`skin-detail-layout${navMotion ? ` skin-slide-${navMotion.dir}` : ''}`} inert={zooming}>
      <figure className="skin-detail-art">
        {skin.image ? <button type="button" className="btn-bare skin-detail-art-button" aria-label={`View full artwork of ${skin.name}`} onClick={() => setZooming(true)}>
          <ResponsiveSkinArtwork src={skin.image} alt={skin.name} width={1600} height={900} sizes="(min-width: 800px) 560px, 90vw" />
          <span className="skin-detail-expand" aria-hidden="true">View full artwork ↗</span>
        </button> : <p className="hint">Artwork unavailable.</p>}
        {skin.illustrator && <figcaption>Illustration by {skin.illustrator}</figcaption>}
      </figure>
      <div className="skin-detail-info reading-copy">
        <div className="skin-detail-identity">
          {skin.model && <Link prefetch={false} href={operatorHref(skin.model, null)}>{skin.model}</Link>}
          {skin.series && <span>{skin.series}</span>}
        </div>
        <section className="skin-detail-acquisition" aria-label="Outfit availability">
          <div className="skin-detail-acquisition-heading">
            <div>
              <h3 className="entity-title entity-title-sm">{heading}</h3>
              <p>{availability ? acquisitionLabel(availability) : skin.howToObtain?.replace(/\s*\([^)]*(?:Originite Prime|\bOP\b|Certificate|\bDC\b|\bUC\b)[^)]*\)/gi, '').trim() || 'Not recorded'}</p>
            </div>
            {prices.length > 0 && <div className="skin-detail-price"><PriceDisplay prices={prices} /><small>{originalShop ? 'Original shop price' : 'Catalogue price'}</small></div>}
            {availability && <InfoPopover label="Availability details">
              <p>{availability.label} · {availability.event.replace(/\[[^\]]*\]\s*/g, '')}</p>
              <p>{exactDate(availability.startAt)} – {exactDate(availability.endAt)}</p>
              {availability.details && <p>{availability.details}</p>}
              {availability.source && <p><a href={availability.source} target="_blank" rel="noreferrer">{timing === 'datamined' ? 'Client data' : availability.estimated ? 'Schedule source' : 'Official announcement'} ↗</a></p>}
              {availability.inventorySource && <p><a href={availability.inventorySource} target="_blank" rel="noreferrer">Pool contents ↗</a></p>}
              {originalShop && skin.howToObtain && <p>Original acquisition: {skin.howToObtain}</p>}
            </InfoPopover>}
          </div>
          {dataminedDebut ? <p className="skin-detail-date">{exactDate(dataminedDebut)}</p>
            : availability && <p className="skin-detail-date">{availability.live ? 'Until ' : availability.estimated ? 'Expected ' : 'From '}{exactDate(availability.live ? availability.endAt : availability.startAt)}</p>}
        </section>
        {skin.description && <p>{skin.description}</p>}
        {(release || skin.code) && <details className="skin-detail-release"><summary>Release details</summary>
          {release && <p>Original release: {release}</p>}
          {skin.code && <p>Collection reference: {skin.code}</p>}
          {skin.howToObtain && <p>Original acquisition: {skin.howToObtain}</p>}
        </details>}
        {skin.skinId && <div className="skin-detail-community"><CommunityStats skin={skin.skinId} compact /></div>}
        {footer && <div className="skin-detail-footer">{footer}</div>}
      </div>
    </div>
    {zooming && skin.image && <SkinZoomOverlay voiceOperator={skin.model ?? undefined} image={skin.image} name={skin.name} dynamic={dynamic} alternate={alternate} onPrev={onPrev} onNext={onNext} positionLabel={positionLabel} onClose={() => setZooming(false)} />}
  </ImportDialog>;
}
