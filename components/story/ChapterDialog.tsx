import { useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import ImportDialog from '@/components/account/ImportDialog';
import ListThumbnail from '@/components/content/ListThumbnail';
import { ContentImg } from '@/components/content/ContentImage';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { chapterRows, nativeOnlyChapter, readerLink, type Section } from '@/lib/story/storyChapters';
import { shelfPart } from '@/lib/story/storyShelf';
import { externalStoryDestination } from '@/lib/story/storyExternal';
import { canonicalStoryPart, distinctStorySections, isStoryPartRead, storyAliases } from '@/lib/story/storyAliases';
import { chapterBattles } from '@/lib/story/storyBattle';
import { storyStageModeUrl } from '@/lib/story/storyStageLinks';
import { loreRoutes, loreTheme, tutorialTheme } from '@/lib/story/storyLore';
import { nativeReaderUrl, useStoryStats, type StorySpeaker } from '@/lib/story/nativeStory';
import { castPortraits } from '@/lib/story/storyConnections';
import { resumeStory, useReaderBookmarks } from '@/lib/story/readerBookmarks';
import { savedLineNumber } from '@/lib/story/storyRowAddress';
import type { StoryLink } from '@/lib/story/storyMap';
import type { StoryCategory } from '@/lib/story/storyLibrary';
import { chapterProgress, readStoryProgress, setStoryPart, useStoryProgress, writeStoryProgress } from '@/lib/story/storyProgress';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { storyTextUrl } from '@/lib/story/companionText';
import { useStoryLanguagePreference } from '@/lib/story/useStoryLanguagePreference';
import StoryLanguageSelect from './StoryLanguageSelect';
import { StorySynopsis } from './StorySynopsis';
import { useStoryWords } from './useStoryWords';

import { currentVisit, useStoryDeparture } from '@/lib/story/storyTrail';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { EpisodeArt } from './EpisodeArt';
import { ChapterMarks } from './StoryLibraryTools';
import { StoryBattle } from './StoryBattle';
import { StoryRelatedLinks } from './StoryRelatedLinks';
import { StoryStageLinks } from './StoryStageLinks';
import StoryReadIcon from './StoryReadIcon';
import { filmPart, filmSuccessor } from '@/lib/story/storyFilms';
import styles from './ChapterDialog.module.css';

const StoryLore = dynamic(() => import('./StoryLore'), { ssr:false });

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
export default function ChapterDialog({ link, category, image, sections, search = '', onClose, onMark }: {
  link: StoryLink & { url: string; story: string };
  category?: StoryCategory;
  image: { src: string; ratio: number } | null;
  sections: Section[];
  search?: string;
  onClose: () => void;
  onMark?: () => void;
}) {
  const progress = useStoryProgress();
  const officialNames = useOfficialRecordNames();
  const officialStories = useOfficialStoryTitles();
  const { language } = useStoryLanguagePreference();
  const title = officialStories.group(link.story);
  const fallbackTitle = officialStories.explicitLanguage ? link.title : officialNames.eventName(link.title);
  const result = search && ![link.story, link.title, title].some(value => value?.toLowerCase().includes(search.trim().toLowerCase()))
    ? shelfPart(link.story, sections, search, officialStories.section, officialStories.lang) : undefined;
  const words = useStoryWords();
  const { t } = words;
  const { status, next: firstUnread } = chapterProgress(progress, link.story, sections);
  const [note, setNote] = useState('');
  const [lore, setLore] = useState<boolean | string>(false);
  const tutorial = tutorialTheme(link.story);
  const theme = loreTheme(link.story) ?? tutorial;
  const routes = loreRoutes(link.story, officialStories.lang);
  const modeStages = storyStageModeUrl(link.story);
  const [justMarked, setJustMarked] = useState<number[]>([]);
  const stats = useStoryStats(link.story);
  // Only a completed lookup can tell us whether the primary links are local.
  // Keep the labels in place without exposing temporary external destinations.
  const pending = stats === undefined;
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
    if (restored.current || !body || pending) return;
    if (saved?.id !== link.story) {
      // Keep the page beneath the dialog in place and preserve a returning
      // reader's exact position before considering a new search match.
      const match = body.querySelector<HTMLElement>('[data-story-match]');
      if (match) {
        restored.current = true;
        body.scrollTop += match.getBoundingClientRect().top - body.getBoundingClientRect().top -
          Math.max(0, (body.clientHeight - match.offsetHeight) / 2);
      }
      return;
    }
    restored.current = true;
    body.querySelectorAll('details').forEach((item, i) => { item.open = saved.expanded.includes(i); });
    body.scrollTop = saved.scroll;
    if (saved.page) window.scrollTo({ top: saved.page, behavior: 'instant' });
  }, [pending, link.story, result?.index, result?.battle, result?.stage, result?.route]);
  const visible = stats && distinctStorySections(link.story, stats.sections);
  const episodes = new Map(visible?.map(episode => [episode.index, episode]));
  const minutes = stats && visible && visible.length !== stats.sections.length
    ? visible.reduce((sum, episode) => sum + episode.minutes, 0) : stats?.minutes;
  const nativeOnly = nativeOnlyChapter(link.url);
  const backdrop = stats?.sections.find(episode => episode.art)?.art;
  const isRead = (index: number) => isStoryPartRead(link.story, index, progress[link.story]);
  const done = sections.filter(([index]) => isRead(index)).length;
  const complete = done === sections.length;
  const bookmarks = useReaderBookmarks();
  const saved = resumeStory(bookmarks, link.story, sections.map(([index]) => index).filter(index => episodes.has(index)), progress[link.story]);
  const next = saved?.[1] ?? firstUnread;
  const started = !done && !!saved;
  const action = complete ? 'chapter.readAgain' : done || started ? 'chapter.continue' : 'chapter.start';
  const rows = chapterRows(sections);
  const battles = chapterBattles(link.story, sections);
  const stages = rows.filter(row => row.before !== undefined || row.after !== undefined).length;
  const parts = new Map(sections.map(part => [part[0], part]));
  const opening = stats && filmSuccessor(link.story, stats.sections);
  const isFilm = (index:number) => !!opening && index === filmPart.index && parts.get(index)?.[1] === filmPart.code && parts.get(index)?.[3] === 'before';
  const nextLocal = nativeOnly || episodes.has(next) || isFilm(next);
  const nextExternal = !nextLocal && externalStoryDestination(link.story, parts.get(next));

  function mark(index?: number, forceRead = false) {
    onMark?.();
    try {
      let latest = readStoryProgress(window.localStorage);
      const previous = latest[link.story] ?? [];
      if (index !== undefined) {
        const wasRead = isStoryPartRead(link.story, index, previous);
        const read = forceRead || !wasRead;
        latest = setStoryPart(latest, link.story, index, read);
        setJustMarked(read && !wasRead ? [index] : []);
      } else {
        const unread = sections.map(([id]) => id).filter(id => !isStoryPartRead(link.story, id, previous));
        latest = { ...latest };
        if (unread.length) latest[link.story] = [...previous, ...unread];
        else {
          const keep = previous.filter(index => !parts.has(canonicalStoryPart(link.story, index)));
          if (keep.length) latest[link.story] = keep;
          else delete latest[link.story];
        }
        setJustMarked(unread);
      }
      writeStoryProgress(latest);
      setNote('');
    } catch { setNote(t('chapter.saveFailed')); }
  }

  function external(index: number) {
    const destination = externalStoryDestination(link.story, parts.get(index));
    return {
      href: destination?.href ?? readerLink(link.url, index), target: '_blank', rel: 'noopener noreferrer',
      onClick: () => mark(index, true),
      onAuxClick: (event: React.MouseEvent) => { if (event.button === 1) mark(index, true); },
    };
  }

  function episode(index: number, name: string, code: string, lang?: string) {
    const entry = episodes.get(index);
    const kind = parts.get(index)![3];
    const english = language !== 'en' && stats && entry &&
      !storyTextUrl(stats.revision, link.story, index, entry.path, language);
    const kindLabel = kind === 'before' ? t('chapter.beforeFull') : kind === 'after' ? t('chapter.afterFull')
      : kind === 'intro' ? t(entry ? 'chapter.intro' : 'chapter.openingVideo')
        : category === 'sandbox' || category === 'module' ? undefined : t('chapter.interlude');
    const resumed = saved?.[1] === index;
    const film = isFilm(index);
    // Timo shows JT8-1's fire sequence between these two parts. The game
    // level contains PLAY_OPERA cues, with no text or known media here.
    const cutscene = link.story === 'main_8' && index === 33 && code === 'JT8-1' && kind === 'before' &&
      parts.get(34)?.[1] === code && parts.get(34)?.[3] === 'after';
    const label = code ? `${code} ${name}` : name;
    const alternate = storyAliases(link.story).find(([, target, old]) => target === index && old !== name);
    const localAlternate = alternate && officialStories.section(link.story, alternate[2], alternate[2], alternate[0]);
    const partLabel = kind === 'before' ? t('chapter.beforeLabel', { label }) : kind === 'after' ? t('chapter.afterLabel', { label }) : label;
    const read = isRead(index);
    const markLabel = t('chapter.mark', { label: partLabel, state: t(read ? 'chapter.markUnread' : 'chapter.markRead') });
    const local = nativeOnly || !!entry || film;
    const teaser = !local && externalStoryDestination(link.story, parts.get(index))?.teaser;
    return <article className="story-chapter-part" key={index} data-read={read} data-next={!complete && index === next} data-art={!!entry?.art}
      data-story-match={result?.index === index || undefined}>
      {entry?.art && <EpisodeArt src={entry.art} className="story-episode-art" />}
      <button type="button" className="btn-bare story-read-check" aria-label={markLabel} title={markLabel}
        aria-pressed={read} data-just-marked={justMarked.includes(index) ? (justMarked.length > 1 ? 'all' : 'one') : undefined}
        onClick={() => mark(index)}>
        <span aria-hidden="true"><StoryReadIcon read={read} /></span>
      </button>
      <div className="story-episode-content">
        {/* The header reserves the top of the artwork even on untagged parts. */}
        <div className="story-episode-sub">
          {code && <strong>{code}</strong>}
          {kindLabel}
          {english && <strong lang="en">{t('reader.en')}</strong>}
          {alternate && localAlternate !== name &&
            <span lang={localAlternate ? officialStories.lang : 'en'}>{localAlternate || alternate[2]}</span>}
          {film && <Link prefetch={false} className="ghost btn-sm" data-story-film={filmPart.film}
            href={nativeReaderUrl(link.story, index)}>{t('reader.video.open')}</Link>}
          {resumed && <strong>{t('chapter.savedLine', { line:savedLineNumber(...saved) })}</strong>}
        </div>
        {pending ? <span className="story-chapter-name" lang={lang || 'en'}>{name}</span> :
          <Link prefetch={false} className="story-chapter-name" lang={lang || 'en'}
            {...(local ? { href: nativeReaderUrl(link.story, index) } : external(index))}
            aria-label={local ? partLabel : t(teaser ? 'chapter.teaser' : 'chapter.opens', { label:partLabel })}>{name}{!local && <span aria-hidden="true"> ↗</span>}</Link>}
        {entry && stats && <StorySynopsis id={link.story} index={index} revision={stats.revision}
          path={entry.path} summary={entry.summary} language={language} />}
        {pending && <div className="story-episode-foot" aria-hidden="true"><span className={styles.controlSpace} /></div>}
        {entry && <div className="story-episode-foot">
          <Cast people={entry.cast} redirects={stats?.redirects} />
          {!nativeOnly && <a className="story-episode-external" {...external(index)} aria-label={t('chapter.external', { label: partLabel })}>{t('chapter.timo')} ↗</a>}
          {!!entry.minutes && <span>{t('chapter.minutes', { count: entry.minutes })}</span>}
        </div>}
        {battles.get(index)?.map(stage =>
          <StoryBattle key={stage.id} stage={stage} match={stage.id === result?.battle}
            title={officialStories.section(link.story, stage.code, stage.title, stage.id)} lang={officialStories.lang} />)}
        {cutscene && <a href="https://arknights.timo.beer/main/chapter-8/jt8-1-battle" className={styles.battle}
          target="_blank" rel="noopener noreferrer" data-story-cutscene={code}
          aria-label={t('chapter.external', { label:code + ' · ' + t('reader.trigger.video') })}>
          <strong>{t('reader.trigger.video')}</strong>
          <span>{t('chapter.timo')}</span>
          <span aria-hidden="true">↗</span>
        </a>}
        {routes.filter(route => route.after === index).map(route =>
          <button key={route.id} type="button" className={'btn-bare ' + styles.battle} aria-haspopup="dialog"
            data-story-route={route.id} data-story-match={route.id === result?.route || undefined}
            onClick={event => {
              event.currentTarget.focus({ preventScroll:true });
              setLore(route.id);
            }}>
            <strong>{t('lore.dialogue')}</strong>
            <span lang={route.local ? officialStories.lang : 'en'}>{route.local ?? route.title}</span>
            <span aria-hidden="true">›</span>
          </button>)}
      </div>
    </article>;
  }
  return (
    <ImportDialog title={title ?? fallbackTitle} titleLang={title ? officialStories.lang : officialStories.explicitLanguage ? 'en' : undefined}
      actions={stats !== null && <StoryLanguageSelect surface="chapter" />} className={`story-chapter-dialog ${styles.dialog}`} onClose={onClose}>
      {backdrop && <EpisodeArt src={backdrop} className="story-chapter-backdrop" />}
      {theme && lore && <ImportDialog className={styles.transcript} title={title || link.title}
        titleLang={title ? officialStories.lang : 'en'} onClose={() => setLore(false)}>
        <StoryLore theme={theme} route={typeof lore === 'string' ? lore : undefined} />
      </ImportDialog>}
      <div ref={top} data-story-chapter={link.story} className="story-chapter-top" aria-busy={pending}>
        {image && <ContentImg className="story-chapter-art" src={image.src} alt="" style={{ aspectRatio: String(image.ratio) }} />}
        <div className="story-chapter-head">
          <div className="story-episode-sub">
            {category === 'sandbox' && <span>{t('category.sandbox')}</span>}
            <span>{stages ? t('chapter.stages', { count: stages }) : ''}{t('chapter.parts', { count: sections.length })}</span>
            {/* Let the localized duration wrap before the reader controls become active. */}
            {pending && <span className={styles.reserve} aria-hidden="true">{t('chapter.minutes', { count: '00' })}</span>}
            {minutes && episodes.size === sections.length ? <span>{t('chapter.minutes', { count: minutes })}</span> : null}
            <span role="status">{started ? t('chapter.started') : words.progress(status)}</span>
            {saved && <span>{[episodes.get(next)?.code, t('chapter.savedLine', { line:savedLineNumber(...saved) })].filter(Boolean).join(' · ')}</span>}
          </div>
          <div className={styles.meter} aria-hidden="true"><span style={{ width: (done * 100 / sections.length) + '%' }} /></div>
          <div className={styles.actions}>
            <div className="story-chapter-actions" inert={pending}>
              {pending ? <span className="story-continue">{t(action)} <span className={styles.reserve} aria-hidden="true">→</span></span> :
                <Link prefetch={false} className="story-continue" {...(nextLocal ? { href: nativeReaderUrl(link.story, next) } : external(next))}
                  aria-label={nextExternal ? t(nextExternal.teaser ? 'chapter.teaser' : 'chapter.opens', { label:t(action) }) : undefined}>
                  {t(action)} <span aria-hidden="true">{nextLocal ? '→' : '↗'}</span>
                </Link>}
              {!nativeOnly && episodes.has(next) && <a className="story-episode-external" {...external(next)} aria-label={t('page.reader')}>{t('chapter.timo')} ↗</a>}
            </div>
            <ChapterMarks id={link.story} />
            <StoryRelatedLinks id={link.story} sections={sections.filter(([index]) => episodes.has(index))} />
            {theme && <button className="ghost btn-sm" type="button" data-story-lore={theme}
              aria-haspopup="dialog" onClick={event => {
                event.currentTarget.focus({ preventScroll:true });
                setLore(true);
              }}>{t(tutorial ? 'lore.guide' : 'lore.open')}</button>}
            {modeStages && <Link className="ghost btn-sm" data-story-stage-mode={link.story} prefetch={false}
              href={modeStages}>{t('chapter.stagePages')}</Link>}
          </div>
        </div>
      </div>
      <StoryStageLinks chapter={link.story} match={result?.stage} />
      <div className="story-chapter-total">
        <h3><span>{t('chapter.episodes')}</span></h3>
        <span>{t('chapter.count', { done, total: sections.length })}</span>
        <button type="button" className="btn-bare" onClick={() => mark()}>{t(complete ? 'chapter.reset' : 'chapter.whole')}</button>
      </div>
      {note && <p className="hint" role="status">{note}</p>}
      <ol className="story-chapter-rows" aria-busy={pending} inert={pending}>
        {rows.map((row, rowIndex) => {
          const indices = [row.read, row.before, row.after].filter((index): index is number => index !== undefined);
          return (
            <li key={indices[0]} className={`story-chapter-row${indices.every(isRead) ? ' is-read' : ''}`}
              data-just-marked={indices.some(index => justMarked.includes(index)) || undefined} style={{ '--row-i': rowIndex } as CSSProperties}>
              {indices.map(index => {
                const part = parts.get(index)!;
                const official = officialStories.section(link.story, part[1], part[2], index);
                return episode(index, official || row.name.trim() || row.code || t('chapter.partNumber', { number: rowIndex + 1 }),
                  row.code, official ? officialStories.lang : undefined);
              })}
            </li>
          );
        })}
      </ol>
    </ImportDialog>
  );
}
