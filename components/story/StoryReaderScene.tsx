import { useContext, useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import Link from 'next/link';
import { ContentImg } from '@/components/content/ContentImage';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useReducedMotion } from '@/lib/settings/useReducedMotion';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { endingSeconds, storyEnding } from '@/lib/story/storyPicture';
import { storyAudioIndex } from '@/lib/story/storyAudioIndex';
import type { StoryLine, StoryEpisode, StoryStats } from '@/lib/story/nativeStory';
import type { ReaderOptions } from '@/lib/story/readerSettings';
import { readingInterval, textPace } from '@/lib/story/readerNavigation';
import { currentLineScroll } from '@/lib/story/readerScript';
import { StoryTextContext } from './StoryReaderLanguage';
import { STORY_TEXT } from './strings';
import styles from './StoryReader.module.css';
import tools from './StoryReaderTools.module.css';
import { readerOverlayOpen, Tool } from './StoryReaderTools';
import { useStoryTurns } from './StoryReaderTurns';
import StoryReaderChoices, { type AnswerChoice } from './StoryReaderChoices';
import StoryReaderPicture from './StoryReaderPicture';
import { storyFilmCue, storyFilmOpening, storyFilmSource } from '@/lib/story/storyFilms';
import { storyClientHandoff } from '@/lib/story/storyClient';
import { StoryFilmCaption, StoryFilmPresentation } from './StoryReaderPanelVideo';
import { StoryReaderPanelNotice } from './StoryReaderPanelNotice';
import { SequenceContext, privateStoryIllustrations, useLocalSequence } from './StoryReaderPanelSequence';
import { storyTextFrame } from '@/lib/story/storyText';
import { cueTime, dialogueTiming } from '@/lib/story/storyCueTiming';
import { StoryPrint, StoryStamps, StoryWords, useReaderScroll } from './StoryReaderText';
import textStyles from './StoryReaderText.module.css';

interface Props {
  library: string;
  chapter: StoryStats;
  section: StoryEpisode;
  next?: StoryEpisode;
  filmActive: boolean;
  watchedOpening?:()=>void;
  setFilmActive: (active:boolean)=>void;
  lines: StoryLine[];
  media: StoryLine[];
  index: number;
  indices: number[];
  total: number;
  waiting: boolean;
  choose: AnswerChoice;
  answer?: number;
  size: number;
  script: boolean;
  initialScroll?: number;
  turn: boolean;
  ending?: StoryLine;
  effectsActive: RefObject<boolean>;
  setEnding: (line?:StoryLine) => void;
  seek: (index: number) => void;
  move: (index: number, auto?:boolean) => void;
  options:ReaderOptions;
  automatic:boolean;
  canPlay:boolean;
  setAutomatic:(value:boolean)=>void;
  finish: () => void;
  finishLabel: string;
  sources:ReactNode;
  bookmark:ReactNode;
}

interface DialogueProps {
  initialScroll?:number; children:ReactNode; label:string; lang:string; advance:()=>void;
  timing?:ReturnType<typeof dialogueTiming>; previous?:StoryLine; size:number; closing:boolean; pendingChoice:boolean;
}

/** Keep the screen on for an active Auto scene only. A request can resolve
 * after the reader has already paused, changed modes or left the page. */
function useAutoWakeLock(active:boolean) {
  useEffect(() => {
    if (!active || document.hidden || !navigator.wakeLock) return;
    let stopped = false;
    let lock:WakeLockSentinel | undefined;
    async function acquire() {
      try {
        const result = await navigator.wakeLock.request('screen');
        if (stopped || document.hidden) await result.release();
        else lock = result;
      } catch { /* A denied request must not interrupt reading. */ }
    }
    void acquire();
    return () => {
      stopped = true;
      void lock?.release().catch(() => {});
    };
  }, [active]);
}

function Dialogue({ children, label, lang, advance, initialScroll, timing, previous, size, closing, pendingChoice }:DialogueProps) {
  const { scroll, overflow, below } = useReaderScroll(initialScroll);
  const clear = timing?.duration ? {
    'data-story-leave-text':'', style:{ '--print-exit':timing.duration + 's', '--print-at':timing.start + 's' } as CSSProperties,
  } : undefined;
  const reveal = timing?.showAt ? {
    'data-story-dialogue-at':timing.showAt, 'data-story-dissolve':'',
    style:{ '--show-at':timing.showAt + 's', '--text-at':timing.showAt + 's', '--show-time':'var(--dur-1)' } as CSSProperties,
  } : undefined;
  return <div className={styles.speech + ' ' + textStyles.sheet}>
    {!closing && clear && previous && previous.kind !== 'choice' && !previous.card &&
      <div className={styles.dialogue + ' ' + textStyles.previous} aria-hidden="true" inert {...clear}
        onAnimationEnd={event => { if (event.target === event.currentTarget) event.currentTarget.hidden = true; }}>
        {previous.speaker && <strong className={styles.name}>{previous.speaker}</strong>}
        <p style={{ fontSize:size }}>{previous.text}</p>
      </div>}
    <div ref={scroll} data-reader-dialogue="" data-below={!pendingChoice && below || undefined} className={styles.dialogue} lang={lang}
      tabIndex={overflow && !pendingChoice ? 0 : -1} inert={pendingChoice} aria-hidden={pendingChoice || undefined}
      {...(closing ? clear : reveal)}
      role={overflow ? 'region' : undefined} aria-label={overflow ? label : undefined}
      onClick={event => {
        if (!overflow && !(event.target as Element).closest('a, button, [data-reader-choice]') && !window.getSelection()?.toString()) advance();
      }}>
      {children}
    </div>
  </div>;
}

/** Keep one continuous scene mounted above both the full-screen and script views. */
export default function StoryReaderScene({ chapter, section, lines, media, index, indices, total, size, script, move, seek, turn, finish, finishLabel, sources, bookmark, initialScroll, waiting, choose, answer, ending, setEnding, library, effectsActive, setFilmActive, next,
  options:preferences, automatic, canPlay, setAutomatic, filmActive, watchedOpening }: Props) {
  const t = useSiteText(STORY_TEXT);
  const line = lines[index];
  const print = useMemo(() => storyTextFrame(lines, index), [lines, index]);
  const printed = print.cards.find(card => card.parts.at(-1)?.index === index);
  const sticker = !printed && line.sticker;
  const position = indices[index];
  const { tag, fallback, unlinked } = useContext(StoryTextContext);
  const original = fallback.has(position);
  const lang = original ? 'en' : tag;
  const control = media[index];
  const number = line.rowId ?? position;
  const options = !!line.decision?.length;
  const jump = (destination: number) => {
    const next = destination < position ? indices.findLast(n => n <= destination) : indices.find(n => n >= destination);
    if (next !== undefined) seek(next);
  };
  const speaker = unlinked.has(position) ? undefined : section.cast.find(member => member.id === line.person);
  const singleReply = waiting && line.decision?.length === 1 ? () => choose(position, 0) : undefined;
  const reduced = useReducedMotion();
  const playing = ending && index === lines.length - 1;
  const outroLine:StoryLine = { kind:'narration', text:'', cues:line.endCues };
  const lastLine = index === lines.length - 1;
  const handoff = lastLine ? storyClientHandoff(outroLine) : undefined;
  const opening = lastLine && storyFilmOpening(section, next);
  const closing = lastLine && storyFilmCue(playing ? ending : outroLine);
  const seenClosing = useRef(false);
  useClientLayoutEffect(() => { seenClosing.current = false; }, [number]);
  const after = closing || (opening && { ...opening, at:endingSeconds(outroLine) + opening.at });
  const endingFilm = !script && !reduced && after && storyFilmSource(after.film) ? after : undefined;
  const finished = useEffectEvent(finish);
  useEffect(() => {
    if (!playing || !ending || endingFilm) return;
    if (script) { setEnding(undefined); return; }
    const sounds = effectsActive.current ? storyAudioIndex()?.effectSeconds : undefined;
    const timer = setTimeout(finished, reduced ? 0 : Math.max(endingSeconds(ending, sounds), handoff?.at ?? 0) * 1000);
    return () => clearTimeout(timer);
  }, [playing, reduced, ending, effectsActive, endingFilm, handoff?.at, script, setEnding]);
  function continueReading() {
    if (waiting) return;
    const outro = !playing && !script && !reduced && (endingFilm || handoff ? outroLine : storyEnding(control, media));
    // A deliberate preview or Skip already handled the closing film on
    // this turn. Preserve the surrounding fade, sound and ending clock.
    if (outro && closing && seenClosing.current) {
      setEnding({ ...outro, cues:outro.cues?.filter(cue => cue.kind !== 'panel' || cue.trigger !== 'video') });
    } else if (outro) setEnding(outro);
    else { setEnding(undefined); finish(); }
  }
  const scenes = useMemo(() => ending ? [...media, ending] : media, [media, ending]);
  const sequence = useLocalSequence(media, index);
  const label = t('reader.line', { current:position + 1, total });

  const animate = turn && !reduced && !playing && !script;
  const clock = useMemo(() => !script && !reduced && (animate || playing)
    ? dialogueTiming(playing ? ending : control) : undefined, [script, reduced, animate, playing, ending, control]);
  // A print frame also identifies turns without an authored dialogue clock.
  const [shown, setShown] = useState<{ frame:typeof print; skipped:boolean }>();
  const skipped = shown?.frame === print && shown.skipped;
  const pending = !playing && clock && clock.showAt > 0 && shown?.frame !== print;
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setShown({ frame:print, skipped:false }), clock.showAt * 1000);
    return () => clearTimeout(timer);
  }, [pending, clock, print]);
  const reveal = pending ? () => setShown({ frame:print, skipped:true }) : undefined;
  const pendingChoice = options && !!pending;
  // Keep the measured reply area inert until the authored wait has ended.
  // At that point its controls must be fully visible before taking focus.
  const timing = skipped || options && !pendingChoice && !playing ? undefined : clock;
  const revealButton = useRef<HTMLButtonElement>(null);
  useClientLayoutEffect(() => {
    if (pendingChoice && !readerOverlayOpen()) revealButton.current?.focus({ preventScroll:true });
  }, [pendingChoice, number]);
  // Only intercept Next while words really are appearing. A timer based on
  // string length would swallow turns after the last visible word or with
  // animations disabled. Leave the scene clock and audio untouched.
  function showText():boolean {
    if (!animate || skipped) return false;
    const current = stage.current?.querySelector('[data-line]');
    if (!current?.getAnimations({ subtree:true }).some(animation =>
      'animationName' in animation && animation.animationName === 'story-word' && animation.playState === 'running')) return false;
    setShown({ frame:print, skipped:true });
    return true;
  }
  const forwardReply = singleReply ?? (waiting ? reveal : undefined);
  const { stage, advance, last, preventDuplicateTap } = useStoryTurns(index, lines.length, move, continueReading, forwardReply, showText, reveal);
  const textTurn = animate && !skipped;
  const letterDelay = textTurn ? textPace((printed?.parts.at(-1) ?? print.speech.at(-1))?.delay, preferences.textSpeed) : undefined;
  useAutoWakeLock(automatic && canPlay && !script);
  const turnAutomatically = useEffectEvent(() => {
    if (!automatic || !canPlay || pending || document.hidden || readerOverlayOpen() ||
      (!options && stage.current?.querySelector('[data-reader-dialogue][data-below]')) || window.getSelection()?.toString()) {
      setAutomatic(false);
      return;
    }
    if (waiting) choose(position, 0, true);
    else move(index + 1, true);
  });
  useEffect(() => {
    if (!automatic || !canPlay || pending) return;
    const timer = setTimeout(turnAutomatically, readingInterval(line, preferences.speed, preferences.minimum, letterDelay));
    return () => clearTimeout(timer);
  }, [automatic, canPlay, pending, index, line, preferences, letterDelay]);
  useEffect(() => {
    if (!automatic) return;
    function pause() { setAutomatic(false); }
    document.addEventListener('visibilitychange', pause);
    window.addEventListener('blur', pause);
    window.addEventListener('pagehide', pause);
    return () => {
      document.removeEventListener('visibilitychange', pause);
      window.removeEventListener('blur', pause);
      window.removeEventListener('pagehide', pause);
    };
  }, [automatic, setAutomatic]);
  const printProps = { lines, lang, index, number, script, size, speed:preferences.textSpeed, label, advance:reveal ?? advance, turn:textTurn, showAt:timing?.showAt };
  const labels = <StoryStamps stamps={print.stamps} line={line} turn={animate} />;
  const floating = print.stamps.length === 1;
  const timedLabel = floating && print.stamps[0].kind === 'location' && print.stamps[0].until !== undefined;
  const colored = printed?.parts[0]?.ink?.some(run => run.color);
  const art = line.cues?.findLast(cue => cue.kind === 'panel' && cue.animeKv);
  const compact = !!art && privateStoryIllustrations();
  const inline = storyFilmCue(line);
  // The standalone 14-22 opening has no dialogue row. Describe it during
  // the following scene's existing lead-in, after the 14-21 fade.
  const prior = index === 0 ? chapter.sections[chapter.sections.findIndex(s => s.index === section.index) - 1] : undefined;
  const description = playing ? closing : inline ?? (prior && storyFilmOpening(prior, section));
  const caption = !script && description && !storyFilmSource(description.film) && (!animate || pending)
    ? <StoryFilmCaption key={number + description.film} cue={description} timed={animate || !!playing} /> : null;
  const film = playing ? endingFilm : inline || closing;
  const filmSection = playing && opening && next ? next : section;
  const filmTag = playing && opening ? 'before' : filmSection.tag;
  const filmLabel = [filmSection.code, filmSection.title, filmTag === 'before' ? t('chapter.beforeFull') :
    filmTag === 'after' ? t('chapter.afterFull') : ''].filter(Boolean).join(' · ');
  const action = film && storyFilmSource(film.film) ? <StoryFilmPresentation key={number + (playing ? '-outro' : '-line')}
    cue={film} stage={filmLabel} timed={!!playing || animate && !script && !!inline}
    onDismiss={ended => {
      if (!playing && closing && !inline) seenClosing.current = true;
      if (playing && opening && !closing && ended) watchedOpening?.();
    }}
    suspend={setFilmActive} finish={playing ? finish : undefined} tail={playing ? Math.max(0, endingSeconds(outroLine) - film.at) : 0} />
    : !playing && <StoryReaderPanelNotice key={number} line={line} last={last}
    compact={compact} section={section} next={next} handoff={handoff?.kind} revision={chapter.revision} library={library} finish={continueReading} />;
  const exits = playing ? print.cards.flatMap(card => {
    const clear = ending.cues?.find(c => c.kind === 'textEnd' && c.target === card.kind && (!c.id || card.id === c.id));
    if (clear?.kind !== 'textEnd') return [];
    const at = cueTime(ending, clear);
    return at || clear.duration ? [{ card, duration:clear.duration ?? 0, at }] : [];
  }) : textTurn ? print.leaving : [];
  const leaving = exits.map(({ card, duration, at }) =>
    <StoryPrint key={number + '-' + card.id} {...printProps} cards={[card]} exit={duration || .001} exitAt={at} overlay={!printed} />);

  return <article ref={stage} aria-label={t('reader.scene')} className={styles.stage + ' ' + tools.dark}
    onClickCapture={preventDuplicateTap}>
    <SequenceContext.Provider value={sequence}>
    {(!script || preferences.scriptPictures !== 'inlinePictures') && <div className={styles.picture} inert={filmActive} data-reader-picture="" data-story-ending={playing || undefined}>
      <StoryReaderPicture chapter={chapter} section={section} lines={scenes} blurSides={preferences.blurSides}
        index={playing ? index + 1 : index} turn={playing ? !reduced : turn} />
      {(!printed || script) && !playing && print.cards.length > 0 &&
        <StoryPrint key={number} {...printProps} cards={print.cards} overlay />}
      {(!printed || script) && leaving}
      {floating && (!timedLabel || animate) && !playing && <div key={'label-' + number} className={textStyles.float} lang={lang}
        data-print-script={script || undefined} data-print-above={!!printed || undefined} aria-hidden="true">{labels}</div>}
      {sticker && !playing && <p className={styles.inscription} key={number} lang={lang} aria-hidden="true"
        data-line={!script ? number : undefined} data-story-sticker="" data-story-card={textTurn && 'sticker' || undefined}
        data-story-dialogue-at={textTurn && timing?.showAt || undefined}
        style={{
          '--stamp-width':sticker.width + 'px', '--stamp-x':sticker.x / 19.2 + '%', '--stamp-y':-sticker.y / 10.8 + '%',
          '--stamp-time':sticker.duration + 's', '--text-at':(timing?.showAt ?? 0) + 's', color:sticker.color, textAlign:sticker.alignment,
          fontSize:script ? Math.min(size, 17) : Math.max(size, Math.min(32, sticker.size)),
        } as CSSProperties}>{line.text}</p>}
      <button type="button" className={'btn-bare ' + styles.turn} aria-label={t('reader.turn')}
        disabled={waiting && !pendingChoice} onClick={reveal ?? advance} />
    </div>}
    {!compact && action}
    <div className={styles.storyText + (colored ? ' ' + textStyles.ink : '')} inert={filmActive} data-card={!script && !sticker && (printed?.kind ?? line.card) || undefined} data-choosing={!script && options || undefined}>
      <div aria-live="polite" aria-atomic="true" aria-busy={pendingChoice || undefined} className={printed ? textStyles.sheet : undefined}>
        {script || sticker ? <span className="visually-hidden" lang={lang}>
          {options ? null : <>{line.caption} {line.speaker} {line.text}</>}
        </span> : printed ? <>
          {leaving}
          {!playing && <StoryPrint key={number} {...printProps} cards={print.cards} initialScroll={initialScroll} />}
          {line.caption && <span className="visually-hidden">{line.caption}</span>}
        </> : playing && !timing?.duration ? null : <Dialogue key={number} label={label} lang={lang} advance={reveal ?? advance} initialScroll={initialScroll}
          timing={timing} previous={lines[index - 1]} size={size} closing={!!playing} pendingChoice={pendingChoice}>
          {original && <span className={styles.change} data-story-fallback="">{t('reader.en')}</span>}
          {line.caption && (floating ? <span className="visually-hidden">{line.caption}</span> : print.stamps.length ? labels :
            <span className={styles.stamp} data-story-stamp={turn || undefined}>{line.caption}</span>)}
          {options && <StoryReaderChoices {...{ line, number:position, answer, choose, size }} active pending={pendingChoice} />}
          {line.speaker && (speaker?.icon
            ? <Link className={styles.name} prefetch={false} href={'/story/people?person=' + encodeURIComponent(speaker.id)} title={t('chapter.person', { name:speaker.name })}>
              <ContentImg src={speaker.icon} alt="" width={36} height={36} onError={event => { event.currentTarget.hidden = true; }} />
              {line.speaker}
            </Link>
            : <strong className={styles.name}>{line.speaker}</strong>)}
          {!options && print.speech.map(part => <p key={part.index} style={{ fontSize:size }}
            data-line={part.index === index ? number : undefined} data-story-card={textTurn && line.card || undefined}>
            <StoryWords part={part} text={lines[part.index].text} turn={textTurn && part.index === index} speed={preferences.textSpeed}
              lang={lang} row={part.index === index && !playing ? number : undefined} showAt={timing?.showAt} />
          </p>)}
        </Dialogue>}
      </div>
      {caption}
      <div className={styles.lineControls} data-line-controls="">
        <Tool label={t('reader.previousLine')} disabled={!index} icon="prev" onClick={() => move(index - 1)} />
        <Tool icon={automatic ? 'pause' : 'auto'} label={t(automatic ? 'reader.stopAuto' : 'reader.startAuto')}
          pressed={automatic} shortcut="A" disabled={!canPlay} onClick={() => setAutomatic(!automatic)}>
          <span>{t(automatic ? 'reader.pause' : 'reader.auto')}</span>
        </Tool>
        <input aria-label={t('reader.seek')} aria-valuetext={label} type="range" min={1} max={total}
          className={tools.rail} style={{ '--read': position / Math.max(total - 1, 1) * 100 + '%' } as CSSProperties}
          value={position + 1} onChange={event => jump(Number(event.target.value) - 1)}
          onKeyDown={event => {
            const deliberate = !event.repeat && !event.shiftKey && !event.metaKey && !event.altKey && !event.ctrlKey && !event.nativeEvent.isComposing;
            if (['ArrowRight', 'ArrowUp'].includes(event.key) && (showText() || waiting)) {
              event.preventDefault();
              if (deliberate) forwardReply?.();
              return;
            }
            if (last && event.key === 'ArrowRight' && deliberate) {
              event.preventDefault();
              advance();
            }
          }} />
        <span className={styles.position}>
          {script ? <button type="button" className="btn-bare" title={t('reader.current')} aria-label={t('reader.current')}
            onClick={() => {
              const current = document.getElementById('line-' + number);
              const pane = current?.closest<HTMLElement>('[data-reader-transcript]');
              if (pane && current) pane.scrollTop = currentLineScroll(pane, current, preferences.fullScript ? preferences.currentLine : 'lineTop');
            }}>
              {t('reader.episodeOf', { current:position + 1, total })}
          </button> : reveal && clock && clock.showAt >= 1.5 ?
            <button type="button" ref={revealButton} className="btn-bare" data-show-text="" aria-keyshortcuts="Space" onClick={reveal}>
              {t(options ? 'reader.revealChoices' : 'reader.reveal')}
            </button>
            : t('reader.episodeOf', { current:position + 1, total })}
        </span>
        {compact && action}
        {bookmark}
        <Tool icon="next" disabled={waiting && !pendingChoice} label={last && !waiting ? finishLabel : t('reader.nextLine')} onClick={reveal ?? advance} />
      </div>
      {!script && <div className={styles.credit}>
        <span>{t('chapter.minutes', { count:section.minutes })}</span>
        <span>{t(singleReply ? 'reader.singleReply' : pendingChoice ? 'reader.waitChoices' : line.kind === 'choice' ? 'reader.parallel' : 'reader.hint')}</span>
        {sources}
      </div>}
    </div>
    </SequenceContext.Provider>
  </article>;
}
