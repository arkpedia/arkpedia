import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { sharedAppearances } from '@/lib/story/sharedAppearances';
import { SharedAppearances } from './SharedAppearances';
import StoryOperatorPreview from './StoryOperatorPreview';
import SearchInput from '@/components/ui/SearchInput';
import { rarityFromIconPath } from '@/lib/operators/operatorIcon';
import { npcArtUrl, npcBySpeaker, useNpcArchive } from '@/lib/story/npcArchive';
import NpcArtDialog from './NpcArtDialog';
import PeopleField from './PeopleField';
import { PeopleNames } from './PeopleNames';
import { PeopleBio, PeopleJourney, PeopleProfile, personUrl, Portrait } from './PeopleProfile';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { nativeReaderUrl, sceneImage, useStoryStats, type StoryPeople, type StorySpeaker } from '@/lib/story/nativeStory';
import { cleanName, exchanges, isChapterSpeaker, matchesName, type Connection } from '@/lib/story/storyConnections';
import { currentVisit, useStoryDeparture } from '@/lib/story/storyTrail';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { STORY_TEXT } from './strings';
import styles from './People.module.css';

function ChapterEvidence({ chapter, a, b, redirects }: { chapter: string; a: string; b: string; redirects?: StoryPeople['redirects'] }) {
  const t = useSiteText(STORY_TEXT);
  const stats = useStoryStats(chapter);
  if (!stats) return <p role="status" aria-busy={stats === undefined}>{t(stats === null ? 'people.unavailable' : 'people.loadingEpisodes')}</p>;
  const rows = exchanges(stats, a, b, redirects);
  if (!rows.length) return null;
  return <section className={styles.evidence}>
    <h3><span>{stats.title}</span></h3>
    {rows.map(({ section, line, count }) => <Link key={section.index} prefetch={false}
      href={nativeReaderUrl(chapter, section.index) + '#line-' + line}>
      <span>{section.code} {section.title} {section.tag === 'before' ? t('chapter.beforeFull') : section.tag === 'after' ? t('chapter.afterFull') : ''}</span>
      <strong>{t('people.exchanges', { count })}</strong>
    </Link>)}
  </section>;
}

interface Props {
  person: StorySpeaker;
  people: StoryPeople;
  links: Connection[];
  speakers: Map<string, StorySpeaker>;
  compact: boolean;
}

interface Pair { a: StorySpeaker; b: StorySpeaker; count: number }
function Evidence({ people, pair: { a, b, count }, close }: { people: StoryPeople; pair: Pair; close: () => void }) {
  const t = useSiteText(STORY_TEXT);
  const evidence = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const saved = currentVisit()?.pair;
    const list = evidence.current;
    const body = list?.parentElement;
    if (!list || !body || !saved || a.id !== saved.a || b.id !== saved.b) return;
    const restore = () => {
      if (list.querySelector('[aria-busy="true"]')) return;
      observer.disconnect();
      body.scrollTop = saved.scroll;
      // Other chapters may have arrived after the reader picked a link.
      // Keep that episode in view even if the earlier rows grew in the meantime.
      const episode = [...list.querySelectorAll('a')].find(link => link.getAttribute('href') === saved.episode);
      if (!episode) return;
      const row = episode.getBoundingClientRect();
      const bounds = body.getBoundingClientRect();
      if (row.top < bounds.top) body.scrollTop += row.top - bounds.top;
      else if (row.bottom > bounds.bottom) body.scrollTop += row.bottom - bounds.bottom;
    };
    const observer = new MutationObserver(restore);
    observer.observe(list, { childList: true, subtree: true, attributeFilter: ['aria-busy'] });
    restore();
    return () => observer.disconnect();
  }, [a, b]);
  const shared = people.chapters[a.id].filter(chapter => people.chapters[b.id].includes(chapter));
  return <ImportDialog className={styles.exchangeDialog} title={a.name + ' × ' + b.name} onClose={close}>
    <div className={styles.pair}><Portrait speaker={a} /><strong>{t('people.exchanges', { count })}</strong>
      <Portrait speaker={b} /></div>
    <div ref={evidence} aria-label={t('people.episodes')} role="region">
      {shared.map(chapter => <ChapterEvidence key={chapter} chapter={chapter} a={a.id} b={b.id} redirects={people.redirects} />)}
    </div>
  </ImportDialog>;
}

function Dossier({ person, people, links, inspect, compact }: Omit<Props, 'speakers'> & { inspect: (pair: Pair) => void }) {
  const t = useSiteText(STORY_TEXT);
  const [saved] = useState(() => {
    const previous = currentVisit()?.person;
    return previous?.id === person.id ? previous : undefined;
  });
  const [section, setSection] = useState(saved?.section ?? 'contacts');
  const [expandedName, selectName] = useState(() => {
    if (saved?.expandedName !== undefined) return saved.expandedName;
    // A short final row can preview its links without burying any other names.
    const last = person.names?.at(-1);
    return last && last.uses.length <= 3 ? last.name : null;
  });
  const [query, filter] = useState(saved?.query ?? '');
  const [portraits, narrow] = useState(saved?.portraits ?? false);
  const [open, expand] = useState(saved?.open ?? false);
  const detail = useRef<HTMLDivElement>(null);
  useStoryDeparture(visit => {
    visit.person = { id: person.id, section, expandedName, query, portraits, open, scroll: detail.current?.scrollTop ?? 0 };
  });
  useClientLayoutEffect(() => {
    if (detail.current && saved) detail.current.scrollTop = saved.scroll;
  }, [saved]);
  const toggle = useRef<HTMLButtonElement>(null);
  const entries = people.journeys[person.id];
  const operator = person.id.startsWith('char_');
  const rarity = operator && person.icon ? rarityFromIconPath(person.icon) : null;
  const [attempt, retry] = useState(0);
  const archive = useNpcArchive(!operator, attempt);
  const npc = npcBySpeaker(archive, person.id);
  const portraitArt = person.icon && people.portraitArt?.[person.icon];
  // Wait for the archive before falling back to a portrait's source. A
  // spoiler-gated NPC stays hidden until the dialog reveals it.
  const sprite = !operator && archive && !npc?.artSpoiler
    ? npc ? npcArtUrl(archive, npc) : sceneImage(archive.artRevision, portraitArt, true)
    : undefined;
  const speaker = npc && !person.icon ? { ...person, icon: npc.icon } : person;
  const matches = useMemo(() => sharedAppearances(people, person.id), [people, person.id]);
  const [sharing, share] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const close = useCallback(() => setPreviewing(false), []);
  const preview = (operator ? rarity : speaker.icon) ? () => setPreviewing(true) : undefined;
  const needle = cleanName(query);
  const show = !compact || open;
  const contacts = !show ? [] : links.filter(({ speaker }) => (!portraits || speaker.icon) && (!needle || matchesName(speaker, needle)
    || entries.some(entry => cleanName(entry.title + ' ' + (entry.recordTitle || '')).includes(needle)
      && people.chapters[speaker.id].includes(entry.chapter))));
  const tabs = ['contacts', 'journey', 'names', 'bio'] as const;
  return <>
  <aside className={styles.panel} data-open={open} aria-label={t('people.profileTabs', { name: person.name })}
    onKeyDown={event => {
      if (!event.defaultPrevented && event.key === 'Escape' && open) {
        expand(false);
        toggle.current?.focus({ preventScroll: true });
      }
    }}>
    <PeopleProfile key={speaker.id} person={speaker} sprite={sprite} entries={entries} expanded={open} preview={preview} />
    <button ref={toggle} className={'btn-bare ' + styles.expand} type="button" aria-expanded={open} onClick={() => expand(!open)}
      aria-label={t(open ? 'people.collapse' : person.names ? 'people.expandNames' : 'people.expand')}>
      <span>{t(open ? 'people.collapse' : 'people.contacts')}{!open && person.names && <><br />{t('people.andNames')}</>}</span>
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m4 13 6-6 6 6" /></svg>
    </button>
    {show && <>
    <div className={styles.tabs} role="group" aria-label={t('people.profileTabs', { name: person.name })}>
      {tabs.map(item => item === 'names' && !person.names ? null : item === 'bio' && !(person.profile || rarity || npc?.profile) ? null :
        <button className="btn-bare" type="button" key={item} aria-pressed={section === item} onClick={() => setSection(item)}>
          {t(`people.${item}`)}
        </button>)}
      {!operator && !npc?.profile && preview && <button className="btn-bare" type="button" aria-haspopup="dialog"
        onClick={event => { event.currentTarget.focus({ preventScroll: true }); preview(); }}>{t('npc.art')}</button>}
    </div>
    <div ref={detail} className={styles.detail} key={section}>
      {section === 'names' ? <PeopleNames person={person} entries={entries} expanded={expandedName} select={selectName} /> :
        section === 'bio' ? <PeopleBio person={person} preview={preview} npcProfile={npc?.profile} /> : section === 'journey' ? <PeopleJourney person={person} entries={entries} /> :
        <section className={styles.contacts} aria-label={t('people.contacts')}>
          {matches.length > 0 && <button type="button" className={'btn-bare ' + styles.shared}
            data-shared-appearances="" aria-haspopup="dialog"
            onClick={event => { event.currentTarget.focus({ preventScroll: true }); share(true); }}>
            {t('people.shared')} <span>{t('people.spoilers')}</span>
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
              <path d="m7 4 6 6-6 6" />
            </svg>
          </button>}
          {!links.length && <p role="status">{t('people.noPairs')}</p>}
          {links.length > 6 && <div className={styles.filter}>
            <SearchInput value={query} label={t('people.filter')} placeholder={t('people.filter')} onChange={filter} />
            <button type="button" className="btn-bare" aria-label={t('people.portraits')} title={t('people.portraits')}
              aria-pressed={portraits} onClick={() => narrow(!portraits)}>
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" strokeWidth="1.7" stroke="currentColor" fill="none">
                <path d="M4 21a7 7 0 0 1 14 0M6 7a5 5 0 1 0 10 0A5 5 0 1 0 6 7M17 14l2 2 4-6" />
              </svg>
            </button>
          </div>}
          {!contacts.length && !!links.length && <p role="status">{t('people.none')}</p>}
          {contacts.map(({ speaker, count }) => {
            const context = isChapterSpeaker(speaker) && people.journeys[speaker.id]?.[0]?.title;
            const name = context ? speaker.name + ' · ' + context : speaker.name;
            return <div key={speaker.id}>
              <Link shallow scroll={false} prefetch={false} href={personUrl(speaker.id)}
                title={name} aria-label={t('chapter.person', { name })}
                onClick={event => { if (event.detail === 0) document.getElementById('people-network')?.focus({ preventScroll: true }); }}>
                <Portrait speaker={speaker} />
                <span>{speaker.name}{context && <small>{context}</small>}</span>
              </Link>
              <button type="button" className="btn-bare" title={t('people.inspect', { name, count })}
                aria-label={t('people.inspect', { name, count })} aria-haspopup="dialog"
                onClick={event => { event.currentTarget.focus({ preventScroll: true }); inspect({ a: person, b: speaker, count }); }}>
                <span>{count}</span>
              </button>
            </div>;
          })}
        </section>}
    </div>
    </>}
  </aside>
  {sharing && <SharedAppearances groups={matches} close={() => share(false)} />}
  {previewing && rarity && person.icon && <StoryOperatorPreview
    item={{ name: person.name, icon: person.icon, rarity }} onClose={close} />}
  {previewing && !operator && speaker.icon && <NpcArtDialog fromPeople archive={archive} onClose={close}
    retryArchive={() => retry(n => n + 1)}
    npc={npc ?? { id: person.id, name: person.name, icon: speaker.icon, art: portraitArt ? [portraitArt] : [], lines: person.lines, journeys: entries }} />}
  </>;
}

export default function PeopleConnections(props: Props) {
  const [pair, setPair] = useState<Pair | undefined>(() => {
    const previous = currentVisit()?.pair;
    if (!previous) return;
    const a = props.speakers.get(previous.a), b = props.speakers.get(previous.b);
    if (a && b) return { a, b, count: previous.count };
  });
  useStoryDeparture((visit, episode) => {
    visit.pair = pair && { a: pair.a.id, b: pair.b.id, count: pair.count, episode,
      scroll: document.querySelector('.' + styles.exchangeDialog + ' .account-dialog-body')?.scrollTop ?? 0 };
  });
  const trigger = useRef<Element | null>(null);
  const inspect = (next: Pair) => {
    trigger.current = document.activeElement;
    setPair(next);
  };
  useEffect(() => {
    if (pair || !trigger.current) return;
    // ImportDialog normally restores focus. A resize can remove the
    // count or collapse the contacts list while the evidence is open.
    const previous = trigger.current;
    trigger.current = null;
    if (!previous.isConnected || !previous.getClientRects().length || getComputedStyle(previous).visibility === 'hidden') {
      const key = previous.getAttribute('data-pair');
      const replacement = key && document.querySelector<HTMLButtonElement>('[data-pair="' + CSS.escape(key) + '"]');
      const target = replacement && replacement.getClientRects().length && getComputedStyle(replacement).visibility !== 'hidden'
        ? replacement : document.getElementById('people-network');
      target?.focus({ preventScroll: true });
    }
  }, [pair]);
  return <div className={styles.spread}>
    <PeopleField {...props} inspect={inspect} />
    <Dossier key={props.person.id} {...props} inspect={inspect} />
    {pair && <Evidence people={props.people} pair={pair} close={() => setPair(undefined)} />}
  </div>;
}
