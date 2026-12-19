import { createContext, useContext, type ReactNode } from 'react';
import type { TicketDetails } from '@/lib/events/announcements';
import type { CosmeticPack } from '@/lib/events/cosmeticPreviews';
import type { TicketAcquisition } from '@/lib/events/ticketAcquisition';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';

export interface ResolvedTicket extends Omit<TicketDetails, 'operators'> {
  /** howToUseVideoId: Kukkikaze's How to Use video, set by the selector guide only (lib/selectors/howToUse.ts). */
  operators: { name: string; iconPath: string; href: string; howToUseVideoId?: string | null }[];
  pools?: { name: string; operators: ResolvedTicket['operators'] }[];
  iconPath?: string | null;
  acquisition?: TicketAcquisition;
  packName?: string;
}

export type RewardDetail = { name: string; ticket: ResolvedTicket } | { name: string; pack: CosmeticPack; source: string };
export type TicketDisplay = ReadonlyMap<string, {
  name: string;
  titleLang?: string;
  /** The operator list may keep its preview key after the final permit is named. */
  recordName?: string;
  pack?: string;
  paid?: string;
  free?: string;
  windows?: string[];
}>;

/** The pack dialog renders reward tiles itself. A tile needs only this contract to open its ticket. */
export const RewardDetailsContext = createContext<{
  tickets: Record<string, ResolvedTicket>;
  ticketDisplay?: TicketDisplay;
  open: (detail: RewardDetail, trigger: HTMLElement) => void;
} | null>(null);

export function RewardClick({ name, label, className, describedBy, children }: {
  name: string;
  label?: string | null;
  className: string;
  /** The card's own text, read after the accessible name. */
  describedBy?: string;
  children: ReactNode;
}) {
  const details = useContext(RewardDetailsContext);
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(EVENT_TEXT);
  // Look up the ticket by its English key even when its displayed name changes.
  const shown = details?.ticketDisplay?.get(name)?.name ?? label ?? officialNames.rewardName(name);
  const ticket = details?.tickets[name];
  if (!details || !ticket) return <span className={className} title={shown}>{children}</span>;

  return <button
    type="button"
    className={`${className} btn-bare event-ticket-trigger`}
    title={shown}
    aria-label={text('details.selectable', { name: shown })}
    aria-describedby={describedBy}
    aria-haspopup="dialog"
    onClick={e => details.open({ name, ticket }, e.currentTarget)}
  >
    {children}<span className="event-ticket-open" aria-hidden="true">↗</span>
  </button>;
}

export function PackButton({ pack, source, children, framed = true }: {
  pack: CosmeticPack;
  source: string;
  children: ReactNode;
  framed?: boolean;
}) {
  const details = useContext(RewardDetailsContext);
  return <button
    type="button"
    className={`btn-bare${framed ? ' panel' : ''} event-pack-card`}
    aria-haspopup="dialog"
    onClick={e => details?.open({ name: pack.name, pack, source }, e.currentTarget)}
  >{children}</button>;
}
