import type { useStoryReaderSettings } from './useStoryReaderSettings';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useRouter } from 'next/router';
import StyledSelect from '@/components/ui/StyledSelect';
import { focusReaderPicker, readerKeyBlocked, readerOverlayOpen, ReaderExit, ReaderModes, Tool, useAutoIdle } from './StoryReaderTools';
import { filmPart } from '@/lib/story/storyFilms';
import tools from './StoryReaderTools.module.css';
import { storyLinesSnapshot } from '@/lib/story/storySnapshot';
import { loadStoryEffects, patchStoryEffects } from '@/lib/story/storyEffectPackage';
import { storyReaderUrl } from '@/lib/story/storyRelease';
import { storyRowPosition } from '@/lib/story/storyRowAddress';
import { useOfficialStoryTitles } from '@/lib/story/useOfficialStoryTitles';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { nativeOnlyChapter, readerLink } from '@/lib/story/storyChapters';
import { nativeReaderUrl, nativeScriptUrl, type StoryStats, type StoryLine, type StoryEpisode } from '@/lib/story/nativeStory';
import { inferStoryAnswers, storyChoicePath, type StoryAnswers } from '@/lib/story/storyChoices';
import { readStoryLine, saveStoryLine, READER_BOOKMARKS_EVENT } from '@/lib/story/readerBookmarks';
import { setStoryPart, readStoryProgress, writeStoryProgress, useStoryProgress } from '@/lib/story/storyProgress';
import { canonicalStoryPart, distinctStorySections, isStoryPartRead } from '@/lib/story/storyAliases';
import { currentVisit, useStoryDeparture, type useStoryTrail } from '@/lib/story/storyTrail';
import { STORY_TEXT } from './strings';

import { readFavorite, setStoryFavorite, type StoryFavorite } from '@/lib/story/storyFavorites';
import { readReplies, saveReplies, STORY_REPLIES_EVENT } from '@/lib/story/storyReplies';
import { defaultReaderOptions } from '@/lib/story/readerSettings';
import { canAutoRead } from '@/lib/story/readerNavigation';
import { StoryTextContext, useRegionalScript } from './StoryReaderLanguage';
import { DialogueLog, ReadingSettings } from './StoryReaderOptions';
import { StoryTerms } from './StoryTerms';
import { FavoriteList, SavePassage } from './StoryFavorites';
import StoryAudio from './StoryAudio';
import { useDoctorLines } from './StoryDoctorSetting';
import StoryReaderTranscript, { captureTranscript } from './StoryReaderTranscript';
import StoryReaderScene from './StoryReaderScene';
import styles from './StoryReader.module.css';

type Mode = 'scene' | 'script';
type Panel = 'log' | 'settings' | 'help';

function linkedLine(length: number) {
  const match = /^#(?:line|bookmark)-(\d+)$/.exec(location.hash);
  if (!match) return;
  const line = Number(match[1]);
  if (line < length) return line;
}

export default function StoryReader({ id, chapter, section, settings, origin }: {
  origin?: ReturnType<typeof useStoryTrail>;
  id: string; chapter: StoryStats; section: StoryEpisode; settings: ReturnType<typeof useStoryReaderSettings>;
}) {
  const { clean, toggleControls, mode, fontSize, update, note, setNote, continuation, full, toggleFull,
    options = defaultReaderOptions } = settings;
  const t = useSiteText(STORY_TEXT);
  const titles = useOfficialStoryTitles();
  const chapterName = titles.group(id);
  const sectionName = (item:StoryEpisode) => titles.section(id, item.code, item.title, item.index);
  const displaySection = (item:StoryEpisode) => {
    const title = sectionName(item);
    return title ? { ...item, title } : item;
  };
  const router = useRouter();
  const url = storyReaderUrl(id + '/' + section.index);
  const [originalLines, setLines] = useState<StoryLine[] | null>();
  const english = useDoctorLines(originalLines, id, section.index);
  const language = useRegionalScript(english, chapter.revision, id, section.index, section.path, settings.language);
  const { lines, status } = language;
  const compare = mode === 'script' && options.parallelEnglish;
  useEffect(() => {
    if (status !== 'reader.languageMissing' && status !== 'reader.languageFailed' && status !== 'reader.languageReflowed') return;
    const warning = t(status) + (compare && status === 'reader.languageReflowed' ? ' ' + t('reader.parallelReflow') : '');
    setNote(warning);
    return () => setNote(previous => previous === warning ? '' : previous);
  }, [status, setNote, t, compare]);
  const [attempt, setAttempt] = useState(0);
  const [answers, setAnswers] = useState<StoryAnswers>({});
  const [index, setIndex] = useState(0);
  const [ending, setEnding] = useState<StoryLine>();
  const effectsActive = useRef(false);
  const [filmActive, setFilmActive] = useState(false);
  const [automatic, setAutomatic] = useState(false);
  const [artwork, setArtwork] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  // A language or Doctor change should never restart sound or an animation.
  const media = useMemo(() => originalLines && storyChoicePath(originalLines, answers), [originalLines, answers]);
  const path = useMemo(() => lines === originalLines ? media : lines && storyChoicePath(lines, answers),
    [lines, originalLines, media, answers]);
  const indices = media?.indices;
  // Old bookmarks may point to a predicate tag that no longer has a row.
  const match = indices?.findIndex(n => n >= index) ?? 0;
  const position = match >= 0 ? match : Math.max(0, (indices?.length ?? 0) - 1);
  const number = indices?.[position] ?? index;
  const rowId = lines?.[number]?.rowId ?? number;
  const waiting = !!lines?.[number]?.decision?.length && answers[number] === undefined;
  const lastTurn = useRef<number | undefined>(undefined);
  const restoreLine = useCallback((source: StoryLine[], line: number, play = false) => {
    lastTurn.current = undefined;
    setAutomatic(false);
    setArtwork(false);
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
  const read = isStoryPartRead(id, section.index, progress[id]);
  const visible = distinctStorySections(id, chapter.sections);
  const primary = canonicalStoryPart(id, section.index);
  const current = visible.findIndex(item => item === section || item.index === primary);
  const next = visible[current + 1];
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

  const seek = useCallback((line: number, animate = false, selection = answers, auto = false) => {
    if (!lines || line < 0 || line >= lines.length) return;
    setAutomatic(auto);
    setArtwork(false);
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
  const choose = useCallback((line: number, option: number, auto = false) => {
    if (!lines?.[line]?.decision?.[option]) return;
    const nextAnswers = { ...answers, [line]: option };
    const route = storyChoicePath(lines, nextAnswers);
    const target = route.indices.find(n => n > line) ?? line;
    setAnswers(nextAnswers);
    seek(target, target !== line, nextAnswers, auto && target !== line);
  }, [answers, lines, seek]);
  function move(line: number, auto = false) {
    if (!indices || indices[line] === undefined || (waiting && line > position)) return;
    const now = performance.now();
    // Measure rapid forward turns against the previous forward input.
    // The clock starts at navigation, which can be less than 115 ms ago.
    const forward = line === position + 1;
    seek(indices[line], forward && (lastTurn.current == null || now - lastTurn.current > 115), answers, auto);
    if (forward) lastTurn.current = now;
  }
  function switchMode(value: Mode) {
    setAutomatic(false);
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
  function mark(value: boolean, part = section.index) {
    try {
      writeStoryProgress(setStoryPart(readStoryProgress(localStorage), id, part, value));
      setNote('');
      return true;
    } catch { setNote(t('reader.saveFailed')); return false; }
  }
  function go(part: number) {
    setAutomatic(false);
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
    <a target="_blank" rel="noopener noreferrer" href={language.sourceUrl ?? nativeScriptUrl(chapter.revision, section.path)}>{t('reader.source')}</a>
  </div>;
  const markLabel = t(read ? 'reader.markUnread' : 'reader.markRead');
  const [restoreScroll, setRestoreScroll] = useState(resume);
  useEffect(() => {
    if (lines) setRestoreScroll(undefined);
  }, [lines]);
  const scene = mode === 'scene';
  const idle = useAutoIdle(automatic);
  const focused = clean && lines !== null;
  const onlyArt = scene && focused && artwork && !filmActive;
  const focusBar = focused && !onlyArt && options.focusBar !== 'none' ? options.focusBar : undefined;
  const canPlay = !!path && status !== 'reader.languageLoading' && !panel && !filmActive && !ending && !onlyArt && canAutoRead(path.lines, position, waiting);
  const favorite = { id, part:section.index, line:rowId, revision:chapter.revision, answers };
  function openPanel(next:Panel) {
    setAutomatic(false);
    setPanel(next);
  }
  function cycleDisplay() {
    if (scene && focused && !onlyArt) { setAutomatic(false); setArtwork(true); }
    else { setArtwork(false); toggleControls(); }
  }
  useClientLayoutEffect(() => {
    if (!canPlay) setAutomatic(false);
    if (!scene || !focused) setArtwork(false);
  }, [canPlay, scene, focused]);
  useClientLayoutEffect(() => {
    function key(event:KeyboardEvent) {
      if (!lines || event.repeat || (event.shiftKey && event.key !== '?') || readerKeyBlocked(event)) return;
      const key = event.key.toLowerCase();
      if (key === 'escape' && full === 'window' && !focused) toggleFull();
      else if (key === '?') openPanel('help');
      else if (key === 'f') toggleFull();
      else if (key === 'i') cycleDisplay();
      else if (onlyArt) {
        // An artwork-only view cannot silently turn pages or answer replies.
        if (['arrowleft', 'arrowright', ' ', 'enter'].includes(key)) cycleDisplay();
        else if (!/^[1-9]$/.test(key)) return;
      } else if (key === 'a' && canPlay) setAutomatic(value => !value);
      else if (key === 'l') openPanel('log');
      else if (key === 'b') {
        const saved = readFavorite(favorite);
        const issue = setStoryFavorite(favorite, !saved);
        setNote(issue ? t(`favorites.${issue}`) : t(saved ? 'reader.removed' : 'reader.bookmarked'));
      } else return;
      event.preventDefault();
      event.stopPropagation();
    }
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  const library = '/story?view=list&chapter=' + encodeURIComponent(id);
  return <StoryTextContext.Provider value={language.text}>
  <StoryTerms active={!onlyArt && !filmActive && !ending && !panel && status !== 'reader.languageLoading'}
    pause={() => setAutomatic(false)}>
  <div data-mode={mode} data-focus={focused || idle || undefined} data-auto-idle={idle || undefined}
    data-fullscreen-mode={full} data-artwork={onlyArt || undefined}
    data-story-film-active={filmActive || undefined}
    data-focus-bar={idle ? undefined : focusBar} data-blur-sides={options.blurSides || undefined}
    data-portraits={scene ? options.portraits : options.scriptPortraits} data-reading-style={options.style} data-reading-theme={options.theme}
    data-script-pictures={!scene ? options.scriptPictures : undefined}
    data-speaker={options.speaker} data-position={options.position} data-progress={options.progress}
    style={{ '--reader-width':options.width / 100, '--reader-side':options.side + 'px', '--reader-bottom':options.bottom + 'px',
      '--reader-opacity':options.opacity + '%', '--reader-progress':number / Math.max(1, (lines?.length ?? 0) - 1) * 100 + '%' } as CSSProperties}
    className={styles.reader + (scene ? ' ' + tools.dark : '')}
    onClickCapture={event => {
      // An arrow turn can make a clicked button match :focus-visible,
      // drawing a frame around the entire picture. Keep its tab position
      // but suppress that ring only until focus leaves the clicked target.
      const target = document.activeElement;
      if (event.detail && target instanceof HTMLElement && event.currentTarget.contains(target) &&
          event.target instanceof Node && target.contains(event.target) &&
          target.matches('button:not([role],[aria-haspopup],[data-story-term]), [data-reader-dialogue], [data-reader-transcript]') &&
          !target.closest('[role=dialog], [role=listbox], [data-reader-choice], .action-popover')) {
        target.dataset.readerPointer = '';
      }
    }}
    onBlurCapture={event => event.target.removeAttribute('data-reader-pointer')}
    onContextMenu={event => {
      if (!scene || !lines || readerOverlayOpen() || window.getSelection()?.toString() ||
        !(event.target as Element).closest('[data-reader-picture], [data-art-restore]')) return;
      event.preventDefault();
      cycleDisplay();
    }}>
    {onlyArt ? <button className={'btn-bare ' + styles.restoreArt} type="button" data-art-restore="" aria-label={t('reader.resume')} onClick={cycleDisplay} />
      : focused && !idle && <div className={styles.reveal}>
        {!focusBar && <Tool label={t(automatic ? 'reader.stopAuto' : 'reader.startAuto')} icon={automatic ? 'pause' : 'auto'}
          disabled={!canPlay} pressed={automatic} shortcut="A" onClick={() => setAutomatic(!automatic)}>
          {t(automatic ? 'reader.pause' : 'reader.auto')}
        </Tool>}
        <Tool label={t(scene ? 'reader.portrait' : 'reader.landscape')} icon="rotate" onClick={() => switchMode(scene ? 'script' : 'scene')}>
          {t(scene ? 'reader.portrait' : 'reader.landscape')}
        </Tool>
        {scene && <Tool label={t('reader.artOnly')} icon="hide" shortcut="I" onClick={cycleDisplay}>{t('reader.hide')}</Tool>}
        <Tool label={t('reader.resume')} icon="restore" shortcut="H" onClick={toggleControls}>{t('reader.menu')}</Tool>
      </div>}
    <div className={styles.controls}>
      <div className={styles.back}><ReaderExit back={library} origin={origin} /></div>
      <div className={styles.navigation} data-story-section="" onClickCapture={focusReaderPicker}>
        <Tool icon="prev" label={t('reader.previous')} disabled={current <= 0} onClick={() => go(visible[current - 1].index)} />
        <StyledSelect className={tools.picker} label={t('reader.section')} value={String(visible[current]?.index ?? section.index)} onChange={value => go(Number(value))}
          renderValue={option => <span className={styles.caption}>
            <span lang={chapterName ? titles.lang : 'en'}>{chapterName ?? chapter.title}</span>
            <bdi lang={option.lang}>{option.name}</bdi>{option.when}
          </span>}
          renderOption={option => <span><bdi lang={option.lang}>{option.name}</bdi>{option.when}</span>}
          options={visible.map(item => {
            const local = sectionName(item);
            const name = [item.code, local ?? item.title].filter(Boolean).join(' · ');
            const when = tag(item) ? ' · ' + tag(item) : '';
            return { value:String(item.index), label:name + when, name, when, lang:local ? titles.lang : 'en' };
          })} />
        <Tool icon="next" label={t('reader.next')} disabled={!next} onClick={() => go(next.index)} />
      </div>
      <ReaderModes<Mode> value={mode} onChange={switchMode} label={t('reader.mode')}
        options={[{ value:'scene', label:t('reader.scene'), tooltip:t('reader.landscape') },
          { value:'script', label:t('reader.script'), tooltip:t('reader.portrait') }]} />
      <div className={styles.sizes}>
        <Tool disabled={fontSize <= 16} label={t('reader.smaller')} onClick={() => resize(fontSize - 2)}>A−</Tool>
        <Tool disabled={fontSize >= 26} label={t('reader.larger')} onClick={() => resize(fontSize + 2)}>A+</Tool>
        {media && <StoryAudio chapter={id} part={section.index} effectsActive={effectsActive} filmActive={filmActive} ending={ending}
          index={ending && position === media.lines.length - 1 ? position + 1 : position} number={rowId} lines={media.lines} />}
        <FavoriteList active={lines ? { id, part:section.index, chapter, lines, text:language.text } : undefined} onJump={jumpBookmark} />
        <Tool icon={read ? 'done' : 'mark'} disabled={!lines} label={markLabel} pressed={read} onClick={() => mark(!read)}><span>{markLabel}</span></Tool>
        <Tool icon="focus" shortcut="H" disabled={!lines} label={t('reader.focusReading')} onClick={toggleControls}>
          <span>{t('reader.focusReading')}</span>
        </Tool>
      </div>
      <div className={styles.exit}>
        <Tool dialog icon="log" disabled={!lines} label={t('reader.log')} shortcut="L" onClick={() => openPanel('log')} />
        <Tool dialog icon="settings" label={t('reader.settings')} shortcut="?" onClick={() => openPanel('settings')} />
        <Tool icon={full ? 'shrink' : 'full'} label={t(full ? 'comic.exit' : 'comic.enter')} shortcut="F" onClick={toggleFull} />
        <ReaderExit />
      </div>
    </div>
    {(panel === 'settings' || panel === 'help') && <ReadingSettings language={language} options={options} help={panel === 'help'}
      full={!!full} toggleFull={toggleFull} close={() => setPanel(undefined)}
      update={(next, size) => { if (!update({ options:next, ...(size && { fontSize:size }) })) setNote(t('reader.settingsFailed')); }} />}
    {panel === 'log' && path && <DialogueLog {...{ id, position, answers, seek }} section={displaySection(section)} revision={chapter.revision} portraits={options.portraits}
      chapterTitle={chapterName ?? chapter.title} getLines={() => language.offline(originalLines)}
      lines={path.lines} indices={path.indices} close={() => setPanel(undefined)} />}
    {note && <p role="status" className={styles.warning}>{note}</p>}
    {lines === undefined ? <p role="status">{t('reader.loading')}</p> : !lines || !path || !media || !indices || !path.lines.length
      ? <div className={tools.notice} role="alert">{t('reader.loadFailed')} <button className="ghost btn-sm" onClick={() => { setLines(undefined); setAttempt(value => value + 1); }}>{t('reader.retry')}</button>{sources}</div>
      : <>
        <StoryReaderScene {...{ chapter, indices, move, seek, turn, finish, finishLabel, sources, waiting, choose, ending, setEnding, library, effectsActive, filmActive, setFilmActive }}
          section={displaySection(section)} next={next && displaySection(next)}
          watchedOpening={id === filmPart.chapter ? () => mark(true, filmPart.index) : undefined}
          bookmark={<SavePassage row={favorite} onMessage={setNote} />}
          {...{ options, automatic, canPlay, setAutomatic }}
          lines={path.lines} media={media.lines} index={position} total={lines.length} answer={answers[number]}
          size={fontSize} script={!scene} initialScroll={restoreScroll?.dialogue} />
        {!scene && <StoryReaderTranscript {...{ indices, section, fontSize, answers, choose, options, setAutomatic, turn }} lines={path.lines}
          onAdvance={() => position === path.lines.length - 1 ? finish() : move(position + 1)}
          revision={chapter.artRevision} index={position} onLine={seek} initialScroll={restoreScroll?.transcript}
          english={compare && language.text.tag !== 'en' && status !== 'reader.languageReflowed' ? english : undefined}>
          <div className={styles.end}>
            <span>{t('chapter.minutes', { count: section.minutes })}</span>
            <span>{t('reader.sub')}</span>
            {sources}
          </div>
        </StoryReaderTranscript>}
      </>}
  </div>
  </StoryTerms>
  </StoryTextContext.Provider>;
}
