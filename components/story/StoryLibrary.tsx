import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import ListThumbnail from '@/components/content/ListThumbnail';
import StickyControls from '@/components/ui/StickyControls';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { SHELF_DEFAULTS, storyShelf, type ShelfEntry, type ShelfFilters } from '@/lib/story/storyShelf';
import { STORY_CATEGORIES, storySeason, type StoryLibraryEntry } from '@/lib/story/storyLibrary';
import { nativeReaderUrl } from '@/lib/story/nativeStory';
import { returningGuide } from '@/lib/story/nextGuideReturn';
import { savedLineNumber } from '@/lib/story/storyRowAddress';
import { useStoryMarks } from '@/lib/story/storyMarks';
import type { StoryMap } from '@/lib/story/storyMap';
import type { ChapterOpener } from './StoryMapView';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { useStoryWords } from './useStoryWords';
import { FavoriteList } from './StoryFavorites';
import { NextTool, ReadingTools } from './StoryLibraryTools';
import styles from './StoryLibrary.module.css';

export type ShelfControls = [ShelfFilters, (changes: Partial<ShelfFilters>) => void];

export default function StoryLibrary({ entries, map, chapters, filters: [filters, setFilters] }: {
  entries: StoryLibraryEntry[]; map: StoryMap; chapters: ChapterOpener;
  filters: ShelfControls;
}) {
  const { t } = useStoryWords();
  const { q, category } = filters;
  const [dense, setDense] = useState(() => returningGuide()?.dense ?? false);
  const search = useRef<HTMLInputElement>(null);
  const marks = useStoryMarks();
  const officialStories = useOfficialStoryTitles();
  const officialNames = useOfficialRecordNames();
  const pictures = useMemo(() => new Map(map.elements.flatMap(element => element.type === 'picture' && element.link?.story && element.image ? [[element.link.story, element.image]] : [])), [map]);
  const all = useMemo<ShelfEntry[]>(() => {
    const stories = entries.map(entry => {
      const title = officialStories.group(entry.id);
      const name = title ?? (officialStories.explicitLanguage ? entry.title : officialNames.eventName(entry.title));
      const prefix = entry.category === 'main' ? name.match(/^Chapter [0-9]+: /)?.[0] : undefined;
      const progress = chapters.progress?.(entry.id);
      const started = progress?.kind === 'unread' && chapters.bookmarks.has(entry.id);
      return { ...entry, name, prefix, lang: title ? officialStories.lang : officialStories.explicitLanguage ? 'en' : undefined, progress, mark: marks[entry.id],
        state: started ? 'partial' as const : progress?.kind };
    });
    const comics = (map.manga ?? []).map(comic => {
      const book = chapters.manga.get(comic.id);
      return { id: comic.id, title: comic.title, url: comic.url, category: 'manga' as const, releaseDate: comic.releaseDate,
        name: book?.title.text ?? comic.title, lang: book?.title.lang, mangaChapters: comic.chapters,
        progress: comic.chapters ? book?.status : undefined, state: comic.chapters ? book?.state : undefined };
    });
    return [...stories, ...comics];
  }, [chapters, entries, map, officialStories, officialNames, marks]);
  const images = useMemo(() => new Map([...pictures, ...(map.manga ?? []).flatMap(comic => comic.image ? [[comic.id, comic.image] as const] : [])]), [pictures, map]);
  const options = [{ value: '', label: t('library.allCategories', { count: all.length }) }, ...STORY_CATEGORIES.map(([value]) => ({ value, label: t('library.categoryCount', { category: t(`category.${value}`), count: all.filter(entry => entry.category === value).length }) }))];
  const { groups, matches, sort, status } = useMemo(() =>
    storyShelf(all, filters, officialStories.lang ?? officialNames.lang, chapters.sections, officialStories.section),
  [all, filters, officialNames.lang, chapters.sections, officialStories]);
  const count = matches.length;
  const empty = !all.length ? 'library.unavailable' : category || q.trim() ? 'library.none'
    : status === 'later' ? 'library.laterEmpty' : status === 'rated' ? 'library.ratedEmpty' : 'library.none';
  const latest = chapters.bookmarks.values().next().value;
  const resume = latest && matches.find(entry => entry.id === latest[0]);
  const change = (patch: Partial<ShelfFilters>) => {
    setFilters(patch);
    // When the toolbar is pinned, start the new results at the first matching story.
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
  };
  return <div className="story-library" data-dense={dense}>
    <StickyControls className={`story-library-tools ${styles.toolbar}`}>
      <StyledSelect menuMinWidth={288} className="story-category-menu" label={t('library.category')} value={category} onChange={category => change({ category })} options={options}
        renderValue={option => option.value ? t(`category.${option.value as typeof STORY_CATEGORIES[number][0]}`) : t('library.categories')} />
      <SearchInput inputRef={search} className={`story-library-search ${styles.query}`} label={t('library.search')} value={q} onChange={q => change({ q })} placeholder={t('library.find')} />
      <StyledSelect className="story-status-menu" label={t('library.status')} value={status} onChange={status => change({ status })}
        options={[
          { value: '', label: t('library.allStatuses') },
          { value: 'later', label: t('library.later') },
          { value: 'rated', label: t('library.rated') },
          { value: 'hide-read', label: t('library.hideRead') },
          { value: 'hide-unread', label: t('library.hideUnread') },
          { value: 'unread', label: t('progress.unread') },
          { value: 'partial', label: t('chapter.started') },
          { value: 'read', label: t('progress.read') },
        ]} renderValue={option => option.value ? option.label : t('library.statusShort')} />
      <StyledSelect className="story-sort-menu" label={t('library.sort')} value={sort} onChange={sort => change({ sort })}
        options={[
          { value: '', label: t('library.grouped'), short: t('library.order') },
          { value: 'newest', label: t('library.newestFirst'), short: t('library.newest') },
          { value: 'oldest', label: t('library.oldestFirst'), short: t('library.oldest') },
          { value: 'title', label: t('library.title'), short: t('library.title') },
        ]} renderValue={option => option.short} />
      <NextTool entries={all} matches={matches} sections={chapters.sections} filters={filters} />
      <div className={styles.summary}>
        <span className="hint story-library-count" role="status">{t('library.count', { count })}</span>
        <ReadingTools entries={all} sections={chapters.sections} />
      </div>
      <FavoriteList library />
      <button type="button" className="btn-bare story-density" aria-pressed={dense} onClick={() => setDense(!dense)}
        title={t('library.dense')} aria-label={t('library.dense')}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d={dense ? 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z' : 'M3 5h4m3 0h11M3 12h4m3 0h11M3 19h4m3 0h11'} />
        </svg>
      </button>
    </StickyControls>
    {resume && latest && <Link prefetch={false} className={styles.resume} href={nativeReaderUrl(resume.id, latest[1])}>
      <strong>{t('chapter.continue')}</strong>
      <span>{resume.name}</span>
      <small>{t('chapter.savedLine', { line:savedLineNumber(...latest) })} →</small>
    </Link>}
    {!count && <p className="hint" role="status">{t(empty)} <button type="button" className="ghost btn-sm" onClick={() => { change(SHELF_DEFAULTS); search.current?.focus({ preventScroll: true }); }}>{t('library.clear')}</button></p>}
    <StoryResults key={`${category}:${q}:${sort}:${status}`} groups={groups} category={category} count={count} images={images} chapters={chapters} />
  </div>;
}


const BATCH = 48;
type Group = { id: string; entries: ShelfEntry[] };

function StoryResults({ groups: source, count, images, chapters, category }: {
  groups: Group[]; category: string; count: number; images: Map<string, string>; chapters: ChapterOpener;
}) {
  const words = useStoryWords();
  const { lang } = useOfficialRecordNames();
  const date = useMemo(() => new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' }), [lang]);
  const [visible, setVisible] = useState(() => Math.max(BATCH, returningGuide()?.visible ?? 0));
  let offset = 0;
  const groups = source.filter(group => group.entries.length).map(group => {
    const dated = group.id === 'newest' || group.id === 'oldest';
    const title = dated ? words.t('library.date') : group.id === 'title' ? words.t('library.title')
      : words.t(`category.${group.entries[0].category}`);
    const row = { ...group, title, dated, offset };
    offset += group.entries.length;
    return row;
  });
  return <>
    <div className="story-list-sections" id="story-library-results">
      {groups.filter(group => group.offset < visible).map(group => <section key={group.id} className="story-list-section" aria-labelledby={`story-category-${group.id}`}>
        <h2 id={`story-category-${group.id}`}><span>{group.title}</span> <span className="story-access-title">{group.entries.length}</span></h2>
        <ul className="story-list" data-category={category || group.id}>
          {group.entries.slice(0, visible - group.offset).map((entry, index) => {
            const comic = chapters.manga.get(entry.id);
            const popup = entry.category !== 'manga' && chapters.has(entry.id);
            // Reuse the same cover as the map and chapter dialog.
            const cover = images.get(entry.id);
            const image = cover && (!entry.image || entry.image.startsWith('/event-poster/')) ? `/${cover}` : entry.image;
            const { name, prefix, progress } = entry;
            const chapter = prefix ?? (entry.category === 'main' && entry.lang ? entry.title.match(/^Chapter [0-9]+: /)?.[0] : undefined);
            const read = entry.state === 'read';
            const state = entry.state === 'partial' && progress?.kind === 'unread' ? words.t('chapter.started') : progress && words.progress(progress);
            const season = storySeason(entry.id);
            const later = entry.mark?.later && words.t('library.later');
            const stars = entry.mark?.stars ? words.t('library.stars', { count: entry.mark.stars }) : undefined;
            const released = group.dated && (entry.releaseDate ? date.format(new Date(entry.releaseDate)) : words.t('library.unknownDate'));
            return <li key={entry.id}><a className={`story-list-card${read ? ' is-read' : ''}`}
              data-read-state={entry.state}
              data-just-read={(read && chapters.justRead?.(entry.id)) || undefined}
              aria-label={prefix ? [name, entry.matchedPart?.label, state, later, stars, released].filter(Boolean).join(' ') : undefined}
              href={comic ? comic.url : popup ? `/story?chapter=${encodeURIComponent(entry.id)}` : entry.url}
              target={popup || comic ? undefined : '_blank'} rel={popup || comic ? undefined : 'noopener noreferrer'}
              onClick={event => {
                if (!popup || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault(); chapters.open(entry.id);
              }}>
              {image && <span className="story-list-cover"><ListThumbnail src={image} width={180} height={180}
                initial={entry.category === 'main' || group.offset + index < 5} /></span>}
              <span className="story-list-caption">
                <span className="story-list-title">
                  <span lang={entry.lang}>{name.slice(prefix?.length ?? 0)}</span>
                  {!popup && !comic && <span aria-label={words.t('library.newTab')}>↗</span>}
                </span>
                {entry.matchedPart && <span className="story-chapter-prefix">{entry.matchedPart.label}</span>}
                {(chapter || season || progress || released || later || stars) && <span className="story-list-meta">
                  {season && <span className="story-chapter-prefix">{season}</span>}
                  {chapter && <span className="story-chapter-prefix" lang="en">{chapter.trimEnd().slice(0, -1)}</span>}
                  {progress && <span className="story-list-progress">{comic?.bookmark && comic.state === 'partial'
                    ? words.t('shelf.bookmark', { chapter: comic.bookmark.chapter, page: comic.bookmark.page })
                    : state}</span>}
                  {later && <span className="story-chapter-prefix">{later}</span>}
                  {stars && <span className="story-list-progress">{stars}</span>}
                  {released && (entry.releaseDate ? <time className={styles.date} dateTime={entry.releaseDate}>{released}</time>
                    : <span className={styles.date}>{released}</span>)}
                </span>}
              </span>
            </a></li>;
          })}
        </ul>
      </section>)}
    </div>
    <LoadOnScroll shown={Math.min(visible, count)} total={count} onMore={() => setVisible(value => value + BATCH)} />
  </>;
}
