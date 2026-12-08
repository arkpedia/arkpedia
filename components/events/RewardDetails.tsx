import { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo, type ReactNode, type MouseEvent } from 'react';
import Image from '@/components/content/ContentImage';
import { OperatorPreview, type OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import XButton from '@/components/ui/XButton';
import type { TicketDetails } from '@/lib/events/announcements';
import type { TicketAcquisition } from '@/lib/events/ticketAcquisition';
import { RewardTile } from './RewardTile';
import { packDay } from '@/lib/events/packDay';
import { packCosmeticPreview, type CosmeticPack } from '@/lib/events/cosmeticPreviews';
import HomeCosmeticPreview from '@/components/home/HomeCosmeticPreview';
import { VIDEOS_COMING_SOON } from '@/lib/selectors/videosComingSoon';
import { ticketDisplayName } from '@/lib/selectors/ticketDisplayName';
import { combinedRecommendation, pointLabel, rankByRecommendation, type Recommendation } from '@/lib/selectors/scoring';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';

export interface ResolvedTicket extends Omit<TicketDetails, 'operators'> {
  /** howToUseVideoId: Kukkikaze's How to Use video, set by the selector guide only (lib/selectors/howToUse.ts). */
  operators: { name: string; iconPath: string; href: string; howToUseVideoId?: string | null }[];
  pools?: { name: string; operators: ResolvedTicket['operators'] }[];
  iconPath?: string | null;
  acquisition?: TicketAcquisition;
  packName?: string;
}
type Detail = { name: string; ticket: ResolvedTicket } | { name: string; pack: CosmeticPack; source: string };
const Details = createContext<{ tickets: Record<string, ResolvedTicket>; open: (detail: Detail, trigger: HTMLElement) => void } | null>(null);

/** One native modal handles packs and their tickets. Browser focus containment, Escape,
 * scroll locking and restoring the original card keep both desktop and phone usable. */
export function RewardDetailsProvider({ tickets, children, recommendations, recommendationNote, recommendationSettings, onPreviewOpenChange }: { tickets: Record<string, ResolvedTicket>; children: ReactNode; recommendations?: Record<string, Recommendation>; recommendationNote?: string; recommendationSettings?: ReactNode; onPreviewOpenChange?: (open: boolean) => void }) {
  const officialNames = useOfficialRecordNames();
  const [stack, setStack] = useState<Detail[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [settingsHeight, setSettingsHeight] = useState<number | undefined>();
  const operatorScroll = useRef(0);
  const settingsTrigger = useRef<HTMLButtonElement>(null);
  const [operatorPreview, setOperatorPreview] = useState<OperatorPreviewItem | null>(null);
  const closeOperatorPreview = useCallback(() => setOperatorPreview(null), []);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const active = stack[stack.length - 1];
  const ticket = active && 'ticket' in active ? active.ticket : undefined;
  const operators = useMemo(() => rankByRecommendation(ticket?.operators ?? [], recommendations), [ticket, recommendations]);
  const cosmetic = active && 'pack' in active ? (active.pack.cosmeticPreview ?? packCosmeticPreview(active.pack.name, active.source, active.pack.contents)) : undefined;
  const pack = active && 'pack' in active ? active.pack : undefined;
  const promo = pack?.artworkLayout === 'promo';
  const packArtwork = pack?.imagePath ? <Image
    className={`event-pack-detail-image${promo ? ' event-pack-detail-promo' : ''}`}
    src={pack.imagePath} alt={`${pack.name} artwork`} width={promo ? 650 : 200} height={promo ? 208 : 150} /> : undefined;
  const isOpen = !!active;
  useEffect(() => {
    if (!isOpen) return;
    const element = dialog.current!;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    element.showModal();
    return () => {
      element.close();
      document.body.style.overflow = previous;
      trigger.current?.focus({ preventScroll: true });
    };
  }, [isOpen]);
  useEffect(() => { setShowSettings(false); setSettingsHeight(undefined); if (active) { dialog.current!.scrollTop = 0; heading.current?.focus(); } }, [active]);
  useEffect(() => { if (isOpen) dialog.current!.scrollTop = showSettings ? 0 : operatorScroll.current; }, [showSettings, isOpen]);
  const toggleSettings = () => {
    if (!showSettings) {
      operatorScroll.current = dialog.current!.scrollTop;
      setSettingsHeight(dialog.current!.getBoundingClientRect().height);
    }
    setShowSettings(value => !value);
  };
  const open = (detail: Detail, button: HTMLElement) => {
    if (!stack.length) trigger.current = button;
    setStack(current => [...current, detail]);
  };
  const close = () => { operatorScroll.current = 0; setStack([]); };
  // A "How to use" link sits under the portrait, outside its button (a link inside a button is
  // invalid and unreachable by keyboard). While any operator in the list has a video, the
  // others hold an empty line of the same height so every row of portraits stays even; on a
  // ticket whose videos are on the way (VIDEOS_COMING_SOON) that line says "Coming soon".
  const renderOperators = (items: ResolvedTicket['operators'], comingSoon = false) => {
    const videos = comingSoon || items.some(op => op.howToUseVideoId);
    return <div className="event-selector-operators">
            {items.map(op => { const score = recommendations?.[op.name]; const breakdown = score ? `${score.complete ? "Recommendation" : "Available subtotal (rating data missing)"}: ${pointLabel(score.total)}. ${score.lines.map(line => `${line.label}: ${pointLabel(line.points)}`).join("; ")}` : undefined; return <div key={op.name} className="event-selector-cell">
              <button type="button" className="btn-bare event-selector-operator" aria-haspopup="dialog" title={breakdown} aria-label={`${officialNames.operatorName(op.name)}: operator preview${score ? `, ${breakdown}${score.owned ? ", already owned" : ""}` : ""}`}
              onClick={() => setOperatorPreview({ name: op.name, icon: op.iconPath, rarity: 6 })}>
              <span className="selector-portrait"><Image src={op.iconPath} alt="" width={56} height={56} />
              {score && <span className={`selector-score selector-score-${score.tone}`} aria-hidden="true">{pointLabel(score.total)}</span>}
              </span>
              <span lang={officialNames.operator(op.name) ? officialNames.lang : undefined}>{officialNames.operatorName(op.name)}</span>
            {score?.owned && <span className="selector-owned">Owned</span>}
            </button>
              {op.howToUseVideoId
                ? <a className="selector-howto" href={`https://www.youtube.com/watch?v=${encodeURIComponent(op.howToUseVideoId)}`} target="_blank" rel="noopener noreferrer" aria-label={`How to use ${officialNames.operatorName(op.name)} (YouTube video by Kukkikaze)`}>How to use <span aria-hidden="true">▶</span></a>
                : comingSoon ? <span className="selector-howto-none selector-howto-soon">Coming soon<span className="visually-hidden">: a How to use video for {officialNames.operatorName(op.name)}</span></span>
                : videos && <span className="selector-howto-none" aria-hidden="true" />}
            </div>; })}
          </div>;
  };
  function packDetails(offer: CosmeticPack, source: string, action?: ReactNode) {
    return <>
      {offer.region === 'CN' && <p className="hint">CN pack preview. Global availability, contents and prices may differ. Sale dates are for CN.</p>}
      {offer.start && <p className="hint">Sale window: {packDay(offer.start, { region: offer.region })} – {offer.end ? packDay(offer.end, { exclusiveEnd: true, region: offer.region }) : 'Not announced'}</p>}
      {offer.limit && <p className="hint">Purchase limit: {offer.limit}</p>}
      <div className="event-reward-totals">{offer.contents.map(item => <RewardTile key={item.name} {...item} />)}</div>
      {(offer.notes ?? []).map(line => <p className="hint" key={line}>{line}</p>)}
      <div className="hint event-pack-detail-actions">
        {action}
        <a href={source} target="_blank" rel="noopener noreferrer">Source announcement ↗</a>
      </div>
    </>;
  }
  return <Details.Provider value={{ tickets, open }}>
    {children}
    <dialog ref={dialog} className="event-details-dialog" style={showSettings ? { height: settingsHeight } : undefined} aria-labelledby="event-details-title" onCancel={e => { e.preventDefault(); if (showSettings) { setShowSettings(false); settingsTrigger.current?.focus(); } else close(); }} onKeyDown={e => {
      if (e.key !== 'Tab') return;
      const focusable = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')];
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === heading.current)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }} onClick={e => {
      if (e.target !== dialog.current) return;
      const rect = dialog.current.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) close();
    }}>
      {active && <>
        <div className="event-details-head">
          <div>
            {stack.length > 1 && <button type="button" className="btn" onClick={() => setStack(current => current.slice(0, -1))}>← Pack contents</button>}
            <h2 id="event-details-title" ref={heading} className="entity-title" tabIndex={-1}>{'ticket' in active ? ticketDisplayName(active.name) : active.name}</h2>
            {'ticket' in active && recommendationSettings && <button ref={settingsTrigger} type="button" className="btn btn-sm selector-personalize-button" aria-expanded={showSettings} aria-controls="event-selector-content" onClick={toggleSettings}>{showSettings ? 'Show recommendations' : 'Personalize recommendations'}</button>}
          </div>
          <XButton onClick={close} label={`Close ${'ticket' in active ? ticketDisplayName(active.name) : active.name}`} />
        </div>
        {'ticket' in active ? <div id="event-selector-content">{showSettings ? recommendationSettings : <>
          {active.ticket.acquisition && (
            <p className="event-selector-dialog-source">
              <span className={`event-selector-acquisition event-selector-acquisition-${active.ticket.acquisition}`}>
                {active.ticket.acquisition === 'paid' ? 'Purchasable from the in-game shop' : 'Free event reward'}
              </span>
              {active.ticket.acquisition === 'paid' && active.ticket.packName && (
                <span className="hint">{active.ticket.packName}</span>
              )}
            </p>
          )}
          <p>{active.ticket.description}</p>
          {active.ticket.note && <p className="hint">{active.ticket.note}</p>}
          {recommendationNote && <p className="hint">{recommendationNote}</p>}
          {active.ticket.pools ? [...active.ticket.pools].sort((a, b) => recommendations ? combinedRecommendation(b.operators, recommendations).total - combinedRecommendation(a.operators, recommendations).total : 0).map(pool => {
            const score = recommendations ? combinedRecommendation(pool.operators, recommendations) : null;
            return <section key={pool.name} className="selector-pool">
              <h3>Ticket {pool.name}{score && <span className={`selector-pool-total selector-score-${score.tone}`}>{score.complete ? 'Combined score' : 'Available subtotal'} {pointLabel(score.total)}</span>}</h3>
              {renderOperators(rankByRecommendation(pool.operators, recommendations), VIDEOS_COMING_SOON.has(active.name))}
            </section>;
          }) : renderOperators(operators, VIDEOS_COMING_SOON.has(active.name))}
          <p className="hint"><a href={active.ticket.source} target="_blank" rel="noopener noreferrer">Source announcement</a></p>
        </>}</div> : <>
          {cosmetic
            ? <HomeCosmeticPreview key={cosmetic.pack} preview={cosmetic} artwork={packArtwork} onOpenChange={onPreviewOpenChange}>
              {action => packDetails(active.pack, active.source, action)}
            </HomeCosmeticPreview>
            : <>{packArtwork}{packDetails(active.pack, active.source)}</>}
        </>}
      </>}
    </dialog>
    {operatorPreview && <OperatorPreview item={operatorPreview} onClose={closeOperatorPreview} nativeModal />}
  </Details.Provider>;
}

export function RewardClick({ name, className, children }: { name: string; className: string; children: ReactNode }) {
  const details = useContext(Details);
  const officialNames = useOfficialRecordNames();
  // An operator given as a reward reads its official name; the key stays the English name.
  const shown = officialNames.operatorName(name);
  const ticket = details?.tickets[name];
  if (!ticket) return <span className={className} title={shown}>{children}</span>;
  return <button type="button" className={`${className} btn-bare event-ticket-trigger`} title={shown} aria-label={`${shown}: selectable operators`} aria-haspopup="dialog" onClick={e => details!.open({ name, ticket }, e.currentTarget)}>{children}<span className="event-ticket-open" aria-hidden="true">↗</span></button>;
}

export function PackButton({ pack, source, children, framed = true }: { pack: CosmeticPack; source: string; children: ReactNode; framed?: boolean }) {
  const details = useContext(Details);
  return <button type="button" className={`btn-bare${framed ? ' panel' : ''} event-pack-card`} aria-haspopup="dialog" onClick={(e: MouseEvent<HTMLButtonElement>) => details?.open({ name: pack.name, pack, source }, e.currentTarget)}>{children}</button>;
}
