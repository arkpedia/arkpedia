import Link from 'next/link';
import { useRef } from 'react';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { nativeReaderUrl, type StoryJourney, type StorySpeaker } from '@/lib/story/nativeStory';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { STORY_TEXT } from './strings';
import styles from './People.module.css';

interface Props {
  person: StorySpeaker;
  entries: StoryJourney[];
  expanded: string | null;
  select: (name: string | null) => void;
}

export function PeopleNames({ person, entries, expanded, select }: Props) {
  const t = useSiteText(STORY_TEXT);
  const clicked = useRef<HTMLButtonElement | null>(null);
  useClientLayoutEffect(() => {
    // Switching from a long list can move the next row above the panel.
    // Leave the saved scroll position alone when returning from the reader.
    const button = clicked.current;
    clicked.current = null;
    const panel = button?.closest('.' + styles.detail);
    if (!button || !panel || !expanded) return;
    const offset = button.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    if (offset < 0 || offset + button.offsetHeight + 64 > panel.clientHeight) panel.scrollTop += offset;
  }, [expanded]);

  const names = person.names ?? [];
  const other = [...new Set([person.name, ...(person.aliases ?? [])])].filter(label => !names.some(row => row.name === label));
  return <section className={styles.names} aria-label={t('people.names')}>
    {other.length > 0 && <div>
      <h2 className="entity-title entity-title-xs">{t('people.unspoken')}</h2>
      <p>{other.join(' · ')}</p>
    </div>}
    <h2 className="entity-title entity-title-xs">{t('people.spoken')}</h2>
    {names.map(({ name, uses }) => {
      const open = expanded === name;
      const count = uses.reduce((sum, use) => sum + use[1], 0);
      return <section className={styles.journey} key={name} aria-label={name}>
        <button type="button" className="btn-bare" aria-expanded={open} onClick={event => {
          clicked.current = event.currentTarget;
          select(open ? null : name);
        }}>
          <strong>{name}</strong>
          <span>{t('people.lines', { count })}</span>
          <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="m7 4 6 6-6 6" />
          </svg>
        </button>
        {open && <ol>
          {uses.map(([index, lines, part, line]) => {
            const { chapter, category, recordTitle, title } = entries[index];
            const label = recordTitle || title;
            return <li key={chapter} data-category={category}>
              <Link href={nativeReaderUrl(chapter, part) + '#line-' + line} prefetch={false}
                title={t('people.first', { name, story: label })}>
                <span><strong>{label}</strong>{recordTitle && <small>{title}</small>}</span>
                <span>{t('people.lines', { count: lines })}</span>
              </Link>
            </li>;
          })}
        </ol>}
      </section>;
    })}
  </section>;
}
