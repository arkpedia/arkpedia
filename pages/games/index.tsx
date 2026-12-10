import { siteTablesStaticProps } from '@/lib/content/server';
import type { JSX } from 'react';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import { ICONS } from '@/components/layout/Sitenav';
import { GAMES } from '@/lib/minigames/catalogue';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { GAMES_TEXT } from '@/components/minigames/strings';
import styles from '@/styles/games/games.module.css';

const GAME_KINDS = {
  guesser: 'hub.kind.guesser',
  music: 'hub.kind.music',
  theme: 'hub.kind.theme',
  stages: 'hub.kind.stages',
  recruitment: 'hub.kind.recruitment',
} as const satisfies Record<(typeof GAMES)[number]['icon'], string>;

/**
 * Vector tile-layout glyph for Stage Guesser so all five cards share the same crisp
 * stroke icon language (ICONS.stages uses a masked bitmap that can render blank when
 * external essential-icon assets are unavailable).
 */
const STAGE_MAP_ICON: JSX.Element = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <rect x="14" y="14" width="7" height="7" rx="1" />
    <path d="M10 6.5h4M6.5 10v4M17.5 10v4" />
  </svg>
);

export default function GamesPage() {
  const text = useSiteText(GAMES_TEXT);
  return <>
    <PageMeta title={text('hub.title')} description={text('hub.description')} path="/games" />
    <PageHeader eyebrow={text('hub.eyebrow')} title={text('hub.title')} sub={text('hub.sub')} />
    <main>
      <ul className={styles.games} aria-label={text('hub.choose')}>
        {GAMES.map((game) => <li key={game.href} className={styles.item}>
          <Link href={game.href} prefetch={false} className={`${styles.card} lift`} aria-labelledby={`game-${game.icon}`}>
            <div className={styles.body}>
              <span className={styles.icon} aria-hidden="true">
                {game.icon === 'stages' ? STAGE_MAP_ICON : ICONS[game.icon]}
              </span>
              <div className={styles.copy}>
                <span className={styles.kind}>{text(GAME_KINDS[game.icon])}</span>
                <h2 id={`game-${game.icon}`} className="entity-title">{text(`game.${game.id}.name`)}</h2>
                <p>{text(`game.${game.id}.description`)}</p>
              </div>
            </div>
            <span className={styles.play}>{text('hub.play')} <span aria-hidden="true">→</span></span>
          </Link>
        </li>)}
      </ul>
    </main>
  </>;
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
