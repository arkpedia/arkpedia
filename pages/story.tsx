import ImportDialog from '@/components/account/ImportDialog';
import { EventVideos } from '@/components/events/EventVideos';
import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import PageHeader from '@/components/ui/PageHeader';
import InfoPopover from '@/components/ui/InfoPopover';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import StoryDataDialog from '@/components/story/StoryDataDialog';
import { chapterProgress, chapterRead, useStoryProgress } from '@/lib/story/storyProgress';
import ChapterDialog from '@/components/story/ChapterDialog';
import StoryMapView, { type ChapterOpener } from '@/components/story/StoryMapView';
import { withContentPage } from '@/lib/content/server';
import { useQueryState } from '@/lib/hooks/useQueryState';
import type { StoryLink, StoryMap } from '@/lib/story/storyMap';
import { storyChaptersForRelease, type StoryChapters } from '@/lib/story/storyChapters';
import type { StoryLibraryEntry } from '@/lib/story/storyLibrary';
import { OfficialStoryTitlesProvider } from '@/lib/story/useOfficialStoryTitles';
import { STORY_TEXT } from '@/components/story/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { slot, withSlots } from '@/components/pulls/withSlots';

/*
 * Where to read Arknights' story, and in what order: Timo's story reader, which has every
 * chapter of every server's script, and the Arknights Story Map, a community whiteboard of
 * which stories lead into which, drawn here with each story a link to its chapters: a popup of its
 * sections, a stage's Before and After side by side, each opening that part in the reader
 * (components/story/ChapterDialog.tsx), at /story?chapter=<group> so a chapter can be linked.
 */

const READER = 'https://arknights.timo.beer/index.html';

interface Props {
  /** The board, as scripts/imports/import_story_map.py reads it (lib/story/storyMap.ts). */
  map: StoryMap;
  /** Each chapter's sections (data/story-chapters.json). Absent from a release compiled before the
   *  popup: every story then links straight into the reader, as it did. */
  chapters?: StoryChapters;
  library?: StoryLibraryEntry[];
  chaptersComplete?: boolean;
}

export default function StoryPage({ map, chapters = {}, library: publishedLibrary = [] }: Props) {
  // Older releases may still carry fallback links from when the native reader was enabled.
  const library = useMemo(() => publishedLibrary.filter(entry => !entry.id.startsWith('native_')), [publishedLibrary]);
  const [chapter, setChapter] = useQueryState('chapter', '');
  const [viewQuery, setView] = useQueryState('view', 'map');
  const view = viewQuery === 'list' ? 'list' : 'map';
  useEffect(() => {
    if (view === 'list') document.body.removeAttribute('data-opening-view');
  }, [view]);
  const t = useSiteText(STORY_TEXT);
  const progress = useStoryProgress();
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
  const opener = useMemo<ChapterOpener>(() => ({ has: (story) => !!story && !!chapters[story]?.length && (links.has(story) || pictures.has(story)), open: setChapter,
    isRead: (story) => !!story && chapterRead(progress, story, chapters[story] ?? []),
    justRead: (story) => !!story && story === justRead,
    progress: (story) => story && chapters[story]?.length ? chapterProgress(progress, story, chapters[story]).status : undefined }), [chapters, links, pictures, setChapter, progress, justRead]);
  const entry = links.get(chapter);
  const shown = opener.has(chapter) ? { link: entry ? { title: entry.title, url: entry.url, story: entry.id } : pictures.get(chapter)!.link,
    image: pictures.get(chapter)?.image ?? (entry?.image && entry.imageKind === 'art' ? { src: entry.image, ratio: 1 } : null) } : null;
  return (
    <OfficialStoryTitlesProvider>
      <PageMeta title={t('page.title')} description={t('page.description')} path="/story" />
      <PageHeader eyebrow={t('page.eyebrow')} title={t('page.heading')} actions={
          <button type="button" className="ghost btn-sm" onClick={() => setTransfer(true)}>{t('page.transfer')}</button>
        }
        />
      <main>
        <section className="op-section story-links" aria-labelledby="story-read">
          <h2 id="story-read">{t('page.read')}</h2>
          <div className="story-link-grid">
            {/* The switch names the view it opens. Both labels sit in one grid cell, the
                other one hidden, so the button keeps the wider label's width in either view. */}
            <button type="button" className="filter-chip story-view-toggle" aria-controls="story-content" onClick={() => setView(view === 'list' ? 'map' : 'list')}>
              <span className="story-view-toggle-label" aria-hidden={view === 'list'}>
                {t('page.fullList')} <span className="filter-chip-count">{library.length + (map.manga?.length ?? 0)}</span>
              </span>
              <span className="story-view-toggle-label" aria-hidden={view !== 'list'}>{t('page.storyMap')}</span>
            </button>
            <Link prefetch={false} className="ghost" href="/manga">
              {t('page.manga')}
            </Link>
            <a className="ghost" href={READER} target="_blank" rel="noopener noreferrer">
              {t('page.reader')} <span aria-hidden="true">↗</span>
            </a>
            <button type="button" className="ghost" onClick={() => setGuide('1')}>{t('page.guide')} <span aria-hidden="true">▶</span></button>
          </div>
        </section>
        <section className="op-section" id="story-content" aria-labelledby="story-map">
          <div className="story-section-heading"><h2 id="story-map">{t(view === 'list' ? 'page.listHeading' : 'page.mapHeading')}</h2>
          {view === 'map' && <InfoPopover label={t('page.about')}><p>
            {withSlots(t('page.aboutSource', { source: slot('source') }), { source: <a href={map.source} target="_blank" rel="noopener noreferrer">{map.title}</a> })}
          </p><p>{t('page.aboutControls')}</p></InfoPopover>}</div>
          {chapter && !shown && <p className="hint" role="status">{withSlots(t('page.unavailable', { link: slot('link') }), { link: <a href={entry?.url ?? READER} target="_blank" rel="noopener noreferrer">{t('page.openReader')}</a> })}</p>}
          <StoryMapView map={map} chapters={opener} library={library} view={view} />
        </section>
      </main>
      {guide === '1' && <ImportDialog title={t('page.guide')} className="story-guide-dialog" onClose={() => setGuide('')}>
        <EventVideos className="story-guide-videos" run="launch" videos={[{ videoId: 'ew2htOBEyO0', title: t('page.guideVideo'), kind: 'video', published: '' }]} />
      </ImportDialog>}
      {shown && guide !== '1' && <ChapterDialog link={shown.link} image={shown.image} sections={chapters[chapter]} onClose={() => setChapter('')} onMark={onMark} />}
      {transfer && <StoryDataDialog onClose={() => setTransfer(false)} />}
    </OfficialStoryTitlesProvider>
  );
}

/* bundledWhenUnpublished: no release before this has /story, and on Vercel there is no data/
   to build it from. The builder reads only the map compiled into the bundle (a JSON import);
   once a release carries the page, the map comes from the release, so a change to the board
   reaches readers without a deployment. */
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/story', async () => {
  const { bundledStoryChapters, bundledStoryChaptersComplete, bundledStoryMap, bundledStoryLibrary } = await import('@/lib/story/storyMapData');
  return { props: { map: bundledStoryMap(), chapters: bundledStoryChapters(), chaptersComplete: bundledStoryChaptersComplete(), library: bundledStoryLibrary() } };
}, { bundledWhenUnpublished: true, finalize: async props => {
  // Releases exported before the library existed still get this deployment's complete list.
  const { storyLibraryArt } = await import('@/lib/story/storyLibraryArt');
  const { bundledStoryChapters, bundledStoryLibrary } = await import('@/lib/story/storyMapData');
  return { ...props, library: storyLibraryArt(props.library ?? bundledStoryLibrary(), props.map),
    chapters: storyChaptersForRelease(props.chapters ?? {}, bundledStoryChapters(), props.chaptersComplete === true) };
} });
