import { laneLevel, MAX_EFFECT_GAIN, type AudioClip, type AudioFrame, type AudioLane } from './storyAudioState';

type Channel = {
  input: GainNode;
  level: GainNode;
  balance?: (frames:readonly AudioFrame[], voices:Iterable<{ clip:AudioClip; gain:GainNode }>) => void;
  disconnect: () => void;
};

// WaveShaper addresses its curve over [-1, 1]. Leave room for the largest
// boost and sum the voices first. Low samples pass linearly. A soft knee
// limits peaks without a lookahead delay, before the reader's own control.
const range = MAX_EFFECT_GAIN + 1;
function peakCurve() {
  const curve = new Float32Array(2049);
  const knee = .875;
  for (let i = 0; i < curve.length; i++) {
    const x = range * (2 * i / (curve.length - 1) - 1);
    curve[i] = Math.abs(x) <= knee ? x :
      Math.sign(x) * (knee + (1 - knee) * Math.tanh((Math.abs(x) - knee) / (1 - knee)));
  }
  return curve;
}

// Without a shaper, reserve the same headroom for every effect in this
// section, including on seeks. Leave extra room for overlapping voices.
function fallback(input:GainNode): NonNullable<Channel['balance']> {
  let section:readonly AudioFrame[] | undefined;
  let peak = 1;
  return (frames, voices) => {
    if (section !== frames) {
      section = frames;
      peak = 1;
      for (const frame of frames) for (const step of frame.timeline) {
        for (const clip of step.shots) peak = Math.max(peak, clip.volume, clip.startVolume ?? 0);
        for (const clip of step.tracks.values()) if (clip.lane === 'effects') {
          peak = Math.max(peak, clip.volume, clip.startVolume ?? 0);
        }
        for (const change of step.shotLevels?.values() ?? []) peak = Math.max(peak, change.volume);
      }
    }
    let active = 0;
    for (const { clip, gain } of voices) if (clip.lane === 'effects') {
      active += Math.max(clip.volume, clip.startVolume ?? 0, gain.gain.value);
    }
    input.gain.value = 1 / Math.max(peak, active);
  };
}

export function storyAudioChannel(ctx:AudioContext, lane:AudioLane, volume:number): Channel {
  const level = ctx.createGain();
  level.gain.value = laneLevel(volume);
  level.connect(ctx.destination);
  if (lane === 'music') return { input:level, level, disconnect:() => level.disconnect() };

  const input = ctx.createGain();
  let guard:WaveShaperNode | undefined;
  try {
    guard = ctx.createWaveShaper();
    guard.curve = peakCurve();
    input.gain.value = 1 / range;
    input.connect(guard);
    guard.connect(level);
  } catch {
    input.disconnect();
    guard?.disconnect();
    guard = undefined;
    input.connect(level);
  }
  return { input, level, balance:guard ? undefined : fallback(input),
    disconnect() { input.disconnect(); guard?.disconnect(); level.disconnect(); } };
}
