import useVolumeFeedback from '@/components/ui/useVolumeFeedback';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { formatSeconds } from '@/lib/ui/formatSeconds';
import { useContentUrl } from '@/lib/content/context';
import { assetAudioUrl, retryAssetAudioOnNextPress } from '@/lib/assets/assetRetry';
import SearchInput from '../ui/SearchInput';
import SegmentedControl from '../ui/SegmentedControl';
import StyledSelect from '../ui/StyledSelect';
import { renderGameText } from '../ui/HighlightedText';
// Types only: the module's value import is the whole voice table, which stays on the server.
import type { OperatorVoiceData, OperatorVoiceLine, OperatorVoicePack, OperatorVoiceSet } from '@/lib/operators/operatorVoices';
import { clipUrl, hasRecording, preferredRecordingPack } from '@/lib/operators/voiceRecording.mjs';
import styles from './OperatorVoiceLines.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';
import { useVoiceLanguageName } from './useVoiceLanguageName';
import { operatorAddress } from '@/lib/i18n/operatorAddress';
import type { OperatorStoryLookups, StoryVoiceLine } from '@/lib/i18n/useOperatorStory';


function PlayIcon({ paused }: { paused: boolean }) {
  return paused ? (
    <svg aria-hidden="true" viewBox="0 0 16 16"><path d="m5 3 8 5-8 5V3Z" /></svg>
  ) : (
    <svg aria-hidden="true" viewBox="0 0 16 16"><path d="M4 3h3v10H4zM9 3h3v10H9z" /></svg>
  );
}

function VolumeIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16">
      <path d="M2 6h3l3-3v10l-3-3H2V6Zm8.3-.8a4 4 0 0 1 0 5.6M12.2 3a7 7 0 0 1 0 10" />
    </svg>
  );
}

function audioUrl(template: string | null, line: OperatorVoiceLine) {
  return clipUrl(template, line.id);
}

const PACK_CODES: Record<string, string> = {
  en: 'EN', jp: 'JP', cn: 'CN', kr: 'KR', spa: 'ES', ita: 'IT', ger: 'DE',
  rus: 'RU', fre: 'FR', cn_topolect: 'ZH', linkage: 'CO',
};

function packCode(id: string) {
  return PACK_CODES[id] ?? PACK_CODES[id.replace(/^old_/, '')] ?? id.replace(/^old_/, '').slice(0, 2).toUpperCase();
}

function packOptionLabel(pack: OperatorVoicePack) {
  return pack.id === 'linkage' ? ({ Japanese: 'JP', English: 'EN', Mandarin: 'CN', Korean: 'KR' }[pack.label] ?? 'CO') : packCode(pack.id);
}

function preferredPackOf(voice: OperatorVoiceSet) {
  return preferredRecordingPack(voice.packs);
}

/* A menu value for an outfit's pack: the set's word key and the pack id. An operator's own
   packs keep their bare id. Word keys are game ids and never hold the separator. */
const SET_SEPARATOR = '::';


// Format what both search and voice-set switches will read, without editing stored lines.
function displayLines(story: OperatorStoryLookups, id: string | null, set: OperatorVoiceSet): StoryVoiceLine[] {
  return story.voiceLines(id, set.lines).map(line => line.text?.includes('{@nickname}')
    ? { ...line, text: operatorAddress(line.text, line.lang ?? set.textLocale) }
    : line);
}

type LineGroup = (line: OperatorVoiceLine) => string;
type Transcript = { text: string; lang: string };

function visibleLines<L extends OperatorVoiceLine>(lines: L[], category: string, query: string, group?: LineGroup): L[] {
  const needle = query.trim().toLocaleLowerCase();
  return lines.filter(line => {
    if (category !== 'all' && (group ? group(line) : line.category) !== category) return false;
    return !needle || `${line.title} ${line.text ?? ''}`.toLocaleLowerCase().includes(needle);
  });
}

/** What scrolls the line list: the detail panel on a desktop, the document on a phone. */
function scrollerOf(element: HTMLElement): HTMLElement {
  for (let el = element.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1) return el;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** The top of the scroller's visible area, in viewport coordinates. */
function viewTopOf(scroller: HTMLElement) {
  return scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top + scroller.clientTop;
}

/**
 * Where the reader is in the line list, taken in the menu's handler before a voice-set
 * switch replaces the lines: what to keep on screen and how far down the view it sits.
 * `row`: a line on screen that the next set has too (the selected one if it is on screen).
 * `start`: lines on screen, none of them in the next set (the operator's own Unused rows,
 * say), so the next set's list starts where the reader's eyes were, under the player.
 * `end`: the list has scrolled past (the reader is in Guides, below it), so what follows
 * the list stays put and the list shrinks above, out of sight.
 * None of them: the list is still below the view, and nothing on screen changes.
 */
type HeldPlace = {
  scroller: HTMLElement;
  scrollTop: number;
  row?: { id: string; offset: number };
  start?: number;
  end?: number;
};

/** `story` prints each line's title and text in the reader's client's words where they paired
 *  (useOperatorStory); search reads the words shown. */
export default function OperatorVoiceLines({ data, packRequest, story, recordingUrl, lineGroup, secondaryTranscript, onPackChange }: {
  data: OperatorVoiceData;
  packRequest?: { id: string; request: number };
  story: OperatorStoryLookups;
  /** A catalogue with individually named clips can resolve each verified recording directly. */
  recordingUrl?: (line: OperatorVoiceLine, pack: OperatorVoicePack) => string | null;
  /** A catalogue's own groups, where the usual short set of filters does not fit. */
  lineGroup?: LineGroup;
  onPackChange?: (pack: string) => void;
  /** The selected recording's transcript alongside the page's searchable text. */
  secondaryTranscript?: (line: OperatorVoiceLine, pack: OperatorVoicePack) => Transcript | null;
}) {
  const contentUrl = useContentUrl();
  const preferredPack = preferredPackOf(data);
  const skinVoices = data.skinVoices ?? [];
  // null: the operator's own voice. Otherwise the outfit voice set picked from the menu.
  const [setId, setSetId] = useState<string | null>(null);
  const [packId, setPackId] = useState(preferredPack?.id ?? '');
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  useEffect(() => {
    if (packRequest?.id && data.packs.some(pack => pack.id === packRequest.id)) { setSetId(null); setPackId(packRequest.id); }
  }, [packRequest, data.packs]);
  const [selectedId, setSelectedId] = useState(data.lines[0]?.id ?? '');
  /* A voice-set switch replaces every line's text: the sets differ in length (Civilight
     Eterna's own voice has 81 rows, Condolence 38) and in text (a Chinese-text set is far
     shorter), so the lines the reader was reading would move off screen, and a shorter list
     would shorten the page under them. The handler notes the row on screen (holdPlace);
     before paint the list is scrolled to put that row back where it was, and only what that
     position still lacks is reserved below the list, fresh, never summed. The reserve melts
     as the reader scrolls back up, the way useSwitchHold's does, and is let go when they
     narrow the list themselves (search, category), which shortens it as it always has.
     A tallest-height floor held up to 4000px of nothing under a short set. */
  const listRef = useRef<HTMLDivElement>(null);
  const reserveRef = useRef<HTMLDivElement>(null);
  const reserveState = useRef<{ px: number; scroller: HTMLElement | null }>({ px: 0, scroller: null });
  const heldPlace = useRef<HeldPlace | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const volumeFeedback = useVolumeFeedback(Math.round(volume * 100));
  const [volumeLoaded, setVolumeLoaded] = useState(false);
  const text = useSiteText(OPERATOR_TEXT);
  const languageName = useVoiceLanguageName();
  /** Why the selected recording is not playing, if it failed: the message is chosen at render. */
  const [audioError, setAudioError] = useState<'' | 'missing' | 'retry' | 'failed'>('');
  const audioRef = useRef<HTMLAudioElement>(null);
  /* Which play request is the live one. A request the reader has since replaced -- another
     line, another pack or voice set, which pause and reload the element -- rejects its
     play() with an AbortError, and that is no failure of the clip now selected. */
  const playRequestRef = useRef(0);
  /* The address a press loaded and whether it has started playing. Until it has, a failure is
     playLine's to report: its play() rejects, and it says whether another press will try the
     clip at another encoding. The element's error event can come before that rejection
     (Chromium) or after it (WebKit, Firefox), so onError leaves that address alone, and reports
     only what fails once a clip plays (a stream cut off mid-line). */
  const pressRef = useRef<{ address: string; playing: boolean } | null>(null);
  const playerRef = useRef<HTMLDivElement>(null);
  const playerAnchorRef = useRef<HTMLDivElement>(null);
  const [playerStuck, setPlayerStuck] = useState(false);

  useEffect(() => {
    const stored = window.localStorage.getItem('arkpedia.voiceVolume');
    const saved = stored === null ? NaN : Number(stored);
    if (Number.isFinite(saved) && saved >= 0 && saved <= 1) setVolume(saved);
    setVolumeLoaded(true);
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
    if (volumeLoaded) window.localStorage.setItem('arkpedia.voiceVolume', String(volume));
  }, [volume, volumeLoaded]);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const player = playerRef.current;
      const anchor = playerAnchorRef.current;
      if (player && anchor) {
        setPlayerStuck(anchor.getBoundingClientRect().top < player.getBoundingClientRect().top - 0.5);
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    // Desktop scrolls the detail panel; mobile scrolls the document.
    document.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    const observer = new ResizeObserver(schedule);
    if (playerRef.current) observer.observe(playerRef.current);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  const activeSet = skinVoices.find(set => set.id === setId) ?? null;
  const shownSet: OperatorVoiceSet = activeSet ?? data;
  const voice: Omit<OperatorVoiceSet, 'lines'> & { lines: StoryVoiceLine[] } = useMemo(() => ({
    ...shownSet, lines: displayLines(story, activeSet?.id ?? null, shownSet),
  }), [shownSet, activeSet, story]);
  const pack = voice.packs.find(item => item.id === packId) ?? preferredPackOf(voice);
  useEffect(() => { if (pack) onPackChange?.(pack.id); }, [pack, onPackChange]);
  const selected = voice.lines.find(line => line.id === selectedId) ?? voice.lines[0];
  const selectedHasRecording = hasRecording(selected, pack);
  const hasUnused = voice.lines.some(line => line.status === 'unused');
  const categories = (['all', 'profile', 'combat', 'special', ...(hasUnused ? ['unused'] as const : [])] as const)
    .map(value => ({ value, label: text(`voice.category.${value}`) }));
  const groups = useMemo(() => lineGroup ? [...new Set(voice.lines.map(lineGroup))] : null, [lineGroup, voice.lines]);
  const filtered = useMemo(() => visibleLines(voice.lines, category, query, lineGroup), [category, voice.lines, query, lineGroup]);

  function setReserve(px: number, scroller: HTMLElement | null) {
    reserveState.current = { px, scroller };
    if (reserveRef.current) reserveRef.current.style.height = px ? `${px}px` : '';
  }

  useEffect(() => {
    setSetId(null);
    setPackId(preferredPack?.id ?? '');
    setCategory('all');
    setQuery('');
    setSelectedId(data.lines[0]?.id ?? '');
    heldPlace.current = null;
    setReserve(0, null);
  }, [data, preferredPack?.id]);

  /* Before paint, after a voice-set switch: the reader's row back where it was on screen,
     with only what that position lacks reserved below the list. Every position is read as
     an offset into the scroller's content (a box's top less the view's, plus the scroll),
     which is the same whether or not the browser has clamped the scroll yet. */
  useClientLayoutEffect(() => {
    const held = heldPlace.current;
    heldPlace.current = null;
    const list = listRef.current;
    if (!held || !list) return;
    const { scroller } = held;
    const contentTop = (box: DOMRect) => box.top - viewTopOf(scroller) + scroller.scrollTop;
    const rowOf = (id: string) => list.querySelector<HTMLElement>(`li[data-line-id="${CSS.escape(id)}"]`);
    const targetNow = () => {
      if (held.row) {
        const row = rowOf(held.row.id);
        if (row) return contentTop(row.getBoundingClientRect()) - held.row.offset;
      }
      if (held.start !== undefined) return contentTop(list.getBoundingClientRect()) - held.start;
      if (held.end !== undefined) {
        // The list's own end, without the reserve below it: what follows it moves up with it.
        setReserve(0, null);
        return list.getBoundingClientRect().bottom - viewTopOf(scroller) + scroller.scrollTop - held.end;
      }
      return held.scrollTop;
    };
    let placedAt = -1;
    const place = () => {
      // Round a row toward the visible side of the sticky player's edge. At
      // narrow widths even half a pixel can leave its first line underneath.
      const desired = targetNow();
      const target = Math.max(0, held.row ? Math.floor(desired) : Math.round(desired));
      const short = target + scroller.clientHeight - (scroller.scrollHeight - reserveState.current.px);
      // Under a pixel is rounding, not a shortfall.
      setReserve(short > 1 ? Math.ceil(short) : 0, scroller);
      if (Math.abs(scroller.scrollTop - target) >= 1) scroller.scrollTo({ top: target, behavior: 'instant' as ScrollBehavior });
      placedAt = scroller.scrollTop;
    };
    place();
    // Again on the next frame, by the row rather than the number, for a clamp that lands late
    // -- unless the reader has scrolled since, which is theirs to keep.
    const frame = requestAnimationFrame(() => {
      const clamped = scroller.scrollHeight - scroller.clientHeight < placedAt - 0.5;
      if (Math.abs(scroller.scrollTop - placedAt) < 1 || clamped) place();
    });
    return () => cancelAnimationFrame(frame);
  }, [setId]);

  /* The reserve melts as the reader scrolls back up: never more than their position needs. */
  useEffect(() => {
    const release = () => {
      const { px, scroller } = reserveState.current;
      if (!px || !scroller) return;
      const need = Math.max(0, Math.ceil(scroller.scrollTop + scroller.clientHeight - (scroller.scrollHeight - px)));
      if (need < px) setReserve(need, need ? scroller : null);
    };
    document.addEventListener('scroll', release, true);
    window.addEventListener('resize', release);
    return () => {
      document.removeEventListener('scroll', release, true);
      window.removeEventListener('resize', release);
    };
  }, []);

  useEffect(() => {
    playRequestRef.current++;
    pressRef.current = null;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAudioError('');
  }, [packId, setId]);

  /** The reader's place in the list, before a switch to `next` (HeldPlace). */
  function holdPlace(next: OperatorVoiceSet, nextCategory: string): HeldPlace | null {
    const list = listRef.current;
    if (!list) return null;
    const scroller = scrollerOf(list);
    const viewTop = viewTopOf(scroller);
    const viewBottom = viewTop + scroller.clientHeight;
    // The rows the reader can see: under the player, which sticks over the list.
    const seenFrom = Math.max(viewTop, playerRef.current?.getBoundingClientRect().bottom ?? viewTop);
    const kept = new Set(visibleLines(next.lines, nextCategory, query, lineGroup).map(line => line.id));
    const onScreen = [...list.querySelectorAll<HTMLElement>('li[data-line-id]')].filter(row => {
      const box = row.getBoundingClientRect();
      return box.bottom > seenFrom + 1 && box.top < viewBottom - 1;
    });
    const row = onScreen.find(item => item.dataset.lineId === selected?.id && kept.has(item.dataset.lineId))
      // A sliver above the first readable line can become entirely hidden when
      // the replacement text is shorter. Anchor the first complete line instead.
      ?? onScreen.find(item => item.getBoundingClientRect().top >= seenFrom - 1 && kept.has(item.dataset.lineId ?? ''))
      ?? onScreen.find(item => kept.has(item.dataset.lineId ?? ''));
    const place: HeldPlace = { scroller, scrollTop: scroller.scrollTop };
    const box = list.getBoundingClientRect();
    if (row) place.row = { id: row.dataset.lineId!, offset: row.getBoundingClientRect().top - viewTop };
    else if (onScreen.length) place.start = Math.max(box.top, seenFrom) - viewTop;
    // Scrolled past: the edge where what follows the list begins.
    else if (box.bottom <= seenFrom + 1) place.end = box.bottom - viewTop;
    return place;
  }

  /** A menu pick: one of the operator's packs, or an outfit set's. */
  function chooseVoice(value: string) {
    const at = value.indexOf(SET_SEPARATOR);
    const nextSetId = at < 0 ? null : value.slice(0, at);
    const nextPackId = at < 0 ? value : value.slice(at + SET_SEPARATOR.length);
    if (nextSetId !== setId) {
      const nextSet = skinVoices.find(set => set.id === nextSetId) ?? data;
      const next = { ...nextSet, lines: displayLines(story, nextSetId, nextSet) };
      const nextCategory = category === 'unused' && !next.lines.some(line => line.status === 'unused') ? 'all' : category;
      heldPlace.current = holdPlace(next, nextCategory);
      // The same line in the other voice, where it has one.
      if (!next.lines.some(line => line.id === selected?.id)) setSelectedId(next.lines[0]?.id ?? '');
      if (nextCategory !== category) setCategory(nextCategory);
      setSetId(nextSetId);
    }
    setPackId(nextPackId);
  }

  function narrowCategory(value: string) {
    setReserve(0, null);
    setCategory(value);
  }

  function search(value: string) {
    setReserve(0, null);
    setQuery(value);
  }

  function stopCurrent() {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    setPlaying(false);
  }

  async function playLine(line: OperatorVoiceLine) {
    const audio = audioRef.current;
    if (!audio) return;
    if (selected?.id === line.id && playing) {
      stopCurrent();
      return;
    }
    const source = pack && hasRecording(line, pack)
      ? recordingUrl ? recordingUrl(line, pack) : audioUrl(pack.audioTemplate, line)
      : null;
    const request = ++playRequestRef.current;
    setSelectedId(line.id);
    setAudioError('');
    setCurrentTime(0);
    setDuration(0);
    if (!source) {
      setPlaying(false);
      setAudioError('missing');
      return;
    }
    audio.pause();
    // Played here, inside the press, as a phone requires: from the clip's own address, or from
    // the encoding an earlier press's false 404 left for this one (lib/assets/assetRetry.ts).
    const own = contentUrl(source);
    const address = assetAudioUrl(own);
    const press = { address, playing: false };
    pressRef.current = press;
    audio.src = address;
    audio.load();
    try {
      await audio.play();
      if (request !== playRequestRef.current) return;
      press.playing = true;
      setPlaying(true);
    } catch {
      // Replaced while it loaded: the newer request (or the reset) owns the player now.
      if (request !== playRequestRef.current) return;
      setPlaying(false);
      // GitHub sometimes refuses a file it has. The next press asks at another encoding; a
      // retry from here would be outside the press, which a phone refuses.
      setAudioError(audio.error && retryAssetAudioOnNextPress(own, address) ? 'retry' : 'failed');
    }
  }

  async function toggleSelected() {
    if (!selected) return;
    if (playing) {
      stopCurrent();
      return;
    }
    const audio = audioRef.current;
    if (audio?.src && audio.currentTime > 0) {
      const request = playRequestRef.current;
      try {
        await audio.play();
        if (request === playRequestRef.current) setPlaying(true);
        return;
      } catch {
        // Replaced meanwhile (another pack or voice set): play nothing in its place.
        if (request !== playRequestRef.current) return;
        // Recreate the source below if the browser discarded it.
      }
    }
    await playLine(selected);
  }

  function seek(value: number) {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    audio.currentTime = value;
    setCurrentTime(value);
  }

  const language = pack ? languageName(pack.label) : text('voice.selectedLanguage');
  const playerMessage = selected && !selectedHasRecording ? text('voice.noRecordingLine', { language }) : audioError ? text(`voice.error.${audioError}`) : '';
  const packOptions = voice.packs.map(item => ({ value: activeSet ? `${activeSet.id}${SET_SEPARATOR}${item.id}` : item.id, label: packOptionLabel(item) }));
  const packValue = activeSet && pack ? `${activeSet.id}${SET_SEPARATOR}${pack.id}` : pack?.id ?? '';

  return (
    <section className={styles.root} aria-labelledby="voice-lines-heading">
      <div className={styles.heading}>
        <h2 id="voice-lines-heading">{text('section.voiceLines')}</h2>
        {voice.textLocale !== 'en' && <span className={styles.localeBadge}>{text('voice.chineseText')}</span>}
      </div>

      <div ref={playerAnchorRef} className={styles.playerAnchor} aria-hidden="true" />
      <div ref={playerRef} className={styles.player} data-stuck={playerStuck || undefined} aria-label={text('voice.player')}>
        <div className={`${styles.packRow} ${skinVoices.length ? styles.withOutfit : ''}`}>
          {skinVoices.length > 0 && <StyledSelect label={text('voice.outfit')} className={styles.outfitSelect} value={setId ?? ''} options={[{ value: '', label: text('voice.defaultOutfit') }, ...skinVoices.map(set => ({ value: set.id, label: set.label }))]} onChange={id => {
            const next = skinVoices.find(set => set.id === id);
            const nextPack = (next ?? data).packs.find(item => item.id === packId) ?? preferredPackOf(next ?? data);
            if (nextPack) chooseVoice(next ? `${next.id}${SET_SEPARATOR}${nextPack.id}` : nextPack.id);
          }} />}
          <StyledSelect label={text('voice.language')} align="end" value={packValue} className={styles.packSelect}
            options={packOptions}
            renderValue={option => activeSet
              ? <>{option.label}<span className="visually-hidden">, {text('voice.outfitVoice', { outfit: activeSet.label })}</span></>
              : option.label}
            onChange={chooseVoice} />
          <div className={styles.actor}>
            <span>{pack?.status === 'legacy' ? text('voice.previousActor') : text('voice.actor')}</span>
            <strong title={pack?.actors.join(', ') || text('voice.unknown')}>{pack?.actors.join(', ') || text('voice.unknown')}</strong>
          </div>
        </div>
        <button type="button" className={styles.mainPlay} onClick={() => void toggleSelected()}
          aria-label={text(playing ? 'voice.pause' : 'voice.play', { line: selected?.title ?? text('voice.aLine') })} disabled={!selectedHasRecording}>
          <PlayIcon paused={!playing} />
        </button>
        <div className={styles.nowPlaying}>
          <strong lang={selected?.titleLang ?? selected?.lang}>{selected?.title ?? text('voice.select')}</strong>
          <span className={styles.playerStatus} data-error={!!playerMessage || undefined} aria-live="polite" title={playerMessage || undefined}>
            {playerMessage || (pack && activeSet ? `${language} · ${activeSet.label}` : pack && language) || text('voice.noneSelected')}
          </span>
        </div>
        <label className={styles.volume} title={text('voice.volumePercent', { percent: Math.round(volume * 100) })}>
          <span className="visually-hidden">{text('voice.volume')}</span>
          <VolumeIcon />
          <input type="range" min="0" max="1" step="0.05" value={volume}
            {...volumeFeedback.events} onChange={event => { setVolume(Number(event.target.value)); volumeFeedback.show(); }}
            aria-label={text('voice.volumeSlider')} aria-valuetext={`${Math.round(volume * 100)}%`} />
          {volumeFeedback.output}
        </label>
        <input className={styles.seek} type="range" min="0" max={duration || 0} step="0.01"
          value={Math.min(currentTime, duration || 0)} onChange={event => seek(Number(event.target.value))}
          aria-label={text('voice.position')} disabled={!duration} />
        <span className={styles.time}>{formatSeconds(currentTime)} / {formatSeconds(duration)}</span>
        <audio ref={audioRef} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
          onTimeUpdate={event => setCurrentTime(event.currentTarget.currentTime)}
          onLoadedMetadata={event => setDuration(event.currentTarget.duration)}
          onEnded={() => setPlaying(false)}
          onError={event => {
            // A source the reset took away (another pack or voice set) is not a failed clip.
            if (!event.currentTarget.getAttribute('src')) return;
            // A press's clip that never started: playLine reports it, and says whether to press again.
            const press = pressRef.current;
            if (press && !press.playing && event.currentTarget.getAttribute('src') === press.address) return;
            setPlaying(false);
            setAudioError('failed');
          }} />
      </div>

      <div className={styles.filters}>
        <SearchInput className={styles.search} label={text('voice.search')} value={query} onChange={search} placeholder={text('voice.search')} />
        {groups ? <StyledSelect label={text('voice.category')} value={category} onChange={narrowCategory}
          options={[categories[0], ...groups.map(value => ({ value, label: value }))]} />
          : <SegmentedControl className={styles.categoryTabs} label={text('voice.category')} value={category} onChange={narrowCategory}
            options={categories.map(item => ({ value: item.value, label: item.label }))} />}
      </div>

      <span className="visually-hidden" aria-live="polite">{text('voice.shown', { count: filtered.length })}</span>
      <div ref={listRef}>
        <ol className={styles.lines}>
          {filtered.map(line => {
            const isSelected = line.id === selected?.id;
            const canPlay = hasRecording(line, pack);
            const translation = pack && secondaryTranscript?.(line, pack);
            return (
              <li key={line.id} className={styles.line} data-line-id={line.id} data-selected={isSelected || undefined}>
                <button type="button" className={styles.linePlay} onClick={() => void playLine(line)}
                  aria-label={canPlay ? text(isSelected && playing ? 'voice.pause' : 'voice.play', { line: line.title }) : text('voice.noRecordingFor', { language, line: line.title })}
                  title={canPlay ? undefined : text('voice.noRecording', { language })}
                  disabled={!canPlay}>
                  <PlayIcon paused={!(isSelected && playing)} />
                </button>
                <div className={styles.lineCopy}>
                  <div className={styles.lineTitle}>
                    <strong lang={line.titleLang ?? line.lang}>{line.title}</strong>
                    {line.status === 'unused' && <span className={styles.unused}>{text('voice.unused')}</span>}
                    {lineGroup && <span className={styles.unlock}>{lineGroup(line)}</span>}
                    {line.unlock && <span className={styles.unlock}>{line.unlock}</span>}
                  </div>
                  <p lang={line.lang ?? voice.textLocale}>{line.text ? renderGameText(line.text) : text('voice.noTranscript')}</p>
                  {translation && <p lang={translation.lang}>{renderGameText(translation.text)}</p>}
                </div>
              </li>
            );
          })}
        </ol>
        {filtered.length === 0 && <p className={styles.empty}>{text('voice.noMatch')}</p>}
        {/* What a voice-set switch reserves for the reader's position (holdPlace); its
            height is set directly, and is nothing at all most of the time. */}
        <div ref={reserveRef} aria-hidden="true" />
      </div>
    </section>
  );
}
