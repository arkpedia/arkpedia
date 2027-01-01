import { StoryArtwork } from '@/components/story/StoryArtwork';
import ImportDialog from '@/components/account/ImportDialog';
import { EventVideos } from '@/components/events/EventVideos';
import PageMeta from '@/components/layout/PageMeta';
import StoryLanguageSelect from '@/components/story/StoryLanguageSelect';
import StoryNav from '@/components/story/StoryNav';
import utility from '@/components/story/StoryUtility.module.css';
import StoryTools from '@/components/story/StoryTools';
import { useMangaIndex } from '@/components/story/useMangaIndex';
import TerraMap from '@/components/story/TerraMap';
import InfoPopover from '@/components/ui/InfoPopover';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import StoryDataDialog from '@/components/story/StoryDataDialog';
import { useReaderBookmarks, type ReaderBookmark } from '@/lib/story/readerBookmarks';
import { chapterProgress, chapterRead, useStoryProgress } from '@/lib/story/storyProgress';
import { canonicalStoryPart, distinctStoryChapters, isStoryPartRead } from '@/lib/story/storyAliases';
import dynamic from 'next/dynamic';
import StoryMapView, { type ChapterOpener } from '@/components/story/StoryMapView';
import { withContentPage, withPageTransport } from '@/lib/content/server';
import { useQueryRecord, useQueryState } from '@/lib/hooks/useQueryState';
import { SHELF_DEFAULTS } from '@/lib/story/storyShelf';
import type { StoryLink } from '@/lib/story/storyMap';
import { storyChaptersForRelease } from '@/lib/story/storyChapters';
import { storyPageEntries, storyReaderEntries } from '@/lib/story/storyLibrary';
import { encodeStoryProps, restoreStoryProps, type StoryPageProps as Props } from '@/lib/story/storyPageData';
import { OfficialStoryTitlesProvider } from '@/lib/story/useOfficialStoryTitles';
import { STORY_TEXT } from '@/components/story/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { slot, withSlots } from '@/components/pulls/withSlots';

const ChapterDialog = dynamic(() => import('@/components/story/ChapterDialog'), { ssr: false });

// The map, original diagram and library share a single linkable chapter picker.
const READER = 'https://arknights.timo.beer/index.html';

export default function StoryPage({ map, chapters:publishedChapters, library: publishedLibrary = [] }: Props) {
  const chapters = useMemo(() => distinctStoryChapters(publishedChapters ?? {}), [publishedChapters]);
  const library = useMemo(() => storyReaderEntries(publishedLibrary), [publishedLibrary]);
  const [chapter, setChapter] = useQueryState('chapter', '');
  const [viewQuery, setView] = useQueryState('view', 'map');
  const view = viewQuery === 'list' || viewQuery === 'diagram' ? viewQuery : 'map';
  const returning = useRef(false);
  const showTerra = () => {
    returning.current = view === 'diagram';
    setView('map');
  };
  useClientLayoutEffect(() => {
    if (!returning.current || view !== 'map') return;
    returning.current = false;
    const map = document.getElementById('story-content');
    // A selected story already takes focus in TerraScene.
    if (map && !map.contains(document.activeElement)) {
      map.querySelector<HTMLElement>('[role="region"][tabindex="0"]')?.focus({ preventScroll: true });
    }
  }, [view]);
  // Read filters with the page so switching back to the list preserves a filtered search.
  const filters = useQueryRecord(SHELF_DEFAULTS);
  const [point, setPoint] = useQueryState('story');
  const [place, setPlace] = useQueryState('place');
  useEffect(() => {
    if (view === 'list') document.body.removeAttribute('data-opening-view');
  }, [view]);
  const t = useSiteText(STORY_TEXT);
  const progress = useStoryProgress();
  const bookmarks = useReaderBookmarks();
  const unfinished = useMemo(() => {
    const positions = new Map<string, ReaderBookmark>();
    for (const row of bookmarks) {
      const [id, part] = row;
      const primary = canonicalStoryPart(id, part);
      if (!positions.has(id) && !isStoryPartRead(id, part, progress[id]) && chapters[id]?.some(([index]) => index === primary)) {
        positions.set(id, primary === part ? row : [id, primary, row[2]]);
      }
    }
    return positions;
  }, [bookmarks, chapters, progress]);
  const manga = useMangaIndex(map.manga);
  const [transfer, setTransfer] = useState(false);
  const [guide, setGuide] = useQueryState('guide', '');
  // The map's picture for a chapter: its link (title, the reader's address) and its art.
  const pictures = useMemo(() => new Map(map.elements.flatMap((element) =>
    element.type === 'picture' && element.link?.story && element.link.url ? [[element.link.story, { link: element.link as StoryLink & { url: string; story: string },
      // Its box on the board has the picture's own shape: the dialog shows the cover whole at it.
      image: element.image && element.width > 0 && element.height > 0 ? { src: `/${element.image}`, ratio: element.width / element.height } : null }] as const] : [])), [map]);
  const links = useMemo(() => new Map(library.map(entry => [entry.id, entry])), [library]);
  /* A chapter the reader marked read in its dialog shows its mark come on once the dialog
     closes (styles/core/motion.css, U7): the map behind the dialog changed unseen. Whether it
     was read is taken at the reader's first press, when their progress has surely loaded,
     not when the dialog opened (a ?chapter= link opens it before the stored progress is
     read). Off once it has played, so switching to the list and back plays nothing. */
  const markedFrom = useRef<{ story: string; wasRead: boolean } | null>(null);
  const [justRead, setJustRead] = useState<string | null>(null);
  const onMark = useCallback(() => {
    if (markedFrom.current?.story === chapter) return;
    markedFrom.current = { story: chapter, wasRead: chapterRead(progress, chapter, chapters[chapter] ?? []) };
  }, [chapter, progress, chapters]);
  // Before paint, so the picture's first frame after the dialog closes is already the start.
  useClientLayoutEffect(() => {
    const from = markedFrom.current;
    if (!from || from.story === chapter) return;
    markedFrom.current = null;
    if (!from.wasRead && chapterRead(progress, from.story, chapters[from.story] ?? []) && !reducedMotion()) setJustRead(from.story);
  }, [chapter, progress, chapters]);
  useEffect(() => {
    if (!justRead) return;
    const timer = window.setTimeout(() => setJustRead(null), 700);
    return () => window.clearTimeout(timer);
  }, [justRead]);
  const opener = useMemo<ChapterOpener>(() => ({ manga: manga.byId, has: (story) => !!story && !!chapters[story]?.length && (links.has(story) || pictures.has(story)), open: setChapter,
    isRead: (story) => !!story && chapterRead(progress, story, chapters[story] ?? []),
    bookmarks: unfinished, sections: chapters,
    justRead: (story) => !!story && story === justRead,
    progress: (story) => story && chapters[story]?.length ? chapterProgress(progress, story, chapters[story]).status : undefined }), [chapters, links, pictures, setChapter, progress, justRead, manga, unfinished]);
  const entry = links.get(chapter);
  const shown = opener.has(chapter) ? { link: entry ? { title: entry.title, url: entry.url, story: entry.id } : pictures.get(chapter)!.link,
    image: pictures.get(chapter)?.image ?? (entry?.image && entry.imageKind === 'art' ? { src: entry.image, ratio: 1 } : null) } : null;
  const warning = chapter && !shown && <p className="hint" role="status">{withSlots(t('page.unavailable', { link: slot('link') }), { link: <a href={entry?.url ?? READER} target="_blank" rel="noopener noreferrer">{t('page.openReader')}</a> })}</p>;
  const tools = { reader: READER, onDiagram: () => setView('diagram'), onTransfer: () => setTransfer(true), onGuide: () => setGuide('1') };
  return (
    <StoryArtwork><OfficialStoryTitlesProvider>
      <PageMeta title={t('page.title')} description={t('page.description')} path="/story" />
      {view === 'map' ? <TerraMap map={map} library={links} chapters={opener} chapter={chapter} place={place} setPlace={setPlace} point={point} setPoint={setPoint}
        warning={warning} onList={() => setView('list')} {...tools} /> :
      <main className="story-archive" data-view={view}>
        <StoryNav active={view} inert={!!shown} onList={() => setView('list')} onMap={showTerra}>
          {view === 'diagram' && <InfoPopover label={t('page.about')}><p>
            {withSlots(t('page.aboutSource', { source: slot('source') }), { source: <a href={map.source} target="_blank" rel="noopener noreferrer">{map.title}</a> })}
          </p><p>{t('page.aboutControls')}</p></InfoPopover>}
          {view === 'list' && <StoryLanguageSelect surface="shelf" />}
          <StoryTools {...tools} onDiagram={view === 'diagram' ? undefined : tools.onDiagram} onMap={view === 'diagram' ? showTerra : undefined} />
        </StoryNav>
        <h1 className="story-access-title">{t(view === 'list' ? 'page.listHeading' : 'terra.diagramTitle')}</h1>
        {warning}
        <StoryMapView map={map} onMap={showTerra} chapters={opener} library={library} filters={filters} view={view === 'diagram' ? 'map' : 'list'} />
      </main>}

      {guide === '1' && <ImportDialog title={t('page.guide')} className={`story-guide-dialog ${utility.dialog} ${utility.guide}`} onClose={() => setGuide('')}>
        <EventVideos className="story-guide-videos" run="launch" videos={[{ videoId: 'ew2htOBEyO0', title: t('page.guideVideo'), kind: 'video', published: '' }]} />
      </ImportDialog>}
      {shown && guide !== '1' && <ChapterDialog key={chapter} link={shown.link} category={entry?.category} image={shown.image}
        search={view === 'list' ? filters[0].q : ''} sections={chapters[chapter]} onClose={() => setChapter('')} onMark={onMark} />}
      {transfer && <StoryDataDialog onClose={() => setTransfer(false)} />}
    </OfficialStoryTitlesProvider></StoryArtwork>
  );
}

StoryPage.siteHeaderOnly = true;
StoryPage.restorePageProps = restoreStoryProps;

export const getStaticProps = withPageTransport(withContentPage<Props>('/story', async () => {
  const { storyCatalogue } = await import('@/lib/story/storyCatalogue');
  return { props: await storyCatalogue() };
}, { bundledWhenUnpublished: true, finalize: async props => {
  const { packagedStory, storyCatalogue } = await import('@/lib/story/storyCatalogue');
  if (packagedStory && '__contentRelease' in props) props = { ...props, ...await storyCatalogue() };
  const { shippedStoryChapters, shippedStoryLibrary, storyMapAndLibrary } = await import('@/lib/story/storyMapData');
  const [library, fallback] = await Promise.all([
    props.library ?? shippedStoryLibrary(),
    props.chaptersComplete ? {} : shippedStoryChapters().then(data => data.chapters),
  ]);
  const { map, library: entries } = storyMapAndLibrary(props.map, storyReaderEntries(library));
  return { ...props, map, library: storyPageEntries(entries),
    chapters: storyChaptersForRelease(props.chapters ?? {}, fallback, props.chaptersComplete === true) };
} }), encodeStoryProps);
