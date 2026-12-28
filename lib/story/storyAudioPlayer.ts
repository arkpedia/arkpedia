import { fetchAsset, assetAudioUrl, retryAssetAudioOnNextPress } from '@/lib/assets/assetRetry';
import type { AudioStep, AudioClip, AudioFrame, AudioLane } from './storyAudioState';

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
  private needsGesture = false;
  private unlock = (event: Event) => {
    if (!event.isTrusted || document.hidden || !context || (!this.settings.effects && !this.settings.music)) return;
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
    window.clearTimeout(this.pending);
    this.current = this.frame;
    for (const voice of this.voices) this.discard(voice);
  };

  private visibility = () => {
    if (document.hidden) this.silence();
    else this.sync(false);
  };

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
    window.clearTimeout(this.pending);
    if (!this.settings.music && !this.settings.effects) return;
    for (const v of this.voices) {
      if (v.shot && (!forward || (!v.source && !v.stream))) this.discard(v);
      if (!v.shot && !v.source && !v.stream && frame.tracks.get(v.clip.channel)?.started !== v.clip.started) this.discard(v);
    }
    // Collapse slider input before fetching. A normal turn keeps the scene
    // clock and cancels all pending beats from the previous line.
    if (forward) this.playLine();
    else this.pending = window.setTimeout(() => {
      if (entered) this.playLine();
      else this.sync(false);
    }, 125);
  }

  private playLine(unmute = false) {
    if (!this.frame || document.hidden) return;
    window.clearTimeout(this.pending);
    const { timeline } = this.frame;
    const first = unmute ? timeline.find(step => !step.outro && ((this.settings.effects && step.shots.length)
      || [...step.tracks.values()].some(clip => this.settings[clip.lane]))) : undefined;
    const start = performance.now() - (first?.at ?? 0) * 1000;
    const run = (i: number) => {
      this.current = timeline[i];
      this.sync(true);
      const next = timeline[i + 1];
      if (next) this.pending = window.setTimeout(() => run(i + 1), start + next.at * 1000 - performance.now());
    };
    run(first ? timeline.indexOf(first) : 0);
  }

  // WebKit may decode a short sound before the gesture unlocks the context.
  // Share that gesture across voices, with a retry path if resume never settles.
  private activate(ctx: AudioContext) {
    if (ctx.state === 'running' || this.activation) return;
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
        if (!this.frame || context !== ctx || document.hidden) return;
        if (ctx.state !== 'running') { this.needsGesture = true; this.report('blocked'); return; }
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
    else this.sync(enableEffects, volume);
  }

  /** If the reader enabled playback before the index arrived, use the
   * already unlocked context without changing a mute choice. */
  catalogueReady() {
    if (!this.frame || !context || (!this.settings.music && !this.settings.effects)) return;
    this.playLine(true);
  }

  private sync(shots: boolean, volume = false) {
    const frame = this.current;
    if (!frame || document.hidden || (!this.settings.music && !this.settings.effects)) return;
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
      if (voice.shot) {
        const fade = frame.stops.get(clip.channel) ?? frame.stops.get('fx:*');
        if (shots && fade !== undefined) this.stop(voice, fade);
        else if (volume && (voice.source || voice.stream)) this.volume(voice, .02);
        continue;
      }
      const wanted = active.get(clip.channel);
      if (wanted?.started === clip.started && wanted.key === clip.key && wanted.delay === clip.delay) {
        const change = clip.volume !== wanted.volume;
        voice.clip = wanted;
        if ((change || volume) && (voice.source || voice.stream)) this.volume(voice, change ? wanted.fade : .03);
        active.delete(clip.channel);
      } else this.stop(voice, frame.stops.get(clip.channel) ?? wanted?.fade ?? .15);
    }
    for (const clip of active.values()) this.prepare(clip, false);
    this.prefetch();
    if (!this.settings.effects || !this.settings.volume.effects) return;
    if (shots) this.playShots(frame);
    const at = frame === this.frame ? Infinity : frame.at;
    const next = upcomingEffects(this.frames, this.line, at, asset => this.buffers.has(asset));
    this.effects.update(next, context);
  }

  private playShots(frame: AudioStep) {
    const played = new Set<string>();
    for (const clip of frame.shots) {
      const id = clip.channel + ':' + clip.key;
      if (played.has(id)) continue;
      const asset = audioSources(clip).asset;
      if (!asset) continue;
      played.add(id);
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
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(context.destination);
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
    if (v.stream === element && this.voices.has(v) && !v.stopped) this.volume(v, v.clip.fade);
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
      if (ctx.state !== 'running') {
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
      this.volume(v, v.clip.fade);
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

  private volume(v: Voice, seconds: number, level = this.settings.volume[v.clip.lane] * v.clip.volume) {
    const param = v.gain.gain;
    const now = v.gain.context.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    const decay = v.clip.fadeOut;
    if (decay && !v.stopped) {
      if (v.tailUntil === undefined) {
        v.tailUntil = now + decay;
        v.timer = window.setTimeout(() => this.discard(v), decay * 1000 + 20);
      }
      const left = Math.max(0, v.tailUntil - now);
      param.linearRampToValueAtTime(level * left / decay, now + Math.min(seconds, left * .35));
      param.linearRampToValueAtTime(0, now + left);
    } else param.linearRampToValueAtTime(level, now + seconds);
  }

  private stop(v: Voice, fade: number) {
    if (!fade || (!v.source && !v.stream)) { this.discard(v); return; }
    for (const old of this.voices) if (old.stopped && old.clip.channel === v.clip.channel) this.discard(old);
    window.clearTimeout(v.timer);
    v.stopped = true;
    this.volume(v, fade, 0);
    v.timer = window.setTimeout(() => this.discard(v), fade * 1000 + 20);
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
  }
}
