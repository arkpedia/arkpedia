import useVolumeFeedback from '@/components/ui/useVolumeFeedback';
import { withContentPage } from '@/lib/content/server';
import PageMeta from '@/components/layout/PageMeta';
import GameLinks, { GamesEyebrow } from '@/components/minigames/GameLinks';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import type { GetStaticProps } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { vocalVersion } from '@/lib/music/vocalVersions';
import { getSongChoices } from '@/lib/music-guesser/catalogue';
import { buildAnswerIndex, CLIP_SECONDS, clipStage, judgeAnswer, makeAttempt, normalizeTitle, searchAnswers, selectClip } from '@/lib/music-guesser/game';
import type { Round, SongChoice } from '@/lib/music-guesser/game';
import { MusicSetup } from '@/components/music-guesser/MusicSetup';
import { getMusicSelectionCatalogue } from '@/lib/music-guesser/selectionCatalogue';
import { selectMusic } from '@/lib/music-guesser/selection';
import type { MusicGroup } from '@/lib/music-guesser/selection';
import { useMusicSettings } from '@/lib/music-guesser/useMusicSettings';
import { useSongClip } from '@/lib/music-guesser/useSongClip';
import { useSongQueue } from '@/lib/music-guesser/useSongQueue';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { MSR_LABEL } from '@/lib/music/songArt';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { serverDate } from '@/lib/time/servers.mjs';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { GAMES_TEXT } from '@/components/minigames/strings';
import { MUSIC_GUESSER_TEXT } from '@/components/music-guesser/strings';
import styles from '@/styles/games/song-guesser.module.css';

/** `now` is the request's clock (contentPageClock). Which groups count as released on
 * Global follows from it at render; the export used to fix that date once. */
export default function SongGuesser({ songs, groups, now }: { songs: SongChoice[]; groups: MusicGroup[]; now: number }) {
  const asOf = useMemo(() => serverDate(new Date(now)), [now]);
  const router = useRouter();
  const text = useSiteText(MUSIC_GUESSER_TEXT);
  const gamesText = useSiteText(GAMES_TEXT);
  const [round, setRound] = useState<Round | null>(null);
  const [roundNumber, setRoundNumber] = useState(0);
  const [randomPoint, setRandomPoint] = useState<number | null>(null);
  const roundRef = useRef<HTMLElement>(null);
  const setupScroll = useRef(0);
  const hasRound = Boolean(round);
  const [input, setInput] = useState('');
  const [notice, setNotice] = useState<'round.ambiguous' | 'round.alreadyTried' | null>(null);
  const [volume, setVolume] = useState(50);
  const volumeFeedback = useVolumeFeedback(volume);
  const { settings, setSettings, ready } = useMusicSettings(groups);
  const { mode } = settings;
  const inputRef = useRef<HTMLInputElement>(null);
  /* On a phone the field sits under the player and the keyboard covers whatever is
     drawn below it, so the suggestions open upward there. */
  const phone = useMediaQuery('(max-width: 480px)');
  const { pausePlayback, playTrackByVideoId } = useMusicPlayer();
  const version = round && vocalVersion(round.song.id);
  const stage = clipStage(round);
  const isOver = Boolean(round && round.status !== 'playing');
  const eligible = useMemo(() => ready ? selectMusic(songs, groups, settings, asOf) : [], [songs, groups, settings, asOf, ready]);
  const queue = useSongQueue(eligible, round?.song.id, settings.startPosition);
  const clip = useSongClip(round?.song.id, CLIP_SECONDS[stage], volume, queue.cache, randomPoint, settings.startPosition);
  const isClipActive = clip.state === 'playing' || clip.state === 'finding';
  const answers = useMemo(() => buildAnswerIndex(eligible, mode), [eligible, mode]);
  const suggestions = useMemo(() => searchAnswers(answers, input), [answers, input]);

  useEffect(() => { pausePlayback(); }, [pausePlayback]);

  useEffect(() => {
    if (!roundNumber) return;
    if (hasRound) {
      roundRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
      // Announce the new surface without opening a phone's software keyboard.
      roundRef.current?.focus({ preventScroll: true });
      if (window.matchMedia('(min-width: 801px)').matches) inputRef.current?.focus({ preventScroll: true });
    } else {
      window.scrollTo({ top: setupScroll.current, behavior: 'instant' });
    }
  }, [roundNumber, hasRound]);

  function start() {
    clip.stop(); pausePlayback();
    const song = queue.takeNext();
    if (!song) return;
    if (!round) setupScroll.current = window.scrollY;
    setRandomPoint(settings.startPosition === 'beginning' ? null : Math.random());
    setRound({ song, attempts: [], clipIndex: 0, status: 'playing' });
    setRoundNumber((number) => number + 1);
    setInput(''); setNotice(null);
  }

  function guess(title: string | null) {
    if (!round || round.status !== 'playing') return;
    if (title !== null && judgeAnswer(answers, round.song, title) === 'ambiguous') {
      setNotice('round.ambiguous');
      inputRef.current?.focus(); return;
    }
    const next = makeAttempt(round, title, answers);
    if (next === round) { setNotice('round.alreadyTried'); return; }
    if (next.status !== 'playing') clip.stop();
    setRound(next); setInput(''); setNotice(null);
    if (next.status === 'playing' && window.matchMedia('(min-width: 801px)').matches) inputRef.current?.focus();
  }

  function chooseWindow(index: number) {
    if (!round || index === stage) return;
    clip.stop(); setRound(selectClip(round, index));
    setNotice(null);
  }

  function listenToFullSong() {
    if (!round?.song.videoId) return;
    clip.stop();
    playTrackByVideoId(round.song.videoId);
    void router.push('/music');
  }

  return <>
    <PageMeta title={gamesText('game.music.name')} description={text('page.description')} path="/games/music-guesser" />
    <PageHeader eyebrow={<GamesEyebrow />} title={gamesText('game.music.name')} sub={text('page.sub')}
      actions={<><GameLinks /><Link className={`ghost btn-sm ${styles.libraryLink}`} href="/music" prefetch={false}>{text('page.library')}</Link></>} />
    <main className={styles.page} data-setup={!round}>
      <div hidden={Boolean(round)}><MusicSetup songs={songs} groups={groups} settings={settings} setSettings={setSettings} asOf={asOf} count={eligible.length} ready={ready} start={start} /></div>
      {round && <section className={styles.console} ref={roundRef} tabIndex={-1} aria-label={text('round.challenge')}>
          <div className={styles.listen}>
            <div className={styles.listenHeading}><span>{isOver ? text('round.complete') : text('round.clip', { seconds: CLIP_SECONDS[stage] })}</span><span>{text('round.modeStart', { mode: text(`mode.${mode}.name`), start: text(`start.${settings.startPosition}`) })}</span></div>
            <button type="button" className={`primary ${styles.play}`} onClick={() => { if (isClipActive) clip.stop(); else { pausePlayback(); void clip.play(); } }} disabled={clip.state === 'loading' || clip.state === 'error'} aria-label={text(isClipActive ? 'round.pause' : 'round.play')}>
              <svg viewBox="0 0 32 32" width="32" height="32" fill="currentColor" aria-hidden="true">{isClipActive ? <path d="M8 7h6v18H8zm10 0h6v18h-6z" /> : <path d="m11 6 16 10-16 10z" />}</svg>
            </button>
            <p className={styles.clipLabel} aria-live="polite">{clip.state === 'loading' ? text('round.preparing') : clip.state === 'finding' ? text('round.finding') : clip.state === 'playing' ? text('round.listening') : clip.state === 'error' ? text('round.unavailable') : text('round.playClip', { seconds: CLIP_SECONDS[stage] })}</p>
            <div className={styles.seekControl}>
              <input className={styles.seek} type="range" min="0" max={clip.duration} step="0.01" value={clip.progress * clip.duration} disabled={!clip.canSeek} aria-label={text('round.position')} aria-valuetext={text('round.positionValue', { position: (clip.progress * clip.duration).toFixed(1), duration: clip.duration.toFixed(1) })} onChange={(event) => clip.seek(Number(event.target.value))} style={{ '--clip-progress': `${clip.progress * 100}%` } as React.CSSProperties} />
              <div className={styles.seekTimes} aria-hidden="true"><span>{text('round.seconds', { seconds: (clip.progress * clip.duration).toFixed(1) })}</span><span>{text('round.seconds', { seconds: String(clip.duration) })}</span></div>
            </div>
            <SegmentedControl className={styles.stages} label={text('round.clipLength')} value={stage} onChange={chooseWindow}
              options={CLIP_SECONDS.map((seconds, index) => ({ value: index, label: text('round.seconds', { seconds }), ariaLabel: text('round.clipLengthOption', { seconds }) }))} />
            {volumeFeedback.output}<label className={styles.volume}>{text('round.volume')}<input type="range" min="0" max="100" value={volume} aria-valuetext={text('round.volumeValue', { volume })} {...volumeFeedback.events} onChange={(e) => { setVolume(Number(e.target.value)); volumeFeedback.show(); }} /></label>
            {clip.error && <div className={styles.error} role="alert"><p>{text(`error.${clip.error}`)}</p>{clip.state === 'error' && <div><button type="button" onClick={clip.retry}>{text('round.retry')}</button><button type="button" onClick={start}>{text('round.another')}</button></div>}</div>}
          </div>

          <div className={styles.answer}>
            <div role="status">
              {isOver && <div className={styles.result} data-won={round.status === 'won'} data-round-verdict={round.status === 'won' ? 'won' : 'revealed'}>
                <p>{round.status === 'won' ? <span data-verdict-stamp="">{text('round.found')}</span> : text('round.answerIs')}</p>
                <h2>{version?.label || round.song.altTitle || round.song.title}</h2>
                {!version && round.song.altTitle && round.song.altTitle !== round.song.title && <p className={styles.originalTitle}>{round.song.title}</p>}
                {round.status === 'won' && <p>{text('round.identified', { count: round.attempts.length })}</p>}
                {round.song.artists?.length ? <p className={styles.connectionResult}>{round.song.artists.join(', ')}</p> : null}
                {!round.song.connections?.length && round.song.releaseNames?.length ? <p className={styles.connectionResult}>{round.song.releaseNames.join(' · ')}</p> : null}
                {round.song.connections?.map((connection, index) => <p className={styles.connectionResult} key={index}>{connection.cc ? `${connection.cc.series.toUpperCase()}${connection.cc.number} · ` : ''}{connection.names[0]} · {connection.role}{connection.variant ? ` (${connection.variant})` : ''}{connection.stages?.length ? ` · ${connection.stages[0]}` : ''}</p>)}
                {round.song.ep && <p className={styles.connectionResult}>{round.song.ep.variant ? text('round.epVariant', { character: round.song.ep.characters[0], variant: round.song.ep.variant }) : text('round.ep', { character: round.song.ep.characters[0] })}</p>}
                {round.song.videoId
                  ? <button type="button" className={`ghost ${styles.fullSong}`} onClick={listenToFullSong}>{text('round.listenFull')}</button>
                  : <a className={`ghost ${styles.fullSong}`} href={`https://monster-siren.hypergryph.com/music/${round.song.id}`} target="_blank" rel="noreferrer">{text('round.listenMsr')}</a>}
                <button type="button" className={`primary ${styles.action}`} onClick={start}>{text('round.next')}</button>
              </div>}
            </div>
            {!isOver && <>
              <form onSubmit={(e) => { e.preventDefault(); if (normalizeTitle(input)) guess(input); }}>
                <label htmlFor="song-title">{text('round.yourGuess')}</label>
                <details className={`${styles.disclosure} ${styles.rules}`}><summary>{text('round.accepted')}</summary><p>{text(`mode.${mode}.help`)}</p><p>{text(`mode.${mode}.cc`)}</p></details>
                <div className={styles.inputRow}>
                  <SearchInput id="song-title" inputRef={inputRef} label={text('round.yourGuess')} value={input}
                    onChange={(value) => { setInput(value); setNotice(null); }} placeholder={text('round.placeholder')}
                    suggestions={suggestions} getKey={(suggestion) => `${suggestion.kind}:${suggestion.value}`}
                    renderSuggestion={(suggestion) => <span className={styles.suggestion}><strong>{suggestion.label}</strong><span>{suggestion.original ? text('suggestion.titleOf', { title: suggestion.original }) : text(`suggestion.${suggestion.detail}`)}</span></span>}
                    onPick={(suggestion) => guess(suggestion.value)} suggestLabel={text('round.matching')} upward={phone} />
                  <button type="submit" className={`primary btn-sm ${styles.action}`} disabled={!normalizeTitle(input)}>{text('round.guess')}</button>
                </div>
                <p className={styles.notice} role="status">{notice ? text(notice) : input && !suggestions.length ? text('round.noSuggestions') : ''}</p>
              </form>
              <button type="button" className={styles.skip} disabled={stage === CLIP_SECONDS.length - 1} onClick={() => chooseWindow(stage + 1)}>{stage < CLIP_SECONDS.length - 1 ? text('round.more', { seconds: CLIP_SECONDS[stage + 1] }) : text('round.full')}</button>
            </>}
            <div className={styles.history} aria-live="polite">{round.attempts.length > 0 && <><h3>{text('round.guesses')}</h3><ol>{round.attempts.map((attempt, index) => <li key={index} data-outcome={attempt.correct ? 'correct' : 'incorrect'} data-wrong={attempt.correct ? undefined : ''}><span>{attempt.title}</span><span data-wrong-mark={attempt.correct ? undefined : ''}>{text(attempt.correct ? 'round.correct' : 'round.incorrect', { seconds: attempt.seconds })}</span></li>)}</ol></>}</div>
            <div className={styles.roundActions}>
              {!isOver && <button type="button" className="ghost btn-sm" onClick={() => { clip.stop(); setRound({ ...round, status: 'revealed' }); }}>{text('round.giveUp')}</button>}
              <button type="button" className="ghost btn-sm" onClick={() => { clip.stop(); setRound(null); setInput(''); setNotice(null); }}>{text('round.changeSelection')}</button>
            </div>
          </div>
      </section>}
      <p className={styles.footer}>{withSlots(text('page.footer', { link: slot('link') }), { link: <a href="https://monster-siren.hypergryph.com/" target="_blank" rel="noreferrer">{MSR_LABEL}</a> })}</p>
    </main>
  </>;
}

export const getStaticProps: GetStaticProps = withContentPage("/games/music-guesser", async () => ({
  props: getMusicSelectionCatalogue(getSongChoices()),
}), { revalidate: 3600 });
