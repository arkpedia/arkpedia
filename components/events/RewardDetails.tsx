import { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo, type ReactNode, type MouseEvent } from 'react';
import Image from '@/components/content/ContentImage';
import { OperatorPreview, type OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import XButton from '@/components/ui/XButton';
import type { TicketDetails } from '@/lib/events/announcements';
import type { TicketAcquisition } from '@/lib/events/ticketAcquisition';
import { RewardTile } from './RewardTile';
import { packDay } from '@/lib/events/packDay';
import { announcedPackName, packNotice } from '@/lib/events/announcedPacks';
import { packCosmeticPreview, type CosmeticPack } from '@/lib/events/cosmeticPreviews';
import HomeCosmeticPreview from '@/components/home/HomeCosmeticPreview';
import { VIDEOS_COMING_SOON } from '@/lib/selectors/videosComingSoon';
import { ticketDisplayName } from '@/lib/selectors/ticketDisplayName';
import { combinedRecommendation, pointLabel, rankByRecommendation, type Recommendation } from '@/lib/selectors/scoring';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { packEditorialId } from '@/lib/i18n/recordEditorialText';
import { EVENT_TEXT } from './strings';

export interface ResolvedTicket extends Omit<TicketDetails, 'operators'> {
  /** howToUseVideoId: Kukkikaze's How to Use video, set by the selector guide only (lib/selectors/howToUse.ts). */
  operators: { name: string; iconPath: string; href: string; howToUseVideoId?: string | null }[];
  pools?: { name: string; operators: ResolvedTicket['operators'] }[];
  iconPath?: string | null;
  acquisition?: TicketAcquisition;
  packName?: string;
}
type Detail = { name: string; ticket: ResolvedTicket } | { name: string; pack: CosmeticPack; source: string };
type TicketDisplay = ReadonlyMap<string, {
  name: string;
  titleLang?: string;
  /** The operator list may keep its preview key after the final permit is named. */
  recordName?: string;
  pack?: string;
  paid?: string;
  free?: string;
  windows?: string[];
}>;
const Details = createContext<{ tickets: Record<string, ResolvedTicket>; ticketDisplay?: TicketDisplay; open: (detail: Detail, trigger: HTMLElement) => void } | null>(null);

/** One native modal handles packs and their tickets. Browser focus containment, Escape,
 * scroll locking and restoring the original card keep both desktop and phone usable. */
export function RewardDetailsProvider({ tickets, ticketDisplay, children, recommendations, recommendationNote, recommendationSettings, onPreviewOpenChange }: { tickets: Record<string, ResolvedTicket>; ticketDisplay?: TicketDisplay; children: ReactNode; recommendations?: Record<string, Recommendation>; recommendationNote?: string; recommendationSettings?: ReactNode; onPreviewOpenChange?: (open: boolean) => void }) {
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(EVENT_TEXT);
  const copy = useRecordEditorialText('record-selectors');
  const packCopy = useRecordEditorialText('record-pack-notes');
  const locale = useSiteLocale();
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
  const display = ticket ? ticketDisplay?.get(active.name) : undefined;
  const title = active ? ('ticket' in active
    ? display?.name ?? officialNames.item(active.name) ?? ticketDisplayName(active.name)
    : officialNames.item(active.name) ?? announcedPackName(active.source, active.name, officialNames.lang) ?? active.name) : '';
  const packName = display?.pack ?? (ticket?.packName ? officialNames.itemName(ticket.packName) : null);
  const description = ticket ? copy(display?.recordName ?? active.name, 'description', ticket.description) : null;
  const note = ticket?.note ? copy(display?.recordName ?? active.name, 'note', ticket.note) : null;
  const operators = useMemo(() => rankByRecommendation(ticket?.operators ?? [], recommendations), [ticket, recommendations]);
  const cosmetic = active && 'pack' in active ? (active.pack.cosmeticPreview ?? packCosmeticPreview(active.pack.name, active.source, active.pack.contents)) : undefined;
  const pack = active && 'pack' in active ? active.pack : undefined;
  const promo = pack?.artworkLayout === 'promo';
  const packArtwork = pack?.imagePath ? <Image
    className={`event-pack-detail-image${promo ? ' event-pack-detail-promo' : ''}`}
    src={pack.imagePath} alt={text('details.artwork', { name: title })} width={promo ? 650 : 200} height={promo ? 208 : 150} /> : undefined;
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
            {items.map(op => { const score = recommendations?.[op.name]; const breakdown = score ? text('details.breakdown', { label: score.complete ? text('details.recommendation') : text('details.subtotalMissing'), points: pointLabel(score.total), lines: score.lines.map(line => `${line.label}: ${pointLabel(line.points)}`).join("; ") }) : undefined; const shownName = officialNames.operatorName(op.name); return <div key={op.name} className="event-selector-cell">
              <button type="button" className="btn-bare event-selector-operator" aria-haspopup="dialog" title={breakdown} aria-label={score && breakdown ? text(score.owned ? 'details.scoredOwned' : 'details.scored', { operator: shownName, breakdown }) : text('lineup.preview', { operator: shownName })}
              onClick={() => setOperatorPreview({ name: op.name, icon: op.iconPath, rarity: 6 })}>
              <span className="selector-portrait"><Image src={op.iconPath} alt="" width={56} height={56} />
              {score && <span className={`selector-score selector-score-${score.tone}`} aria-hidden="true">{pointLabel(score.total)}</span>}
              </span>
              <span lang={officialNames.operator(op.name) ? officialNames.lang : undefined}>{officialNames.operatorName(op.name)}</span>
            {score?.owned && <span className="selector-owned">{text('details.owned')}</span>}
            </button>
              {op.howToUseVideoId
                ? <a className="selector-howto" href={`https://www.youtube.com/watch?v=${encodeURIComponent(op.howToUseVideoId)}`} target="_blank" rel="noopener noreferrer" aria-label={text('details.howToLabel', { operator: shownName, creator: 'Kukkikaze' })}>{text('details.howTo')} <span aria-hidden="true">▶</span></a>
                : comingSoon ? <span className="selector-howto-none selector-howto-soon">{text('details.soon')}<span className="visually-hidden">{text('details.soonHidden', { operator: shownName })}</span></span>
                : videos && <span className="selector-howto-none" aria-hidden="true" />}
            </div>; })}
          </div>;
  };
  function packDetails(offer: CosmeticPack, source: string, action?: ReactNode) {
    const id = packEditorialId(offer.name, source);
    return <>
      {offer.region === 'CN' && <p className="hint">{text('details.cnPack')}</p>}
      {offer.start && <p className="hint">{text('details.saleWindow', { start: packDay(offer.start, locale, { region: offer.region }), end: offer.end ? packDay(offer.end, locale, { exclusiveEnd: true, region: offer.region }) : text('details.notAnnounced') })}</p>}
      {offer.limit && <p className="hint">{text('details.limit', { limit: offer.limit })}</p>}
      <div className="event-reward-totals">{offer.contents.map(item => {
        const label = officialNames.reward(item.name) ? null : announcedPackName(source, item.name, officialNames.lang);
        return <RewardTile key={item.name} {...item} label={label} />;
      })}</div>
      {(offer.notes ?? []).map(line => {
        const note = packCopy(id, 'note', line);
        return <p className="hint" key={line} lang={note.text !== line ? note.lang : undefined}>{note.text}</p>;
      })}
      <div className="hint event-pack-detail-actions">
        {action}
        <a href={packNotice(source, offer.region)} target="_blank" rel="noopener noreferrer">{text('details.sourceLink')}</a>
      </div>
    </>;
  }
  return <Details.Provider value={{ tickets, ticketDisplay, open }}>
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
            {stack.length > 1 && <button type="button" className="btn" onClick={() => setStack(current => current.slice(0, -1))}>{text('details.back')}</button>}
            <h2 id="event-details-title" lang={display?.titleLang} ref={heading} className="entity-title" tabIndex={-1}>{title}</h2>
            {'ticket' in active && recommendationSettings && <button ref={settingsTrigger} type="button" className="btn btn-sm selector-personalize-button" aria-expanded={showSettings} aria-controls="event-selector-content" onClick={toggleSettings}>{showSettings ? text('details.showRecommendations') : text('details.personalize')}</button>}
          </div>
          <XButton onClick={close} label={text('details.close', { name: title })} />
        </div>
        {'ticket' in active ? <div id="event-selector-content">{showSettings ? recommendationSettings : <>
          {active.ticket.acquisition && (
            <p className="event-selector-dialog-source">
              <span className={`event-selector-acquisition event-selector-acquisition-${active.ticket.acquisition}`}>
                {active.ticket.acquisition === 'paid' ? display?.paid ?? text('details.paid') : display?.free ?? text('details.freeReward')}
              </span>
              {active.ticket.acquisition === 'paid' && packName && (
                <span className="hint" lang={display?.titleLang}>{packName}</span>
              )}
            </p>
          )}
          <p lang={description?.lang}>{description?.text}</p>
          {display?.windows?.map(line => <p className="hint" key={line}>{line}</p>)}
          {note && <p className="hint" lang={note.lang}>{note.text}</p>}
          {recommendationNote && <p className="hint">{recommendationNote}</p>}
          {active.ticket.pools ? [...active.ticket.pools].sort((a, b) => recommendations ? combinedRecommendation(b.operators, recommendations).total - combinedRecommendation(a.operators, recommendations).total : 0).map(pool => {
            const score = recommendations ? combinedRecommendation(pool.operators, recommendations) : null;
            return <section key={pool.name} className="selector-pool">
              <h3>{text('details.ticket', { pool: pool.name })}{score && <span className={`selector-pool-total selector-score-${score.tone}`}>{score.complete ? text('details.combined') : text('details.subtotal')} {pointLabel(score.total)}</span>}</h3>
              {renderOperators(rankByRecommendation(pool.operators, recommendations), VIDEOS_COMING_SOON.has(active.name))}
            </section>;
          }) : renderOperators(operators, VIDEOS_COMING_SOON.has(active.name))}
          <p className="hint"><a href={active.ticket.source} hrefLang={active.ticket.source.startsWith('https://www.arknights.global/') ? 'en'
            : active.ticket.source.startsWith('https://ak.hypergryph.com/') ? 'zh-CN' : undefined} target="_blank" rel="noopener noreferrer">{text('details.source')}</a></p>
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

/** `describedBy`: the id of the card's own text, read after its name (the label replaces it). */
export function RewardClick({ name, label, className, describedBy, children }: { name: string; label?: string | null; className: string; describedBy?: string; children: ReactNode }) {
  const details = useContext(Details);
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(EVENT_TEXT);
  // An operator or item given as a reward reads its official name; the key stays the English name.
  const shown = details?.ticketDisplay?.get(name)?.name ?? label ?? officialNames.rewardName(name);
  const ticket = details?.tickets[name];
  if (!ticket) return <span className={className} title={shown}>{children}</span>;
  return <button type="button" className={`${className} btn-bare event-ticket-trigger`} title={shown} aria-label={text('details.selectable', { name: shown })} aria-describedby={describedBy} aria-haspopup="dialog" onClick={e => details!.open({ name, ticket }, e.currentTarget)}>{children}<span className="event-ticket-open" aria-hidden="true">↗</span></button>;
}

export function PackButton({ pack, source, children, framed = true }: { pack: CosmeticPack; source: string; children: ReactNode; framed?: boolean }) {
  const details = useContext(Details);
  return <button type="button" className={`btn-bare${framed ? ' panel' : ''} event-pack-card`} aria-haspopup="dialog" onClick={(e: MouseEvent<HTMLButtonElement>) => details?.open({ name: pack.name, pack, source }, e.currentTarget)}>{children}</button>;
}
