import Link from 'next/link';
import { useMemo, useState } from 'react';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import ListThumbnail from '@/components/content/ListThumbnail';
import StickyControls from '@/components/ui/StickyControls';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import type { useQueryState } from '@/lib/hooks/useQueryState';
import { STORY_CATEGORIES, storySeason, type StoryLibraryEntry } from '@/lib/story/storyLibrary';
import { nativeReaderUrl } from '@/lib/story/nativeStory';
import type { StoryMap } from '@/lib/story/storyMap';
import type { ChapterOpener } from './StoryMapView';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { useStoryWords } from './useStoryWords';
import { FavoriteList } from './StoryFavorites';
import styles from './StoryLibrary.module.css';

export default function StoryLibrary({ entries, map, chapters, query: [query, setQuery], category: [category, setCategory] }: {
  entries: StoryLibraryEntry[]; map: StoryMap; chapters: ChapterOpener;
  query: ReturnType<typeof useQueryState>; category: ReturnType<typeof useQueryState>;
}) {
  const { t } = useStoryWords();
  const [dense, setDense] = useState(false);
  const officialStories = useOfficialStoryTitles();
  const officialNames = useOfficialRecordNames();
  const pictures = useMemo(() => new Map(map.elements.flatMap(element => element.type === 'picture' && element.link?.story && element.image ? [[element.link.story, element.image]] : [])), [map]);
  const all = useMemo(() => [...entries, ...(map.manga ?? []).map(comic => ({ id: comic.id, title: comic.title, url: comic.url, category: 'manga' as const }))], [entries, map]);
  const images = useMemo(() => new Map([...pictures, ...(map.manga ?? []).flatMap(comic => comic.image ? [[comic.id, comic.image] as const] : [])]), [pictures, map]);
  const options = [{ value: '', label: t('library.allCategories', { count: all.length }) }, ...STORY_CATEGORIES.map(([value]) => ({ value, label: t('library.categoryCount', { category: t(`category.${value}`), count: all.filter(entry => entry.category === value).length }) }))];
  const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase();
  const needle = normalize(query.trim()).replace(/^(?:is|integrated strategies)\s*#?\s*(\d+)\b/, 'is$1');
  const groups = STORY_CATEGORIES.filter(([id]) => !category || category === id).map(([id]) => ({ id, title: t(`category.${id}`), entries: all.filter(entry => entry.category === id && (!needle || normalize(`${storySeason(entry.id)} ${entry.title} ${entry.id} ${entry.category === 'manga' ? chapters.manga.get(entry.id)?.title.text ?? '' : officialStories.group(entry.id) ?? officialNames.eventName(entry.title)}`).includes(needle))) }));
  const count = groups.reduce((sum, group) => sum + group.entries.length, 0);
  const latest = chapters.bookmarks.values().next().value;
  const resume = latest && groups.flatMap(group => group.entries).find(entry => entry.id === latest[0]);
  return <div className="story-library" data-dense={dense}>
    <StickyControls className="story-library-tools">
      <StyledSelect menuMinWidth={288} className="story-category-menu" label={t('library.category')} value={category} onChange={setCategory} options={options}
        renderValue={option => option.value ? t(`category.${option.value as typeof STORY_CATEGORIES[number][0]}`) : t('library.categories')} />
      <SearchInput className="story-library-search" label={t('library.search')} value={query} onChange={setQuery} placeholder={t('library.find')} />
      <span className="hint story-library-count" role="status">{t('library.count', { count })}</span>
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
      <span>{officialStories.group(resume.id) ?? officialNames.eventName(resume.title)}</span>
      <small>{t('chapter.savedLine', { line: latest[2] + 1 })} →</small>
    </Link>}
    {!count && <p className="hint" role="status">{t(all.length ? 'library.none' : 'library.unavailable')} <button type="button" className="ghost btn-sm" onClick={() => { setQuery(''); setCategory(''); }}>{t('library.clear')}</button></p>}
    <StoryResults key={`${category}:${needle}`} groups={groups} count={count} images={images} chapters={chapters} />
  </div>;
}


const BATCH = 48;
type Group = { id: string; title: string; entries: StoryLibraryEntry[] };

function StoryResults({ groups: source, count, images, chapters }: {
  groups: Group[]; count: number; images: Map<string, string>; chapters: ChapterOpener;
}) {
  const officialNames = useOfficialRecordNames();
  const words = useStoryWords();
  const officialStories = useOfficialStoryTitles();
  const [visible, setVisible] = useState(BATCH);
  let offset = 0;
  const groups = source.map(group => {
    const row = { ...group, offset }; offset += group.entries.length; return row;
  });
  return <>
    <div className="story-list-sections" id="story-library-results">
      {groups.filter(group => group.entries.length && group.offset < visible).map(group => <section key={group.id} className="story-list-section" aria-labelledby={`story-category-${group.id}`}>
        <h2 id={`story-category-${group.id}`}><span>{group.title}</span> <span className="story-access-title">{group.entries.length}</span></h2>
        <ul className="story-list" data-category={group.id}>
          {group.entries.slice(0, visible - group.offset).map((entry, index) => {
            const comic = chapters.manga.get(entry.id);
            const title = entry.category === 'manga' ? undefined : officialStories.group(entry.id);
            const popup = entry.category !== 'manga' && chapters.has(entry.id);
            // Reuse the same cover as the map and chapter dialog.
            const cover = images.get(entry.id);
            const image = cover && (!entry.image || entry.image.startsWith('/event-poster/')) ? `/${cover}` : entry.image;
            const read = comic ? comic.status.kind === 'read' : popup && chapters.isRead?.(entry.id);
            const progress = comic ? comic.status : popup ? chapters.progress?.(entry.id) : undefined;
            const started = progress?.kind === 'unread' && chapters.bookmarks.has(entry.id);
            const state = started ? words.t('chapter.started') : progress && words.progress(progress);
            const name = comic?.title.text ?? title ?? (entry.category === 'manga' ? entry.title : officialNames.eventName(entry.title));
            const season = storySeason(entry.id);
            const prefix = entry.category === 'main' ? name.match(/^Chapter [0-9]+: /)?.[0] : undefined;
            return <li key={entry.id}><a className={`story-list-card${read ? ' is-read' : ''}`}
              data-read-state={started ? 'partial' : comic?.state ?? progress?.kind}
              data-just-read={(read && chapters.justRead?.(entry.id)) || undefined}
              aria-label={prefix ? `${name} ${state ?? ''}` : undefined}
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
                  <span lang={comic?.title.lang ?? (title ? officialStories.lang : undefined)}>{name.slice(prefix?.length ?? 0)}</span>
                  {!popup && !comic && <span aria-label={words.t('library.newTab')}>↗</span>}
                </span>
                {(prefix || season || popup || comic) && <span className="story-list-meta">
                  {season && <span className="story-chapter-prefix">{season}</span>}
                  {prefix && <span className="story-chapter-prefix">{prefix.trimEnd().slice(0, -1)}</span>}
                  {(popup || comic) && <span className="story-list-progress">{comic?.bookmark && comic.state === 'partial'
                    ? words.t('shelf.bookmark', { chapter: comic.bookmark.chapter, page: comic.bookmark.page })
                    : state}</span>}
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
