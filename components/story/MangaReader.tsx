import { useCallback, useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import StyledSelect from '@/components/ui/StyledSelect';
import { focusReaderPicker, Tool, ReaderExit, ReaderGlyph, ReaderModes, useReaderFocus } from './StoryReaderTools';
import tools from './StoryReaderTools.module.css';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { useSiteText } from '@/lib/i18n/useSiteText';
import {
  mangaChapterRead, mangaDirection, mangaId, mangaProgressKey, mangaRange, mangaReaderUrl,
  resolveMangaChapter, saveMangaBookmark, useMangaBookmark, useMangaPages, useMangaSeries,
  type MangaChapter, type MangaMode, type MangaSeries,
} from '@/lib/story/mangaReader';
import { setStoryPart, readStoryProgress, writeStoryProgress, useStoryProgress } from '@/lib/story/storyProgress';
import { STORY_TEXT } from './strings';
import { useReaderPreferences } from '@/lib/story/readerSettings';
import { FavoriteList, SavePassage } from './StoryFavorites';
import MangaReaderPages from './MangaReaderPages';
import styles from './MangaReader.module.css';



function Official({ url, chapter = false }: { url: string; chapter?: boolean }) {
  const t = useSiteText(STORY_TEXT);
  const label = t(chapter ? 'comic.official' : 'comic.officialSeries');
  return <a className={tools.action} title={label} aria-label={label} href={url} target="_blank" rel="noopener noreferrer"><ReaderGlyph icon="external" /><span>{chapter ? t('reader.official') : label}</span></a>;
}

function Chapter({ series, chapter, start, mode, zoom, open, clean, toggleControls, active, setRatio }: {
  series: MangaSeries; chapter: MangaChapter; start: number; mode: MangaMode; zoom: boolean;
  open: (next: MangaChapter) => void;
  clean:boolean; toggleControls: () => void; active:RefObject<number>; setRatio:(ratio:number)=>void;
}) {
  const t = useSiteText(STORY_TEXT);
  const router = useRouter();
  const [page, setPage] = useState(start);
  const pending = useCloudSync().status === 'loading';
  const [attempt, setAttempt] = useState(0);
  const [warning, setWarning] = useState(false);
  const [message, setMessage] = useState('');
  const pages = useMangaPages(series.id, chapter, attempt);
  const reading = mangaDirection(chapter.read, mode);
  const { first, last } = mangaRange(page, chapter.pages, mode);
  const progress = useStoryProgress();
  const read = mangaChapterRead(progress, series.id, chapter.number);
  const nextChapter = series.chapters[series.chapters.indexOf(chapter) + 1];
  const [seek, setSeek] = useState({ page:start });
  const jump = useCallback((number: number) => {
    if (number < 1 || number > chapter.pages) return;
    setPage(number);
    setSeek({ page:number });
  }, [chapter.pages]);

  useEffect(() => {
    // Do not turn a provisional first page into an explicit link or a new
    // browser edit while a slow account restore may still supply the real page.
    if (!pages || (pending && page === start)) return;
    setWarning(!saveMangaBookmark(series.id, { chapter:chapter.number, page }));
    active.current = page;
    const href = mangaReaderUrl(series.id, chapter.number, page);
    if (router.asPath === href) return;
    // Moving a scrollbar or swiping a page should not fill the browser's Back history.
    const timer = setTimeout(() => { void router.replace(href, undefined, { shallow:true, scroll:false }); }, 160);
    return () => clearTimeout(timer);
  }, [page, pages, series.id, chapter.number, router, active, pending, start]);

  function complete(value: boolean) {
    try {
      writeStoryProgress(setStoryPart(readStoryProgress(localStorage), mangaProgressKey(series.id), chapter.number, value));
      setWarning(false);
    } catch { setWarning(true); return false; }
    return true;
  }

  useEffect(() => {
    if (!pages) return;
    function keydown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof HTMLElement && event.target.closest('.story-site-header, input, textarea, [role=combobox], dialog, [role=dialog], [contenteditable]')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      jump((event.key === 'ArrowLeft') === (reading === 'rtl') ? last + 1 : first - 1);
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [pages, reading, first, last, jump]);

  if (!pages) return <div className={styles.waiting}>
    {pages === undefined ? <span role="status">{t('comic.loading')}</span> : <div role="alert">{t('comic.chapterFailed')}
      <button type="button" className="ghost btn-sm" onClick={() => setAttempt(a => a + 1)}>{t('comic.retry')}</button>

    </div>}
  </div>;
  const rtl = reading === 'rtl';
  const label = t('comic.progress', { page, total:pages.length });
  return <>
    <MangaReaderPages {...{ chapter, pages, page, mode, zoom, seek, jump, reading, first, last, clean, toggleControls, setRatio }} onScrollPage={setPage} />
    <div className={styles.pager} dir={reading}>
      <div className={styles.saved} dir="ltr">
        <SavePassage row={{ id:series.id, part:chapter.number, line:page }} onMessage={setMessage} />
        <FavoriteList manga={{ id:series.id, part:chapter.number }} onJump={row => jump(row.line)} />
      </div>
      <span className={styles.pageHint} dir="ltr">{t(mode === 'strip' ? 'comic.scroll' : rtl ? 'comic.rtl' : 'comic.ltr')}</span>
      <Tool label={t('comic.previous')} disabled={first <= 1} icon={rtl ? 'next' : 'prev'} onClick={() => jump(first - 1)} />
      <input type="range" className={tools.rail} aria-label={t('comic.pageJump')} title={label} aria-valuetext={label} min={1} max={pages.length} value={page}
        style={{ '--read': (page - 1) / Math.max(pages.length - 1, 1) * 100 + '%' } as CSSProperties} onChange={event => jump(Number(event.target.value))} />
      <div dir="ltr">
        <StyledSelect label={t('comic.pageJump')} className={tools.picker} value={String(page)} onChange={value => jump(Number(value))}
          options={pages.map((_, i) => ({ value:String(i + 1), label:t('comic.position', {page:i + 1, total:pages.length}) }))} />
      </div>
      <Tool label={t('comic.next')} disabled={last >= pages.length} icon={rtl ? 'prev' : 'next'} onClick={() => jump(last + 1)} />
    </div>
    <div className={styles.actions} data-finish={(!read && last === pages.length && !!nextChapter) || undefined}>
      <span className={styles.direction}>{t(mode === 'strip' ? 'comic.scroll' : rtl ? 'comic.rtl' : 'comic.ltr')}</span>
      {!read && last === pages.length && nextChapter
        ? <Tool label={t('comic.continue')} icon="done" onClick={() => { if (complete(true)) open(nextChapter); }}><span>{t('comic.continue')}</span></Tool>
        : <Tool label={t(read ? 'comic.unmark' : 'comic.mark')} icon={read ? 'done' : 'mark'} pressed={read} onClick={() => complete(!read)}><span>{t(read ? 'comic.unmark' : 'comic.mark')}</span></Tool>}
    </div>
    {(message || warning) && <p role="status">{message || t('comic.saveFailed')}</p>}
  </>;
}

function Viewer({ series, chapter, start }: { series:MangaSeries; chapter:MangaChapter; start:number }) {
  const t = useSiteText(STORY_TEXT);
  const router = useRouter();
  const wide = useMediaQuery('(min-width: 860px)');
  const { mangaMode: mode, update } = useReaderPreferences();
  const [zoom, setZoom] = useState(false);
  const [full, setFull] = useState<'native' | 'window' | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const active = useRef(start);
  const { clean, setClean, toggleControls } = useReaderFocus();
  const [ratio, setRatio] = useState(1200 / 1691);
  const [wing, setWing] = useState(0);
  const [tall, setTall] = useState(false);
  const index = series.chapters.indexOf(chapter);
  useEffect(() => {
    const sync = () => setFull(document.fullscreenElement === frame.current ? 'native' : null);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  useEffect(() => {
    if (!full) setClean(false);
    if (full !== 'window') return;
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function close(event: KeyboardEvent) { if (event.key === 'Escape' && !event.defaultPrevented) setFull(null); }
    window.addEventListener('keydown', close);
    return () => { document.body.style.overflow = old; window.removeEventListener('keydown', close); };
  }, [full, setClean]);
  function toggleFull() {
    const element = frame.current;
    if (full === 'native') void document.exitFullscreen();
    else if (full === 'window') setFull(null);
    else if (document.fullscreenEnabled && element?.requestFullscreen) void element.requestFullscreen().catch(() => setFull('window'));
    else setFull('window');
  }
  async function open(next: MangaChapter) {
    // Fold the current page into the chapter's history entry before pushing a new one.
    const here = mangaReaderUrl(series.id, chapter.number, active.current);
    if (router.asPath !== here) await router.replace(here, undefined, { shallow:true, scroll:false });
    await router.push(mangaReaderUrl(series.id, next.number, 1), undefined, { shallow:true, scroll:false });
  }
  const view = mode === 'spread' && !wide ? 'page' : mode;
  // Use the current artwork's real aspect. Toolbars go into the gutters only when
  // the full-height page still fits between them. A zoomed page takes the entire width.
  useClientLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      // Letterboxing adds vertical padding. Use the whole viewer so the
      // decision doesn't change the measurement that triggered it.
      const width = node.clientWidth, height = node.clientHeight;
      const paper = view === 'strip' ? 820 : height * ratio * (view === 'spread' ? 2 : 1);
      const space = Math.floor((width - paper) / 2);
      setTall(!zoom && view === 'page' && height - width / ratio >= 210 && width <= 780);
      setWing(!zoom && space >= (height <= 500 ? 135 : 207) ? Math.min(space, 356) : 0);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [view, ratio, zoom]);
  const options = [{ value:'page' as const, label:t('comic.page') },
    ...(wide ? [{ value:'spread' as const, label:t('comic.spread') }] : []),
    { value:'strip' as const, label:t('comic.strip') }];
  const zoomLabel = t(zoom ? 'comic.reset' : 'comic.zoom');
  const fullLabel = t(full ? 'comic.exit' : 'comic.enter');
  return <div className={styles.viewer} ref={frame} onClickCapture={focusReaderPicker} data-fullscreen-mode={full ?? undefined} data-clean={clean || undefined}
    data-letterbox={tall || undefined} data-wings={wing > 0 || undefined} data-narrow={wing > 0 && wing < 232 || undefined}
    style={{ '--wing':wing + 'px' } as CSSProperties}>
    {clean && full && <div className={styles.escape}><Tool label={t('comic.exit')} icon="shrink" onClick={toggleFull} /></div>}
    {clean && (zoom || view === 'strip') && <div className={styles.restore}><Tool label={t('comic.show')} icon="show" onClick={toggleControls} /></div>}
    <div className={styles.back}><ReaderExit back={'/manga?manga=' + encodeURIComponent(series.id)} manga /></div>
    <div className={styles.identity}>
      <div className={styles.seriesName}>{series.title}</div>
      <div className={styles.chapter}>
        <Tool label={t('comic.previousChapter')} disabled={!index} icon="prev" onClick={() => open(series.chapters[index - 1])} />
        <StyledSelect label={t('comic.chapter')} value={String(chapter.number)} className={tools.picker}
          renderValue={row => <span className={styles.chapterTitle}>{row.label}</span>}
          onChange={number => open(series.chapters.find(row => String(row.number) === number)!)}
          options={series.chapters.map(row => ({ value:String(row.number), label:row.title || t('comic.chapterNumber', { number:row.number }) }))} />
        <Tool label={t('comic.nextChapter')} disabled={index === series.chapters.length - 1} icon="next" onClick={() => open(series.chapters[index + 1])} />
      </div>
    </div>
    <div className={styles.modes}>
      <ReaderModes<MangaMode> label={t('comic.mode')} value={view} options={options} onChange={value => {
        update({ mangaMode:value });
        setZoom(false);
      }} />
    </div>
    <div className={styles.zoom}>
      <Tool label={zoomLabel} icon={zoom ? 'reset' : 'zoom'} pressed={zoom} onClick={() => setZoom(!zoom)} />
      <Tool label={fullLabel} icon={full ? 'shrink' : 'full'} pressed={!!full} onClick={toggleFull} />
    </div>
    <div className={styles.exit}><ReaderExit /></div>
    <div className={styles.credit}><Official url={chapter.url} chapter /></div>
    <Chapter key={chapter.number} {...{ series, chapter, start, open, zoom, clean, toggleControls, active, setRatio }} mode={view} />
  </div>;
}

export default function MangaReader({ id, source, restoring }: { id:string; source?:string; restoring:boolean }) {
  const router = useRouter();
  const t = useSiteText(STORY_TEXT);
  const [attempt, setAttempt] = useState(0);
  const series = useMangaSeries(id, attempt);
  const saved = useMangaBookmark(id);
  const progress = useStoryProgress();
  const place = series && resolveMangaChapter(series.chapters, router.query.chapter, router.query.page, saved, progress[mangaProgressKey(id)]);
  const back = mangaId(id) && (series || source) ? '/manga?manga=' + encodeURIComponent(id) : '/manga';
  const title = series ? t('comic.title', { title:series.title }) : t('comic.reader');
  return <>
    <PageMeta title={title} description={t('comic.description')} path="/story/read" noindex />
    <main className={tools.shell}>
      <h1 className="story-access-title">{title}</h1>
      {(!series || !place) && <div className={tools.notice}><ReaderExit back={back} manga /><ReaderExit /></div>}
      {series === undefined || restoring ? <p role="status">{t('comic.loading')}</p> : series && place
        ? <Viewer series={series} chapter={place.chapter} start={place.page} />
        : <div className="waiting-box">
          <p role="alert">{t(series ? 'comic.missing' : 'comic.unavailable')}</p>
          {series ? <Link prefetch={false} href={mangaReaderUrl(id, 1, 1)} className="ghost btn-sm">{t('comic.first')}</Link>
            : source && mangaId(id) && <button type="button" className="ghost btn-sm" onClick={() => setAttempt(a => a + 1)}>{t('comic.retry')}</button>}
          {(series?.url || source) && <Official url={series?.url || source!} />}
        </div>}
    </main>
  </>;
}
