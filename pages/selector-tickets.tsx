import { useReleaseTable } from '@/lib/content/context';
import type { SuperMetaOperator } from '@/lib/selectors/scoring';
import DataLink from '@/components/account/DataLink';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import { useCallback, useContext, useMemo } from 'react';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { SELECTORS_TEXT } from '@/components/selectors/strings';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { withContentPage } from '@/lib/content/server';
import PageHeader from '@/components/ui/PageHeader';
import Image from '@/components/content/ContentImage';
import { RewardClick, RewardDetailsProvider } from '@/components/events/RewardDetails';
import { useAccount } from '@/lib/account/accountStore';
import type { buildSelectorCatalogue } from '@/lib/selectors/catalogue';
import { formatTicketPackName } from '@/lib/events/ticketAcquisition';
import { isSelectorCardVisible, ticketDisplayName } from '@/lib/selectors/ticketDisplayName';
import { selectorNames } from '@/lib/selectors/localizedNames';
import { GLOBAL_NOTICE, GLOBAL_OFFER, KERNEL_NAME, NEWCOMER, PREVIEW_NAME, STANDARD_NAME, STARTER, hasPreviewOffers, refreshPreviewOffers } from '@/lib/selectors/confirmedOffers';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { recommendation, ratingPoints, wordScore, type ScoreLine } from '@/lib/selectors/scoring';
import { eventTitle } from '@/lib/events/eventName.mjs';
import { useReaderClock } from '@/lib/time/readerClock';
import SelectorPersonalization, { andList, useSelectorPreferences } from '@/components/selectors/SelectorPersonalization';

type Catalogue = ReturnType<typeof buildSelectorCatalogue>;
type Props = Catalogue & { now: number };

const cardLabelKeys = new Map<string, keyof typeof SELECTORS_TEXT.messages>([
  ['Beginner 6★ selector', 'card.beginner'],
  ['Gifted 6★ selector', 'card.gifted'],
  ['Purchasable 6★ selector', 'card.purchasable'],
  ['Purchasable Kernel 6★ selector', 'card.kernel'],
  ['Three-operator ticket pools', 'card.pools'],
] as const);
export default function SelectorTickets({ cards, tickets, candidates, now }: Props) {
  const { operators: superMeta } = useReleaseTable<{ operators: SuperMetaOperator[] }>('selector-super-meta');
  const account = useAccount();
  const [preferences, setPreferences] = useSelectorPreferences(account?.server ?? null);
  const readerMs = useReaderClock(now);
  const visibleCards = useMemo(() => cards.filter(card => isSelectorCardVisible(card, readerMs)), [cards, readerMs]);
  const t = useSiteText(SELECTORS_TEXT);
  const { lang } = useContext(SiteTextContext);
  const official = useOfficialRecordNames();
  const displayTickets = useMemo(() => new Map(cards.map(card => {
    const source = tickets[card.name]?.source;
    const confirmed = source === GLOBAL_NOTICE;
    const localized = selectorNames(lang, card.name, source);
    // Never look up a CN-only pack by its English alias. Its pool can be
    // different from a Global offer with that display name.
    const cn = card.region === 'CN';
    const item = localized?.name ?? (cn ? lang === 'zh-CN' ? card.name : null : official.item(card.name));
    const titleLang = item ? lang : 'en';
    const fallback = card.displayName ?? ticketDisplayName(card.name);
    const pair = confirmed && card.name === NEWCOMER;
    const newcomer = item ?? NEWCOMER;
    const starter = localized?.starter ?? STARTER;
    const title = pair ? `${newcomer} / ${starter}` : item ?? fallback;
    const name = cn ? t('card.cn', { label: title }) : title;
    const pack = pair ? '' : card.pack ? localized?.pack ?? (cn ? card.pack : official.itemName(card.pack)) : undefined;
    const event = localized?.sourceEvent ?? (card.event ? official.event(card.event) ?? eventTitle(card.event) : undefined);
    // These are the published Global offer dates. They are not the local
    // server reset or the expiration of a permit already in the Depot.
    const { start, saleEnd, newcomerEnd, newcomerExpiry, starterRegistrationEnd } = GLOBAL_OFFER;
    const windows = pair ? [
      t('offer.newcomer', { pack: newcomer, start, end: newcomerEnd, expiry: newcomerExpiry }),
      t('offer.starter', { pack: starter, start, end: starterRegistrationEnd }),
    ] : confirmed && [PREVIEW_NAME, STANDARD_NAME, KERNEL_NAME].includes(card.name)
      ? [t('offer.sale', { start, end: saleEnd })] : undefined;
    const recordName = confirmed && card.name === PREVIEW_NAME ? STANDARD_NAME : card.name;
    return [card.name, { name, title, titleLang, recordName, pack, event, pair, windows, paid: t('card.paid') }] as const;
  })), [cards, tickets, official, lang, t]);
  const wordLine = useCallback((line: ScoreLine) => t(`line.${line.kind}`, { count: line.count ?? 0 }), [t]);
  const scores = useMemo(() => Object.fromEntries(candidates.map(op => [op.name, wordScore(recommendation(op, candidates, account?.operators ?? null, preferences, superMeta), wordLine)])), [candidates, account, preferences, superMeta, wordLine]);
  const missingRatings = (preferences.kukkikazeRating || preferences.communityRating) && candidates.some(op => Object.values(tickets).some(ticket => ticket.operators.some(candidate => candidate.name === op.name)) && !(preferences.kukkikazeRating && ratingPoints(op.kukkikaze) !== null || preferences.communityRating && ratingPoints(op.community) !== null));
  const customized = !preferences.kukkikazeRating || !preferences.communityRating || !preferences.mainSkills || preferences.subSkills || preferences.likesIS || preferences.likesRA || ['arts', 'trueDamage', 'gameDestroyer', 'reveal'].some(key => preferences[key as keyof typeof preferences] !== null);
  const lead = t(customized ? 'note.customized' : account ? 'note.account' : 'note.base');
  const note = missingRatings ? t('note.joined', { note: lead, missing: t('note.missing') }) : lead;
  return <>
    <PageMeta title={t('page.title')} description={t('page.description')} path="/selector-tickets" />
    <PageHeader eyebrow={t('page.eyebrow')} title={t('page.title')} sub={t('page.sub')} />
    <main>
      <div className="selector-account">
        <p>{account ? withSlots(t('account.using', { doctor: slot('doctor'), server: account.server.toUpperCase() }), { doctor: <strong>{account.doctor ?? t('account.unnamed')}</strong> }) : t('account.import')}</p>
        {account ? <Link prefetch={false} href="/account" className="btn btn-sm">{t('account.manage')}</Link> : <DataLink />}
      </div>
      {missingRatings && <p className="hint" role="status">{t('missingRatings')}</p>}
      <RewardDetailsProvider tickets={tickets} ticketDisplay={displayTickets} recommendations={scores} recommendationNote={note} recommendationSettings={<SelectorPersonalization candidates={candidates} ownedNames={account?.operators ?? null} preferences={preferences} onChange={setPreferences} />}>
        <div className="selector-cards">{visibleCards.map(card => {
          const display = displayTickets.get(card.name)!;
          const labelKey = cardLabelKeys.get(card.label);
          const label = labelKey ? t(labelKey) : card.label;
          const source = display.pair ? t('card.poolGift') : card.event && display.event
            ? display.pack ? t('card.eventPack', { event: display.event, pack: display.pack }) : t('card.eventFree', { event: display.event })
            : card.name === 'Top Operator Transfer Permit - Starter' ? t('card.beginnerReward')
            : display.pack ?? (display.event ? t('card.eventLoginGift', { event: display.event }) : t('card.loginGift'));
          return <RewardClick key={card.name} name={card.name} className="selector-card">
            <span className="selector-card-art">{card.imagePath && <Image src={card.imagePath} alt="" width={180} height={140} />}</span>
            <span className="selector-card-body"><strong>{/* The server stays on the line of the word before it. */ card.region === 'CN' ? t('card.cn', { label }).replaceAll(' · ', '\u00a0·\u00a0') : label}</strong>
            <span lang={display.titleLang}>{display.title}</span>
            <span className="hint">{source}</span>
            <span className="selector-card-action">{t('card.view')}</span></span>
          </RewardClick>;
        })}</div>
      </RewardDetailsProvider>
      <details className="selector-rules">
        <summary>{t('rules.title')}</summary>
        <p>{t('rules.ratings')}</p>
        <p>{t('rules.components')}</p>
        <p>{t('rules.coverage', { superMeta: superMeta.length > 0 ? t('rules.superMetaNamed', { names: andList(lang, superMeta.map(op => official.operatorName(op.name))) }) : t('rules.superMeta') })}</p>
        <p>{t('rules.pools')}</p>
      </details>
    </main>
  </>;
}
export const getStaticProps = withContentPage<Props>('/selector-tickets', async () => ({
  props: process.env.ARKPEDIA_EXPORT_CONTENT === '1'
    ? (await import('@/lib/selectors/catalogue')).buildSelectorCatalogue()
    : (await import('@/data/selector-catalogue.json')).default as Catalogue,
}), {
  tables: { 'selector-super-meta': async () => (await import('@/data/selector-super-meta.json')).default },
  bundledWhenUnpublished: true,
  // The previous content release predates these fields. Fill only missing flags
  // from the bundled projection until the next release supplies them itself.
  finalize: async loaded => {
    const props = hasPreviewOffers(loaded)
      ? refreshPreviewOffers(loaded, (await import('@/data/selector-catalogue.json')).default as Catalogue)
      : loaded;
    const cardsByName = new Map(props.cards.map(card => [card.name, card]));
    const needsTickets = Object.values(props.tickets).some(ticket => !ticket.acquisition);
    const tickets = needsTickets ? Object.fromEntries(Object.entries(props.tickets).map(([name, ticket]) => {
      if (ticket.acquisition) return [name, ticket];
      const card = cardsByName.get(name);
      const isStarter = name === 'Top Operator Transfer Permit - Starter';
      const acquisition = card?.kind ?? (isStarter || !card?.pack ? 'free' : 'paid');
      const packName = acquisition === 'paid' ? formatTicketPackName(ticket.packName ?? card?.pack) : undefined;
      return [name, { ...ticket, acquisition, ...(packName ? { packName } : {}) }];
    })) : props.tickets;
    const needsCandidates = !props.candidates.every(op => typeof op.supporter === 'boolean' && typeof op.talentReveal === 'boolean');
    if (!needsCandidates) return needsTickets ? { ...props, tickets } : props;
    const snapshot = (await import('@/data/selector-catalogue.json')).default;
    const flags = new Map(snapshot.candidates.map(op => [op.id, op]));
    return { ...props, tickets, candidates: props.candidates.map(op => ({ ...op,
      supporter: op.supporter ?? flags.get(op.id)?.supporter ?? false,
      talentReveal: op.talentReveal ?? flags.get(op.id)?.talentReveal ?? false,
    })) };
  },
});
