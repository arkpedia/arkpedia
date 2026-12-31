import Link from 'next/link';
import { useState } from 'react';
import { getSkinArtworkSources } from '@/lib/assets/skinArtwork';
import { ContentImg } from '@/components/content/ContentImage';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { NpcProfile } from '@/lib/story/npcArchive';
import { NpcBio } from './NpcArtDialog';
import { nativeReaderUrl, type StoryJourney, type StorySpeaker } from '@/lib/story/nativeStory';
import { useTerraChronology } from '@/lib/story/useTerraChronology';
import { isChapterSpeaker, journeyStops } from '@/lib/story/storyConnections';
import { STORY_TEXT } from './strings';
import styles from './People.module.css';

export const personUrl = (id: string) => '/story/people?person=' + encodeURIComponent(id);
export function Portrait({ speaker }: { speaker: StorySpeaker }) {
  return <span className={styles.portrait} aria-hidden="true">
    <span>{speaker.name.match(/[\p{L}\p{N}]/u)?.[0] || '·'}</span>
    {speaker.icon && <ContentImg key={speaker.id} src={speaker.icon} width={72} height={72} alt=""
      onError={e => { e.currentTarget.hidden = true; }} />}
  </span>;
}

interface ProfileProps {
  person: StorySpeaker;
  preview?: () => void;
}

function PreviewButton({ person, preview, portrait }: ProfileProps & { portrait?: boolean }) {
  const t = useSiteText(STORY_TEXT);
  const label = person.id.startsWith('char_') ? portrait ? t('people.preview', { name: person.name }) : t('people.profile') : t('npc.open', { name: person.name });
  return <button type="button" className={'btn-bare ' + (portrait ? styles.zoomArt : styles.profileLink)}
    aria-label={label} title={label} aria-haspopup="dialog"
    onClick={event => { event.currentTarget.focus({ preventScroll: true }); preview?.(); }}>
    {!portrait && label}
    <svg width="18" height="18" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.6" fill="none" aria-hidden="true">
      <path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5" />
    </svg>
  </button>;
}

export function operatorPose(icon: string) {
  return getSkinArtworkSources(icon.replace('-star-icons/', '-star-skins/'))?.webp[768];
}

export function PeopleProfile({ person, entries, expanded, preview, sprite }: ProfileProps & { sprite?: string; entries: StoryJourney[]; expanded: boolean }) {
  const t = useSiteText(STORY_TEXT);
  const operator = person.id.startsWith('char_');
  const [failed, setFailed] = useState<string>();
  const source = operator && person.icon ? operatorPose(person.icon) : sprite;
  const art = source !== failed ? source : undefined;
  const records = entries.filter(entry => entry.category === 'record').length;
  return <section className={styles.profile} data-operator={operator} data-expanded={expanded} data-art={!!art} data-long={person.name.length > 22} aria-label={person.name}>
    {art && <ContentImg key={art} src={art} alt="" width={520} height={520} onError={() => setFailed(art)} />}
    {preview && <PreviewButton person={person} preview={preview} portrait />}
    <div className={styles.identity}>
      <small>{t(operator ? 'people.operator' : person.icon ? 'people.npc' : 'people.local')}</small>
      <h1 aria-live="polite" title={person.name}><span>{person.name}</span></h1>
      {isChapterSpeaker(person) && <p>{entries[0]?.title}</p>}
    </div>
    <div className={styles.bio}>
      <div><strong>{t('people.lines', { count: person.lines })}</strong>
        {records < entries.length && <span>{t('people.stories', { count: entries.length - records })}</span>}
        {records > 0 && <span>{t('people.records', { count: records })}</span>}
      </div>
    </div>
  </section>;
}

export function PeopleBio({ person, preview, npcProfile }: ProfileProps & { npcProfile?: NpcProfile }) {
  const t = useSiteText(STORY_TEXT);
  const profile = person.profile;
  return <div className={styles.biography}>
    {profile && <dl>
      {(['class', 'race', 'origin', 'faction'] as const).map(field => profile[field] &&
        <div key={field}><dt>{t(`people.${field}`)}</dt><dd>{profile[field]}</dd></div>)}
    </dl>}
    {profile?.snippet && <p lang="en">{profile.snippet}</p>}
    {npcProfile && <NpcBio profile={npcProfile} />}
    {preview && <PreviewButton person={person} preview={preview} />}
  </div>;
}

type JourneyProps = { person: StorySpeaker; entries: StoryJourney[] };
export function PeopleJourney(props: JourneyProps) {
  const chronology = useTerraChronology();
  return <div className={styles.journeys}>
    <JourneyList {...props} chronology={chronology} />
    <JourneyList {...props} chronology={chronology} records />
  </div>;
}

function JourneyList({ person, entries, chronology, records = false }: JourneyProps & {
  records?: boolean; chronology: ReturnType<typeof useTerraChronology>;
}) {
  const t = useSiteText(STORY_TEXT);
  const rows = journeyStops(entries.filter(entry => (entry.category === 'record') === records), chronology);
  if (!rows.length) return null;
  const largest = Math.max(...rows.map(({ entry }) => entry.lines));
  const title = t(records ? 'people.operatorRecords' : 'people.journey');
  return <section className={styles.journey} aria-label={title}>
    <div><h2><span>{title}</span></h2><span>{t('people.lines', { count: rows.reduce((sum, row) => sum + row.entry.lines, 0) })}</span></div>
    <ol>
      {rows.map(({ entry, stop }) => {
        const { chapter, category, lines, firstLine, firstPart, recordTitle } = entry;
        const label = recordTitle || entry.title;
        return <li key={chapter} data-category={category}>
          <Link href={nativeReaderUrl(chapter, firstPart) + '#line-' + firstLine}
            prefetch={false} title={t('people.first', { name: person.name, story: label })}>
            <span><strong>{label}</strong>
              <small>{records ? (recordTitle ? entry.title : '') : t(category === 'main' ? 'people.main' : category === 'mini' ? 'people.mini' : 'people.side')}</small>
            </span>
            <span>{t('people.lines', { count: lines })}</span>
          </Link>
          {stop && <Link className={styles.setting} href={'/story?story=' + encodeURIComponent(chapter)}
            title={t('people.map', { story: label })} prefetch={false}>
            {stop.approx ? t('people.approx', { date: stop.date }) : stop.date} · {stop.place}
          </Link>}
          <div aria-hidden="true" style={{ width: (100 * lines / largest) + '%' }} />
        </li>;
      })}
    </ol>
  </section>;
}
