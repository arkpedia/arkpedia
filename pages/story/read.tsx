import { StoryArtwork } from '@/components/story/StoryArtwork';
import { useEffect, useState } from 'react';
import type { GetStaticProps } from 'next';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import PageMeta from '@/components/layout/PageMeta';
import { ReaderExit } from '@/components/story/StoryReaderTools';
import tools from '@/components/story/StoryReaderTools.module.css';
import { withContentPage } from '@/lib/content/server';
import { nativeStoryData } from '@/lib/story/nativeStoryData';
import { nativeOnlyChapter } from '@/lib/story/storyChapters';
import { nativeReaderUrl, useStoryStats, type NativeStories } from '@/lib/story/nativeStory';
import { useStoryTrail } from '@/lib/story/storyTrail';
import { filmPart, filmSuccessor } from '@/lib/story/storyFilms';
import { StoryTitlesContext, useReadingTitles } from '@/lib/story/useOfficialStoryTitles';
import { useStoryProgress } from '@/lib/story/storyProgress';
import { distinctStorySections, isStoryPartRead } from '@/lib/story/storyAliases';
import { resumeStory, useReaderBookmarks } from '@/lib/story/readerBookmarks';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { useStoryReaderSettings } from '@/components/story/useStoryReaderSettings';
import { STORY_TEXT } from '@/components/story/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';

function ReaderLoading() {
  const t = useSiteText(STORY_TEXT);
  return <p role="status">{t('reader.loading')}</p>;
}

// The query and the selected chapter resolve only after hydration.
const StoryReader = dynamic(() => import('@/components/story/StoryReader'), { ssr: false, loading: ReaderLoading });
const StoryFilmReader = dynamic(() => import('@/components/story/StoryFilmReader'), { ssr: false, loading: ReaderLoading });
const MangaReader = dynamic(() => import('@/components/story/MangaReader'), { ssr: false, loading: ReaderLoading });
interface Props { chapters?: NativeStories; comics?: Record<string, string> }
export default function StoryReaderPage({ comics }: Props) {
  const { query } = useRouter();
  // Let an initial account restore settle before fixing a chapter-only link
  // or writing the manga's opening page. A stalled account request must never block reading.
  const { status } = useCloudSync();
  const [elapsed, setElapsed] = useState(false);
  useEffect(() => {
    if (status !== 'loading') return;
    const timer = window.setTimeout(() => setElapsed(true), 900);
    return () => window.clearTimeout(timer);
  }, [status]);
  const restoring = status === 'loading' && !elapsed;
  if (query.manga !== undefined) {
    const id = typeof query.manga === 'string' ? query.manga : '';
    return <StoryArtwork><MangaReader key={id} id={id} restoring={restoring} source={comics && Object.hasOwn(comics, id) ? comics[id] : undefined} /></StoryArtwork>;
  }
  return <StoryArtwork><ScriptReaderPage restoring={restoring} pending={status === 'loading'} /></StoryArtwork>;
}

function ScriptReaderPage({ restoring, pending }: { restoring: boolean; pending: boolean }) {
  const router = useRouter();
  const settings = useStoryReaderSettings();
  const titles = useReadingTitles(settings.language.language);
  const back = useStoryTrail();
  const t = useSiteText(STORY_TEXT);
  const key = typeof router.query.chapter === 'string' ? router.query.chapter : '';
  const chapter = useStoryStats(key);
  const progress = useStoryProgress();
  const bookmarks = useReaderBookmarks();
  const part = router.query.part;
  const visible = chapter && part === undefined ? distinctStorySections(key, chapter.sections) : undefined;
  const saved = visible && resumeStory(bookmarks, key, visible.map(section => section.index), progress[key]);
  const selected = part === undefined
    ? visible?.find(section => saved ? section.index === saved[1] : !isStoryPartRead(key, section.index, progress[key])) ?? visible?.[0]
    : chapter?.sections.find(section => String(section.index) === part);
  const opening = chapter && !selected && part === String(filmPart.index) && filmSuccessor(key, chapter.sections);
  const loading = !router.isReady || chapter === undefined || restoring;
  useEffect(() => {
    // A chapter-only link resolves to a fixed part before the reader starts toggling progress.
    if (!loading && !pending && selected && part === undefined) {
      const line = /^#line-\d+$/.test(location.hash) ? location.hash : '';
      void router.replace(nativeReaderUrl(key, selected.index) + line, undefined, { shallow:true, scroll:false });
    }
  }, [key, part, router, selected, loading, pending]);
  const library = key ? '/story?view=list&chapter=' + encodeURIComponent(key) : '/story?view=list';
  const title = chapter ? t('reader.titleNamed', { title: titles.group(key) ?? chapter.title }) : t('reader.title');
  const filmTitle = opening && titles.section(key, opening.code, opening.title, filmPart.index);
  return <StoryTitlesContext.Provider value={titles}>
    <PageMeta title={title} description={t('reader.description')} path="/story/read" noindex />
    <main className={tools.shell}>
      <h1 className="story-access-title">{title}</h1>
      {(loading || !chapter || !selected && !opening) && <div className={tools.notice}><ReaderExit back={library} origin={back} /><ReaderExit /></div>}
      {loading ? <ReaderLoading /> : opening
        ? <StoryFilmReader next={filmTitle ? { ...opening, title:filmTitle } : opening} library={library} origin={back} /> : chapter && selected
        ? <StoryReader key={key + '/' + selected.index} id={key} chapter={chapter} section={selected} settings={settings} origin={back} />
        : <div className="waiting-box"><h2>{t('reader.choose')}</h2><p>{t('reader.unavailable')}</p>
          {(!chapter || !nativeOnlyChapter(chapter.url)) && <a className="ghost btn-sm" href={chapter?.url ?? 'https://arknights.timo.beer/'} target="_blank" rel="noopener noreferrer">{t('page.openReader')}</a>}
        </div>}
    </main>
  </StoryTitlesContext.Provider>;
}
StoryReaderPage.siteHeaderOnly = true;

async function readerCatalogue(): Promise<Props> {
  const { packagedStory, storyCatalogueMap } = await import('@/lib/story/storyCatalogue');
  const comics = Object.fromEntries(((await storyCatalogueMap()).manga ?? []).map(comic => [comic.id, comic.url]));
  return packagedStory ? { comics } : { chapters: nativeStoryData(), comics };
}

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/story/read', async () => ({
  props: await readerCatalogue(),
}), { bundledWhenUnpublished: true, finalize: async props => {
  if (!('__contentRelease' in props)) return props;
  const { packagedStory } = await import('@/lib/story/storyCatalogue');
  return packagedStory ? { ...props, ...await readerCatalogue() } : props;
} });
