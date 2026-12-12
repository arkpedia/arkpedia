import Link from 'next/link';
import { useRouter } from 'next/router';
import { GAMES } from '@/lib/minigames/catalogue';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { GAMES_TEXT } from './strings';
import styles from './GameLinks.module.css';

/** The switcher between games, drawn in the page header's actions: the site's tab look
 *  (.tabs / .tab, arkpedia-theme.css) on one link per game, the one being played
 *  marked current. It is navigation, so links with aria-current="page" (which the tab's
 *  current state reads) rather than role="tab". On a phone it is two rows that do not
 *  depend on the font drawing them (GameLinks.module.css). */
export default function GameLinks() {
  const { pathname } = useRouter();
  const text = useSiteText(GAMES_TEXT);
  return (
    <nav className={`tabs ${styles.links}`} aria-label={text('links.label')}
      onKeyDown={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const links = Array.from(event.currentTarget.querySelectorAll('a'));
        const index = links.findIndex(link => link === event.target);
        if (index < 0) return;
        const targets: Record<string, number> = {
          ArrowLeft: (index + links.length - 1) % links.length,
          ArrowRight: (index + 1) % links.length,
          Home: 0,
          End: links.length - 1,
        };
        if (!Object.hasOwn(targets, event.key)) return;
        event.preventDefault();
        links[targets[event.key]].focus();
      }}>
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
