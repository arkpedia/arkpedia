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
import { isSelectorCardVisible } from '@/lib/selectors/ticketDisplayName';
import { recommendation, ratingPoints, wordScore, type ScoreLine } from '@/lib/selectors/scoring';
import { eventTitle } from '@/lib/events/eventName.mjs';
import { useReaderValue } from '@/lib/time/readerClock';
import SelectorPersonalization, { andList, useSelectorPreferences } from '@/components/selectors/SelectorPersonalization';

type Props = ReturnType<typeof buildSelectorCatalogue>;
export default function SelectorTickets({ cards, tickets, candidates }: Props) {
  const { operators: superMeta } = useReleaseTable<{ operators: SuperMetaOperator[] }>('selector-super-meta');
  const account = useAccount();
  const [preferences, setPreferences] = useSelectorPreferences(account?.server ?? null);
  const readerMs = useReaderValue<number | null>(null, (ms) => ms);
  const visibleCards = useMemo(() => cards.filter(card => isSelectorCardVisible(card, readerMs)), [cards, readerMs]);
  const t = useSiteText(SELECTORS_TEXT);
  const { lang } = useContext(SiteTextContext);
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
        {account ? <Link href="/account" className="btn btn-sm">{t('account.manage')}</Link> : <DataLink />}
      </div>
      {missingRatings && <p className="hint" role="status">{t('missingRatings')}</p>}
      <RewardDetailsProvider tickets={tickets} recommendations={scores} recommendationNote={note} recommendationSettings={<SelectorPersonalization candidates={candidates} ownedNames={account?.operators ?? null} preferences={preferences} onChange={setPreferences} />}>
        <div className="selector-cards">{visibleCards.map(card => <RewardClick key={card.name} name={card.name} className="selector-card">
          <span className="selector-card-art">{card.imagePath && <Image src={card.imagePath} alt="" width={180} height={140} />}</span>
          <strong>{card.region === 'CN' ? t('card.cn', { label: card.label }) : card.label}</strong>
          <span>{card.displayName ?? card.name}</span>
          <span className="hint">{card.event ? card.pack ? t('card.eventPack', { event: eventTitle(card.event), pack: card.pack }) : t('card.eventFree', { event: eventTitle(card.event) }) : card.pack ?? t('card.loginGift')}</span>
          <span className="selector-card-action">{t('card.view')}</span>
        </RewardClick>)}</div>
      </RewardDetailsProvider>
      <details className="selector-rules">
        <summary>{t('rules.title')}</summary>
        <p>{t('rules.ratings')}</p>
        <p>{t('rules.components')}</p>
        <p>{t('rules.coverage', { superMeta: superMeta.length > 0 ? t('rules.superMetaNamed', { names: andList(lang, superMeta.map(op => op.name)) }) : t('rules.superMeta') })}</p>
        <p>{t('rules.pools')}</p>
      </details>
    </main>
  </>;
}
export const getStaticProps = withContentPage<Props>('/selector-tickets', async () => ({
  props: process.env.ARKPEDIA_EXPORT_CONTENT === '1'
    ? (await import('@/lib/selectors/catalogue')).buildSelectorCatalogue()
    : (await import('@/data/selector-catalogue.json')).default as Props,
}), {
  tables: { 'selector-super-meta': async () => (await import('@/data/selector-super-meta.json')).default },
  bundledWhenUnpublished: true,
  // The previous content release predates these fields. Fill only missing flags
  // from the bundled projection until the next release supplies them itself.
  finalize: async props => {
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
