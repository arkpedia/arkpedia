import Link from 'next/link';
import { useRouter } from 'next/router';
import { GAMES } from '@/lib/minigames/catalogue';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { GAMES_TEXT } from './strings';
import styles from './GameLinks.module.css';

/** Every game's eyebrow: the section, with a crumb back to the hub. */
export function GamesEyebrow() {
  const text = useSiteText(GAMES_TEXT);
  return <>{withSlots(text('eyebrow', { games: slot('games') }), { games: <Link href="/games" prefetch={false}>{text('eyebrow.games')}</Link> })}</>;
}

/** The switcher between games, drawn in the page header's actions: the site's tab look
 *  (.tabs / .tab, arkpedia-theme.css) on one link per game, the one being played
 *  marked current. It is navigation, so links with aria-current="page" (which the tab's
 *  current state reads) rather than role="tab". On a phone it is two rows that do not
 *  depend on the font drawing them (GameLinks.module.css). */
export default function GameLinks() {
  const { pathname } = useRouter();
  const text = useSiteText(GAMES_TEXT);
  return (
    <nav
      className={`tabs ${styles.links}`}
      aria-label={text('links.label')}
      /* The arrows walk the games as they walk a tab strip, Home and End go to its ends. Focus
         only, since each is a page of its own; Enter opens it. */
      onKeyDown={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const links = Array.from(event.currentTarget.querySelectorAll('a'));
        const index = links.findIndex((link) => link === event.target);
        if (index < 0) return;
        const next = { ArrowLeft: index - 1, ArrowRight: (index + 1) % links.length, Home: 0, End: -1 }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        links.at(next)?.focus();
      }}
    >
      {GAMES.map(({ id, href }) => {
        return (
          <Link key={href} href={href} prefetch={false} className="tab" aria-current={pathname === href ? 'page' : undefined}>
            {text(`game.${id}.short`)}
          </Link>
        );
      })}
    </nav>
  );
}
