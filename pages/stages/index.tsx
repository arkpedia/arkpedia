import { serverCalendarTime, type GameServer } from '@/lib/time/servers.mjs';
import PageMeta from '@/components/layout/PageMeta';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { regionalCards } from '@/lib/time/regional';
import { withContentPage } from '@/lib/content/server';
import { GetStaticProps } from 'next';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import { useMemo } from 'react';
import { useReaderClockSeconds } from '@/lib/time/readerClock';
import { MinistoryMark } from '@/components/ui/ContentCardLink';
import TerminalNav from '@/components/stages/TerminalNav';
import PageHeader from '@/components/ui/PageHeader';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { getTerminalHome, TerminalHome } from '@/lib/stages/terminal';
import { StageModeCard } from '@/lib/stages/stageTypes';
import { STAGES_TEXT } from '@/components/stages/strings';
import { useStageText } from '@/components/stages/useStageText';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialContentNames } from '@/lib/i18n/useOfficialStageText';

/**
 * Terminal: what is open right now, and the two modes that are always open.
 *
 * The game's own home board leads with the running event's key art, keeps an
 * ATTENTION column of what is about to close, and pins Integrated Strategies to the
 * side. This is that, with the site's own tokens.
 *
 * "Running now" is decided against the READER's clock, not the build's. A static
 * build can be weeks old, and a home board that leads with an event that closed a
 * fortnight ago is worse than one that leads with nothing -- so the server renders
 * from its own clock (markup and first paint must agree) and an effect re-picks
 * immediately on mount.
 */
interface Props extends TerminalHome {
  /** The build's clock, in unix seconds. */
  now: number;
}

function daysLeft(end: number, from: number): number {
  return Math.max(0, Math.ceil((end - from) / 86400));
}

export default function TerminalPage({ candidates: globalCandidates, latestIs, latestRa, isThemes, raSeasons, now }: Props) {
  const contentName = useOfficialContentNames();
  const t = useSiteText(STAGES_TEXT);
  const discovery = usePageDiscovery();
  const headerLinks = [
    { href: '/farming', label: 'home.link.farming' as const },
    { href: '/enemies', label: 'home.link.enemies' as const },
  ].filter(link => pageIsDisclosed(link.href, discovery));
  const locale = useSiteLocale();
  const { server, schedule } = useRegionalTime();
  const candidates = useMemo(() => regionalCards(globalCandidates, schedule, server), [globalCandidates, schedule, server]);
  // The request's clock first, the reader's (to the minute) after mount.
  const clock = useReaderClockSeconds(now, { tickMs: 1000, onFocus: true });

  /**
   * What the board leads with.
   *
   * Live first, newest start among them -- two events overlap often and the one that
   * started last is the one being played, the same rule the stage rail's default
   * chapter uses. But an event gap is normal and the dataset trails the live game by
   * days, so with nothing running this leads with the most recent thing instead,
   * labelled as what it is. A board that says "nothing is running" is technically
   * right and no use to anybody.
   */
  const { lead, rest } = useMemo(() => {
    const live = (c: StageModeCard) => !!c.start && !!c.end && c.start <= clock && clock < c.end;
    const byRecency = candidates.slice().sort((a, b) => (b.end || 0) - (a.end || 0));
    const running = byRecency.filter(live).sort((a, b) => (b.start || 0) - (a.start || 0));
    const head = running[0] ?? byRecency[0];
    return {
      lead: head,
      rest: byRecency.filter((c) => c.id !== head?.id).slice(0, 4),
    };
  }, [candidates, clock]);
  const isLive = (c: StageModeCard) => !!c.start && !!c.end && c.start <= clock && clock < c.end;

  // Each panel is an .op-section headed by a real h2, the site's section heading (--heading).
  // The labels used to be painted by CSS out of a data-tab attribute, a 10px teal tab
  // no outline saw, with a visually hidden h2 beside each to say the same thing.
  const leadTab = lead && isLive(lead) ? t('home.nowOpen') : t('home.mostRecent');

  return (
    <>
      <PageMeta title={t('home.title')} description={t('home.description')} path="/stages" />

      <PageHeader
        slim
        title={t('home.heading')}
        actions={headerLinks.length > 0 ? <>
          {headerLinks.map(link => (
            <Link key={link.href} prefetch={false} href={link.href} className="ghost btn-sm">{t(link.label)}</Link>
          ))}
        </> : undefined}
      />
      <TerminalNav current="terminal" />

      <main className="terminal-scene">
        <div className="terminal-home">
          <section className="panel terminal-panel wide op-section">
            <h2>{leadTab}</h2>
            {lead ? <Lead card={lead} clock={clock} live={isLive(lead)} /> : (
              <p className="hint terminal-empty">{t('home.noWindow')}</p>
            )}
          </section>

          {rest.length > 0 && (
            <section className="panel terminal-panel op-section">
              <h2>{t('home.attention')}</h2>
              <ul className="terminal-list">
                {rest.map((card) => (
                  <li key={card.id}>
                    <Link prefetch={false} href={`/stages/content/${card.id}`} scroll={false} className="terminal-row">
                      <span className="terminal-row-art">
                        {card.art
                          ? <Image src={card.art} alt="" fill sizes="120px" />
                          : <span className="terminal-row-art-none" />}
                        {card.ministory && <MinistoryMark />}
                      </span>
                      <span className="terminal-row-text">
                        <span className="terminal-row-name" lang={contentName(card.id, card.name).lang}>{contentName(card.id, card.name).name}</span>
                        <span className="terminal-row-meta">
                          {t('count.stage', { count: card.count })}
                        </span>
                      </span>
                      {card.end && (
                        <span className={`terminal-pill${isLive(card) ? ' live' : ''}`}>
                          {isLive(card) ? t('home.daysShort', { count: daysLeft(card.end, clock) }) : ended(card.end, server, locale)}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel terminal-panel op-section">
            <h2>{t('home.exploration')}</h2>
            {latestIs && <ModePanel card={latestIs} kind="integrated_strategies" count={isThemes} noun="theme" />}
            {latestRa && <ModePanel card={latestRa} kind="reclamation" count={raSeasons} noun="season" />}
            <Link prefetch={false} href="/stages/exploration" scroll={false} className="btn terminal-cta">
              {t('home.allThemes')}
            </Link>
          </section>
        </div>
      </main>
    </>
  );
}

/**
 * The date an event closed, short, in the site language's locale (useSiteLocale: en-GB,
 * "16 Sept", for English), as /stages/regular has it. Never the device's: that used to
 * switch once mounted, so the render that followed hydration printed a different date
 * string from the markup. The site language is English on the server and through
 * hydration, and changes only when the reader's language is laid over the page.
 */
function ended(end: number, server: GameServer, locale: string): string {
  return serverCalendarTime(new Date(end * 1000), server).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

/** The event the board leads with, the way the game leads with it: its art, big. */
function Lead({ card, clock, live }: { card: StageModeCard; clock: number; live: boolean }) {
  const contentName = useOfficialContentNames();
  const t = useSiteText(STAGES_TEXT);
  const locale = useSiteLocale();
  const { server } = useRegionalTime();
  return (
    <Link prefetch={false} href={`/stages/content/${card.id}`} scroll={false} className={`terminal-lead${live ? ' live' : ''}`}>
      <span className="terminal-lead-art">
        {card.art
          ? <Image src={card.art} alt="" fill sizes="(max-width: 900px) 100vw, 720px" priority />
          : <span className="terminal-row-art-none" />}
        {card.ministory && <MinistoryMark />}
      </span>
      <span className="terminal-lead-text">
        <span className="terminal-lead-head">
          <span className="terminal-lead-name" lang={contentName(card.id, card.name).lang}>{contentName(card.id, card.name).name}</span>
          {/* The panel's heading says whether it is open; the code the game files it under
              leads the facts line rather than sitting as a label over the name. */}
          <span className="terminal-lead-meta">
            {card.label ? t('meta.code', { code: card.label }) : ''}
            {t('count.stage', { count: card.count })}
            {card.end
              ? live ? t('home.daysLeft', { count: daysLeft(card.end, clock) }) : t('home.ranUntil', { date: ended(card.end, server, locale) })
              : ''}
          </span>
        </span>
        <span className="terminal-lead-action" aria-hidden="true">
          {t('home.openOperation')}
        </span>
      </span>
    </Link>
  );
}

/** One permanent mode: its newest season, and the way into all of them. `kind` is the
 *  mode's content kind, `noun` what its seasons are called. */
function ModePanel({ card, kind, count, noun }: { card: StageModeCard; kind: string; count: number; noun: 'theme' | 'season' }) {
  const contentName = useOfficialContentNames();
  const words = useStageText();
  const { t } = words;
  return (
    <Link prefetch={false} href={`/stages/content/${card.id}`} scroll={false} className="terminal-mode">
      <span className="terminal-mode-art">
        {card.art
          ? <Image src={card.art} alt="" fill sizes="(max-width: 900px) 100vw, 340px" />
          : <span className="terminal-row-art-none" />}
      </span>
      <span className="terminal-mode-text">
        <span className="terminal-mode-name" lang={contentName(card.id, card.name).lang}>{contentName(card.id, card.name).name}</span>
        <span className="terminal-mode-meta">{t('home.modeMeta', { mode: words.mode(kind), count: t(`count.${noun}`, { count }), stages: t('count.stage', { count: card.count }) })}</span>
      </span>
    </Link>
  );
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/stages", async () => {
  // `now` is the request's, from contentPageClock (lib/content/pageClock.ts).
  return { props: getTerminalHome() };
});
