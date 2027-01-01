import { fetchAsset } from '@/lib/assets/assetRetry';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useRouter } from 'next/router';
import StyledSelect from '@/components/ui/StyledSelect';
import { focusReaderPicker, ReaderExit, ReaderModes, Tool, useReaderFocus } from './StoryReaderTools';
import tools from './StoryReaderTools.module.css';
import { storyLinesSnapshot } from '@/lib/story/storySnapshot';
import { loadStoryEffects, patchStoryEffects } from '@/lib/story/storyEffectPackage';
import { storyReaderUrl } from '@/lib/story/storyRelease';
import { storyRowPosition } from '@/lib/story/storyRowAddress';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { nativeOnlyChapter, readerLink } from '@/lib/story/storyChapters';
import { nativeReaderUrl, nativeScriptUrl, type StoryStats, type StoryLine, type StoryEpisode } from '@/lib/story/nativeStory';
import { inferStoryAnswers, storyChoicePath, type StoryAnswers } from '@/lib/story/storyChoices';
import { readStoryLine, saveStoryLine, READER_BOOKMARKS_EVENT } from '@/lib/story/readerBookmarks';
import { setStoryPart, readStoryProgress, writeStoryProgress, useStoryProgress } from '@/lib/story/storyProgress';
import { currentVisit, useStoryDeparture, type useStoryTrail } from '@/lib/story/storyTrail';
import { STORY_TEXT } from './strings';

import { readFavorite, type StoryFavorite } from '@/lib/story/storyFavorites';
import { migrateLocalReplies, readReplies, saveReplies, STORY_REPLIES_EVENT } from '@/lib/story/storyReplies';
import { useReaderPreferences } from '@/lib/story/readerSettings';
import { FavoriteList, SavePassage } from './StoryFavorites';
import StoryAudio from './StoryAudio';
import StoryReaderTranscript, { captureTranscript } from './StoryReaderTranscript';
import StoryReaderScene from './StoryReaderScene';
import styles from './StoryReader.module.css';

type Mode = 'scene' | 'script';

function linkedLine(length: number) {
  const match = /^#(?:line|bookmark)-(\d+)$/.exec(location.hash);
  if (!match) return;
  const line = Number(match[1]);
  if (line < length) return line;
}

/** The route swaps the section, retaining the current reading session. */
export function useStoryReaderSettings() {
  const preferences = useReaderPreferences();
  useEffect(migrateLocalReplies, []);
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(''), 5000);
    return () => clearTimeout(id);
  }, [note]);
  const focus = useReaderFocus();
  // This ref lives on the reader page, beyond a single keyed section.
  // A copied #line-0 address carries no Continue intent.
  const continuation = useRef<string | undefined>(undefined);
  const { setClean } = focus;
  useEffect(() => {
    const saved = currentVisit()?.reader;
    if (saved) setClean(saved.clean);
  }, [setClean]);
  return { ...focus, ...preferences, note, setNote, continuation };
}

export default function StoryReader({ id, chapter, section, settings, origin }: {
  origin?: ReturnType<typeof useStoryTrail>;
  id: string; chapter: StoryStats; section: StoryEpisode; settings: ReturnType<typeof useStoryReaderSettings>;
}) {
  const { clean, toggleControls, mode, fontSize, update, note, setNote, continuation } = settings;
  const t = useSiteText(STORY_TEXT);
  const router = useRouter();
  const url = storyReaderUrl(id + '/' + section.index);
  const [lines, setLines] = useState<StoryLine[] | null>();
  const [attempt, setAttempt] = useState(0);
  const [answers, setAnswers] = useState<StoryAnswers>({});
  const [index, setIndex] = useState(0);
  const [ending, setEnding] = useState<StoryLine>();
  const effectsActive = useRef(false);
  const [filmActive, setFilmActive] = useState(false);
  const path = useMemo(() => lines && storyChoicePath(lines, answers), [lines, answers]);
  const indices = path?.indices;
  // Old bookmarks may point to a predicate tag that no longer has a row.
  const match = indices?.findIndex(n => n >= index) ?? 0;
  const position = match >= 0 ? match : Math.max(0, (indices?.length ?? 0) - 1);
  const number = indices?.[position] ?? index;
  const rowId = lines?.[number]?.rowId ?? number;
  const waiting = !!lines?.[number]?.decision?.length && answers[number] === undefined;
  const lastTurn = useRef<number | undefined>(undefined);
  const restoreLine = useCallback((source: StoryLine[], line: number, play = false) => {
    lastTurn.current = undefined;
    setTurn(play && !reducedMotion());
    setEnding(undefined);
    const favorite = location.hash === '#bookmark-' + line ? readFavorite({ id, part:section.index, line }) : undefined;
    const saved = favorite?.revision === chapter.revision && favorite.answers
      ? favorite.answers : readReplies(id, section.index, chapter.revision, source);
    const target = Math.max(0, storyRowPosition(source, line));
    setAnswers(inferStoryAnswers(source, target, saved));
    setIndex(target);
  }, [chapter.revision, id, section.index]);
  const reduced = useReducedMotion();
  const [turn, setTurn] = useState(false);
  // Settle the current turn on a preference change. Later deliberate
  // turns still animate the picture in both modes.
  useClientLayoutEffect(() => { setTurn(false); }, [reduced, mode]);
  const navigating = useRef(false);
  const [resume] = useState(() => {
    const saved = currentVisit()?.reader;
    return saved?.chapter === id && saved.part === section.index ? saved : undefined;
  });
  useStoryDeparture(visit => {
    if (!lines) return;
    visit.reader = { chapter: id, part: section.index, line: rowId, mode, clean, fontSize,
      transcript: captureTranscript(),
      dialogue: document.querySelector('[data-reader-dialogue]')?.scrollTop };
  });
  const progress = useStoryProgress();
  const read = !!progress[id]?.includes(section.index);
  const current = chapter.sections.indexOf(section);
  const next = chapter.sections[current + 1];
  const chosen = useRef(false);
  const warning = t('reader.saveFailed');
  const save = useCallback((line:number) => {
    chosen.current = true;
    if (!saveStoryLine(id, section.index, line)) setNote(warning);
  }, [id, section.index, setNote, warning]);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timeout = setTimeout(() => controller.abort(), 18000);
    // Load the compatibility supplement alongside the selected script.
    // Keep its generated JSON out of the reader's initial route bundle.
    Promise.all([fetchAsset(url, { signal:controller.signal,
      cache: process.env.NEXT_PUBLIC_LOCAL_TERRA_ART === '1' ? 'no-cache' : 'default' }).then(response => response.ok ? response.json() : null),
    loadStoryEffects(id, section.index)])
      .then(([data, effects]) => {
        if (!active) return;
        if (!Array.isArray(data) || !data.length) { setLines(null); return; }
        const source = patchStoryEffects(effects, id, section.index, data);
        const link = linkedLine(source.length);
        const saved = readStoryLine(id, section.index);
        const start = resume?.line ?? link ?? saved ?? 0;
        const fresh = !resume && link === undefined && saved === undefined && !location.hash;
        const continued = !resume && link === 0 && location.hash === '#line-0' && continuation.current === url;
        continuation.current = undefined;
        if (resume || link !== undefined && location.hash.startsWith('#bookmark-')) chosen.current = true;
        else if (link !== undefined) save(link);
        restoreLine(source, start < source.length ? start : 0, fresh || continued);
        setLines(storyLinesSnapshot(source, id, section.cast));
      })
      .catch(() => { if (active) setLines(null); })
      .finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [url, attempt, id, section.index, section.cast, save, resume, restoreLine, continuation]);

  // Native fragment jumps and Next links keep this section mounted.
  // Follow the existing history entry without fetching or writing another.
  useEffect(() => {
    if (!lines) return;
    const follow = () => {
      const line = linkedLine(lines.length);
      if (line === undefined) return;
      setTurn(false);
      restoreLine(lines, line);
      if (location.hash.startsWith('#bookmark-')) chosen.current = true;
      else save(line);
    };
    window.addEventListener('hashchange', follow);
    router.events.on('hashChangeComplete', follow);
    return () => {
      window.removeEventListener('hashchange', follow);
      router.events.off('hashChangeComplete', follow);
    };
  }, [lines, router.events, save, restoreLine]);

  // An account restore can arrive after the chapter. Never displace a deep
  // link, a turn or the reader's own jump with an older position.
  useEffect(() => {
    if (!lines || chosen.current) return;
    const restore = (event?: Event) => {
      if (chosen.current) return;
      const saved = readStoryLine(id, section.index);
      if (saved !== undefined && saved < lines.length && (saved !== rowId || event?.type === STORY_REPLIES_EVENT)) restoreLine(lines, saved);
    };
    restore();
    window.addEventListener(STORY_REPLIES_EVENT, restore);
    window.addEventListener(READER_BOOKMARKS_EVENT, restore);
    window.addEventListener('storage', restore);
    return () => {
      window.removeEventListener(STORY_REPLIES_EVENT, restore);
      window.removeEventListener(READER_BOOKMARKS_EVENT, restore);
      window.removeEventListener('storage', restore);
    };
  }, [lines, id, section.index, rowId, restoreLine]);

  const seek = useCallback((line: number, animate = false, selection = answers) => {
    if (!lines || line < 0 || line >= lines.length) return;
    lastTurn.current = undefined;
    setEnding(undefined);
    setTurn(animate && !reduced);
    setIndex(line);
    const target = lines[line].rowId ?? line;
    save(target);
    // A People deep link should reopen on the latest deliberate turn.
    if (location.hash.startsWith('#bookmark-') || selection !== answers) {
      if (!saveReplies({ id, part:section.index, revision:chapter.revision, answers:selection })) setNote(warning);
    }
    if (/^#(?:line|bookmark)-\d+$/.test(location.hash)) {
      // Pages Router replays its stored URL on popstate, including the
      // original deep-link fragment unless it too follows the line.
      const href = location.pathname + location.search + '#line-' + target;
      history.replaceState({ ...history.state, as: href, url: href }, '', href);
    }
  }, [lines, save, answers, id, section.index, chapter.revision, setNote, warning, reduced]);
  const answered = useRef(false);
  useClientLayoutEffect(() => {
    if (!answered.current) return;
    answered.current = false;
    const target = document.querySelector<HTMLElement>('[data-line] [aria-pressed=true]') ??
      document.querySelector<HTMLElement>('[data-line] button') ??
      document.querySelector<HTMLElement>('[data-reader-dialogue]');
    target?.focus({ preventScroll: true });
  }, [answers]);
  const choose = useCallback((line: number, option: number) => {
    if (!lines?.[line]?.decision?.[option]) return;
    const nextAnswers = { ...answers, [line]: option };
    const route = storyChoicePath(lines, nextAnswers);
    const target = route.indices.find(n => n > line) ?? line;
    answered.current = true;
    setAnswers(nextAnswers);
    seek(target, target !== line, nextAnswers);
  }, [answers, lines, seek]);
  function move(line: number) {
    if (!indices || indices[line] === undefined || (waiting && line > position)) return;
    const now = performance.now();
    // Measure rapid forward turns against the previous forward input.
    // The clock starts at navigation, which can be less than 115 ms ago.
    const forward = line === position + 1;
    seek(indices[line], forward && (lastTurn.current == null || now - lastTurn.current > 115));
    if (forward) lastTurn.current = now;
  }
  function switchMode(value: Mode) {
    if (!update({ mode:value })) setNote(t('reader.settingsFailed'));
  }
  function resize(size: number) {
    if (!update({ fontSize:Math.max(16, Math.min(26, size)) })) setNote(t('reader.settingsFailed'));
  }
  function jumpBookmark(row: StoryFavorite) {
    if (!lines || row.line >= lines.length) { setNote(t('reader.unavailable')); return; }
    chosen.current = true;
    setTurn(false);
    const href = location.pathname + location.search + '#bookmark-' + row.line;
    history.replaceState({ ...history.state, as: href, url: href }, '', href);
    restoreLine(lines, row.line);
  }
  function mark(value: boolean) {
    try {
      writeStoryProgress(setStoryPart(readStoryProgress(localStorage), id, section.index, value));
      setNote('');
      return true;
    } catch { setNote(t('reader.saveFailed')); return false; }
  }
  function go(part: number) {
    void router.push(nativeReaderUrl(id, part), undefined, { shallow:true, scroll:true });
  }
  function finish() {
    if (waiting || navigating.current) return;
    if (!read) mark(true);
    navigating.current = true;
    // Continuing starts at the first line, even on a previously visited part.
    // Picking a section in the toolbar still resumes its saved position.
    const target = next ? { chapter:id, part:next.index } : chapter.next;
    continuation.current = target ? storyReaderUrl(target.chapter + '/' + target.part) : undefined;
    const transition = target
      ? router.push(nativeReaderUrl(target.chapter, target.part) + '#line-0', undefined, { shallow:true, scroll:false })
      : router.push(library);
    void transition.then(ok => { if (!ok) continuation.current = undefined; }, () => {
      continuation.current = undefined;
    }).finally(() => { navigating.current = false; });
  }
  const tag = (episode: StoryEpisode) => episode.tag === 'before' ? t('chapter.beforeFull') : episode.tag === 'after' ? t('chapter.afterFull') : '';
  const finishLabel = t(next ? 'reader.nextSection' : chapter.next ? 'reader.nextChapter' : 'reader.finish');
  const sources = <div className={styles.sources}>
    {!nativeOnlyChapter(chapter.url) && <a target="_blank" rel="noopener noreferrer" href={readerLink(chapter.url, section.index)}>{t('page.reader')} ↗</a>}
    <a target="_blank" rel="noopener noreferrer" href={nativeScriptUrl(chapter.revision, section.path)}>{t('reader.source')}</a>
  </div>;
  const markLabel = t(read ? 'reader.markUnread' : 'reader.markRead');
  const [restoreScroll, setRestoreScroll] = useState(resume);
  useEffect(() => {
    if (lines) setRestoreScroll(undefined);
  }, [lines]);
  const scene = mode === 'scene';
  const focused = clean && lines !== null;
  const library = '/story?view=list&chapter=' + encodeURIComponent(id);
  return <div data-mode={mode} data-focus={focused || undefined} className={styles.reader + (scene ? ' ' + tools.dark : '')}>
    {focused && <div className={styles.reveal}><Tool label={t('reader.resume')} icon="restore" shortcut="H" onClick={toggleControls} /></div>}
    <div className={styles.controls}>
      <div className={styles.back}><ReaderExit back={library} origin={origin} /></div>
      <div className={styles.navigation} data-story-section="" onClickCapture={focusReaderPicker}>
        <Tool icon="prev" label={t('reader.previous')} disabled={current === 0} onClick={() => go(chapter.sections[current - 1].index)} />
        <StyledSelect className={tools.picker} label={t('reader.section')} value={String(section.index)} onChange={value => go(Number(value))}
          renderValue={option => <span className={styles.caption}><span>{chapter.title}</span>{option.label}</span>}
          options={chapter.sections.map(item => ({ value:String(item.index), label:[item.code, item.title, tag(item)].filter(Boolean).join(' · ') }))} />
        <Tool icon="next" label={t('reader.next')} disabled={!next} onClick={() => go(next.index)} />
      </div>
      <ReaderModes<Mode> value={mode} onChange={switchMode} label={t('reader.mode')}
        options={[{ value:'scene', label:t('reader.scene') }, { value:'script', label:t('reader.script') }]} />
      <div className={styles.sizes}>
        <Tool disabled={fontSize <= 16} label={t('reader.smaller')} onClick={() => resize(fontSize - 2)}>A−</Tool>
        <Tool disabled={fontSize >= 26} label={t('reader.larger')} onClick={() => resize(fontSize + 2)}>A+</Tool>
        {path && <StoryAudio chapter={id} part={section.index} effectsActive={effectsActive} filmActive={filmActive} ending={ending}
          index={ending && position === path.lines.length - 1 ? position + 1 : position} number={rowId} lines={path.lines} />}
        <FavoriteList active={lines ? { id, part:section.index, chapter, lines } : undefined} onJump={jumpBookmark} />
        <Tool icon={read ? 'done' : 'mark'} disabled={!lines} label={markLabel} pressed={read} onClick={() => mark(!read)}><span>{markLabel}</span></Tool>
        <Tool icon="focus" shortcut="H" disabled={!lines} label={t('reader.focusReading')} onClick={toggleControls}>
          <span>{t('reader.focusReading')}</span>
        </Tool>
      </div>
      <div className={styles.exit}><ReaderExit /></div>
    </div>
    {note && <p role="status" className={styles.warning}>{note}</p>}
    {lines === undefined ? <p role="status">{t('reader.loading')}</p> : !lines || !path || !indices || !path.lines.length
      ? <div className={tools.notice} role="alert">{t('reader.loadFailed')} <button className="ghost btn-sm" onClick={() => { setLines(undefined); setAttempt(value => value + 1); }}>{t('reader.retry')}</button>{sources}</div>
      : <>
        <StoryReaderScene {...{ chapter, section, indices, move, seek, turn, finish, finishLabel, sources, waiting, choose, ending, setEnding, library, effectsActive, setFilmActive, next }}
          bookmark={<SavePassage row={{ id, part:section.index, line:rowId, revision:chapter.revision, answers }} onMessage={setNote} />}
          lines={path.lines} index={position} total={lines.length} answer={answers[number]}
          size={fontSize} script={!scene} initialScroll={restoreScroll?.dialogue} />
        {!scene && <StoryReaderTranscript {...{ indices, section, fontSize, answers, choose }} lines={path.lines} index={position} onLine={seek} initialScroll={restoreScroll?.transcript}>
          <div className={styles.end}>
            <span>{t('chapter.minutes', { count: section.minutes })}</span>
            <span>{t('reader.sub')}</span>
            {sources}
          </div>
        </StoryReaderTranscript>}
      </>}
  </div>;
}
