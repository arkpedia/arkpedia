import { fetchAsset } from '@/lib/assets/assetRetry';
import type { GameUiScene } from './gameUiPlayer';

export type EntranceSound = NonNullable<GameUiScene['sound']>;
export type EntranceScene = GameUiScene & { sounds?: EntranceSound[]; portraitFit?: 'contain' };
export type EntranceAudio = { context: AudioContext; gain: GainNode; sources: Set<AudioBufferSourceNode> };

export function entranceCues(scene: EntranceScene): EntranceSound[] {
  return scene.sounds ?? (scene.sound ? [scene.sound] : []);
}

export async function fetchEntranceSound(cues: EntranceSound[], base: URL, signal: AbortSignal): Promise<ArrayBuffer[] | null> {
  try {
    return await Promise.all(cues.map(async cue => {
      const response = await fetchAsset(new URL(cue.file, base).href, { signal });
      if (!response.ok) throw new Error('Entrance audio unavailable');
      return response.arrayBuffer();
    }));
  } catch { return null; }
}

export function stopEntranceSound(audio: EntranceAudio): void {
  for (const source of audio.sources) {
    source.onended = null;
    try { source.stop(); } catch { /* Already ended or never started. */ }
    source.disconnect();
  }
  audio.sources.clear();
  void audio.context.suspend().catch(() => {});
}

export function playEntranceSound(audio: EntranceAudio, cues: EntranceSound[], buffers: AudioBuffer[], volume: number): void {
  const { context, gain, sources } = audio;
  gain.gain.value = Math.min(volume, 15) / 100;
  try {
    const nodes = cues.map((cue, index) => {
      const source = context.createBufferSource();
      sources.add(source);
      source.buffer = buffers[index];
      source.connect(gain);
      source.onended = () => {
        source.disconnect();
        if (sources.delete(source) && !sources.size) void context.suspend().catch(() => {});
      };
      return { source, offset: cue.offset };
    });
    const start = context.currentTime;
    for (const { source, offset } of nodes) source.start(start + offset);
  } catch { stopEntranceSound(audio); }
}
