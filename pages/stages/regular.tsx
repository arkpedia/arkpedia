import { serverCalendarTime, type GameServer } from '@/lib/time/servers.mjs';
import PageMeta from '@/components/layout/PageMeta';
import { useRegionalTime } from '@/lib/time/useRegionalTime';
import { withContentPage } from '@/lib/content/server';
import { GetStaticProps } from 'next';
import Image from '@/components/content/ContentImage';
import Link from 'next/link';
import { useMemo } from 'react';
import { useReaderClockSeconds } from '@/lib/time/readerClock';
import Rail from '@/components/ui/Rail';
import ModeMark from '@/components/stages/ModeMark';
import TerminalNav from '@/components/stages/TerminalNav';
import PageHeader from '@/components/ui/PageHeader';
import { getRegularTasks, RegularTasks } from '@/lib/stages/terminal';
import { StageModeCard } from '@/lib/stages/stageTypes';
import { STAGES_TEXT } from '@/components/stages/strings';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialContentNames } from '@/lib/i18n/useOfficialStageText';

/**
 * Regular Tasks: Annihilation and Stationary Security Service.
 *
 * Both are always open and neither is always the same -- Annihilation rotates one map
 * at a time, SSS runs numbered seasons of two towers -- so each panel leads with what
 * is running and keeps the back catalogue on a rail under it. That is the game's own
 * composition for this screen, minus its Affair Record: the weekly-mission panel is an
 * account's own state, and this site has no account.
 *
 * What is open is decided against the READER's clock. A build can be weeks old, and
 * "which Annihilation is up" is the entire question here.
 *
 * Each lead is the whole card, not a text block with a button under it: what is
 * running is the one thing on this screen worth a click, so it is the click target.
 * Annihilation leads with its nation's crest, the mark the game itself puts on these.
 */
interface Props extends RegularTasks {
  now: number;
}

/** In the site language's locale (useSiteLocale), never the device's: see /stages's ended(). */
const day = (unix: number, server: GameServer, locale: string) =>
  serverCalendarTime(new Date(unix * 1000), server).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const weeksLeft = (end: number, from: number) => Math.max(0, Math.round((end - from) / (7 * 86400)));

export default function RegularTasksPage({ rotations: globalRotations, zones, seasons: globalSeasons, towers, now }: Props) {
  const t = useSiteText(STAGES_TEXT);
  const locale = useSiteLocale();
  const contentName = useOfficialContentNames();
  const { server, schedule } = useRegionalTime();
  const rotations = useMemo(() => server === 'en' ? globalRotations : schedule?.annihilation ?? [], [server, globalRotations, schedule]);
  const seasons = useMemo(() => server === 'en' ? globalSeasons : schedule?.sss ?? [], [server, globalSeasons, schedule]);
  // The request's clock first, the reader's (to the minute) after mount.
  const clock = useReaderClockSeconds(now, { tickMs: 1000, onFocus: true });

  const byId = useMemo(() => new Map(zones.concat(towers).map((c) => [c.id, c])), [zones, towers]);
  const live = useMemo(
    () => rotations.find((r) => r.start <= clock && clock < r.end) ?? rotations[rotations.length - 1],
    [rotations, clock]
  );
  const season = useMemo(
    () => seasons.find((s) => s.start <= clock && clock < s.end) ?? seasons[seasons.length - 1],
    [seasons, clock]
  );
  const running = !!live && live.start <= clock && clock < live.end;
  const seasonRunning = !!season && season.start <= clock && clock < season.end;

  const liveZone = live?.contentId ? byId.get(live.contentId) : undefined;
  // A season pairs a NEW tower with a re-run of an older one, and climb_tower_table
  // lists them in its own order -- which put the re-run first for every season the
  // game has run. The new one is the news, so it leads.
  const seasonTowers = useMemo(() => {
    const rerun = new Set(season?.replicated ?? []);
    return (season?.contentIds ?? [])
      .map((id) => byId.get(id))
      .filter((c): c is StageModeCard => !!c)
      .map((card) => ({ card, rerun: rerun.has(card.id) }))
      .sort((a, b) => Number(a.rerun) - Number(b.rerun));
  }, [season, byId]);

  return (
    <>
      <PageMeta title={t('regular.title')} description={t('regular.description')} path="/stages/regular" />
      <PageHeader
        slim
        eyebrow={<><ModeMark name="regular-tasks.svg" className="head-mark" />{t('regular.eyebrow')}</>}
        title={t('regular.heading')}
        sub={<>{t('regular.sub')}</>}
      />
      <TerminalNav current="regular" />

      <main className="terminal-scene">
        <section className="panel terminal-panel op-section">
          <h2>{t('regular.annihilation')}</h2>
          <ModeMark name="annihilation.webp" className="panel-mark" />
          {live && (
            <Link prefetch={false}
              href={`/stages/browse?s=${encodeURIComponent(live.slug)}`}
              scroll={false}
              className={`regular-now${running ? ' live' : ''}`}
            >
              <span className="regular-now-crest">
                {liveZone?.art
                  ? <Image src={liveZone.art} alt="" width={132} height={132} className="regular-crest" />
                  : <span className="terminal-row-art-none" />}
              </span>
              <span className="regular-now-text">
                <span className="regular-now-kind">{t(running ? 'regular.rotatingNow' : 'regular.lastRotation')}</span>
                <span className="regular-now-name" lang={liveZone ? contentName(liveZone.id, liveZone.name).lang : undefined}>{liveZone ? contentName(liveZone.id, liveZone.name).name : live.slug}</span>
                <span className="regular-now-meta">
                  {running
                    ? t('regular.until', { date: day(live.end, server, locale), weeks: t('count.week', { count: weeksLeft(live.end, clock) }) })
                    : t('regular.ranUntil', { date: day(live.end, server, locale) })}
                </span>
                <span className="regular-now-go btn btn-sm ghost">{t('regular.openMap')}</span>
              </span>
            </Link>
          )}
          <h3>{t('regular.everyZone')}</h3>
          <ModeRail cards={zones} />
        </section>

        <section className="panel terminal-panel op-section">
          <h2>{t('regular.sss')}</h2>
          <ModeMark name="stationary-security-service.webp" className="panel-mark" />
          {season && (
            <div className={`regular-now season${seasonRunning ? ' live' : ''}`}>
              <span className="regular-now-text">
                <span className="regular-now-kind">
                  {t(seasonRunning ? 'regular.seasonNow' : 'regular.lastSeason', { number: season.number })}
                </span>
                <span className="regular-now-name">{season.name}</span>
                <span className="regular-now-meta">
                  {seasonRunning
                    ? t('regular.until', { date: day(season.end, server, locale), weeks: t('count.week', { count: weeksLeft(season.end, clock) }) })
                    : t('regular.ranUntil', { date: day(season.end, server, locale) })}
                </span>
              </span>
              {/* The season's own two towers, as cards rather than a line of text: they
                  are what a reader came to this panel to open. */}
              {seasonTowers.length > 0 && (
                <span className="regular-towers">
                  {seasonTowers.map(({ card, rerun }) => (
                    <Link prefetch={false} key={card.id} href={`/stages/content/${card.id}`} scroll={false} className="regular-tower">
                      <span className="regular-tower-art">
                        {card.art
                          ? <Image src={card.art} alt="" fill sizes="(max-width: 700px) 45vw, 220px" />
                          : <span className="terminal-row-art-none" />}
                      </span>
                      <span className="regular-tower-text">
                        <span className={`regular-tower-tag${rerun ? ' rerun' : ''}`}>
                          {t(rerun ? 'regular.rerun' : 'regular.new')}
                        </span>
                        <span className="regular-tower-name" lang={contentName(card.id, card.name).lang}>{contentName(card.id, card.name).name}</span>
                        <span className="regular-tower-meta">
                          {t('count.stage', { count: card.count })}
                        </span>
                      </span>
                    </Link>
                  ))}
                </span>
              )}
            </div>
          )}
          <h3>{t('regular.everyTower')}</h3>
          <ModeRail cards={towers} />
        </section>
      </main>
    </>
  );
}

/** A map is cropped to fill; a crest is an emblem and has to be shown whole. */
const ART_CLASS: Record<string, string | undefined> = {
  poster: undefined,
  map: 'score-node-map',
  crest: 'score-node-crest',
};

/** The back catalogue, at the size the other scenes use for a rail. Crests get a
 *  squarer frame than banner art: an emblem in a 3.12 strip is a sliver. */
function ModeRail({ cards }: { cards: StageModeCard[] }) {
  const contentName = useOfficialContentNames();
  const t = useSiteText(STAGES_TEXT);
  if (!cards.length) return null;
  const crests = cards.some((c) => c.artKind === 'crest');
  return (
    <Rail className={`score-rail explore-rail${crests ? ' crest-rail' : ''}`}>
      {cards.map((card) => (
        <Link prefetch={false} key={card.id} href={`/stages/content/${card.id}`} scroll={false} className="score-node">
          <span className="score-node-pin" aria-hidden="true" />
          <span className="score-node-art">
            {card.art
              ? <Image src={card.art} alt="" fill sizes="(max-width: 700px) 55vw, 240px" className={ART_CLASS[card.artKind ?? 'poster']} />
              : <span className="score-node-art-none">{card.label || '--'}</span>}
          </span>
          <span className="score-node-foot">
            <span className="score-node-name" lang={contentName(card.id, card.name).lang}>{contentName(card.id, card.name).name}</span>
          </span>
          <span className="score-node-meta">{t('count.stage', { count: card.count })}</span>
        </Link>
      ))}
    </Rail>
  );
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>("/stages/regular", async () => ({
  // `now` is the request's, from contentPageClock (lib/content/pageClock.ts).
  props: getRegularTasks(),
}));
