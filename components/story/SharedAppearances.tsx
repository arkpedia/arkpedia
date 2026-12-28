import Link from 'next/link';
import { useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import SearchInput from '@/components/ui/SearchInput';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useSnapshot } from '@/lib/story/nativeStoryHooks';
import { nativeReaderUrl, sceneImage, type StoryStats } from '@/lib/story/nativeStory';
import { sharedArtRevision, type AppearanceUse, type SharedAppearance } from '@/lib/story/sharedAppearances';
import { cleanName, matchesName } from '@/lib/story/storyConnections';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { personUrl } from './PeopleProfile';
import { STORY_TEXT } from './strings';
import styles from './SharedAppearances.module.css';

const INITIAL_ROWS = 12;

function SceneLink({ use, episodes }: { use: AppearanceUse; episodes?: StoryStats | null }) {
  const scene = episodes?.sections?.find(section => section.index === use.part)?.title ?? use.title;
  const t = useSiteText(STORY_TEXT);
  return <Link className={styles.scene} prefetch={false} href={nativeReaderUrl(use.chapter, use.part) + '#line-' + use.line}
    aria-label={t('people.sharedScene', { name: use.speaker.name, story: scene })}>
    <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M10 5C7 3 5 3 2 3v12c3 0 5 0 8 2 3-2 5-2 8-2V3c-3 0-5 0-8 2v12" />
    </svg>
    <span>{scene}</span>
  </Link>;
}

function AppearanceList({ group: { art, self, others } }: { group: SharedAppearance }) {
  const t = useSiteText(STORY_TEXT);
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const next = useRef<HTMLAnchorElement>(null);
  useClientLayoutEffect(() => {
    if (all) next.current?.focus({ preventScroll: true });
  }, [all]);
  const needle = cleanName(query);
  const rows = needle ? others.filter(use => matchesName(use.speaker, needle) || cleanName(use.title).includes(needle)) : others;
  const source = sceneImage(sharedArtRevision, art, true);
  const group = [self, ...others];
  const dreams = group.some(use => use.speaker.id === 'char_122_beagle' && use.chapter === 'act21mini') &&
    group.some(use => use.speaker.id === 'act21mini_Yana' || use.speaker.id === 'act21mini_Barrero');
  // Lorenz's account connects the dream roles. Load the episode names once,
  // only after revealing this group, with chapter titles as an offline fallback.
  const episodes = useSnapshot<StoryStats>(dreams ? 'act21mini' : undefined);
  return <section className={styles.group} aria-label={self.speaker.name}>
    <div className={styles.subject}>
      {source && <ContentImg src={source} width={96} height={96} alt={t('people.sharedArt', { name: self.speaker.name })}
        onError={event => { event.currentTarget.hidden = true; }} />}
      <div>
        <strong>{self.speaker.name}</strong>
        <SceneLink use={self} episodes={episodes} />
      </div>
    </div>
    {dreams && <p>{t('people.sharedDream')} <Link prefetch={false}
      href={nativeReaderUrl('act21mini', 6) + '#line-55'}>{t('people.sharedExplanation')}</Link></p>}
    {others.length > INITIAL_ROWS && <SearchInput label={t('people.sharedFind')} placeholder={t('people.sharedFind')}
      value={query} onChange={value => { setQuery(value); setAll(false); }} />}
    {!rows.length ? <p role="status">{t('people.none')}</p> : <ul>
      {rows.slice(0, all ? rows.length : INITIAL_ROWS).map((use, i) => <li key={use.speaker.id}>
        <Link ref={i === INITIAL_ROWS ? next : undefined} shallow scroll={false} prefetch={false} href={personUrl(use.speaker.id)}
          aria-label={t('chapter.person', { name: use.speaker.name + ' · ' + use.title })}>
          <span>{use.speaker.name}</span>
          <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m7 4 6 6-6 6" />
          </svg>
        </Link>
        <SceneLink use={use} episodes={episodes} />
      </li>)}
    </ul>}
    {!all && rows.length > INITIAL_ROWS && <button className="ghost" type="button" onClick={() => setAll(true)}>
      {t('people.sharedMore', { count: rows.length - INITIAL_ROWS })}
    </button>}
  </section>;
}

export function SharedAppearances({ groups, close }: { groups: SharedAppearance[]; close: () => void }) {
  const t = useSiteText(STORY_TEXT);
  return <ImportDialog title={t('people.shared')} className={styles.dialog} onClose={close}>
    <p className={styles.note}>{t('people.sharedNote')}</p>
    {groups.map(group => <AppearanceList key={group.art} group={group} />)}
  </ImportDialog>;
}
