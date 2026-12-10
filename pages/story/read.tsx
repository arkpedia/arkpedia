import { useEffect, useState } from 'react';
import type { GetStaticProps } from 'next';
import { useRouter } from 'next/router';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import StyledSelect from '@/components/ui/StyledSelect';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { withContentPage } from '@/lib/content/server';
import { nativeStoryData } from '@/lib/story/nativeStoryData';
import { nativeScriptUrl, parseNativeStory, type NativeStories, type StoryLine } from '@/lib/story/nativeStory';
import { setStoryPart, readStoryProgress, writeStoryProgress, useStoryProgress } from '@/lib/story/storyProgress';
import styles from '@/components/story/StoryReader.module.css';
import { STORY_TEXT } from '@/components/story/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { SaidError, saidOf, type Said } from '@/lib/i18n/said';

interface Props { chapters: NativeStories }
export default function StoryReader({ chapters }: Props) {
  const router = useRouter();
  const t = useSiteText(STORY_TEXT);
  const key = typeof router.query.chapter === 'string' ? router.query.chapter : '';
  const chapter = Object.hasOwn(chapters, key) ? chapters[key] : undefined;
  const position = typeof router.query.part === 'string' ? chapter?.sections.findIndex(section => String(section.index) === router.query.part) ?? -1 : 0;
  const selected = position < 0 ? undefined : chapter?.sections[position];
  const [loaded, setLoaded] = useState<{ url: string; lines: StoryLine[] }>({url:'',lines:[]});
  const [error, setError] = useState<Said<'loadFailed' | 'empty'> | null>(null);
  const [note, setNote] = useState('');
  const [attempt, setAttempt] = useState(0);
  const progress = useStoryProgress();
  const url = selected && chapter ? nativeScriptUrl(chapter.revision, selected.path) : '';
  const loading = !!url && loaded.url !== url && !error;
  useEffect(() => {
    setError(null);
    if (!url) return;
    const controller = new AbortController();
    void fetchAsset(url, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]) }).then(async response => {
      if (!response.ok) throw new SaidError('loadFailed', 'The story could not load.');
      const lines = parseNativeStory(await response.text());
      if (!lines.length) throw new SaidError('empty', 'This script has no readable text.');
      if (!controller.signal.aborted) setLoaded({url,lines});
    }).catch(reason => {if (!controller.signal.aborted) setError(saidOf(reason, 'loadFailed'));});
    return () => controller.abort();
  }, [url, attempt]);
  const choose = (index: number) => {
    const section = chapter?.sections[index];
    if (section) void router.push({ pathname: '/story/read', query: {chapter:key,part:section.index} }, undefined, {shallow:true});
  };
  const read = !!selected && !!progress[`native_${key}`]?.includes(selected.index);
  return <>
    <PageMeta title={chapter ? t('reader.titleNamed', { title: chapter.title }) : t('reader.title')} description={t('reader.description')} path="/story/read" noindex />
    <PageHeader className={styles.reader} eyebrow={t('reader.eyebrow')} title={chapter?.title ?? t('reader.title')} sub={t('reader.sub')} />
    <main className={styles.reader}>
      <div className={styles.topRow}>
        <Link className="ghost btn-sm" href={{pathname:'/story',query:{view:'list',q:chapter?.title??''}}}>{t('reader.library')}</Link>
        {chapter && selected && (
          <span className={styles.counter}>
            {t('reader.counter', { section: position + 1, total: chapter.sections.length })}
          </span>
        )}
      </div>
      {!chapter || !selected ? <div className="waiting-box"><h2>{t('reader.choose')}</h2><p>{t('reader.unavailable')}</p></div> : <>
        <div className={styles.toolbar}>
          <button type="button" className="ghost btn-sm" disabled={position === 0} onClick={() => choose(position - 1)}>{t('reader.previous')}</button>
          <StyledSelect label={t('reader.section')} value={String(selected.index)} onChange={value => choose(chapter.sections.findIndex(section => String(section.index) === value))} options={chapter.sections.map(section => ({value:String(section.index),label:[section.code,section.title,section.tag==='before'?t('chapter.before'):section.tag==='after'?t('chapter.after'):''].filter(Boolean).join(' · ')}))} />
          <button type="button" className="ghost btn-sm" disabled={position === chapter.sections.length-1} onClick={() => choose(position + 1)}>{t('reader.next')}</button>
        </div>
        <section className={`panel ${styles.sheet}`}>
          <header className={styles.sectionHead}>
            <h2 className="section-title">{[selected.code,selected.title].filter(Boolean).join(' · ')}</h2>
            {selected.tag && (
              <span className={styles.tag}>
                {selected.tag === 'before' ? t('reader.tagBefore') : selected.tag === 'after' ? t('reader.tagAfter') : selected.tag}
              </span>
            )}
          </header>
          {loading && <p className={styles.status} role="status">{t('reader.loading')}</p>}
          {error && <p className={styles.status} role="alert">{'text' in error ? error.text : t(`reader.${error.kind}`)} <button type="button" className="ghost btn-sm" onClick={() => setAttempt(value=>value+1)}>{t('reader.retry')}</button></p>}
          {loaded.url === url && !error && (
            <article className={styles.body} aria-label={t('reader.text')}>
              {loaded.lines.map((line,index) => (
                <p className={line.kind === 'choice' ? `${styles.line} ${styles.choice}` : styles.line} key={index}>
                  {line.speaker && <strong className={styles.speaker}>{line.speaker}</strong>}
                  {line.kind === 'choice' ? <em>{line.text}</em> : line.text}
                </p>
              ))}
            </article>
          )}
        </section>
        <div className={styles.footer}>
          <button type="button" className="ghost btn-sm" aria-pressed={read} disabled={loading || !!error} onClick={() => {
            try {setNote('');writeStoryProgress(setStoryPart(readStoryProgress(localStorage),`native_${key}`,selected.index,!read));}
            catch {setNote(t('reader.saveFailed'));}
          }}>{t(read?'reader.markUnread':'reader.markRead')}</button>
          {position < chapter.sections.length-1 && <button type="button" className="primary btn-sm" onClick={() => choose(position + 1)}>{t('reader.nextSection')}</button>}
          <a className={`ghost btn-sm ${styles.sourceLink}`} href={url} target="_blank" rel="noopener noreferrer">{t('reader.source')}</a>
        </div>
        {note && <p className={styles.status} role="status">{note}</p>}
      </>}
    </main>
  </>;
}
export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/story/read', async () => ({props:{chapters:nativeStoryData()}}), {bundledWhenUnpublished:true});
