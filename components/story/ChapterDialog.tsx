import { useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import ImportDialog from '@/components/account/ImportDialog';
import ListThumbnail from '@/components/content/ListThumbnail';
import { ContentImg } from '@/components/content/ContentImage';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { chapterRows, nativeOnlyChapter, readerLink, type Section } from '@/lib/story/storyChapters';
import { nativeReaderUrl, useStoryStats, type StorySpeaker } from '@/lib/story/nativeStory';
import { castPortraits } from '@/lib/story/storyConnections';
import { resumeStory, useReaderBookmarks } from '@/lib/story/readerBookmarks';
import type { StoryLink } from '@/lib/story/storyMap';
import { chapterProgress, readStoryProgress, setStoryPart, useStoryProgress, writeStoryProgress } from '@/lib/story/storyProgress';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { useStoryWords } from './useStoryWords';

import { currentVisit, useStoryDeparture } from '@/lib/story/storyTrail';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { EpisodeArt } from './EpisodeArt';
import StoryReadIcon from './StoryReadIcon';
import styles from './ChapterDialog.module.css';

function Cast({ people, redirects }: { people: StorySpeaker[]; redirects?: Record<string, string> }) {
  const { t } = useStoryWords();
  const withArt = castPortraits(people, redirects);
  if (!withArt.length) return null;
  return <span className="story-episode-cast">
    {withArt.map(speaker => <Link prefetch={false} key={speaker.id} title={speaker.name}
      href={`/story/people?person=${encodeURIComponent(speaker.id)}`} aria-label={t('chapter.person', { name: speaker.name })}>
      <ListThumbnail src={speaker.icon!} width={30} height={30} initial={false} />
    </Link>)}
  </span>;
}

/** Each episode keeps its original chapter ID and index across both readers.
 * The matching episode metadata is loaded only for the open chapter. */
export default function ChapterDialog({ link, image, sections, onClose, onMark }: {
  link: StoryLink & { url: string; story: string };
  image: { src: string; ratio: number } | null;
  sections: Section[];
  onClose: () => void;
  onMark?: () => void;
}) {
  const progress = useStoryProgress();
  const officialNames = useOfficialRecordNames();
  const officialStories = useOfficialStoryTitles();
  const title = officialStories.group(link.story);
  const words = useStoryWords();
  const { t } = words;
  const { status, next: firstUnread } = chapterProgress(progress, link.story, sections);
  const [note, setNote] = useState('');
  const [justMarked, setJustMarked] = useState<number[]>([]);
  const stats = useStoryStats(link.story);
  const top = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  useStoryDeparture(visit => {
    const body = top.current?.parentElement;
    if (!body || !stats) return;
    const expanded = Array.from(body.querySelectorAll('details')).flatMap((item, i) => item.open ? [i] : []);
    visit.chapter = { id: link.story, scroll: body.scrollTop, expanded, page: window.scrollY };
  });
  useClientLayoutEffect(() => {
    const body = top.current?.parentElement;
    const saved = currentVisit()?.chapter;
    if (restored.current || !body || !stats || saved?.id !== link.story) return;
    restored.current = true;
    body.querySelectorAll('details').forEach((item, i) => { item.open = saved.expanded.includes(i); });
    body.scrollTop = saved.scroll;
    if (saved.page) window.scrollTo({ top: saved.page, behavior: 'instant' });
  }, [stats, link.story]);
  const episodes = new Map(stats?.sections.map(episode => [episode.index, episode]));
  const nativeOnly = nativeOnlyChapter(link.url);
  const backdrop = stats?.sections.find(episode => episode.art)?.art;
  const isRead = (index: number) => !!progress[link.story]?.includes(index);
  const done = sections.filter(([index]) => isRead(index)).length;
  const complete = done === sections.length;
  const bookmarks = useReaderBookmarks();
  const saved = resumeStory(bookmarks, link.story, sections.map(([index]) => index).filter(index => episodes.has(index)), progress[link.story]);
  const next = saved?.[1] ?? firstUnread;
  const started = !done && !!saved;
  const action = complete ? 'chapter.readAgain' : done || started ? 'chapter.continue' : 'chapter.start';
  const rows = chapterRows(sections);
  const stages = rows.filter(row => row.before !== undefined || row.after !== undefined).length;
  const parts = new Map(sections.map(part => [part[0], part]));

  function mark(index?: number, forceRead = false) {
    onMark?.();
    try {
      let latest = readStoryProgress(window.localStorage);
      const previous = latest[link.story] ?? [];
      if (index !== undefined) {
        const read = forceRead || !previous.includes(index);
        latest = setStoryPart(latest, link.story, index, read);
        setJustMarked(read && !previous.includes(index) ? [index] : []);
      } else {
        const unread = sections.map(([id]) => id).filter(id => !previous.includes(id));
        latest = { ...latest };
        if (unread.length) latest[link.story] = [...previous, ...unread];
        else delete latest[link.story];
        setJustMarked(unread);
      }
      writeStoryProgress(latest);
      setNote('');
    } catch { setNote(t('chapter.saveFailed')); }
  }

  function external(index: number) {
    return {
      href: readerLink(link.url, index), target: '_blank', rel: 'noopener noreferrer',
      onClick: () => mark(index, true),
      onAuxClick: (event: React.MouseEvent) => { if (event.button === 1) mark(index, true); },
    };
  }

  function episode(index: number, name: string, code: string, lang?: string) {
    const entry = episodes.get(index);
    const kind = parts.get(index)![3];
    const label = code ? `${code} ${name}` : name;
    const partLabel = kind === 'before' ? t('chapter.beforeLabel', { label }) : kind === 'after' ? t('chapter.afterLabel', { label }) : label;
    const read = isRead(index);
    const markLabel = t('chapter.mark', { label: partLabel, state: t(read ? 'chapter.markUnread' : 'chapter.markRead') });
    const local = nativeOnly || !!entry;
    const url = local ? { href: nativeReaderUrl(link.story, index) } : external(index);
    return <article className="story-chapter-part" key={index} data-read={read} data-next={!complete && index === next} data-art={!!entry?.art}>
      {entry?.art && <EpisodeArt src={entry.art} className="story-episode-art" />}
      <button type="button" className="btn-bare story-read-check" aria-label={markLabel} title={markLabel}
        aria-pressed={read} data-just-marked={justMarked.includes(index) ? (justMarked.length > 1 ? 'all' : 'one') : undefined}
        onClick={() => mark(index)}>
        <span aria-hidden="true"><StoryReadIcon read={read} /></span>
      </button>
      <div className="story-episode-content">
        <div className="story-episode-sub">
          {code && <strong>{code}</strong>}
          {t(kind === 'before' ? 'chapter.beforeFull' : kind === 'after' ? 'chapter.afterFull' : kind === 'intro' ? 'chapter.intro' : 'chapter.interlude')}
          {saved?.[1] === index && <strong>{t('chapter.savedLine', { line: saved[2] + 1 })}</strong>}
        </div>
        <Link prefetch={false} className="story-chapter-name" lang={lang || 'en'} {...url}
          aria-label={local ? partLabel : t('chapter.opens', { label: partLabel })}>{name}{!local && <span aria-hidden="true"> ↗</span>}</Link>
        {entry?.summary && <details className={styles.synopsis}><summary>{t('chapter.synopsis')}</summary><p lang="en">{entry.summary}</p></details>}
        {entry && <div className="story-episode-foot">
          <Cast people={entry.cast} redirects={stats?.redirects} />
          {!nativeOnly && <a className="story-episode-external" {...external(index)} aria-label={t('chapter.external', { label: partLabel })}>{t('chapter.timo')} ↗</a>}
          {!!entry.minutes && <span>{t('chapter.minutes', { count: entry.minutes })}</span>}
        </div>}
      </div>
    </article>;
  }
  return (
    <ImportDialog title={title ?? officialNames.eventName(link.title)} titleLang={title ? officialStories.lang : undefined} className={`story-chapter-dialog ${styles.dialog}`} onClose={onClose}>
      {backdrop && <EpisodeArt src={backdrop} className="story-chapter-backdrop" />}
      <div ref={top} data-story-chapter={link.story} className="story-chapter-top" aria-busy={stats === undefined}>
        {image && <ContentImg className="story-chapter-art" src={image.src} alt="" style={{ aspectRatio: String(image.ratio) }} />}
        <div className="story-chapter-head">
          <div className="story-episode-sub">
            <span>{stages ? t('chapter.stages', { count: stages }) : ''}{t('chapter.parts', { count: sections.length })}</span>
            {stats?.minutes && episodes.size === sections.length ? <span>{t('chapter.minutes', { count: stats.minutes })}</span> : null}
            <span role="status">{started ? t('chapter.started') : words.progress(status)}</span>
            {saved && <span>{[episodes.get(next)?.code, t('chapter.savedLine', { line: saved[2] + 1 })].filter(Boolean).join(' · ')}</span>}
          </div>
          <div className={styles.meter} aria-hidden="true"><span style={{ width: (done * 100 / sections.length) + '%' }} /></div>
          <div className="story-chapter-actions" inert={stats === undefined}>
            <Link prefetch={false} className="story-continue" {...(nativeOnly || episodes.has(next) ? { href: nativeReaderUrl(link.story, next) } : external(next))}>
              {t(action)} <span aria-hidden="true">{nativeOnly || episodes.has(next) ? '→' : '↗'}</span>
            </Link>
            {!nativeOnly && episodes.has(next) && <a className="story-episode-external" {...external(next)} aria-label={t('page.reader')}>{t('chapter.timo')} ↗</a>}
          </div>
        </div>
      </div>
      <div className="story-chapter-total">
        <h3><span>{t('chapter.episodes')}</span></h3>
        <span>{t('chapter.count', { done, total: sections.length })}</span>
        <button type="button" className="btn-bare" onClick={() => mark()}>{t(complete ? 'chapter.reset' : 'chapter.whole')}</button>
      </div>
      {note && <p className="hint" role="status">{note}</p>}
      <ol className="story-chapter-rows" aria-busy={stats === undefined} inert={stats === undefined}>
        {rows.map((row, rowIndex) => {
          const indices = [row.read, row.before, row.after].filter((index): index is number => index !== undefined);
          const part = parts.get(indices[0])!;
          const official = officialStories.section(link.story, part[1], part[2]);
          return (
            <li key={indices[0]} className={`story-chapter-row${indices.every(isRead) ? ' is-read' : ''}`}
              data-just-marked={indices.some(index => justMarked.includes(index)) || undefined} style={{ '--row-i': rowIndex } as CSSProperties}>
              {indices.map(index => episode(index, official ?? row.name, row.code, official ? officialStories.lang : undefined))}
            </li>
          );
        })}
      </ol>
    </ImportDialog>
  );
}
