import Link from 'next/link';
import type { ReactNode } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { STORY_TEXT } from './strings';
import { useStoryTrail } from '@/lib/story/storyTrail';
import styles from './StoryNav.module.css';

type Section = 'map' | 'list' | 'manga' | 'people' | 'diagram';
const routes = [
  ['map', '/story', 'terra.overview', 'M2 6l7-3 6 3 7-3v15l-7 3-6-3-7 3zM9 3v15m6 3V6'],
  ['list', '/story?view=list', 'terra.stories', 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14'],
  ['manga', '/manga', 'page.manga', 'M4 2.5h16v19H4zM4 14l16-6m-8 4v9'],
  ['people', '/story/people', 'terra.people', 'M13 8a4 4 0 1 0-8 0 4 4 0 1 0 8 0ZM2 21v-2a7 5 0 0 1 14 0v2m0-17a4 4 0 0 1 0 8m2 3q4 1 4 6'],
] as const;
interface Props {
  active: Section;
  inert?: boolean;
  wrapTools?: boolean;
  className?: string;
  children?: ReactNode;
  onMap?: () => void;
  onList?: () => void;
}

/** Same destination order and touch targets when changing media. On /story
 * stay in-page so chapter, filters and the selected region survive a switch. */
export default function StoryNav({ active, inert, className, wrapTools, children, onMap, onList }: Props) {
  const t = useSiteText(STORY_TEXT);
  const back = useStoryTrail();
  const contextual = back && (active === 'people' || back.to === 'people');
  const label = back && t(`return.${back.to}`);
  return <nav inert={inert} data-story-nav="" className={[styles.nav, className].filter(Boolean).join(' ')} data-wrap={wrapTools} aria-label={t('nav.destinations')}>
    {active !== 'people' && contextual
      && <button type="button" data-story-back={back.to} className={`btn-bare ${styles.exit}`} onClick={back.go}
          aria-label={label} title={label}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
          <span>{t('terra.people')}</span>
        </button>}
    <div className={styles.routes}>
      {routes.map(([id, href, key, path]) => {
        const handle = id === 'map' ? onMap : id === 'list' ? onList : undefined;
        const label = t(key);
        const content = <><svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={path} /></svg><span>{label}</span></>;
        const name = id === 'list' && handle ? t('page.fullList') : id === 'map' && handle ? t('page.storyMap') : label;
        return handle ? <button key={id} type="button" data-section={id} className="btn-bare" title={label} aria-label={name} onClick={handle}
          aria-current={active === id ? 'page' : undefined}>{content}</button> :
          <Link key={id} data-section={id} prefetch={false} title={label} aria-label={name} href={href} aria-current={active === id ? 'page' : undefined}>{content}</Link>;
      })}
    </div>
    {(children || contextual) && <div className={styles.tools} data-story-tools="">
      {active === 'people' && contextual &&
        <button type="button" data-story-back={back.to} className={`btn-bare ${styles.return}`} onClick={back.go}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
          {label}
        </button>}
      {children}
    </div>}
  </nav>;
}
