import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import { GetStaticProps } from 'next';
import Link from 'next/link';
import ModeMark from '@/components/stages/ModeMark';
import PageHeader from '@/components/ui/PageHeader';
import { managedPages } from '@/lib/page-visibility/settings';
import { usePageVisibility } from '@/lib/page-visibility/usePageVisibility';
import { gameModeJsonLd } from '@/lib/seo/structuredData';
import { GAME_MODES_TEXT } from '@/components/game-modes/strings';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { useSiteText } from '@/lib/i18n/useSiteText';

interface Mode {
  /** null while the mode has no page of its own -- the row is still listed. */
  href: string | null;
  name: string;
  /** The file in public/mode-marks/, extension and all. */
  mark: string;
  blurb: string;
  /** Short enough to stay a badge: a pill this narrow column cannot shrink, so a
   *  sentence in here squeezes the name to one word per line. */
  holds: string;
  /** Which mode, so its name, blurb and badge are worded by the catalogue (GAME_MODES_TEXT).
   *  A release compiled before this has none, and its English is shown as it came. */
  id?: ModeId;
  /** The page's version, for the badge. */
  version?: string;
}

type ModeId = 'integrated_strategies' | 'reclamation' | 'stronghold' | 'sss' | 'ccb' | 'matrix';
/** The two tools keep the title their page setting gives them; the four modes are named here. */
const NAMED: ReadonlySet<ModeId> = new Set(['integrated_strategies', 'reclamation', 'stronghold', 'sss'] as const);

const BATTLEPLAN: Mode = {
  href: managedPages.ccb.href,
  name: managedPages.ccb.title,
  mark: 'contingency-contract.svg',
  blurb: 'Compare squads under archived contracts.',
  holds: 'v1.0',
  id: 'ccb',
  version: '1.0',
};

// The Matrix's own mark: the striped hexagon of the game's emblem (arkpedia-image-assets, sources/matrix-mode-mark.json).
const MATRIX: Mode = {
  href: managedPages.matrix.href,
  name: managedPages.matrix.title,
  mark: 'holographic-combat-matrix.svg',
  blurb: 'Pick indicators on archived stages and see the score, map and enemies.',
  holds: 'v1.0',
  id: 'matrix',
  version: '1.0',
};

/**
 * The seasonal modes, listed whether or not they have a page yet.
 *
 * A mode with no page is still a row, greyed and marked, rather than absent: the point
 * of this screen is "what modes are there", and leaving three of the four out to avoid
 * an unfinished link answers a different question. Integrated Strategies and
 * Reclamation Algorithm do already have stage pages under /stages -- these rows are for
 * the rules of the mode, which is a different thing and is not written yet.
 */
export default function GamemodesPage({ modes }: { modes: Mode[] }) {
  const listed = usePageVisibility();
  const t = useSiteText(GAME_MODES_TEXT);
  const words = (m: Mode) => {
    if (!m.id) return { name: m.name, blurb: m.blurb, holds: m.holds };
    const tool = m.id === 'ccb' || m.id === 'matrix';
    return {
      name: NAMED.has(m.id) ? t(`mode.${m.id as 'integrated_strategies' | 'reclamation' | 'stronghold' | 'sss'}`) : m.name,
      blurb: t(`blurb.${m.id}`),
      holds: !m.href || !m.version ? t('holds.none') : t(tool ? 'holds.short' : 'holds.version', { version: m.version }),
    };
  };
  const allModes = [
    ...modes,
    ...(listed.includes('ccb') ? [BATTLEPLAN] : []),
    ...(listed.includes('matrix') ? [MATRIX] : []),
  ];
  const available = allModes.filter((m): m is Mode & { href: string } => m.href !== null);
  const upcoming = allModes.filter((m) => m.href === null);

  return (
    <>
      <PageMeta
        title={t('index.title')}
        description={t('index.description')}
        path="/game-modes"
        jsonLd={gameModeJsonLd({ name: t('index.ldName'), description: t('index.description'), path: '/game-modes' })}
      />
      <PageHeader
        slim
        eyebrow={t('index.eyebrow')}
        title={t('index.heading')}
        sub={t('index.sub')}
      />
      <main className="terminal-scene gm-hub">
        <section className="op-section gm-hub-section" aria-labelledby="gm-available-heading">
          <div className="gm-hub-head">
            <h2 id="gm-available-heading">{t('hub.available')}</h2>
            <span className="gm-hub-count">{t('hub.modeCount', { count: available.length })}</span>
          </div>
          <ul className="gm-hub-grid" data-count={available.length}>
            {available.map((m) => {
              const said = words(m);
              return (
              <li key={m.name}>
                <Link prefetch={false} href={m.href} scroll={false} className="gm-mode-card lift">
                  <div className="gm-mode-top">
                    <span className="gm-mode-emblem" aria-hidden="true">
                      <ModeMark name={m.mark} className="gm-modemark" />
                    </span>
                    <div className="gm-mode-copy">
                      <span className="gm-mode-kind">{t('hub.kind')}</span>
                      <h3 className="entity-title">{said.name}</h3>
                      <p className="gm-mode-blurb">{said.blurb}</p>
                    </div>
                  </div>
                  <div className="gm-mode-foot">
                    <span className="gm-mode-version">{said.holds}</span>
                    <span className="gm-mode-cta">{t('hub.open')} <span aria-hidden="true">→</span></span>
                  </div>
                </Link>
              </li>
              );
            })}
          </ul>
        </section>

        {upcoming.length > 0 && (
          <section className="op-section gm-hub-section" aria-labelledby="gm-upcoming-heading">
            <div className="gm-hub-head">
              <h2 id="gm-upcoming-heading">{t('hub.upcoming')}</h2>
              <span className="gm-hub-note">
                {withSlots(t('hub.upcomingNote', { stages: slot('stages') }), { stages: <Link prefetch={false} href="/stages">{t('hub.stages')}</Link> })}
              </span>
            </div>
            <ul className="gm-upcoming-grid">
              {upcoming.map((m) => { const said = words(m); return (
                <li key={m.name}>
                  {/* Not a link and not a button: there is nowhere to go yet, and a
                      control that does nothing when clicked is worse than a plain card. */}
                  <div className="gm-upcoming-card gm-nopage" aria-disabled="true">
                    <div className="gm-upcoming-top">
                      <span className="gm-upcoming-emblem" aria-hidden="true">
                        <ModeMark name={m.mark} className="gm-modemark" />
                      </span>
                      <h3 className="entity-title entity-title-sm entity-title-name">{said.name}</h3>
                    </div>
                    <p className="gm-upcoming-blurb">{said.blurb}</p>
                    <span className="gm-upcoming-status">{said.holds}</span>
                  </div>
                </li>
              ); })}
            </ul>
          </section>
        )}
      </main>
    </>
  );
}

export const getStaticProps: GetStaticProps<{ modes: Mode[] }> = withContentPage<{ modes: Mode[] }>("/gamemodes", async () => {
  return {
    props: {
      modes: [
        {
          href: null,
          name: 'Integrated Strategies',
          mark: 'integrated-strategies.svg',
          blurb: 'Roguelike runs: a squad, a branching map, and relics that rewrite it.',
          holds: 'no page yet',
          id: 'integrated_strategies',
        },
        {
          href: null,
          name: 'Reclamation Algorithm',
          mark: 'reclamation-algorithm.webp',
          blurb: 'Gather, build and survive across an open map over several days.',
          holds: 'no page yet',
          id: 'reclamation',
        },
        {
          href: "/game-modes/stronghold-protocol",
          name: 'Stronghold Protocol',
          mark: 'stronghold-protocol.webp',
          blurb: 'Build alliances out of dispatched operators, then let the fight run itself.',
          holds: 'Version 1.0',
          id: 'stronghold',
          version: '1.0',
        },
        {
          href: null,
          name: 'Stationary Security Service',
          mark: 'stationary-security-service.webp',
          blurb: 'Fixed squads against escalating waves, scored on how long you hold.',
          holds: 'no page yet',
          id: 'sss',
        },
      ],
    },
  };
});
