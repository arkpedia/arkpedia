import { fetchAsset, assetAudioUrl, retryAssetAudioOnNextPress } from '@/lib/assets/assetRetry';
import { laneLevel, MAX_EFFECT_GAIN, type AudioStep, type AudioClip, type AudioFrame, type AudioLane } from './storyAudioState';
import { storyAudioChannel } from './storyAudioMix';

import { audioSources } from './storyAudioSources';
import { audioLibrary } from './storyReviewAudio';
import { EffectLookahead, upcomingEffects } from './storyEffectLookahead';
import { MusicLookahead, shouldStream, upcomingFiles } from './storyMusicLookahead';

export interface AudioOptions {
  music: boolean;
  effects: boolean;
  volume: Record<AudioLane, number>;
}
type Asset = string;
type Voice = {
  clip: AudioClip;
  gain: GainNode;
  source?: AudioBufferSourceNode;
  stream?: HTMLAudioElement;
  timer?: number;
  tailUntil?: number;
  stopped?: boolean;
  initialized?: boolean;
  shot: boolean;
  asset?: Asset;
  intro?: Asset;
};
type Problem = 'blocked' | 'failed' | '';

export const audioSettings = (): AudioOptions => ({ music:false, effects:false, volume:{ music:.5, effects:.5 } });

let context: AudioContext | undefined;
let release: number | undefined;

// WebKit checks when the element was created, even after the user enabled
// Web Audio. Keep a pair for crossfades for the lifetime of that context.
const musicStreams: HTMLAudioElement[] = [];
const streamNodes = new WeakMap<HTMLAudioElement, MediaElementAudioSourceNode>();

/** A context unlocked by the user's gesture, shared across consecutive sections.
 * Only the mounted reader owns voices. Decoded samples never outlive its section. */
export class StoryAudioPlayer {
  private settings = audioSettings();
  private voices = new Set<Voice>();
  private levels = new Map<AudioLane, ReturnType<typeof storyAudioChannel>>();
  private needsGesture = false;
  private unlock = (event: Event) => {
    if (this.film || !event.isTrusted || document.hidden || !context || (!this.settings.effects && !this.settings.music)) return;
    if (event.target instanceof Element && event.target.closest('[data-audio-line]')) return;
    if (this.needsGesture || (!this.activation && context.state !== 'running')) {
      this.change(this.settings, true);
    } else if (this.activation && context.state !== 'running') {
      // A pending auto-resume does not count as a gesture in WebKit.
      void context.resume().catch(() => {});
    }
  };
  private music: readonly AudioClip[] = [];
  private lookahead = new MusicLookahead();
  private effects = new EffectLookahead();
  private frames: readonly AudioFrame[] = [];
  private buffers = new Map<Asset, Promise<AudioBuffer>>();
  private frame?: AudioFrame;
  private current?: AudioStep;
  private line = -1;
  private pending?: number;
  private beat?: { at:number; run:()=>void };
  private film?: { since:number; streams:Set<HTMLAudioElement> };
  private pausedMs = 0;
  private activation?: Promise<void>;
  private cancelActivation?: () => void;
  private request = new AbortController();

  constructor(private report: (value: Problem) => void) {}

  attach() {
    window.clearTimeout(release);
    document.addEventListener('visibilitychange', this.visibility);
    window.addEventListener('pagehide', this.silence);
    for (const event of ['keydown','pointerdown','touchend','click']) window.addEventListener(event, this.unlock, true);
    window.addEventListener('pageshow', this.visibility);
    return () => {
      document.removeEventListener('visibilitychange', this.visibility);
      window.removeEventListener('pagehide', this.silence);
      for (const event of ['keydown','pointerdown','touchend','click']) window.removeEventListener(event, this.unlock, true);
      window.removeEventListener('pageshow', this.visibility);
      this.silence();
      this.film = undefined;
      this.pausedMs = 0;
      this.line = -1;
      this.music = [];
      this.settings = audioSettings();
      this.frames = [];
      this.frame = this.current = undefined;
      this.clearBuffers();
      // Let the next section reuse an already unlocked context during its fetch.
      release = window.setTimeout(() => {
        musicStreams.length = 0;
        void context?.close().catch(() => {});
        context = undefined;
      }, 5000);
    };
  }

  private clearBuffers() {
    this.buffers.clear();
    this.request.abort();
    this.request = new AbortController();
  }

  private silence = () => {
    this.cancelActivation?.();
    this.effects.clear();
    this.lookahead.clear();
    this.cancelBeat();
    this.current = this.frame;
    for (const voice of this.voices) this.discard(voice);
    for (const level of this.levels.values()) level.disconnect();
    this.levels.clear();
  };

  private visibility = () => {
    if (document.hidden) this.silence();
    else if (!this.film) this.sync(false);
  };

  private cancelBeat() {
    window.clearTimeout(this.pending);
    this.beat = undefined;
  }

  private scheduleBeat(at:number, run:()=>void) {
    this.beat = { at, run };
    if (!this.film) this.pending = window.setTimeout(() => {
      this.beat = undefined;
      run();
    }, at + this.pausedMs - performance.now());
  }

  // Keep the current position in both the decoded and streamed soundtracks.
  // A regular mute would discard the voices and restart the line on resume.
  holdForFilm(active:boolean) {
    if (active === !!this.film) return;
    if (active) {
      this.film = { since:performance.now(), streams:new Set() };
      window.clearTimeout(this.pending);
      this.effects.pause();
      this.lookahead.pause();
      for (const voice of this.voices) {
        window.clearTimeout(voice.timer);
        const { stream } = voice;
        if (stream && !stream.paused) {
          this.film.streams.add(stream);
          stream.pause();
        }
      }
      void context?.suspend().catch(() => {});
      return;
    }
    const { since, streams } = this.film!;
    this.film = undefined;
    this.pausedMs += performance.now() - since;
    if (document.hidden || !this.settings.music && !this.settings.effects) return;
    if (context?.state === 'running') this.resumeTails();
    else if (context) this.activate(context);
    for (const { stream } of this.voices) if (stream && streams.has(stream)) {
      void stream.play().catch(() => this.report('blocked'));
    }
    if (this.beat) this.scheduleBeat(this.beat.at, this.beat.run);
    this.sync(false);
  }

  step(frames: readonly AudioFrame[], line: number, music: readonly AudioClip[]) {
    const frame = frames[line];
    this.frames = frames;
    this.music = music;
    if (line === this.line && this.frame === frame) return;
    this.effects.pause();
    const entered = this.line >= 0 || line === 0;
    const forward = line === this.line + 1;
    this.line = line;
    this.frame = this.current = frame;
    this.cancelBeat();
    if (!this.settings.music && !this.settings.effects) return;
    for (const v of this.voices) {
      if (v.stopped && !forward || v.shot && (!forward || (!v.source && !v.stream))) this.discard(v);
      if (!v.shot && !v.source && !v.stream && frame.tracks.get(v.clip.channel)?.started !== v.clip.started) this.discard(v);
    }
    // Collapse slider input before fetching. A normal turn keeps the scene
    // clock and cancels all pending beats from the previous line.
    if (forward) this.playLine();
    else this.scheduleBeat(performance.now() - this.pausedMs + 125, () => {
      if (entered) this.playLine(false, true);
      else this.sync(false);
    });
  }

  private playLine(unmute = false, seek = false) {
    if (!this.frame || document.hidden || this.film) return;
    this.cancelBeat();
    const { timeline } = this.frame;
    const first = unmute ? timeline.find(step => !step.outro && ((this.settings.effects && step.shots.length)
      || [...step.tracks.values()].some(clip => this.settings[clip.lane]))) : undefined;
    const start = performance.now() - this.pausedMs - (first?.at ?? 0) * 1000;
    const run = (i: number) => {
      this.current = timeline[i];
      this.sync(true, seek && i === 0);
      const next = timeline[i + 1];
      if (next) this.scheduleBeat(start + next.at * 1000, () => run(i + 1));
    };
    run(first ? timeline.indexOf(first) : 0);
  }

  // WebKit may decode a short sound before the gesture unlocks the context.
  // Share that gesture across voices, with a retry path if resume never settles.
  private activate(ctx: AudioContext) {
    if (this.film || ctx.state === 'running' || this.activation) return;
    const resume = ctx.resume();
    this.activation = new Promise<void>(resolve => {
      const cancel = () => {
        window.clearTimeout(timer);
        this.cancelActivation = this.activation = undefined;
        resolve();
      };
      const finish = () => {
        if (this.cancelActivation !== cancel) return;
        cancel();
        if (this.film || !this.frame || context !== ctx || document.hidden) return;
        if (ctx.state !== 'running') { this.needsGesture = true; this.report('blocked'); return; }
        this.resumeTails();
        // A silent row may already have missed its first lookahead timer.
        this.effects.schedule();
        this.lookahead.schedule();
      };
      const timer = window.setTimeout(finish, 5000);
      this.cancelActivation = cancel;
      void resume.then(finish, finish);
    });
  }

  change(next: AudioOptions, resume = false) {
    const previous = this.settings;
    const unmute = !this.settings.effects && !this.settings.music;
    const enableEffects = (!this.settings.effects || !this.settings.volume.effects) && next.effects;
    const volume = previous.volume.music !== next.volume.music || previous.volume.effects !== next.volume.effects;
    if (!resume && (next.music || next.effects) && !volume && previous.effects === next.effects && previous.music === next.music) return;
    this.settings = next;
    // User levels sit downstream from the script's gain envelopes.
    // Sliding a control must never reset a 60s ramp or miss a fading tail.
    if (volume) for (const [lane, { level }] of this.levels) {
      const now = level.context.currentTime;
      const value = level.gain.value;
      level.gain.cancelScheduledValues(now);
      level.gain.setValueAtTime(value, now);
      level.gain.linearRampToValueAtTime(laneLevel(next.volume[lane]), now + .02);
    }
    if (!this.settings.music || !this.settings.volume.music) this.lookahead.clear();
    if (!this.settings.effects || !this.settings.volume.effects) this.effects.clear();
    if (resume || (!next.music && !next.effects)) {
      this.silence();
      if (!resume) this.clearBuffers();
    }
    this.needsGesture = false;
    this.report('');
    if (!next.music && !next.effects) {
      void context?.suspend().catch(() => {});
      return;
    }
    try {
      context ??= new AudioContext({ sampleRate: 24000 });
      this.activate(context);
      if (next.music && (resume || !previous.music) && typeof Audio !== 'undefined') {
        // Prepare a pair for crossfades without assigning a URL.
        musicStreams.length = 0;
        musicStreams.push(new Audio(), new Audio());
      }
    } catch { this.report('failed'); return; }
    if (unmute || resume) this.playLine(true);
    else this.sync(enableEffects);
  }

  /** If the reader enabled playback before the index arrived, use the
   * already unlocked context without changing a mute choice. */
  catalogueReady() {
    if (!this.frame || !context || (!this.settings.music && !this.settings.effects)) return;
    this.playLine(true);
  }

  private sync(shots: boolean, seek = false) {
    const frame = this.current;
    if (this.film || !frame || document.hidden || (!this.settings.music && !this.settings.effects)) return;
    if (!context) { this.needsGesture = true; this.report('blocked'); return; }
    const active = new Map<string, AudioClip>();
    const effects = [...frame.tracks.values()].filter(c => c.lane === 'effects').slice(-6);
    const music = frame.tracks.get('music');
    if (music && this.settings.music && this.settings.volume.music) active.set('music', music);
    if (this.settings.effects && this.settings.volume.effects) for (const clip of effects) active.set(clip.channel, clip);
    for (const voice of [...this.voices]) {
      const { clip } = voice;
      if (!this.settings[clip.lane] || !this.settings.volume[clip.lane]) { this.discard(voice); continue; }
      if (voice.stopped) continue;
      const stopLevel = frame.stopLevels?.get(clip.channel) ??
        (clip.lane === 'effects' ? frame.stopLevels?.get('fx:*') : undefined);
      if (voice.shot) {
        const fade = frame.stops.get(clip.channel) ?? frame.stops.get('fx:*');
        const change = frame.shotLevels?.get(clip.channel);
        if (shots && fade !== undefined) this.stop(voice, fade, stopLevel);
        else if (shots && change && !clip.fadeOut) {
          // A named channel can still be sounding after a one-shot's
          // initial beat. Its volume command never restarts the sample.
          voice.clip = { ...clip, ...change };
          if (voice.source || voice.stream) this.volume(voice, change.fade);
        }
        continue;
      }
      const wanted = active.get(clip.channel);
      if (wanted?.started === clip.started && wanted.key === clip.key && wanted.delay === clip.delay) {
        const change = clip.volume !== wanted.volume;
        voice.clip = wanted;
        const settle = seek && wanted.started < this.line;
        if ((change || settle) && (voice.source || voice.stream)) this.volume(voice, settle ? 0 : wanted.fade);
        active.delete(clip.channel);
      } else this.stop(voice, frame.stops.get(clip.channel) ?? wanted?.fade ?? .15, stopLevel);
    }
    for (const clip of active.values()) this.prepare(clip, false);
    this.prefetch();
    if (!this.settings.effects || !this.settings.volume.effects) return;
    if (shots) this.playShots(frame);
    this.levels.get('effects')?.balance?.(this.frames, this.voices);
    const at = frame === this.frame ? Infinity : frame.at;
    const next = upcomingEffects(this.frames, this.line, at, asset => this.buffers.has(asset));
    this.effects.update(next, context);
  }

  private playShots(frame: AudioStep) {
    // Two PlaySound commands on the same beat can share an asset, channel
    // and offset but carry different gains. Only the decode is shared.
    for (const clip of frame.shots) {
      const asset = audioSources(clip).asset;
      if (!asset) continue;
      const existing = [...this.voices].filter(v => v.shot);
      if (existing.length >= 10) this.discard(existing[0]);
      this.prepare(clip, true);
    }
  }

  private prefetch() {
    if (!this.settings.music || !this.settings.volume.music || !context || !this.current || document.hidden) return;
    const follow = [...this.voices].find(v => v.intro && !v.stopped)?.asset;
    const at = this.current === this.frame ? Infinity : this.current.at;
    const next = upcomingFiles(this.music, this.line, at, follow);
    next.decode = next.decode.filter(file => !this.buffers.has(file));
    this.lookahead.prepare(next, context);
  }

  private prepare(clip: AudioClip, shot: boolean) {
    const { asset, intro: selected } = audioSources(clip);
    const intro = (clip.started === this.line || !asset) ? selected : undefined;
    if ((!asset && !intro) || !context) return;
    let level = this.levels.get(clip.lane);
    if (!level) {
      level = storyAudioChannel(context, clip.lane, this.settings.volume[clip.lane]);
      this.levels.set(clip.lane, level);
    }
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(level.input);
    const voice: Voice = { clip, gain, shot, asset, intro };
    this.voices.add(voice);
    void this.start(voice);
  }

  private decode(asset: Asset, ctx: AudioContext, lane: AudioLane) {
    const cached = this.buffers.get(asset);
    if (cached) return cached;
    // Keep short repeated effects warm, without accumulating a chapter's soundtrack.
    if (lane === 'music' && audioLibrary.size(asset)) {
      for (const key of this.buffers.keys()) {
        if (audioLibrary.size(key)) this.buffers.delete(key);
      }
    }
    if (this.buffers.size >= 4) this.buffers.delete(this.buffers.keys().next().value!);
    const warmed = lane === 'effects' ? this.effects.take(asset) : this.lookahead.take(asset);
    const data = warmed || fetchAsset(asset, { signal: this.request.signal, credentials:'omit', redirect:'error' }).then(r => {
      if (!r.ok) throw Error('Unavailable audio');
      return r.arrayBuffer();
    }).then(b => ctx.decodeAudioData(b));
    this.buffers.set(asset, data);
    void data.catch(() => { if (this.buffers.get(asset) === data) this.buffers.delete(asset); });
    return data;
  }

  // Transfer a prepared stream without reassigning its source.
  private async stream(v: Voice, file: Asset, ctx: AudioContext) {
    const element = this.lookahead.takeStream(file) ?? musicStreams.pop() ?? new Audio();
    v.stream = element;
    element.crossOrigin = 'anonymous';
    const url = assetAudioUrl(file);
    element.onerror = () => { if (element.src) retryAssetAudioOnNextPress(file, url); };
    if (element.src !== url) element.src = url;
    element.loop = !v.intro && v.clip.loop;
    const node = streamNodes.get(element) ?? ctx.createMediaElementSource(element);
    streamNodes.set(element, node);
    node.connect(v.gain);
    element.onended = () => {
      this.releaseStream(v);
      this.ended(v);
    };
    await element.play();
    if (v.stream === element && this.voices.has(v) && !v.stopped) this.enter(v);
  }

  private releaseStream(v: Voice) {
    const el = v.stream;
    if (!el) return;
    el.onended = null;
    el.onerror = null;
    streamNodes.get(el)?.disconnect();
    el.pause();
    el.removeAttribute('src');
    el.load();
    v.stream = undefined;
    if (v.clip.lane === 'music' && musicStreams.length < 2) musicStreams.push(el);
  }

  private ended(v: Voice) {
    if (v.stopped || !this.voices.has(v)) return;
    if (v.intro) {
      v.intro = undefined;
      // Keep a completed intro-only cue silent until its loop is supplied.
      if (v.asset) void this.start(v);
      this.prefetch();
    } else if (v.shot) this.discard(v);
  }

  private async start(v: Voice) {
    const current = v.intro ?? v.asset;
    if (!current || !context || !this.voices.has(v) || v.stopped) return;
    const ctx = context;
    try {
      if (shouldStream(current)) {
        try {
          await this.stream(v, current, ctx);
          return;
        } catch (error) {
          // Some mobile browsers still reject delayed media playback. Use the
          // already unlocked context on demand only for bounded reviewed cues.
          const size = audioLibrary.size(current);
          if (!(error instanceof DOMException && error.name === 'NotAllowedError') ||
            !size || size.bytes > 24 * 1024 * 1024 || size.pcm * ctx.sampleRate / 24000 > 48 * 1024 * 1024 ||
            !this.voices.has(v) || v.stopped || context !== ctx || ctx.state !== 'running' ||
            document.hidden || !this.settings[v.clip.lane]) throw error;
          this.releaseStream(v);
        }
      }
      const data = this.decode(current, ctx, v.clip.lane);
      if (!v.intro && v.clip.lane === 'music') this.prefetch();
      const buffer = await data;
      const activation = this.activation;
      if (ctx.state !== 'running' && activation) await activation;
      if (!this.voices.has(v) || v.stopped || context !== ctx || document.hidden || !this.settings[v.clip.lane]) return;
      if (!this.film && ctx.state !== 'running') {
        if (!activation) { this.needsGesture = true; this.report('blocked'); }
        this.discard(v);
        return;
      }
      const source = ctx.createBufferSource();
      v.source = source;
      source.buffer = buffer;
      source.loop = !v.intro && v.clip.loop;
      source.connect(v.gain);
      source.onended = () => {
        source.disconnect();
        v.source = undefined;
        this.ended(v);
      };
      this.enter(v);
      source.start();
    } catch (error) {
      if (!this.voices.has(v) || v.stopped) return;
      this.releaseStream(v);
      if (v.intro && v.asset) { this.ended(v); return; }
      this.discard(v);
      this.needsGesture = error instanceof DOMException && error.name === 'NotAllowedError';
      this.report(this.needsGesture ? 'blocked' : 'failed');
    }
  }

  private enter(v:Voice) {
    // The loop shares its intro's remaining fade. A fresh deep link
    // starts inherited tracks at their settled level.
    if (!v.initialized) this.volume(v, v.clip.started === this.line ? v.clip.fade : 0);
  }

  private volume(v: Voice, seconds: number, level = v.clip.volume, ceiling = MAX_EFFECT_GAIN) {
    const param = v.gain.gain;
    const now = v.gain.context.currentTime;
    const from = !v.initialized && !v.stopped && v.clip.started === this.line ? v.clip.startVolume : undefined;
    const current = Math.min(ceiling, from ?? param.value);
    v.initialized = true;
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
    const decay = v.clip.fadeOut;
    if (decay && !v.stopped) {
      if (v.tailUntil === undefined) {
        v.tailUntil = now + decay;
        this.releaseAfterFade(v);
      }
      const left = Math.max(0, v.tailUntil - now);
      param.linearRampToValueAtTime(level * left / decay, now + Math.min(seconds, left * .35));
      param.linearRampToValueAtTime(0, now + left);
    } else param.linearRampToValueAtTime(level, now + seconds);
  }

  private stop(v: Voice, fade: number, level?: number) {
    if (!fade || (!v.source && !v.stream)) { this.discard(v); return; }
    if (!v.shot) for (const old of this.voices) {
      if (!old.shot && old.stopped && old.clip.channel === v.clip.channel) this.discard(old);
    }
    v.stopped = true;
    this.volume(v, fade, 0, level);
    v.tailUntil = v.gain.context.currentTime + fade;
    this.releaseAfterFade(v);
  }

  // Suspended Web Audio freezes its ramps while browser timers keep ticking.
  private releaseAfterFade(v:Voice) {
    window.clearTimeout(v.timer);
    if (this.film || v.tailUntil == null || v.gain.context.state !== 'running') return;
    const remaining = Math.max(0, v.tailUntil - v.gain.context.currentTime);
    v.timer = window.setTimeout(() => this.discard(v), remaining * 1000 + 20);
  }

  private resumeTails() {
    for (const v of this.voices) if (v.tailUntil != null) this.releaseAfterFade(v);
  }

  private discard(v: Voice) {
    if (!this.voices.delete(v)) return;
    window.clearTimeout(v.timer);
    this.releaseStream(v);
    v.gain.disconnect();
    if (v.source) {
      v.source.onended = null;
      v.source.stop();
      v.source.disconnect();
    }
    if (v.clip.lane === 'effects') this.levels.get('effects')?.balance?.(this.frames, this.voices);
  }
}
