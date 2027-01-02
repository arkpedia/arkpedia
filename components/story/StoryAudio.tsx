import { useEffect, useMemo, useState, type RefObject } from 'react';
import type { StoryLine } from '@/lib/story/nativeStory';
import { StoryAudioPlayer } from '@/lib/story/storyAudioPlayer';
import { inheritedStoryAudio, storyPlaybackVolume, toggleStoryMute, type StoryAudioPreferences } from '@/lib/story/storyAudioPreferences';
import { storyAudioWithOutro } from '@/lib/story/storyAudioOutro';
import { storyAudioFrames, type AudioLane } from '@/lib/story/storyAudioState';
import { musicStarts } from '@/lib/story/storyMusicLookahead';
import { loadAudioIndex, storyAudioIndex } from '@/lib/story/storyAudioIndex';
import { LOCAL_STORY } from '@/lib/story/storyRelease';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useMusicPlayer } from '@/lib/music/musicPlayerContext';
import { usePrivacyChoice } from '@/lib/privacy/preferences';
import { useSiteSetting } from '@/lib/settings/useSiteSetting';
import { setSetting } from '@/lib/settings/siteSettings';
import ActionPopover from '@/components/ui/ActionPopover';
import { STORY_TEXT } from './strings';
import styles from './StoryAudio.module.css';

interface Props {
  chapter: string;
  part: number;
  lines: StoryLine[];
  index: number;
  number?: number;
  effectsActive?: RefObject<boolean>;
  filmActive?: boolean;
  ending?: StoryLine;
}

// The personal player reads its stored volume only once its playback
// engine is ready. Story may be the first page opened after a site mute.
function initialVolume(volume: number, ready: boolean) {
  if (!ready && typeof window !== 'undefined') {
    try {
      const value = Number(window.localStorage.getItem('musicVolume') ?? volume);
      if (Number.isFinite(value) && value >= 0 && value <= 100) return value;
    } catch { /* The in-memory player still supplies its current value. */ }
  }
  return volume;
}

function playback(options: StoryAudioPreferences) {
  const { muted, music, effects } = options;
  const volume = storyPlaybackVolume(options);
  return { music: music && !muted && volume.music > 0, effects: effects && !muted && volume.effects > 0, volume };
}

export default function StoryAudio({ chapter, part, lines, index, number = index, effectsActive, filmActive = false, ending }: Props) {
  const t = useSiteText(STORY_TEXT);
  const saved = useSiteSetting('storyAudio');
  const events = useSiteSetting('eventMusic');
  const consent = usePrivacyChoice('externalMedia');
  const { volume, ready, isPlaying, starting, buffering } = useMusicPlayer();
  const busy = isPlaying || starting || buffering;
  const options = useMemo(() => saved ?? inheritedStoryAudio(events, consent, initialVolume(volume, ready), busy),
    [saved, events, consent, volume, ready, busy]);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);
  const [issue, setIssue] = useState<'' | 'blocked' | 'failed'>('');
  const [player] = useState(() => new StoryAudioPlayer(setIssue));
  const frames = useMemo(() => {
    const score = storyAudioWithOutro(lines);
    // A playable closing film also needs its pre-roll and final fades.
    return ending && score.length === lines.length ? storyAudioFrames([...lines, ending]) : score;
  }, [lines, ending]);
  const frame = frames[index];
  const music = useMemo(() => musicStarts(frames), [frames]);
  const enabled = !options.muted && (options.music || options.effects);
  const master = Math.round((options.master ?? 1) * 100);
  const output = playback(options);
  const audible = output.music || output.effects;

  useEffect(() => player.attach(), [player, chapter, part]);
  useEffect(() => player.holdForFilm(filmActive), [player, filmActive]);
  useEffect(() => {
    if (effectsActive) effectsActive.current = playback(options).effects && !failed && !issue;
  }, [effectsActive, options, failed, issue]);
  useEffect(() => { if (frame) player.step(frames, index, music); }, [player, frame, frames, index, music]);
  useEffect(() => { player.change(playback(options)); }, [player, chapter, part, options]);
  useEffect(() => {
    if (!audible || LOCAL_STORY || storyAudioIndex()) return;
    let active = true;
    void loadAudioIndex().then(() => {
      if (active) { setFailed(false); player.catalogueReady(); }
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [player, audible, retry]);

  function change(next: StoryAudioPreferences) {
    // Enter Web Audio synchronously in the triggering gesture, including
    // when the catalogue or an account preference is still in flight.
    player.change(playback(next));
    setSetting('storyAudio', next);
  }
  function laneControl(lane: AudioLane) {
    const value = Math.round(options.volume[lane] * 100);
    return <div className={styles.lane}>
      <button type="button" role="switch" aria-checked={!options.muted && options[lane]} className={'btn-bare ' + styles.toggle}
        onClick={() => change({ ...options, muted:false, [lane]: options.muted || !options[lane],
          ...(options.muted && { [lane === 'music' ? 'effects' : 'music']:false }) })}>
        <i aria-hidden="true" />{t(lane === 'music' ? 'audio.music' : 'audio.effects')}
      </button>
      <input type="range" min={0} max={100} value={value} aria-valuetext={value + '%'}
        aria-label={t(lane === 'music' ? 'audio.musicVolume' : 'audio.effectsVolume')}
        onChange={e => change({ ...options, volume:{ ...options.volume, [lane]:Number(e.currentTarget.value) / 100 } })} />
      <span>{value}%</span>
    </div>;
  }
  return <ActionPopover className={styles.trigger + (enabled ? ' ' + styles.active : '')} label={t('audio.settings')}
    align="end" width={352} cap={310}
    trigger={<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
      <path d="M3 9h4l5-5v16l-5-5H3z" />
      {audible ? <path d="M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" /> : <path d="M17 9l5 6m0-6-5 6" />}
    </svg>}>
    <div className={styles.panel} data-section={chapter + '/' + part} data-audio-line={number}>
      <div className={styles.master}>
        <strong>{t('audio.settings')}</strong>
        <button type="button" className="ghost btn-sm" onClick={() => change(toggleStoryMute(options))}>
          {t(enabled ? 'audio.mute' : 'audio.resume')}
        </button>
      </div>
      <label className={styles.lane}>
        {t('audio.masterVolume')}
        <input type="range" min={0} max={100} value={master} aria-valuetext={master + '%'} aria-label={t('audio.masterVolume')}
          onChange={event => change({ ...options, master:Number(event.currentTarget.value) / 100 })} />
        <span>{master}%</span>
      </label>
      {laneControl('music')}
      {laneControl('effects')}
      {audible && (failed || issue) && <div role="status">
        {(failed || issue === 'failed') && <p>{t('audio.unavailable')}</p>}
        <button type="button" className="ghost btn-sm" onClick={() => {
          player.change(playback(options), true);
          if (failed) { setFailed(false); setRetry(n => n + 1); }
        }}>{t(issue === 'blocked' ? 'audio.resume' : 'audio.retry')}</button>
      </div>}
    </div>
  </ActionPopover>;
}
