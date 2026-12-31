import { StoryArtwork } from '@/components/story/StoryArtwork';
import type { GetStaticProps } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { ContentImg } from '@/components/content/ContentImage';
import ListThumbnail, { useListImage } from '@/components/content/ListThumbnail';
import PageMeta from '@/components/layout/PageMeta';
import StoryNav from '@/components/story/StoryNav';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import StoryDataDialog from '@/components/story/StoryDataDialog';
import { STORY_TEXT } from '@/components/story/strings';
import { useMangaIndex, type ShelfBook } from '@/components/story/useMangaIndex';
import { withContentPage } from '@/lib/content/server';
import { useQueryState } from '@/lib/hooks/useQueryState';
import { storyMapLabelId } from '@/lib/i18n/recordEditorialText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useRecordEditorialText } from '@/lib/i18n/useRecordEditorialText';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { formatDayMonthYear } from '@/lib/pulls/format';
import { isComicPage, mangaChapterRead, mangaReaderUrl, useLatestMangaId, useMangaSeries } from '@/lib/story/mangaReader';
import type { StoryManga } from '@/lib/story/storyMap';
import { useStoryProgress } from '@/lib/story/storyProgress';
import styles from '@/components/story/MangaShelf.module.css';

interface Props { manga: StoryManga[] }
const normalize = (value: string) => value.normalize('NFKD').toLowerCase().replace(/[\p{M}’']/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
type Selection = { book: ShelfBook; place: string };

const action = (state: ShelfBook['state']) => state === 'read' ? 'shelf.reread' : state === 'partial' ? 'shelf.continue' : 'shelf.start';

function ReadingLink({ book: { state, url } }: Selection) {
  const t = useSiteText(STORY_TEXT);
  return <a className={styles.read} href={url}>
    {t(action(state))}
    <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M2 10h15M10 3l7 7-7 7"/></svg>
  </a>;
}

function ChapterArt({ src }: { src?: string }) {
  const { ready, ref } = useListImage(false);
  const [failed, setFailed] = useState(false);
  if (!isComicPage(src)) return null;
  return <ContentImg ref={ref} width={64} height={52} alt=""
    hidden={failed} src={!ready ? undefined : src + '?x-oss-process=image/resize,w_240/format,webp'}
    onError={() => setFailed(true)} />;
}

function Chapters({ selected, close }: { selected: Selection; close: () => void }) {
  const { book: { comic, title, done, bookmark }, place } = selected;
  const t = useSiteText(STORY_TEXT);
  const record = useRecordEditorialText('record-manga');
  const blurb = comic.description && record(comic.id, 'description', comic.description);
  const series = useMangaSeries(comic.id);
  const progress = useStoryProgress();
  return <ImportDialog title={title.text} titleLang={title.lang} onClose={close} className={styles.dialog}>
    <div className={styles.summary}>
      {comic.image && <ListThumbnail src={'/' + comic.image} width={966} height={654} initial />}
      <div>
        <Link href={'/story?story=' + encodeURIComponent(comic.id)} prefetch={false}>{place} · {t('shelf.map')} →</Link>
        {blurb && <details className={styles.blurb}>
          <summary>{t('shelf.about')}</summary>
          <p lang={blurb.lang}>{blurb.text}</p>
        </details>}
        <div className={styles.actions}>
          {series && <ReadingLink {...selected} />}
          <a href={comic.url} target="_blank" rel="noopener noreferrer">{t('shelf.official')}</a>
          {series === null && comic.latestUrl && comic.latestUrl !== comic.url && <a href={comic.latestUrl} target="_blank" rel="noopener noreferrer">{t('shelf.officialLatest')}</a>}
        </div>
      </div>
    </div>
    <div className={styles.contents}>
    {!series ? <p role="status">{t(series === undefined ? 'shelf.loading' : 'shelf.unavailable')}</p> : <>
      <div className={styles.heading}>
        <strong>{t('manga.all')}</strong><span>{t('shelf.completed', { done, total: series.chapters.length })}</span>
        {series.chapters.length > 1 && <a href={mangaReaderUrl(comic.id, series.chapters.at(-1)!.number, 1)}>{t('manga.latest')} →</a>}
      </div>
      <ol className={styles.chapters}>
        {series.chapters.map(chapter => {
          const read = mangaChapterRead(progress, comic.id, chapter.number);
          const here = bookmark?.chapter === chapter.number && bookmark.page <= chapter.pages && !read;
          const label = t('shelf.chapter', { number: chapter.number });
          return <li key={chapter.number} data-read={read} data-current={here}>
            <a href={mangaReaderUrl(comic.id, chapter.number, here ? bookmark.page : 1)}>
              <ChapterArt src={chapter.thumbnail} />
              <span>{read && '✓ '}{label}</span>
              <strong>{chapter.title && chapter.title !== label ? chapter.title : ''}</strong>
              <span>{here ? t('comic.progress', { page: bookmark.page, total: chapter.pages }) : t('shelf.pages', { count: chapter.pages })}</span>
            </a>
            <a href={chapter.url} target="_blank" rel="noopener noreferrer" aria-label={t('shelf.officialChapter', { number: chapter.number })}>↗</a>
          </li>;
        })}
      </ol>
    </>}
    </div>
  </ImportDialog>;
}

function Cover({ selection, open, featured, eager }: { selection: Selection; open: () => void; featured: boolean; eager: boolean }) {
  const { book: { comic, title, url, status, done, bookmark, state } } = selection;
  const t = useSiteText(STORY_TEXT);
  const locale = useSiteLocale();
  const record = useRecordEditorialText('record-manga');
  const blurb = featured && comic.description && record(comic.id, 'description', comic.description);
  return <li className={featured ? styles.feature : styles.book} data-comic={comic.id} data-read-state={state}>
    <a href={url} aria-label={t('manga.cover', { title: title.text })} className={styles.cover}>
      {comic.image ? <ListThumbnail src={'/' + comic.image} width={966} height={654} initial={eager} /> : <span lang={title.lang}>{title.text}</span>}
      {status.kind !== 'unread' && <span className={styles.bar} style={{ width: (status.kind === 'read' ? 100 : status.percent) + '%' }} />}
    </a>
    <div className={styles.body}>
      {featured && <div className={styles.meta}>
        <strong>{t(state === 'partial' ? 'shelf.current' : 'shelf.latest')}</strong>
        {comic.updated && <time dateTime={comic.updated}>{formatDayMonthYear(comic.updated, locale)}</time>}
      </div>}
      <h2><a href={url} lang={title.lang} aria-label={featured ? undefined : t(action(state)) + ' · ' + title.text}>{title.text}</a></h2>
      {blurb && <p lang={blurb.lang}>{blurb.text}</p>}
      <div className={styles.status}>
        {status.kind === 'read' ? '✓ ' + t('progress.read') : bookmark ? t('shelf.bookmark', { chapter: bookmark.chapter, page: bookmark.page })
          : done ? t('shelf.completed', { done, total: comic.chapters! }) : ''}
      </div>
      <div className={styles.actions}>
        {featured && <ReadingLink {...selection} />}
        <button type="button" className="btn-bare" aria-label={t('shelf.chapters', { title: title.text })} onClick={open}>
          <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M2 5h2m3 0h11M2 10h2m3 0h11M2 15h2m3 0h11"/></svg>
          {comic.chapters ? t('manga.chapters', { count: comic.chapters }) : t('manga.all')}
        </button>
        {!featured && comic.updated && <time dateTime={comic.updated}>{formatDayMonthYear(comic.updated, locale)}</time>}
      </div>
    </div>
  </li>;
}

export default function MangaPage({ manga }: Props) {
  const t = useSiteText(STORY_TEXT);
  const official = useOfficialRecordNames();
  const mapLabel = useRecordEditorialText('record-story-map');
  const [query, setQuery] = useQueryState('q');
  const [filter, setFilter] = useQueryState('status');
  const [selected, setSelected] = useQueryState('manga');
  const [transfer, setTransfer] = useState(false);
  const { books } = useMangaIndex(manga);
  const latest = useLatestMangaId();
  const selections = books.map(book => {
    const section = book.comic.section;
    const place = section ? official.faction(section) ?? mapLabel(storyMapLabelId(section), 'text', section).text : t('manga.unplaced');
    return { book, place };
  });
  const active = selections.find(s => s.book.comic.id === selected);
  const options = [
    { value: '', label: t('shelf.everything') }, { value: 'current', label: t('shelf.current') },
    { value: 'unread', label: t('progress.unread') }, { value: 'read', label: t('progress.read') },
  ];
  const tokens = normalize(query).split(' ').filter(Boolean);
  const current = ({ book }: Selection) => book.state === 'partial';
  const results = selections.filter(item => {
    const { book, place } = item;
    if (filter && (current(item) ? 'current' : book.status.kind) !== filter) return false;
    const terms = normalize([book.title.text, book.comic.title, place, book.comic.section].join(' '));
    return tokens.every(token => terms.includes(token));
  });
  const resume = results.find(item => item.book.comic.id === latest && current(item)) ?? results.find(current);
  const feature = !tokens.length && !filter ? resume ?? results[0] : undefined;
  const ordered = feature ? [feature, ...results.filter(item => item !== feature)] : results;
  return <StoryArtwork>
    <PageMeta title={t('manga.title')} description={t('manga.description')} path="/manga" />
    <StoryNav active="manga" />
    <main className={styles.main}>
      <div className={styles.tools}>
        <h1><span>{t('manga.heading')}</span></h1>
        <SegmentedControl className={styles.tabs} label={t('shelf.filter')} value={filter} onChange={setFilter} options={options} />
        <SearchInput className={styles.search} label={t('shelf.search')} value={query} onChange={setQuery} placeholder={t('shelf.searchHint')} />
        <StyledSelect className={styles.filter} label={t('shelf.filter')} value={filter} onChange={setFilter} options={options} />
        <button type="button" className={`btn-bare ${styles.transfer}`} title={t('page.transfer')} aria-label={t('page.transfer')} onClick={() => setTransfer(true)}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 16v4h16v-4M8 14V4m-4 4 4-4 4 4m4-4v10m-4-4 4 4 4-4" /></svg>
        </button>
      </div>
      {selected && !active && <p role="status">{t('shelf.missing')}</p>}
      {ordered.length ? <ul className={styles.shelf} aria-label={t('manga.list')}>
        {ordered.map((item, i) => <Cover key={item.book.comic.id} selection={item} open={() => setSelected(item.book.comic.id)} featured={item === feature} eager={i < 5} />)}
      </ul> : <p role="status">{t('shelf.empty')} <button type="button" className="btn-bare" onClick={() => { setQuery(''); setFilter(''); }}>{t('library.clear')}</button></p>}
    </main>
    {active && <Chapters key={selected} selected={active} close={() => setSelected('')} />}
    {transfer && <StoryDataDialog onClose={() => setTransfer(false)} />}
  </StoryArtwork>;
}

MangaPage.siteHeaderOnly = true;

async function mangaCatalogue(): Promise<Props> {
  const { storyCatalogueMap } = await import('@/lib/story/storyCatalogue');
  const manga = [...((await storyCatalogueMap()).manga ?? [])].sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''));
  return { manga };
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/manga', async () => ({
  props: await mangaCatalogue(),
}), { bundledWhenUnpublished: true, finalize: async props => {
  if (!('__contentRelease' in props)) return props;
  const { packagedStory } = await import('@/lib/story/storyCatalogue');
  return packagedStory ? { ...props, ...await mangaCatalogue() } : props;
} });
