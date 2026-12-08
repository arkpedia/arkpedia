import { useReleaseTable } from '@/lib/content/context';
import type { SuperMetaOperator } from '@/lib/selectors/scoring';
import DataLink from '@/components/account/DataLink';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import { useMemo } from 'react';
import { withContentPage } from '@/lib/content/server';
import PageHeader from '@/components/ui/PageHeader';
import Image from '@/components/content/ContentImage';
import { RewardClick, RewardDetailsProvider } from '@/components/events/RewardDetails';
import { useAccount } from '@/lib/account/accountStore';
import type { buildSelectorCatalogue } from '@/lib/selectors/catalogue';
import { formatTicketPackName } from '@/lib/events/ticketAcquisition';
import { isSelectorCardVisible } from '@/lib/selectors/ticketDisplayName';
import { recommendation, ratingPoints } from '@/lib/selectors/scoring';
import { eventTitle } from '@/lib/events/eventName.mjs';
import { useReaderValue } from '@/lib/time/readerClock';
import SelectorPersonalization, { useSelectorPreferences } from '@/components/selectors/SelectorPersonalization';
import s from '@/styles/selectors/SelectorTickets.module.css';

type Props = ReturnType<typeof buildSelectorCatalogue>;
export default function SelectorTickets({ cards, tickets, candidates }: Props) {
  const { operators: superMeta } = useReleaseTable<{ operators: SuperMetaOperator[] }>('selector-super-meta');
  const account = useAccount();
  const [preferences, setPreferences] = useSelectorPreferences(account?.server ?? null);
  const readerMs = useReaderValue<number | null>(null, (ms) => ms);
  const visibleCards = useMemo(() => cards.filter(card => isSelectorCardVisible(card, readerMs)), [cards, readerMs]);
  const scores = useMemo(() => Object.fromEntries(candidates.map(op => [op.name, recommendation(op, candidates, account?.operators ?? null, preferences, superMeta)])), [candidates, account, preferences, superMeta]);
  const missingRatings = (preferences.kukkikazeRating || preferences.communityRating) && candidates.some(op => Object.values(tickets).some(ticket => ticket.operators.some(candidate => candidate.name === op.name)) && !(preferences.kukkikazeRating && ratingPoints(op.kukkikaze) !== null || preferences.communityRating && ratingPoints(op.community) !== null));
  const customized = !preferences.kukkikazeRating || !preferences.communityRating || !preferences.mainSkills || preferences.subSkills || preferences.likesIS || preferences.likesRA || ['arts', 'trueDamage', 'gameDestroyer', 'reveal'].some(key => preferences[key as keyof typeof preferences] !== null);
  const note = `${customized ? 'Scores use your personalization settings.' : account ? 'Scores include your imported roster bonuses.' : 'Base scores only. Import your account to apply roster bonuses.'}${missingRatings ? ' Operators without an available enabled rating show an available subtotal; the breakdown identifies missing data.' : ''}`;
  return <>
    <PageMeta title="Selector Tickets" description="Which operators each Arknights selector ticket can pick, and how to choose." path="/selector-tickets" />
    <PageHeader eyebrow="Rhodes Island // Guides" title="Selector Tickets" sub="Compare the current 6★ selectors for your roster." />
    <main>
      <div className={`panel ${s.accountBar}`}>
        <div className={s.accountLead}>
          {account ? (
            <>
              <p>Using <strong>{account.doctor ?? 'your imported account'}</strong></p>
              <span className={s.serverTag}>{account.server.toUpperCase()}</span>
            </>
          ) : (
            <p>Import your account for personalized roster recommendations.</p>
          )}
        </div>
        {account ? <Link href="/account" className="btn btn-sm">Manage account</Link> : <DataLink />}
      </div>
      {missingRatings && <p className={s.statusNote} role="status">Some operators have no available enabled rating. Those operators show available subtotals.</p>}
      <RewardDetailsProvider tickets={tickets} recommendations={scores} recommendationNote={note} recommendationSettings={<SelectorPersonalization candidates={candidates} ownedNames={account?.operators ?? null} preferences={preferences} onChange={setPreferences} />}>
        <div className={s.cardsGrid}>{visibleCards.map(card => {
          const ticket = tickets[card.name];
          const isPaid = (ticket?.acquisition ?? card.kind) === 'paid' || (Boolean(card.pack) && card.kind !== 'free');
          const opCount = ticket?.operators.length ?? 0;
          const sourceText = card.event
            ? `${eventTitle(card.event)}${card.pack ? ` · ${card.pack}` : ' · Free reward'}`
            : card.pack ?? 'To Look Back on Terra · 3-day login gift';
          return (
            <RewardClick key={card.name} name={card.name} className={`lift ${s.ticketCard}`}>
              <span className={s.artStage}>{card.imagePath && <Image src={card.imagePath} alt="" width={180} height={140} />}</span>
              <span className={s.cardBody}>
                <span className={s.badgeRow}>
                  <span className={`${s.kindBadge}${isPaid ? ` ${s.kindPaid}` : ''}`}>{isPaid ? 'Paid pack' : 'Free'}</span>
                  {card.region === 'CN' && <span className={s.regionBadge}>CN</span>}
                </span>
                <strong className={s.cardTitle}>{card.label}</strong>
                <span className={s.cardName}>{card.displayName ?? card.name}</span>
                <span className={s.cardSource}>{sourceText}</span>
                <span className={s.cardFooter}>
                  <span className={s.poolCount}>{opCount > 0 ? `${opCount} operators` : 'View pool'}</span>
                  <span className={s.cardAction}>View operators <span aria-hidden="true">→</span></span>
                </span>
              </span>
            </RewardClick>
          );
        })}</div>
      </RewardDetailsProvider>
      <details className={`panel ${s.rulesPanel}`}>
        <summary className={s.rulesSummary}>
          <span>How the score works</span>
          <span className={s.rulesTag}>Scoring reference</span>
        </summary>
        <div className={s.rulesBody}>
          <div className={s.scoreLegend}>
            <span className={s.bandHigh}>Green: 5.0+</span>
            <span className={s.bandMid}>Yellow: 0 to &lt; 5.0</span>
            <span className={s.bandNeg}>Red: below 0</span>
          </div>
          <p>Kukkikaze and community ratings each contribute −1.25 at 5.8, increasing by +0.25 per 0.1 rating up to a maximum of +2: 6.3 gives 0, 6.7 gives +1, and both 7.1 and 7.2 give +2. Community averages round to one decimal, as on Power Scale. If only one rating is available, its points double.</p>
          <p>Every scoring component can be turned on or off with Yes / No. Each enabled main priority skill adds +0.5. Sub priority skills add 0 by default, or +0.1 each when enabled in Personalize recommendations. A skill with several mastery recommendations counts once, using its highest priority. Choose “I like IS” or “I like RA” in Personalize recommendations to add +1 for each matching mode’s module (+2 when both match). Both start off.</p>
          <p>Coverage bonuses add +0.5 for Arts dealers, +0.5 for True damage dealers, +1 for a super-meta operator, and +0.25 for talent-based invisibility reveal. Account defaults use three or fewer owned 6★ Casters / Supporters for Arts, and no owned 6★ dealer for True damage. Owning a super-meta operator or a talent-based reveal operator turns off its coverage bonus. Super-meta includes Kukkikaze 7.0+ operators{superMeta.length > 0 && <> plus {new Intl.ListFormat('en', { type: 'conjunction' }).format(superMeta.map(op => op.name))}</>}. Without an account, talent reveal adds +0.25 and the other coverage bonuses start off. Personalize recommendations lets you choose Yes / No manually. Damage types include skills, talents and summons; reveal excludes skills and module upgrades.</p>
          <p>Three-operator ticket scores add all three operator totals, including owned operators. Operators and ticket pools are sorted by score, highest first; equal scores are alphabetical. Owned operators keep their score and show an Owned label. Hover or focus a portrait for its score breakdown; click it for the operator preview.</p>
        </div>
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
