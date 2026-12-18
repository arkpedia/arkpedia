import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { operatorHref } from '@/lib/operators/operatorHref';
import ImportDialog from '@/components/account/ImportDialog';
import InfoPopover from '@/components/ui/InfoPopover';
import PriceDisplay from '@/components/ui/PriceDisplay';
import CommunityStats from '@/components/community/CommunityStats';
import { parsePrices } from '@/lib/skins/skinPrice';
import { WINDOW_LABELS, skinWindowTiming, type SkinCountdown } from '@/lib/skins/skinAvailability';
import { useTimingQualifier } from '@/components/ui/useTimingQualifier';
import { useSiteLocale } from '@/lib/i18n/useSiteText';
import { useSkinText } from './useSkinText';
import type { Skin } from '@/lib/skins/skinTypes';
import { SERVER_TIME, serverOffsetLabel } from '@/lib/time/servers.mjs';
import ResponsiveSkinArtwork from './ResponsiveSkinArtwork';
import SkinZoomOverlay from './SkinZoomOverlay';
import { skinAcquisition } from '@/lib/skins/skinSource';
import { acquisitionText } from '@/lib/skins/acquisitionText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useOfficialSkinText } from '@/lib/i18n/useOfficialSkinText';
import { slot, withSlots } from '@/components/pulls/withSlots';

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

const exactDate = (value: string, locale: string) => new Date(value).toLocaleString(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: SERVER_TIME.en.timeZone }) + ` (${serverOffsetLabel('en')})`;

/** One outfit record across the gallery, homepage and schedule. Artwork stays uncropped;
 * the native dialog keeps actions available while its single body scrolls. */
export default function SkinDetailDialog({ skin, onClose, onPrev, onNext, positionLabel, availability, dataminedDebut, wishlist, dynamic = skin.dynamic ?? null, alternate = skin.alternate ?? null, footer }: Props) {
  const { t, acquisition, windowLabel } = useSkinText();
  const qualifier = useTimingQualifier();
  const locale = useSiteLocale();
  const [zooming, setZooming] = useState(false);
  // The game's own words in the reader's language, printed only: the operator link, the
  // series, the blurb, the collection line and the release event. Links, prices and the record
  // keep the English.
  const official = useOfficialRecordNames();
  const ownName = official.outfit(skin.skinId);
  const ownText = useOfficialSkinText();
  const ownModel = official.operator(skin.model);
  const ownSeries = ownText.series(skin.series);
  const ownDescription = skin.description ? ownText.description(skin.skinId) : null;
  const ownCode = skin.code ? ownText.code(skin.skinId) : null;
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

  const how = acquisitionText(skin.howToObtain, official);
  const prices = parsePrices(skin.howToObtain);
  const release = availability?.live ? skin.release?.replace(/\[CN\]\s*/g, '') : skin.release;
  // A release still marked CN-only keeps its English and its mark.
  const ownRelease = release && !/\[CN\]/.test(release) ? official.event(release) : null;
  const originalShop = !!availability && availability.kind !== 'shop';
  const timing = availability ? skinWindowTiming(availability) : 'confirmed';
  const heading = dataminedDebut ? t('heading.datamined') : !availability ? t('heading.original') : availability.live ? t('heading.now') : qualifier(timing) ?? t('heading.upcoming');
  const canNavigate = !!(onPrev || onNext);
  const headerActions = (canNavigate || positionLabel || wishlist) ? (
    <div className="skin-detail-header-actions">
      {canNavigate ? (
        <div className="skin-nav-stepper" role="group" aria-label={t('detail.browse')}>
          <button type="button" className="btn-bare skin-nav-stepper-btn" onClick={handlePrev} disabled={!onPrev || zooming} aria-label={t('detail.previous')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
          {positionLabel && <span className="skin-nav-position" aria-live="polite">{positionLabel}</span>}
          <button type="button" className="btn-bare skin-nav-stepper-btn" onClick={handleNext} disabled={!onNext || zooming} aria-label={t('detail.next')}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
          </button>
        </div>
      ) : positionLabel ? <span className="skin-nav-position" aria-live="polite">{positionLabel}</span> : null}
      {wishlist && <button type="button" className="filter-chip skin-detail-wishlist" aria-pressed={wishlist.wished} disabled={wishlist.owned} onClick={wishlist.toggle}>
        <span aria-hidden="true">{wishlist.owned ? '✓' : wishlist.wished ? '★' : '☆'}</span>{' '}<span>{wishlist.owned ? t('detail.owned') : wishlist.wished ? t('detail.wishlisted') : t('detail.wishlist')}</span>
      </button>}
    </div>
  ) : undefined;
  return <ImportDialog title={ownName ?? skin.name} titleLang={ownName ? official.lang : undefined} className={`skin-modal${canNavigate ? ' skin-modal-navigable' : ''}`} onClose={onClose} dismissible={!zooming} actions={headerActions}>
    {onPrev && (
      <button type="button" className="btn-bare skin-nav-arrow skin-nav-prev" onClick={handlePrev} aria-label={t('detail.previous')} disabled={zooming}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
      </button>
    )}
    {onNext && (
      <button type="button" className="btn-bare skin-nav-arrow skin-nav-next" onClick={handleNext} aria-label={t('detail.next')} disabled={zooming}>
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
      </button>
    )}
    <div key={navMotion?.seq ?? 0} className={`skin-detail-layout${navMotion ? ` skin-slide-${navMotion.dir}` : ''}`} inert={zooming}>
      <figure className="skin-detail-art">
        {skin.image ? <button type="button" className="btn-bare skin-detail-art-button" aria-label={t('detail.viewArtwork', { name: skin.name })} onClick={() => setZooming(true)}>
          <ResponsiveSkinArtwork src={skin.image} alt={skin.name} width={1600} height={900} sizes="(min-width: 800px) 560px, 90vw" />
          <span className="skin-detail-expand" aria-hidden="true">{t('detail.viewArtworkCue')}</span>
        </button> : <p className="hint">{t('detail.noArtwork')}</p>}
        {skin.illustrator && <figcaption>{t('detail.illustration', { name: skin.illustrator })}</figcaption>}
      </figure>
      <div className="skin-detail-info reading-copy">
        <div className="skin-detail-identity">
          {skin.model && <Link prefetch={false} href={operatorHref(skin.model, null)} lang={ownModel ? official.lang : undefined}>{ownModel ?? skin.model}</Link>}
          {skin.series && <span lang={ownSeries ? ownText.lang : undefined}>{ownSeries ?? skin.series}</span>}
        </div>
        <section className="skin-detail-acquisition" aria-label={t('detail.availability')}>
          <div className="skin-detail-acquisition-heading">
            <div>
              <h3 className="entity-title entity-title-sm">{heading}</h3>
              <p>{availability ? acquisition(availability, skin) : acquisitionText(skin.howToObtain, official, true) || t('detail.notRecorded')}</p>
              {availability?.label === WINDOW_LABELS.expected && skinAcquisition(skin) === 'exchange' && how && <p>{how}</p>}
            </div>
            {prices.length > 0 && <div className="skin-detail-price"><PriceDisplay prices={prices} /><small>{originalShop ? t('detail.originalPrice') : t('detail.cataloguePrice')}</small></div>}
            {availability && <InfoPopover label={t('detail.availabilityDetails')}>
              <p>{windowLabel(availability.label)} · {availability.event.replace(/\[[^\]]*\]\s*/g, '')}</p>
              <p>{exactDate(availability.startAt, locale)} – {exactDate(availability.endAt, locale)}</p>
              {availability.details && <p>{availability.details}</p>}
              {availability.source && <p><a href={availability.source} target="_blank" rel="noreferrer">{timing === 'datamined' ? t('detail.clientData') : availability.estimated ? t('detail.scheduleSource') : t('detail.announcement')} ↗</a></p>}
              {availability.inventorySource && <p><a href={availability.inventorySource} target="_blank" rel="noreferrer">{t('detail.pool')}</a></p>}
              {originalShop && how && <p>{t('detail.originalAcquisition', { how })}</p>}
            </InfoPopover>}
          </div>
          {dataminedDebut ? <p className="skin-detail-date">{exactDate(dataminedDebut, locale)}</p>
            : availability && <p className="skin-detail-date">{t(availability.live ? 'detail.until' : availability.estimated ? 'detail.expected' : 'detail.from', { date: exactDate(availability.live ? availability.endAt : availability.startAt, locale) })}</p>}
        </section>
        {skin.description && <p lang={ownDescription ? ownText.lang : undefined}>{ownDescription ?? skin.description}</p>}
        {(release || skin.code) && <details className="skin-detail-release"><summary>{t('detail.release')}</summary>
          {release && <p>{ownRelease ? withSlots(t('detail.originalRelease', { release: slot('release') }), { release: <span lang={official.lang}>{ownRelease}</span> }) : t('detail.originalRelease', { release })}</p>}
          {skin.code && <p>{ownCode ? withSlots(t('detail.collection', { code: slot('code') }), { code: <span lang={ownText.lang}>{ownCode}</span> }) : t('detail.collection', { code: skin.code })}</p>}
          {how && <p>{t('detail.originalAcquisition', { how })}</p>}
        </details>}
        {skin.skinId && <div className="skin-detail-community"><CommunityStats skin={skin.skinId} compact /></div>}
        {footer && <div className="skin-detail-footer">{footer}</div>}
      </div>
    </div>
    {zooming && skin.image && <SkinZoomOverlay voiceOperator={skin.model ?? undefined} image={skin.image} name={skin.name} dynamic={dynamic} alternate={alternate} onPrev={onPrev} onNext={onNext} positionLabel={positionLabel} onClose={() => setZooming(false)} />}
  </ImportDialog>;
}
