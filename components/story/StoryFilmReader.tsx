import { useRef, useState } from 'react';
import Link from 'next/link';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { nativeReaderUrl, type StoryEpisode } from '@/lib/story/nativeStory';
import { filmPart } from '@/lib/story/storyFilms';
import { readStoryProgress, setStoryPart, writeStoryProgress } from '@/lib/story/storyProgress';
import type { useStoryTrail } from '@/lib/story/storyTrail';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { StoryReaderPanelVideo } from './StoryReaderPanelVideo';
import { ReaderExit } from './StoryReaderTools';
import { STORY_TEXT } from './strings';
import styles from './StoryReader.module.css';
import tools from './StoryReaderTools.module.css';
import film from './StoryReaderPanelVideo.module.css';

/** The 14-22 opening is its own chapter position, with no line number,
 * bookmark or transcript. Reuse the reader viewport and the ordinary cue
 * player without loading (or advancing) the following script. */
export default function StoryFilmReader({ next, library, origin }: {
  next:StoryEpisode; library:string; origin:ReturnType<typeof useStoryTrail>;
}) {
  const t = useSiteText(STORY_TEXT);
  const [active, setActive] = useState(true);
  const [failed, setFailed] = useState(false);
  const onward = useRef<HTMLAnchorElement>(null);
  const stage = [next.code, next.title, t('chapter.beforeFull')].filter(Boolean).join(' · ');
  useClientLayoutEffect(() => {
    if (!active) onward.current?.focus({ preventScroll:true });
  }, [active]);
  function close(ended:boolean) {
    setActive(false);
    if (!ended) return;
    try {
      writeStoryProgress(setStoryPart(readStoryProgress(localStorage), filmPart.chapter, filmPart.index, true));
      setFailed(false);
    } catch { setFailed(true); }
  }
  return <div data-mode="scene" data-story-film-active={active || undefined} className={styles.reader + ' ' + tools.dark}>
    <article className={styles.stage} aria-label={t('reader.scene')}>
      {active ? <StoryReaderPanelVideo film={filmPart.film} stage={stage} close={close} /> :
        <div className={film.after}>
          <ReaderExit back={library} origin={origin} />
          <strong>{stage}</strong>
          <button type="button" className={'btn-bare ' + tools.action} onClick={() => setActive(true)}>{t('reader.video.open')}</button>
          <Link ref={onward} prefetch={false} className={tools.action} href={nativeReaderUrl(filmPart.chapter, next.index) + '#line-0'}>
            {t('reader.trigger.continue', { stage:[next.code, t('chapter.afterFull')].join(' · ') })} <span aria-hidden="true">→</span>
          </Link>
          {failed && <p role="alert">{t('reader.saveFailed')}</p>}
        </div>}
    </article>
  </div>;
}
