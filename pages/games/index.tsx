import { siteTablesStaticProps } from '@/lib/content/server';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import { ICONS } from '@/components/layout/Sitenav';
import { GAMES } from '@/lib/minigames/catalogue';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { GAMES_TEXT } from '@/components/minigames/strings';
import styles from '@/styles/games/games.module.css';

export default function GamesPage() {
  const text = useSiteText(GAMES_TEXT);
  return <>
    <PageMeta title={text('hub.title')} description={text('hub.description')} path="/games" />
    <PageHeader eyebrow={text('hub.eyebrow')} title={text('hub.title')} sub={text('hub.sub')} />
    <main>
      <ul className={styles.games} aria-label={text('hub.choose')}>
        {GAMES.map((game) => <li key={game.href}>
          <Link href={game.href} prefetch={false} className={`${styles.card} lift`} aria-labelledby={`game-${game.icon}`}>
            <span className={`${styles.icon} lift-ink`} aria-hidden="true">{ICONS[game.icon]}</span>
            <div>
              <h2 id={`game-${game.icon}`} className="entity-title">{text(`game.${game.id}.name`)}</h2>
              <p>{text(`game.${game.id}.description`)}</p>
              <span className={`${styles.play} lift-ink`}>{text('hub.play')} <span aria-hidden="true">→</span></span>
            </div>
          </Link>
        </li>)}
      </ul>
    </main>
  </>;
}

// No data of its own: the site's tables only (the header's Sponsored slot).
export const getStaticProps = siteTablesStaticProps;
