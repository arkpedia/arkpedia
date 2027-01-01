import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import StyledSelect from '@/components/ui/StyledSelect';
import { mangaReaderUrl } from '@/lib/story/mangaReader';
import { nativeReaderUrl } from '@/lib/story/nativeStory';
import { rememberNextGuide } from '@/lib/story/nextGuideReturn';
import { useReaderBookmarks } from '@/lib/story/readerBookmarks';
import { readerLink, type StoryChapters } from '@/lib/story/storyChapters';
import { filmPart, storyFilmSource } from '@/lib/story/storyFilms';
import { STORY_CATEGORIES } from '@/lib/story/storyLibrary';
import { changeGuideMark, nextBookmark, nextUnread, orderedStories, storylines, type Guide, type GuideMark } from '@/lib/story/storyNext';
import { parseStoryProgress, STORY_PROGRESS_KEY, useStoryProgress, writeStoryProgress } from '@/lib/story/storyProgress';
import { savedLineNumber } from '@/lib/story/storyRowAddress';
import type { ShelfEntry } from '@/lib/story/storyShelf';
import { useStoryWords } from './useStoryWords';
import styles from './StoryNext.module.css';

interface Props {
  entries: ShelfEntry[]; matches: ShelfEntry[]; sections?: StoryChapters;
  guide: Guide; change: (next: Guide) => void;
}

export default function StoryNext({ entries, matches, sections, guide, change }: Props) {
  const { t } = useStoryWords();
  const progress = useStoryProgress();
  const bookmarks = useReaderBookmarks();
  const [mark, setMark] = useState<GuideMark>();
  const [notice, setNotice] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const line = guide.scope === 'storyline';
  const choices = [
    { value: 'all', label: t('next.all') },
    ...(guide.scope === 'matches' || entries.length !== matches.length ? [{ value: 'matches', label: t('next.results') }] : []),
    ...(storylines.length ? [{ value: 'storyline', label: t('next.storyline') }] : []),
    ...STORY_CATEGORIES.map(([value]) => ({ value, label: t(`category.${value}`) })),
  ];
  const order = [
    { value: 'oldest', label: t('next.oldest') }, { value: 'newest', label: t('next.newest') },
    { value: 'catalogue', label: t('next.catalogue') },
  ];
  const ordered = useMemo(() => orderedStories(entries, matches, guide), [entries, matches, guide]);
  const next = nextUnread(ordered, sections ?? {}, progress, guide.skipped);
  const saved = next && nextBookmark(next, bookmarks);
  const comic = next?.entry.category === 'manga';
  const video = next?.film && storyFilmSource(filmPart.film);
  const external = next?.film && !video ? readerLink(next.entry.url, next.part) : next?.external;
  // Preserve a legacy bookmark's exact address, including its branch data.
  // The reader validates the chosen route and saved line against the script.
  const href = next && (comic
    ? saved ? mangaReaderUrl(next.entry.id) : mangaReaderUrl(next.entry.id, next.part, 1)
    : nativeReaderUrl(next.entry.id, saved?.[1] ?? next.part));
  const label = next && [
    next.code || t(comic ? 'next.chapter' : 'next.section', { number: next.number }),
    next.tag === 'before' ? t('chapter.beforeFull') : next.tag === 'after' ? t('chapter.afterFull')
      : next.tag === 'intro' ? t(next.external ? 'chapter.openingVideo' : 'chapter.intro') : '',
    saved && (comic ? t('next.page', { number: saved[2] }) : t('chapter.savedLine', { line: savedLineNumber(...saved) })),
  ].filter(Boolean).join(' · ');

  function select(patch: Partial<Guide>) {
    setNotice('');
    setMark(undefined);
    change({ ...guide, ...patch, skipped: [] });
  }
  function skip(undo: boolean) {
    if (undo || !next) {
      change({ ...guide, skipped: guide.skipped.slice(0, -1) });
      setNotice('');
    } else {
      change({ ...guide, skipped: [...guide.skipped, next.key] });
      setNotice(t('next.skipped'));
    }
    keepFocus();
  }
  function markRead(action: GuideMark) {
    try {
      const raw = localStorage.getItem(STORY_PROGRESS_KEY);
      const current = raw === null ? {} : parseStoryProgress(raw);
      if (!current) { setNotice(t('data.saveFailed')); return; }
      const result = changeGuideMark(current, action);
      if (result) writeStoryProgress(result.progress);
      setMark(result?.undo);
      setNotice(!result ? t('next.changed') : result.undo ? t('next.marked') : '');
      keepFocus();
    } catch { setNotice(t('data.saveFailed')); }
  }
  function keepFocus() {
    requestAnimationFrame(() => {
      const panel = body.current;
      if (panel && !panel.contains(document.activeElement)) {
        panel.querySelector<HTMLElement>('[data-next-open], [data-next-undo]')?.focus({ preventScroll: true });
      }
    });
  }

  return <div className={styles.body} ref={body}>
    <div className={styles.pick}>
      <StyledSelect label={t('next.scope')} value={guide.scope} options={choices}
        onChange={scope => { if (scope !== guide.scope) select({ scope: scope as Guide['scope'] }); }} />
      {line ? <StyledSelect label={t('next.line')} align="end" value={guide.line}
        options={storylines.map(({ id, label }) => ({ value: id, label }))}
        onChange={line => { if (line !== guide.line) select({ line }); }} /> :
        <StyledSelect label={t('next.order')} value={guide.order} align="end" options={order}
          onChange={order => { if (order !== guide.order) select({ order: order as Guide['order'] }); }} />}
    </div>
    <p className={styles.hint}>{t(line ? 'next.gameHint' : guide.order === 'catalogue' ? 'next.libraryHint' : 'next.orderHint')}</p>
    <div className={styles.story} role="status" aria-atomic="true" data-next-part={next?.key}>
      {next ? <>
        <p className={styles.sub}>{t(`category.${next.entry.category}`)} · {next.entry.releaseDate
          ? <time dateTime={next.entry.releaseDate}>{next.entry.releaseDate}</time> : t('library.unknownDate')}</p>
        <strong lang={next.entry.lang}>{next.entry.name}</strong>
        <p className={styles.caption}>{label}</p>
      </> : <p>{t('next.none')}</p>}
    </div>
    {next && <div className={styles.ops}>
      {external ? <a className={styles.open} data-next-open="" href={external}
        target="_blank" rel="noopener noreferrer"
        aria-label={t(next.teaser ? 'chapter.teaser' : 'chapter.opens', { label: t('next.external') })}>
        {t('next.external')} <span aria-hidden="true">↗</span>
      </a> :
        <Link className={styles.open} data-next-open="" prefetch={false} href={href!} onNavigate={() => rememberNextGuide(guide)}>
          {video ? t('reader.video.open') : <>{t(saved ? 'chapter.continue' : 'chapter.start')} <span aria-hidden="true">→</span></>}
        </Link>}
      <button type="button" className="btn-bare" onClick={() => skip(false)}>{t('next.skip')}</button>
      <button type="button" className="btn-bare" onClick={() => markRead({ id: next.entry.id, part: next.part })}>
        {t('chapter.markAllRead')}
      </button>
    </div>}
    <div className={styles.feedback}>
      <p role="status">{notice || t('next.skipHint')}</p>
      {!!guide.skipped.length && <button type="button" data-next-undo="" className="btn-bare" onClick={() => skip(true)}>{t('next.undoSkip')}</button>}
      {mark && <button type="button" data-next-undo="" className="btn-bare" onClick={() => markRead(mark)}>{t('next.undoMark')}</button>}
    </div>
  </div>;
}
