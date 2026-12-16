import { useMemo, useState } from 'react';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import ListThumbnail from '@/components/content/ListThumbnail';
import SearchInput from '@/components/ui/SearchInput';
import StickyControls from '@/components/ui/StickyControls';
import StyledSelect from '@/components/ui/StyledSelect';
import type { useQueryState } from '@/lib/hooks/useQueryState';
import { STORY_CATEGORIES, type StoryLibraryEntry } from '@/lib/story/storyLibrary';
import type { StoryMap } from '@/lib/story/storyMap';
import type { ChapterOpener } from './StoryMapView';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { useStoryWords } from './useStoryWords';

export default function StoryLibrary({ entries, map, chapters, query: [query, setQuery], category: [category, setCategory] }: {
  entries: StoryLibraryEntry[]; map: StoryMap; chapters: ChapterOpener;
  query: ReturnType<typeof useQueryState>; category: ReturnType<typeof useQueryState>;
}) {
  const { t } = useStoryWords();
  const officialStories = useOfficialStoryTitles();
  const officialNames = useOfficialRecordNames();
  const pictures = useMemo(() => new Map(map.elements.flatMap(element => element.type === 'picture' && element.link?.story && element.image ? [[element.link.story, element.image]] : [])), [map]);
  const all = useMemo(() => [...entries, ...(map.manga ?? []).map(comic => ({ id: comic.id, title: comic.title, url: comic.url, category: 'manga' as const }))], [entries, map]);
  const images = useMemo(() => new Map([...pictures, ...(map.manga ?? []).flatMap(comic => comic.image ? [[comic.id, comic.image] as const] : [])]), [pictures, map]);
  const options = [{ value: '', label: t('library.allCategories', { count: all.length }) }, ...STORY_CATEGORIES.map(([value]) => ({ value, label: t('library.categoryCount', { category: t(`category.${value}`), count: all.filter(entry => entry.category === value).length }) }))];
  const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase();
  const needle = normalize(query.trim());
  const groups = STORY_CATEGORIES.filter(([id]) => !category || category === id).map(([id]) => ({ id, title: t(`category.${id}`), entries: all.filter(entry => entry.category === id && (!needle || normalize(`${entry.title} ${entry.id} ${entry.category === 'manga' ? '' : officialStories.group(entry.id) ?? officialNames.eventName(entry.title)}`).includes(needle))) }));
  const count = groups.reduce((sum, group) => sum + group.entries.length, 0);
  return <div className="story-library">
    <StickyControls className="story-library-tools">
      <StyledSelect label={t('library.category')} value={category} onChange={setCategory} options={options} />
      <SearchInput className="story-library-search" label={t('library.search')} value={query} onChange={setQuery} placeholder={t('library.searchPlaceholder')} />
      <span className="hint story-library-count" role="status">{t('library.count', { count })}</span>
    </StickyControls>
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
        <h3 id={`story-category-${group.id}`}>{group.title} <span className="hint">{group.entries.length}</span></h3>
        <ul className="story-list">
          {group.entries.slice(0, visible - group.offset).map((entry, index) => {
            const title = entry.category === 'manga' ? undefined : officialStories.group(entry.id);
            const popup = entry.category !== 'manga' && chapters.has(entry.id);
            // The chapter dialog and map already use this small cover. Prefer
            // it over a full promotional banner in the 62px list slot only.
            const cover = images.get(entry.id);
            const image = cover && (!entry.image || entry.image.startsWith('/event-poster/')) ? `/${cover}` : entry.image;
            const read = popup && chapters.isRead?.(entry.id);
            const progress = popup ? chapters.progress?.(entry.id) : undefined;
            return <li key={entry.id}><a className={`story-list-card${entry.category === 'manga' ? ' is-manga' : ''}${read ? ' is-read' : ''}${entry.imageKind === 'portrait' ? ' has-portrait' : ''}`}
              data-read-state={progress?.kind}
              data-just-read={(read && chapters.justRead?.(entry.id)) || undefined}
              href={popup ? `/story?chapter=${encodeURIComponent(entry.id)}` : entry.url}
              target={popup ? undefined : '_blank'} rel={popup ? undefined : 'noopener noreferrer'}
              onClick={event => {
                if (!popup || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault(); chapters.open(entry.id);
              }}>
              {image && <ListThumbnail src={image} width={62} height={76}
                initial={entry.category === 'main' || group.offset + index < 5} />}
              <span className="story-list-title"><span lang={title ? officialStories.lang : undefined}>{title ?? (entry.category === 'manga' ? entry.title : officialNames.eventName(entry.title))}</span>{!popup && <span aria-label={words.t('library.newTab')}>↗</span>}</span>
              {popup && <span className="story-list-progress">{progress && words.progress(progress)}</span>}
            </a></li>;
          })}
        </ul>
      </section>)}
    </div>
    <LoadOnScroll shown={Math.min(visible, count)} total={count} onMore={() => setVisible(value => value + BATCH)} />
  </>;
}
