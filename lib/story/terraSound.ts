import { constructionHeight } from './terraConstruction';
import type { StoryAudioPreferences } from './storyAudioPreferences';

// Map audio is an independent opt-in. Respect an explicit reader mute and
// the personal player's level without changing either of them.
export function terraSoundLevel(volume: number, busy: boolean, story: StoryAudioPreferences | null) {
  if (busy) return { level: 0, reason: 'terra.soundPlayer' } as const;
  if (!(volume > 0)) return { level: 0, reason: 'terra.soundMuted' } as const;
  if (story && (story.muted || !story.effects || !story.volume.effects)) {
    return { level: 0, reason: 'terra.soundStory' } as const;
  }
  return { level: Math.min(volume / 100, story?.volume.effects ?? 1), reason: null };
}

export type TerraSound = 'intro' | 'scan';

function rise(t: number, from: number, to: number) {
  const u = Math.max(0, Math.min(1, (t - from) / (to - from)));
  return u * u * (3 - 2 * u);
}
const grain = (phase: number) => .45 + 1.7 * (.5 + .5 * Math.cos(phase)) ** 3;

// One unpitched, locally generated noise source. A soft low band gives the
// scanner weight, a narrower band follows its edge, and a quiet granular
// wash catches the bright lines. No recorded audio or oscillator tones.
export function terraTexture(context: BaseAudioContext, kind: TerraSound) {
  const noise = context.createBuffer(1, 36000, 24000);
  const data = noise.getChannelData(0);
  let seed = 5381;
  for (let i = 0; i < data.length; i++) {
    seed = Math.imul(1664525, seed) + 1013904223 | 0;
    data[i] = seed / 2147483648;
  }
  const source = context.createBufferSource(), output = context.createGain();
  source.buffer = noise;
  source.loop = true;
  output.connect(context.destination);
  const band = (q: number) => {
    const filter = context.createBiquadFilter(), level = context.createGain();
    filter.type = 'bandpass';
    filter.Q.value = q;
    level.gain.value = 0;
    source.connect(filter).connect(level).connect(output);
    return (at: number, hz: number, gain: number) => {
      filter.frequency.setTargetAtTime(hz, at, .018);
      level.gain.setTargetAtTime(gain, at, .012);
    };
  };
  const body = band(1.25), beam = band(5.5), dust = band(1.8);
  source.onended = () => { source.disconnect(); output.disconnect(); };
  // A hard upper bound even if rendering stalls without a cleanup frame.
  source.start(context.currentTime, 0, kind === 'intro' ? 6 : 4);
  return {
    frame(t: number, returning: number, volume: number, at = context.currentTime) {
      // These windows follow the actual terrain rise, city pass and camera
      // settle in terraIntroRender. A slow frame skips to its painted phase.
      if (kind === 'intro') {
        const wake = rise(t, 0, .014) * (1 - rise(t, .014, .052));
        const lift = rise(t, .02, .09) * (1 - rise(t, .14, .42));
        const cities = rise(t, .21, .43) * (1 - rise(t, .51, .77));
        const settle = rise(t, .68, .81) * (1 - rise(t, .81, .95));
        const pass = rise(t, .19, .62);
        const trace = grain(t * (270 - 108 * t));
        body(at, 95 + 145 * wake + 135 * rise(t, .02, .29) - 125 * rise(t, .68, .92),
          volume * (.63 * wake + .68 * lift + .61 * settle));
        beam(at, 330 + 1070 * pass - 820 * rise(t, .51, .81), volume * (.25 + .09 * trace) * cities);
        dust(at, 1800 + 850 * pass, volume * (.08 * wake + .033 * lift + .056 * trace * cities + .027 * settle));
      } else {
        // The same scan can reverse in place. The orbit returns after
        // the roof is painted, with a much softer falling tail.
        const height = constructionHeight(t) * (1 - rise(returning, 0, 1));
        const sweep = rise(t, 0, .2) * (1 - rise(t, .79, 1));
        const lock = rise(t, .78, .92) * (1 - rise(t, .92, 1));
        const tail = rise(returning, 0, .16) * (1 - rise(returning, .16, .95));
        const ribs = grain(t * (21 + 17 * t));
        body(at, 135 + 95 * height, volume * (.44 * sweep + .63 * lock));
        beam(at, 430 + 1160 * height, volume * ((.25 + .13 * ribs) * sweep + .13 * tail));
        dust(at, 1600 + 1060 * height, volume * (.075 * ribs * sweep + .08 * lock));
      }
    },
    stop(at = context.currentTime) {
      output.gain.setTargetAtTime(0, at, .003);
      source.stop(at + .018);
    },
  };
}
