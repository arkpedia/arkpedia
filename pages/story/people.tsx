import { StoryArtwork } from '@/components/story/StoryArtwork';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { useMemo, useState } from 'react';
import PageMeta from '@/components/layout/PageMeta';
import StoryNav from '@/components/story/StoryNav';
import SearchInput from '@/components/ui/SearchInput';
import { withContentPage } from '@/lib/content/server';
import { npcArtTable } from '@/lib/story/npcArtTable';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useStoryPeople, type StoryPeople, type StorySpeaker } from '@/lib/story/nativeStory';
import { cleanName, connections, isChapterSpeaker, matchesName, profileId } from '@/lib/story/storyConnections';
import { STORY_TEXT } from '@/components/story/strings';
import { personUrl, Portrait } from '@/components/story/PeopleProfile';
import styles from '@/components/story/People.module.css';

function DirectoryNotice({ unknown, retry }: { unknown?: boolean; retry?: () => void }) {
  const t = useSiteText(STORY_TEXT);
  return <section className={styles.notice}>
    <h1><span>{t('terra.people')}</span></h1>
    <p role="status">{t(unknown ? 'people.unknown' : retry ? 'people.error' : 'people.loading')}</p>
    {retry && <button type="button" className="btn-bare" onClick={retry}>{t('people.retry')}</button>}
  </section>;
}

// The graph only renders after the browser fetches the speaker index.
const PeopleConnections = dynamic(() => import('@/components/story/PeopleConnections'), {
  ssr: false,
  loading: ({ error, retry }) => <DirectoryNotice retry={error ? retry : undefined} />,
});

function FindPerson({ people }: { people: StoryPeople }) {
  const router = useRouter();
  const t = useSiteText(STORY_TEXT);
  const [query, setQuery] = useState('');
  const needle = cleanName(query);
  const matches = useMemo(() => {
    if (!needle) return people.cast.slice(0, 12);
    const exact: StorySpeaker[] = [], partial: StorySpeaker[] = [];
    for (const person of people.cast) {
      if (matchesName(person, needle, true)) exact.push(person);
      else if (partial.length < 20 && matchesName(person, needle)) partial.push(person);
    }
    return exact.length ? exact : partial;
  }, [people, needle]);
  return <SearchInput className={styles.search} label={t('people.find')} placeholder={t('people.find')} value={query}
    onChange={setQuery} suggestOnEmpty suggestions={matches} getKey={speaker => speaker.id}
    suggestLabel={t('people.results')} emptyText={t('people.none')}
    renderSuggestion={speaker => <><Portrait speaker={speaker} />
      <span>{speaker.name}<small>{isChapterSpeaker(speaker) ? people.journeys[speaker.id]?.[0]?.title : t('people.lines', { count: speaker.lines })}</small></span></>}
    onPick={speaker => { setQuery(''); void router.push(personUrl(speaker.id), undefined, { shallow: true, scroll: false }); }} />;
}

function Directory({ retry }: { retry: () => void }) {
  const people = useStoryPeople();
  const compact = useMediaQuery('(max-width: 760px), (max-height: 490px)');
  const t = useSiteText(STORY_TEXT);
  const router = useRouter();
  const speakers = useMemo(() => new Map(people?.cast.map(speaker => [speaker.id, speaker])), [people]);
  const id = router.query.person;
  const person = typeof id === 'string' && id ? speakers.get(profileId(id, people?.redirects)) : speakers.get('char_311_mudrok') ?? people?.cast[0];
  const links = useMemo(() => people && person ? connections(people, speakers, person.id) : [], [people, speakers, person]);
  return <div className={styles.page}>
    <PageMeta title={person ? t('people.title', { name: person.name }) : t('terra.people')}
      description={t('people.description')} path="/story/people" noindex />
    <StoryNav active="people" wrapTools>{people && <FindPerson people={people} />}</StoryNav>
    <main className={styles.directory}>
      {people && person
        ? <PeopleConnections person={person} people={people} links={links} speakers={speakers} compact={compact} />
        : <DirectoryNotice unknown={!!people} retry={people === null ? retry : undefined} />}
    </main>
  </div>;
}

export default function PeoplePage() {
  const [attempt, setAttempt] = useState(0);
  return <StoryArtwork><Directory key={attempt} retry={() => setAttempt(value => value + 1)} /></StoryArtwork>;
}

PeoplePage.siteHeaderOnly = true;

export const getStaticProps = withContentPage('/story/people', async () => ({ props: {} }), {
  bundledWhenUnpublished: true, tables: { 'story-npc-art': npcArtTable },
});
